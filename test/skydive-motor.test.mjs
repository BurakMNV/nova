import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openWindows } from '../src/server/skydive-motor/desktop/windows.mjs';
import { asilBaslik, yazidanDegisti } from '../src/server/skydive-motor/goruntu.mjs';

// Gerçek motorun IPC döngüsü. DLL, ekran, saat ve girişler bütünüyle sahte.
const motor = readFileSync(new URL('../src/server/skydive-motor/motor.mjs', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace('import.meta.url', '""');
const win = {};
const baglam = {
  asilBaslik, yazidanDegisti, AbortController, Buffer,
  createRequire: () => () => ({ load: () => ({
    func: ad => {
      if (ad.includes('GetPhysicalCursorPos')) return b => { if (win.x === null) return 0; b.writeInt32LE(win.x); return 1; };
      if (ad.includes('GetWindowTextW')) return (_, b) => b.write(win.baslik, 'utf16le') / 2;
      return () => 0;
    },
  }) }),
  goruntuAc: () => ({ yakala: () => ({ alan: { x: 0, y: 0, en: 1001, boy: 1001 }, png: Buffer.alloc(1), pencereler: [] }) }),
  createWindowsKeyStateReader: () => ({ isKeyDown: key => key === 0x1b && win.esc }),
  openWindows: s => openWindows(s, undefined, {
    current: () => 11, owner: () => 33, processName: () => 'notepad',
    focus: () => win.odak, state: key => win.basili && key === 1 ? 0x8000 : 0, lastInput: () => 1,
    rootAt: p => p.x > 500 ? 22 : 11,
    cursor: x => { win.x = x; return true; },
    send: (n, paket) => {
      win.giden.push(paket);
      win.gonderildi?.();
      return n;
    },
  }),
};

let ipc;
async function komut(komut, ...eylemler) {
  const yanit = new Promise(coz => ipc.once('yanit', coz));
  ipc.emit('message', { id: 1, komut, eylemler });
  await vi.advanceTimersByTimeAsync(1500);
  return yanit;
}
beforeEach(async () => {
  vi.useFakeTimers();
  Object.assign(win, { baslik: 'Adsız, Not Defteri', x: 0, odak: 42n, giden: [], gonderildi: undefined, esc: false });
  ipc = new EventEmitter();
  ipc.send = m => ipc.emit('yanit', m);
  runInNewContext(motor, { ...baglam, process: ipc, setTimeout, setInterval, Date });
  expect(await komut('gozle')).toMatchObject({ tamam: true, kimlik: '11:33' });
});
afterEach(() => {
  vi.useRealTimers();
});

it('ön pencere sorgusu da görüntünün kimliğini verir', async () => {
  expect(await komut('pencere')).toMatchObject({ kimlik: '11:33' });
});

it('fareyi beklerken iki ayrı Esc basışı hemen keser', async () => {
  const yanitlar = [];
  ipc.on('yanit', m => yanitlar.push(m));
  ipc.emit('message', { id: 2, komut: 'yap', eylemler: [{ name: 'click', x: 100, y: 0 }] });
  for (const basili of [true, false, true]) {
    win.esc = basili;
    await vi.advanceTimersByTimeAsync(40);
  }
  expect(yanitlar).toEqual([{ olay: 'esc' }]);
  await vi.advanceTimersByTimeAsync(60);
  expect(yanitlar[1]).toMatchObject({ kod: 'durduruldu' });
  expect(win.giden).toHaveLength(0);
});

it('hareketin ortasında kullanıcı fareyi alınca geri çekmez, basmaz', async () => {
  setTimeout(() => { win.x = 330; }, 180);
  expect(await komut('yap', { name: 'click', x: 100, y: 0 })).toMatchObject({ tamam: false, kod: 'kullanici' });
  expect(win.x).toBe(330);
  expect(win.giden).toHaveLength(0);
});

it('sürüklerken hareket başlamaz, bırakınca durgunluğu bildirir', async () => {
  win.basili = true;
  try {
    expect(await komut('yap', { name: 'click', x: 100, y: 0 })).toMatchObject({ kod: 'kullanici' });
    expect(win.x).toBe(0);
    expect(await komut('fare')).toMatchObject({ bos: false });
  } finally { win.basili = false; }
  expect(await komut('fare')).toMatchObject({ bos: true });
});

it('harfler tek tek gider, kendi yazısının büyüttüğü başlık işi kesmez', async () => {
  const harfler = ['Ş', 'ü', '🎵'];
  win.gonderildi = () => { win.baslik = harfler.slice(0, win.giden.length).join('') + ', Not Defteri'; };
  expect(await komut('yap', { name: 'type', text: harfler.join('') })).toMatchObject({ tamam: true });
  expect(win.giden.map(p => p.length)).toEqual([80, 80, 160]);
});

it('ilk harften sonra aynı pencere içinde odak değişirse kalan harfleri göndermez', async () => {
  win.gonderildi = () => { win.odak = 43n; };
  const sonuc = await komut('yap', { name: 'type', text: 'abc' });
  expect(win.giden).toHaveLength(1);
  expect(sonuc.tamam).toBe(false);
});

it.each([{ name: 'type', text: 'abc' }, { name: 'key', key: 'enter' }])('onay beklenirken başka alana geçildiyse $name gönderilmez', async e => {
  win.odak = 43n;
  expect((await komut('yap', e)).kod).toBe('pencere_degisti');
  expect(win.giden).toHaveLength(0);
});

it('aynı adımda kendi tıklamasıyla seçilen alana yazabilir', async () => {
  win.gonderildi = () => { win.odak = 43n; };
  expect((await komut('yap', { name: 'click', x: 1, y: 0 }, { name: 'type', text: 'a' })).tamam).toBe(true);
  expect(win.giden).toHaveLength(3);
});

it('henüz gönderilmemiş harflerle başlayan yeni başlığı kendi yazısı saymaz', async () => {
  win.gonderildi = () => { win.baslik = 'Merhaba, Not Defteri'; };
  const sonuc = await komut('yap', { name: 'type', text: 'Merhaba dünya' });
  expect(win.giden).toHaveLength(1);
  expect(sonuc.kod).toBe('pencere_degisti');
});

it('çift tıklamanın arasında imleç başka pencereye giderse ikinci kez basmaz', async () => {
  win.gonderildi = () => { win.x = 800; };
  const sonuc = await komut('yap', { name: 'doubleClick', x: 100, y: 0 });
  expect(win.giden).toHaveLength(2); // ilk bas ve bırak
  expect(sonuc.tamam).toBe(false);
});

it('noktasız kaydırma başka pencerenin üzerindeki imlece gitmez', async () => {
  win.x = 800;
  const sonuc = await komut('yap', { name: 'scroll', dy: 500 });
  expect(win.giden).toHaveLength(0);
  expect(sonuc.tamam).toBe(false);
});

it('konumu okunamayan imleci sol üst köşede sayıp basmaz', async () => {
  win.x = null;
  const sonuc = await komut('yap', { name: 'click', x: 0, y: 0 });
  expect(win.giden).toHaveLength(0);
  expect(sonuc.kod).toBe('kullanici');
});

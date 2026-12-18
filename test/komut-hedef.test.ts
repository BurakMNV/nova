import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const appJs = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const hedefBlok = appJs.slice(
  appJs.indexOf('let sesliYeniIs = false;'),
  appJs.indexOf('const orkestraSekmePanel = '),
);

class SahteNode {
  tagName: string;
  id = '';
  className = '';
  type = '';
  hidden = false;
  title = '';
  accept = '';
  placeholder = '';
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: SahteNode[] = [];
  parent?: SahteNode;
  listeners = new Map<string, Array<() => void>>();
  private _text = '';

  constructor(tag: string, text = '') {
    this.tagName = tag.toUpperCase();
    this._text = text;
  }

  get textContent(): string {
    return this.tagName === '#TEXT' ? this._text : this.children.map((c) => c.textContent).join('');
  }

  set textContent(v: string) {
    this._text = String(v);
    this.children = this.tagName === '#TEXT' ? [] : [new SahteNode('#text', String(v))];
  }

  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }

  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }

  removeAttribute(k: string) {
    this.attrs.delete(k);
  }

  addEventListener(type: string, fn: () => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }

  click() {
    for (const fn of this.listeners.get('click') ?? []) fn();
  }

  append(...nodes: SahteNode[]) {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }

  replaceChildren(...nodes: SahteNode[]) {
    this.children = [];
    this.append(...nodes);
  }

  replaceWith(yeni: SahteNode) {
    if (!this.parent) return;
    const idx = this.parent.children.indexOf(this);
    if (idx >= 0) {
      yeni.parent = this.parent;
      this.parent.children.splice(idx, 1, yeni);
    }
    this.parent = undefined;
  }
}

function hedefOrtamiKur({ nova = true, canli = true, proje = 'C:/work/demo' } = {}) {
  const kok = new SahteNode('div');
  const hedefSpan = new SahteNode('span');
  hedefSpan.id = 'komut-hedef';
  hedefSpan.className = 'komut-hedef kes';
  hedefSpan.setAttribute('role', 'status');
  kok.append(hedefSpan);

  const komut = new SahteNode('form');
  const komutMetin = new SahteNode('textarea');
  const komutGonder = new SahteNode('button');
  const yeniIsDugme = new SahteNode('button');
  const ekDugme = new SahteNode('button');
  const ekDosya = new SahteNode('input');

  const sabitler: Record<string, SahteNode> = {
    'komut-gonder': komutGonder,
    'komut-yeni-is': yeniIsDugme,
    'gorsel-ekle': ekDugme,
    'gorsel-dosya': ekDosya,
  };
  const $ = (id: string) => {
    if (id === 'komut-hedef') return kok.children.find((c) => c.id === 'komut-hedef') ?? null;
    return sabitler[id] ?? null;
  };

  let sesliAcik = canli;
  const ctx = {
    document: {
      createElement: (tag: string) => new SahteNode(tag),
      createElementNS: (_ns: string, tag: string) => new SahteNode(tag),
      createTextNode: (txt: string) => new SahteNode('#text', txt),
    },
    $,
    NOVA_GORUNUM: nova,
    ASISTAN_ADI: 'Nova',
    ASISTANA_YON: 'Nova’ya',
    komut,
    komutMetin,
    aktifDikte: false,
    sohbetSecimi: null,
    alice: { canliMi: () => sesliAcik },
    mesajHedefi: () => undefined,
    projeYolu: () => proje,
    klasor: (yol: string) => yol.split('/').pop() || yol,
    kisaBaslik: (s: string) => s,
    dugmeDurumu: () => {},
    metin: (el: SahteNode, yazi: string, title = false) => {
      el.textContent = yazi;
      if (title) el.title = yazi;
    },
  };

  const api = runInNewContext(
    hedefBlok + '\n({ aliceyeGider, kutuHedefiniYaz, gonderSonrasi: () => { sesliYeniIs = false; kutuHedefiniYaz(); } })',
    ctx,
  ) as {
    aliceyeGider: () => boolean;
    kutuHedefiniYaz: () => void;
    gonderSonrasi: () => void;
  };

  return {
    $,
    komut,
    komutMetin,
    setCanli: (v: boolean) => { sesliAcik = v; },
    ...api,
  };
}

describe('Komut kutusu hedef düğmesi ("Nova\'ya" / "Nova\'e")', () => {
  it('canlı seste Nova\'ya düğmesi 12px mikrofon ikonu, doğru title/aria-label ile çıkar; tıklayınca Yeni iş · proje olur, gönderim sonrası geri döner', () => {
    const ortam = hedefOrtamiKur({ nova: true, canli: true, proje: 'C:/work/demo' });
    ortam.kutuHedefiniYaz();

    const dugme = ortam.$('komut-hedef')!;
    expect(dugme.tagName).toBe('BUTTON');
    expect(dugme.type).toBe('button');
    expect(dugme.hidden).toBe(false);
    expect(dugme.dataset.sesliHedef).toBe('true');
    expect(dugme.textContent).toBe("Nova'ya");
    expect(dugme.title).toBe("Ses açık: yazdığın Nova'ya gider. Doğrudan iş vermek için tıkla.");
    expect(dugme.getAttribute('aria-label')).toBe("Ses açık: yazdığın Nova'ya gider. Doğrudan iş vermek için tıkla.");
    expect(dugme.getAttribute('aria-pressed')).toBe('false');
    expect(dugme.children[0]?.tagName).toBe('SVG');
    expect(dugme.children[0]?.getAttribute('width')).toBe('12');
    expect(dugme.children[0]?.getAttribute('height')).toBe('12');
    expect(ortam.aliceyeGider()).toBe(true);
    expect(ortam.komut.dataset.alice).toBe('true');

    // Tıklayınca bu mesaj için hedef "Yeni iş · demo" olur.
    dugme.click();
    const yeniDugme = ortam.$('komut-hedef')!;
    expect(yeniDugme.tagName).toBe('BUTTON');
    expect(yeniDugme.textContent).toBe('Yeni iş · demo');
    expect(yeniDugme.dataset.yeni).toBe('true');
    expect(yeniDugme.getAttribute('aria-pressed')).toBe('true');
    expect(ortam.aliceyeGider()).toBe(false);
    expect(ortam.komut.dataset.alice).toBe('false');

    // Tekrar tıklayınca Nova'ya döner.
    yeniDugme.click();
    expect(ortam.$('komut-hedef')!.textContent).toBe("Nova'ya");
    expect(ortam.aliceyeGider()).toBe(true);

    // Tekrar Yeni iş seçip gönderim sonrası Nova'ya döner.
    ortam.$('komut-hedef')!.click();
    expect(ortam.aliceyeGider()).toBe(false);
    ortam.gonderSonrasi();
    expect(ortam.$('komut-hedef')!.textContent).toBe("Nova'ya");
    expect(ortam.aliceyeGider()).toBe(true);
  });

  it('ses kapanınca komut hedefi düğmeden durum metnine döner', () => {
    const ortam = hedefOrtamiKur({ nova: true, canli: true, proje: 'C:/work/site' });
    ortam.kutuHedefiniYaz();

    const dugme = ortam.$('komut-hedef')!;
    expect(dugme.tagName).toBe('BUTTON');
    expect(dugme.textContent).toBe("Nova'ya");

    dugme.click();
    expect(ortam.$('komut-hedef')!.textContent).toBe('Yeni iş · site');
    expect(ortam.aliceyeGider()).toBe(false);

    // Ses kapanınca eski <span> durumuna döner.
    ortam.setCanli(false);
    ortam.kutuHedefiniYaz();
    const span = ortam.$('komut-hedef')!;
    expect(span.tagName).toBe('SPAN');
    expect(span.getAttribute('role')).toBe('status');
    expect(span.dataset.sesliHedef).toBeUndefined();
    expect(span.textContent).toBe('Yeni iş · site');
  });

  it('CSS kuralları turuncu yerine --text-2, şeffaf arka plan ve 24 px yükseklik tanımlar', () => {
    const kobalt = readFileSync(new URL('../public/kobalt.css', import.meta.url), 'utf8');
    const inci = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');
    expect(kobalt).toMatch(/#komut-hedef\[data-sesli-hedef="true"\][\s\S]*?height:\s*24px;[\s\S]*?background:[ \t]*transparent;[\s\S]*?color:\s*var\(--text-2\)[\s;]/);
    expect(inci).toMatch(/#komut-hedef\[data-sesli-hedef=true\][\s\S]*?height:24px;[\s\S]*?background:transparent;color:var\(--text-2\)/);
  });
});

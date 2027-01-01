const kok = 'C:\\Work\\';
const projeOrnekleri = [
  ['cafe-menu', 'Kafe Menüsü', 'kendi', 0],
  ['studio-site', 'Stüdyo Sitesi', 'musteri', -1440],
  ['booking-app', 'Randevu Uygulaması', 'kendi'],
  ['garden-site', 'Bahçe Sitesi', 'musteri'],
  ['urun-tanitimi', 'Ürün Tanıtımı', 'video'],
  ['kisa-videolar', 'Kısa Videolar', 'video'],
  ['tasarim-notlari', 'Tasarım Notları', 'diger'],
  ['arac-denemeleri', 'Araç Denemeleri', 'diger'],
  ['menu-v1', 'Menü v1', 'arsiv', -65 * 1440],
  ['site-2024', 'Site 2024', 'arsiv'],
];
const projeler = projeOrnekleri.map(([klasor]) => kok + klasor);
const modeller = { claude: 'claude-opus-5-5', gpt: 'gpt-6.2-sol', gemini: 'gemini-4-pro-high' };
const dakika = 60000;
const simdi = () => new Date().toISOString();
const varsayilanMod = 'plan';
const yetenekler = {
  modeller: [
    { id: modeller.claude, ad: 'Opus 5.5', ajan: 'claude' },
    { id: 'claude-sonnet-4-6', ad: 'Sonnet 4.6', ajan: 'claude' },
    { id: 'gpt-6.3-astra', ad: 'Astra 6.3', ajan: 'gpt' },
    { id: modeller.gpt, ad: 'Sol 6.2', ajan: 'gpt' },
    { id: modeller.gemini, ad: 'Gemini High', ajan: 'gemini' },
    { id: 'gemini-4-pro-low', ad: 'Gemini Low', ajan: 'gemini' },
  ],
  eforlar: [],
  modlar: [
    { id: 'bypassPermissions', ad: 'Tam yetki' },
    { id: 'acceptEdits', ad: 'Düzenlemeleri onayla' },
    { id: 'plan', ad: 'Plan' },
  ],
  skiller: [
    { ad: 'kasif', aciklama: 'Dosyaları, kod akışını ve bağımlılıkları salt okuma ile haritalar.', kaynak: 'nova', tur: 'uzman', yetki: 'oku' },
    { ad: 'planci', aciklama: 'Çok dosyalı veya belirsiz işi sıralı adımlara ve sahipliğe böler.', kaynak: 'nova', tur: 'uzman', yetki: 'oku' },
    { ad: 'yapici', aciklama: 'Sınırlı bir kod veya dosya değişikliğini uygular ve doğrular.', kaynak: 'nova', tur: 'uzman', yetki: 'yaz' },
    { ad: 'denetci', aciklama: 'Değişikliği hata, gerileme, güvenlik ve uyum açısından inceler.', kaynak: 'nova', tur: 'uzman', yetki: 'oku' },
    { ad: 'belge-ozetle', aciklama: 'Okunabilir belgelerden kararları, tarihleri ve eylem maddelerini çıkarır.', kaynak: 'nova', tur: 'skill', yetki: 'oku' },
    { ad: 'hata-ayikla', aciklama: 'Hatayı önce yeniden üretir, kök nedeni bulur ve en küçük düzeltmeyle doğrular.', kaynak: 'nova', tur: 'skill', yetki: 'yaz' },
    { ad: 'ekip', aciklama: 'İşi GPT ve Gemini şeritlerine dağıt.', kaynak: 'kullanici' },
    { ad: 'test-ustasi', aciklama: 'Kabul ölçütlerini test et ve sonucu doğrula.', kaynak: 'kullanici' },
    { ad: 'impeccable', aciklama: 'Arayüzü erişilebilirlik ve tasarım açısından incele.', kaynak: 'kullanici' },
    { ad: 'yardim', aciklama: 'Kullanılabilir komutları göster.', kaynak: 'komut' },
  ],
};
const ornekDosyalar = {
  'cafe-menu': ['README.md', 'src/app/menu/page.tsx', 'src/components/menu/UrunKarti.tsx', 'src/lib/menu.ts', 'test/menu.test.ts'],
  'studio-site': ['README.md', 'src/components/Galeri.tsx', 'src/pages/index.tsx', 'src/style.css'],
  'booking-app': ['README.md', 'docs/CLAUDE-CODE-MODU.md', 'public/app.js', 'public/style.css', 'src/server/index.ts', 'src/shared/model.ts'],
};
const desktopKimligi = (proje) => 'masaustu-' + proje.split('\\').at(-1);
const calismalar = new WeakMap();
let olayNo = 0;
const olayId = () => 'olay-' + ++olayNo;
const ornekNotlar = [
  ['metin', 'Menü sayfası ve ürün kartı aynı veriyi kullanıyor. Önce mevcut akışı okuyorum.'],
  ['arac', 'Read · src/app/menu/page.tsx'],
  ['arac', 'Grep · src/components/menu'],
  ['sonuc', 'Menü kategorilerini ve ürün kartı çağrılarını buldum.'],
  ['metin', 'Mobil yerleşim ile veri dönüşümünü iki ayrı işe ayırdım.'],
  ['arac', 'Read · src/lib/menu.ts'],
  ['metin', 'GPT ürün kartı bileşenini güncelliyor.'],
  ['metin', 'Gemini kategori ve fiyat alanlarının kaynağını inceliyor.'],
  ['operator', 'Uzun ürün adları ve fiyat satırı 360 pikselde de okunsun.'],
  ['metin', 'Dar ekran kontrolünü teslim kabulüne ekledim.'],
  ['arac', 'Read · docs/menu-kabul.md'],
  ['sonuc', 'Mevcut ekran adları ve kategori sırası doğrulandı.'],
  ['metin', 'Ürün kartı ve kategori gezintisi ayrı doğrulanabilir.'],
  ['arac', 'Glob · src/components/menu/**/*.tsx'],
  ['metin', 'Yeni menüde hangi bölümlerin önce tamamlanacağını operatöre sordum.'],
];

const planAdimlari = [
  'İlgili dosyayı ve mevcut davranışı incele.',
  'Değişikliği uygula.',
  'Testleri çalıştır ve sonucu doğrula.',
];

function demoPlani(not) {
  const bolumler = planAdimlari.map((baslik, i) => ({ no: i + 1, baslik }));
  const metin = [
    ...(not ? ['Güncellenen plan · ' + not, ''] : []),
    ...bolumler.map(({ no, baslik }) => `${no}. ${baslik}`),
  ].join('\n');
  return { metin, durum: 'bekliyor', ozet: (olayNo + 1).toString(16).padStart(12, '0'), bolumler };
}

export function ornekDurum({ isEforlari = true } = {}) {
  const an = Date.now();
  const tarih = (dk) => new Date(an + dk * dakika).toISOString();
  const iz = (...gecisler) => gecisler.map(([dk, kod]) => [an + dk * dakika, kod]);
  const satir = (id, ajan, tur, proje, gorev, rol, baslangic, ek = {}) => ({
    id, ajan, tur, proje: projeler[proje], gorev, rol, model: modeller[ajan],
    durum: 'calisiyor', basladi: tarih(-baslangic), ...ek,
  });
  const serit = (id, ajan, proje, gorev, rol, baslangic, efor, ...sonSatirlar) =>
    satir(id, ajan, 'serit', proje, gorev, rol, baslangic, {
      ana: proje === 0 ? 'baskan' : 'claude-oturum', anaKaynak: id === 'neon-veri' ? 'tahmin' : 'kayit',
      sonHareket: tarih(-0.2), gecisler: id === 'gpt-kart' ? iz([-7, 1], [-4, 2], [-2.5, 1]) : iz([-baslangic, 1]),
      sonSatirlar, ...(isEforlari ? { efor } : {}),
    });
  const bitmisler = [
    ['gpt', 0, 'API testleri', 'kod', 'tamam', ['test/menu.test.ts', 'test/prices.test.ts', 'src/lib/menu.ts', 'src/lib/prices.ts'], 'Menü ve fiyat uçlarının testleri tamamlandı.'],
    ['gemini', 1, 'Sayfa başlıklarını ve uzun gezinme metinlerini dar ekran için incele', 'inceleme', 'tamam', [], 'Ana sayfa ve menü başlıkları kontrol edildi.'],
    ['gpt', 2, 'Şerit durumlarını eşle', 'kod', 'tamam', ['src/shared/model.ts'], 'Durum adları ve geçişler doğrulandı.'],
    ['gemini', 0, 'Fiyat biçimlerini karşılaştır', 'arastirma', 'hata', [], 'Fiyat örnekleri okunamadı.'],
    ['gpt', 1, 'Menü bağlantılarını düzenle', 'kod', 'ihlal', ['src/navigation.ts'], 'Bağlantılar güncellendi. Bir dosya sahiplik sınırının dışında kaldı.'],
    ['gemini', 2, 'Teslim raporlarını sınıflandır', 'inceleme', 'kota', ['public/sohbet.js', 'public/serit-sade.js'], ''],
    ['gpt', 0, 'Kategori sırasını düzelt', 'kod', 'tamam', ['src/lib/categories.ts', 'test/categories.test.ts'], 'Sabit kategori sırası kaldırıldı.'],
    ['gemini', 1, 'Görsel alternatif metinlerini tara', 'inceleme', 'tamam', [], 'Eksik alt metin bulunmadı.'],
    ['gpt', 2, 'WebSocket yeniden bağlanma süresini test et', 'kod', 'tamam', ['test/api.test.ts'], 'Gecikme adımları doğrulandı.'],
    ['gemini', 0, 'Örnek ürün verilerini temizle', 'arastirma', 'tamam', [], 'Yinelenen alanlar listelendi.'],
  ].map(([ajan, proje, gorev, rol, durum, degisen, ozet], i) => satir(
    'teslim-' + i, ajan, 'serit', proje, gorev, rol, 25 + 13 * i,
    { durum, bitti: tarih(-17 - 11 * i), degisen, ozet, raporVar: i !== 5, ...(i === 5 ? { cikis: 9, sonSatirlar: ['apply_patch public/serit-sade.js', '+const soru = {', 'Test Files  2 passed (2)', 'Tests       14 passed (14)', '429 Too Many Requests'] } : {}), ...(i === 3 ? { hata: 'Fiyat örnekleri okunamadı.' } : {}) },
  ));
  const ilkPlan = demoPlani();
  const ornekAkis = ornekNotlar.map(([tur, metin], i) => {
    const id = olayId();
    const t = tarih(-11 + i * .77);
    return {
      id, tur, metin, t,
      ...(tur === 'arac' && { arac: { ad: metin.split(' · ')[0], ozet: metin.split(' · ')[1], durum: 'tamam' } }),
      ...(tur === 'operator' && { iletim: { isId: 'baskan', olayId: id, t, hedefler: [
        { id: 'baskan', ajan: 'claude', durum: 'yeniTurdaYerAldi' },
        { id: 'gpt-kart', ajan: 'gpt', durum: 'oncekiTalimatlaCalisiyor' },
        { id: 'neon-veri', ajan: 'neon', durum: 'bilinmiyor' },
      ] } }),
    };
  });
  const ornekDevir = { id: olayId(), t: tarih(-0.12), tur: 'metin', metin: 'Örnek devir · Claude → GPT', devir: [
    { ad: 'Son düzeltmeler', durum: 'aktarildi', aktarilan: 1, toplam: 1, kaynaklar: [ornekAkis.find(({ tur }) => tur === 'operator').id] },
    { ad: 'Yapılanlar', durum: 'kisaltildi', aktarilan: 2, toplam: 4, kaynaklar: [] },
    { ad: 'Başkanın son sözü', durum: 'yok', aktarilan: 0, toplam: 1, kaynaklar: [] },
  ] };
  Object.assign(bitmisler[0], {
    ana: 'baskan', anaKaynak: 'kayit', basladi: tarih(-11), bitti: tarih(-4), gecisler: iz([-11, 1], [-4, 0]),
  });
  return {
    t: tarih(0),
    sayac: { claude: 1, gpt: 2, gemini: 1 },
    projeler: [...projeler],
    projeGruplari: [
      { id: 'kendi', ad: 'Kendi işlerim' }, { id: 'musteri', ad: 'Müşteriler' }, { id: 'video', ad: 'Video' },
      { id: 'diger', ad: 'Diğer' }, { id: 'arsiv', ad: 'Arşiv', kapali: true },
    ],
    projeKartlari: projeOrnekleri.map(([, ad, grup, son], i) => ({
      yol: projeler[i], ad, grup, ...(son === undefined ? {} : { sonT: tarih(son) }),
    })),
    projeGruplari: [
      { id: 'kendi', ad: 'Kendi işlerimiz' },
      { id: 'musteri', ad: 'Müşteri siteleri' },
      { id: 'video', ad: 'Video ve görsel' },
      { id: 'diger', ad: 'Diğer' },
      { id: 'arsiv', ad: 'Arşiv', kapali: true },
    ],
    bekleyenler: [
      { id: 'menu-oncelik', isId: 'baskan', tur: 'soru', baslik: 'Hangi bölümler önce doğrulansın?', proje: projeler[0], ajan: 'claude', ilkT: tarih(-0.1), ozet: 'Menü sayfası' },
      { id: 'demo-harici', isId: 'claude-oturum', tur: 'harici', baslik: 'Panel bağlantı planını doğrula', proje: projeler[2], ajan: 'claude', ilkT: tarih(-8), ozet: 'Claude oturumunda onay bekliyor.' },
    ],
    uyarilar: [{
      id: 'demo-fiyat-hatasi', tur: 'serit-basarisiz', ajan: 'gemini', metin: 'Örnek uyarı · Gemini fiyat örneklerini okuyamadı.', t: bitmisler[3].bitti, isId: bitmisler[3].id,
    }],
    aliceOnaylari: [{
      onayId: 'demo-yayin', islem: 'Menüyü yayına al', ozet: 'Güncellenen menü müşterilere açılacak.',
      talimat: 'Doğrulanan menü değişikliklerini yayına al ve yayın sonucunu bildir.',
      hedef: { proje: projeler[0] }, durum: 'bekliyor', t: tarih(-1),
    }],
    isler: [
      satir('baskan', 'claude', 'baskan', 0, 'Menü sayfasını yenile', 'yonetim', 12, {
        gecisler: iz([-12, 1], [-0.1, 2]),
        degisen: ['src/components/menu/UrunKarti.tsx'],
        durum: 'bekliyor', mesajAlir: true, geriAlinabilir: true, sonHareket: tarih(-0.1), sessionId: 'panel-menu', mod: varsayilanMod,
        baglam: {
          kullanilan: 68400,
          pencere: 200000,
          alanlar: { girdi: 18200, onbellekOkuma: 41600, onbellekYazma: 5400, cikti: 3200 },
          ozetlemeEsigi: 160000,
        },
        ...(isEforlari ? { efor: 'high' } : {}),
        etkinlik: [...ornekAkis, { id: olayId(), t: tarih(-0.15), tur: 'plan', metin: ilkPlan.metin, plan: { ...ilkPlan, durum: 'onaylandi' } }, ornekDevir],
        soru: {
          id: 'menu-oncelik', t: tarih(-0.1),
          sorular: [{
            header: 'Menü sayfası', question: 'Hangi bölümler önce doğrulansın?', multiSelect: true,
            options: [
              { label: 'Ürün kartları', description: 'Uzun ad ve fiyat satırı.' },
              { label: 'Kategori gezintisi', description: 'Dar ekranda kategori geçişleri.' },
              { label: 'Menü verisi', description: 'Eksik fiyat ve ürün alanları.' },
            ],
          }],
        },
      }),
      { degisen: ['src/components/menu/UrunKarti.tsx'], ...serit('gpt-kart', 'gpt', 0, 'Ürün kartı bileşeni', 'kod', 7, 'high',
        'src/components/menu/UrunKarti.tsx', 'Ürün adı ve fiyat alanı ayrıldı.', '360 px yerleşim kontrol ediliyor.') },
      serit('gemini-veri', 'gemini', 0, 'Menü verisi bağlamı', 'arastirma', 6, 'medium',
        'src/lib/menu.ts okundu', 'Kategori ve fiyat alanları eşleştiriliyor.'),
      satir('claude-oturum', 'claude', 'oturum', 2, 'Panel sunucusu durum yayınlarını ve istemci yeniden bağlanma akışını uçtan uca incele', 'inceleme', 21, {
        sessionId: desktopKimligi(projeler[2]),
        sonHareket: tarih(-8), gecisler: iz([-14, 1], [-8, 2]),
        etkinlik: desktopGecmisi(projeler[2]),
      }),
      satir('claude-sessiz-oturum', 'claude', 'oturum', 1, 'Eski bekleyen oturum', 'inceleme', 45, {
        durum: 'bekliyor', sonHareket: tarih(-18),
      }),
      { ...serit('gpt-api', 'gpt', 2, 'Durum uç noktası doğrulaması', 'kod', 4, 'high',
        'GET /api/durum alanları karşılaştırılıyor.', 'Bağlantı kapandıktan sonra yeniden yayın sınanıyor.'), sonHareket: tarih(-4) },
      ...bitmisler,
    ],
    limitler: {
      claude: { mod: 'BOL', bes: { kullanilan: 12, sifir: tarih(286) }, hafta: { kullanilan: 2, sifir: tarih(146), gecen: 98 }, okundu: tarih(-3) },
      gpt: { mod: 'BOL', bes: { kullanilan: 2, sifir: tarih(271) }, hafta: { kullanilan: 13, sifir: tarih(2970), gecen: 71 }, okundu: tarih(-2) },
      gemini: { mod: 'NORMAL', bes: { kullanilan: 64, sifir: tarih(106) }, hafta: { kullanilan: 30, sifir: tarih(4890), gecen: 51 }, okundu: tarih(-4) },
    },
    plan: {
      gptSerit: 3, geminiSerit: 3,
      bolusum: 'dengeli: işleri ikiye böl, kodu GPT ve bağlamı Gemini alsın.',
      baskan: 'Claude · Asistan · Opus 5.5',
    },
  };
}

function yayinla(durum, cb) {
  durum.t = simdi();
  durum.sayac = { claude: 0, gpt: 0, gemini: 0 };
  const aktif = [];
  const biten = [];
  for (const is of durum.isler) {
    if (is.durum === 'calisiyor') durum.sayac[is.ajan]++;
    if (is.durum === 'calisiyor' || is.durum === 'bekliyor') aktif.push(is);
    else biten.push(is);
  }
  biten.sort((a, b) => (b.bitti || b.basladi).localeCompare(a.bitti || a.basladi));
  durum.isler = [...aktif, ...biten];
  const harici = durum.bekleyenler.filter(({ tur }) => tur === 'harici');
  const bekleyenler = [];
  for (const is of aktif) {
    const { id: isId, proje, ajan } = is;
    if (is.soru) {
      const { id, t: ilkT, sorular } = is.soru;
      bekleyenler.push({ id, isId, proje, ajan, ilkT, tur: 'soru', baslik: sorular[0].question, ozet: sorular[0].header });
    }
    for (const olay of is.etkinlik ?? []) {
      const tur = olay.plan?.durum === 'bekliyor' ? 'plan' : olay.izin?.durum === 'bekliyor' ? 'izin' : '';
      if (tur) bekleyenler.push({ id: olay.id, isId, proje, ajan, ilkT: olay.t, tur, baslik: is.gorev, ozet: olay.metin });
    }
  }
  durum.bekleyenler = [...bekleyenler, ...harici];
  for (const is of durum.isler) {
    const kod = is.bitti ? 0 : durum.bekleyenler.some((b) => b.isId === is.id) ? 2 : is.durum === 'calisiyor' ? 1 : 0;
    if ((is.gecisler?.at(-1)?.[1] ?? 0) !== kod) {
      is.gecisler = [...(is.gecisler || []), [Date.parse(is.bitti || durum.t), kod]].slice(-48);
    }
  }
  const kisa = durum.isler.map((is) => ({ ...is, etkinlik: is.etkinlik?.slice(-40), sonSatirlar: is.sonSatirlar?.slice(-200) }));
  cb({ tip: 'durum', durum: structuredClone({ ...durum, isler: kisa }) });
}

function ekle(is, cb, tur, metin, ek = {}) {
  is.sonHareket = simdi();
  is.etkinlik ??= [];
  const olay = { id: olayId(), t: is.sonHareket, tur, metin, ...ek };
  const sira = is.etkinlik.findIndex(({ id }) => id === olay.id);
  if (sira >= 0) is.etkinlik[sira] = olay;
  else is.etkinlik.push(olay);
  cb({ tip: 'akis', isId: is.id, etkinlik: structuredClone(olay) });
  return olay;
}

const yeniSeritler = [
  ['gpt', 0, 'Dar ekran menü kontrolü', 'kod', 'Ürün kartı ve kategori geçişleri doğrulanıyor.'],
  ['gemini', 1, 'İçerik bağlantılarını incele', 'inceleme', 'Menü ve ana sayfa bağlantıları karşılaştırılıyor.'],
  ['gpt', 2, 'Teslim raporu biçimi', 'kod', 'Başlıklar ve dosya yolları kontrol ediliyor.'],
  ['gemini', 0, 'Kategori adlarını gözden geçir', 'arastirma', 'Menü verisindeki yinelenen adlar taranıyor.'],
];
const akisNotlari = [
  'Şeritlerin son durumunu aldım.',
  'Açık işlerin teslim koşullarını gözden geçirdim.',
  'Gelen teslimi proje grubuyla eşleştirdim.',
  'Yeni şeridin başlangıç kaydı göründü.',
];

export function demoAkis(cb, durum = ornekDurum({ isEforlari: false })) {
  let tur = 0;
  for (const is of durum.isler.filter(({ id }) => id === 'gpt-kart' || id === 'gemini-veri')) {
    const [dosya, ...notlar] = is.sonSatirlar;
    is.sonSatirlar = Array.from({ length: 200 }, (_, i) => (i + 1) + '  ' + dosya + ' · ' + notlar[i % notlar.length]);
  }
  yayinla(durum, cb);
  return setInterval(() => {
    tur++;
    const donem = tur % 4;
    const aktif = durum.isler.filter((is) => is.tur === 'serit' && is.durum === 'calisiyor');
    const donen = aktif.find(({ id }) => id !== 'gpt-kart' && id !== 'gemini-veri');
    if (donem === 2 && donen) {
      const is = donen;
      is.durum = 'tamam';
      is.bitti = simdi();
      is.ozet = 'Teslim koşulları doğrulandı.';
      is.degisen = is.rol === 'kod' ? ['src/components/menu/UrunKarti.tsx'] : [];
      is.raporVar = true;
    } else if (donem === 3) {
      const [ajan, proje, gorev, rol, log] = yeniSeritler[Math.floor(tur / 4) % yeniSeritler.length];
      durum.isler.push({
        id: 'canli-' + tur, ajan, proje: durum.projeler[proje], gorev, rol, model: modeller[ajan],
        ...(proje === 0 ? { ana: 'baskan', anaKaynak: 'kayit' } : {}),
        tur: 'serit', durum: 'calisiyor', basladi: simdi(), sonSatirlar: [log],
      });
    }
    for (const is of aktif) {
      is.sonHareket = is.bitti || simdi();
      const not = is.id === 'gpt-kart' ? 'Ürün kartının dar ekran yerleşimi kontrol ediliyor.'
        : is.id === 'neon-veri' ? 'Kategori ve fiyat alanları eşleştiriliyor.' : akisNotlari[tur % akisNotlari.length];
      is.sonSatirlar = [...(is.sonSatirlar || []), not].slice(-200);
    }
    yayinla(durum, cb);
  }, 2000);
}

function ornekRapor(is) {
  const dosyalar = (is.degisen || []).map((yol) => '- [' + yol + '](file:///' + is.proje.replaceAll('\\', '/') + '/' + yol + ')');
  return [
    '# ' + is.gorev,
    '',
    is.ozet || '',
    '',
    ...(dosyalar.length ? ['## Değişen dosyalar', ...dosyalar, ''] : []),
    '### Kontrol',
    '1. **' + is.rol + '** teslimi gözden geçirildi.',
    '2. `' + is.id + '` durum kaydı işlendi.',
    '',
    '```text', is.proje, '```',
  ].join('\n');
}

function bulunamadi(metin = 'Bulunamadı.') {
  return Object.assign(new Error(metin), { status: 404 });
}

function cakisma(metin) {
  return Object.assign(new Error(metin), { status: 409 });
}

function gecersizIstek(metin) {
  return Object.assign(new Error(metin), { status: 400 });
}

function demoModeli(model) {
  const aranan = model.trim().toLowerCase();
  const bulunan = yetenekler.modeller.find(({ id, ad }) => id.toLowerCase() === aranan || ad.toLowerCase() === aranan);
  if (bulunan) return bulunan;
  throw Object.assign(gecersizIstek('model-bilinmiyor'), { oneriler: yetenekler.modeller.map(({ id }) => id) });
}

function onayMetniGecerli(deger, ustSinir) {
  return typeof deger === 'string' && deger.trim().length > 0 && deger.trim().length <= ustSinir;
}

function onayProjeleri(durum, aranan) {
  const normYol = (yol) => yol.replaceAll('/', '\\').replace(/\\+$/u, '').toLowerCase();
  if (/[\\/]/u.test(aranan)) return durum.projeler.filter((yol) => normYol(yol) === normYol(aranan));
  return [...new Set(durum.projeKartlari.filter(({ ad }) => ad.toLocaleLowerCase('tr-TR') === aranan.toLocaleLowerCase('tr-TR')
    || ad.toLowerCase() === aranan.toLowerCase()).map(({ yol }) => yol))];
}

function desktopGecmisi(proje) {
  const t = new Date(Date.now() - 38 * dakika).toISOString();
  const id = desktopKimligi(proje);
  if (proje === projeler[2]) return [
    { id: id + '-1', t, tur: 'operator', metin: 'Panel sunucusu durum yayınlarını ve istemci yeniden bağlanma akışını uçtan uca incele' },
    { id: id + '-2', t, tur: 'arac', metin: 'Read · src/shared/model.ts', arac: { ad: 'Read', ozet: 'src/shared/model.ts', durum: 'tamam' } },
    { id: id + '-3', t, tur: 'metin', metin: 'Oturum ve şerit kimlikleri eşleştirildi.' },
  ];
  return [
    { id: id + '-1', t, tur: 'operator', metin: 'Dosya düzenini masaüstünden incele' },
    { id: id + '-2', t, tur: 'arac', metin: 'Read · README.md', arac: { ad: 'Read', ozet: 'README.md', durum: 'tamam' } },
    { id: id + '-3', t, tur: 'metin', metin: 'Proje yapısını çıkardım. Doğrulama adımları README içinde.' },
  ];
}

function oturumListesi(durum, proje) {
  const gecmis = desktopGecmisi(proje);
  const yerel = { sessionId: desktopKimligi(proje), baslik: gecmis[0].metin.slice(0, 80), son: gecmis[0].t, mesaj: gecmis.length };
  const panel = durum.isler.filter((is) => is.proje === proje && is.tur === 'baskan')
    .map((is) => ({ sessionId: is.sessionId, baslik: is.gorev.slice(0, 80), son: is.sonHareket || is.basladi, mesaj: is.etkinlik.length }));
  return [...panel, ...(panel.some(({ sessionId }) => sessionId === yerel.sessionId) ? [] : [yerel])]
    .sort((a, b) => b.son.localeCompare(a.son)).slice(0, 30);
}

function calisma(is) {
  if (!calismalar.has(is)) calismalar.set(is, { kuyruk: [], zaman: 0 });
  return calismalar.get(is);
}

function demoBekleyenOlay({ metin, gorseller, iletim }) {
  return { id: iletim.olayId, t: iletim.t, tur: 'operator', metin: metin || '(görsel)',
    ...(gorseller?.length ? { gorsel: gorseller.length } : {}), iletim, operatorIslenmedi: true };
}

function sonraki(is, fn, ms) {
  calisma(is).zaman = setTimeout(fn, ms);
}

function islemiBitir(durum, is, cb) {
  is.durum = 'bekliyor';
  const kullanilan = (is.baglam?.kullanilan || 0) + 12800;
  is.baglam = {
    kullanilan,
    pencere: 200000,
    alanlar: {
      girdi: Math.round(kullanilan * 0.28),
      onbellekOkuma: Math.round(kullanilan * 0.58),
      onbellekYazma: Math.round(kullanilan * 0.08),
      cikti: Math.round(kullanilan * 0.06),
    },
    ozetlemeEsigi: 160000,
  };
  is.maliyet = (is.maliyet || 0) + .0315;
  yayinla(durum, cb);
  if (calisma(is).kuyruk.length) sonraki(is, () => kuyruguIsle(durum, is, cb), 260);
}

function kuyruguIsle(durum, is, cb) {
  const kuyruk = calisma(is).kuyruk;
  const ileti = kuyruk.shift();
  is.sira = kuyruk.length;
  if (ileti) turBaslat(durum, is, cb, ileti);
}

function bashCalistir(durum, is, cb) {
  const olay = ekle(is, cb, 'arac', 'Bash · npm test', {
    arac: { ad: 'Bash', ozet: 'npm test', girdi: 'npm test', durum: 'calisiyor' },
  });
  sonraki(is, () => {
    ekle(is, cb, 'arac', olay.metin, { ...olay, arac: { ...olay.arac, cikti: 'Test Files  3 passed (3)\nTests       18 passed (18)', durum: 'tamam' } });
    ekle(is, cb, 'todo', 'Yapılacaklar', { todo: [
      { metin: 'İlgili dosyayı incele', durum: 'bitti' },
      { metin: 'Değişikliği doğrula', durum: 'bitti' },
    ] });
    ekle(is, cb, 'metin', 'Değişiklik hazır. **18 test geçti.**');
    ekle(is, cb, 'sonuc', 'tur bitti, 2 sn', { turSonucu: 'tamam' });
    islemiBitir(durum, is, cb);
  }, 650);
}

function editYap(durum, is, cb, konu) {
  const yol = ornekDosyalar[is.proje.split('\\').at(-1)]?.[1] || 'README.md';
  ekle(is, cb, 'arac', 'Edit · ' + yol, {
    arac: { ad: 'Edit', ozet: yol, girdi: yol, cikti: 'Dosya güncellendi.', durum: 'tamam' },
    fark: '@@ -1,2 +1,2 @@\n # Menü\n-Ürünler burada görünür.\n+Ürünler ve fiyatlar burada görünür.',
  });
  if (is.mod === 'acceptEdits') {
    ekle(is, cb, 'izin', 'Bash izni bekliyor.', {
      arac: { ad: 'Bash', ozet: 'npm test', girdi: 'npm test', durum: 'calisiyor' },
      izin: { durum: 'bekliyor' },
    });
    is.durum = 'bekliyor';
    yayinla(durum, cb);
  } else if (/\bsoru|seçenek/i.test(konu)) {
    is.soru = {
      id: olayId(), t: simdi(), sorular: [{
        header: 'Doğrulama', question: 'Hangi ekranı önce doğrulayayım?', multiSelect: false,
        options: [{ label: 'Mobil', description: 'Dar ekran düzeni.' }, { label: 'Masaüstü', description: 'Geniş ekran düzeni.' }],
      }],
    };
    is.durum = 'bekliyor';
    yayinla(durum, cb);
  } else bashCalistir(durum, is, cb);
}

function planSun(durum, is, cb, not) {
  const plan = demoPlani(not);
  ekle(is, cb, 'plan', plan.metin, { plan });
  is.durum = 'bekliyor';
  yayinla(durum, cb);
}

function turBaslat(durum, is, cb, { metin, gorseller, aliceDemo, model, iletim }) {
  if (model) {
    const secim = demoModeli(model);
    is.model = secim.id;
    is.ajan = secim.ajan;
  }
  is.durum = 'calisiyor';
  delete is.bitti;
  const gorsel = gorseller?.length || 0;
  const gorselOnizleme = gorsel
    ? gorseller.map(({ tip, veri, ad }, i) => ({ tip, veri, ad: ad || 'görsel-' + (i + 1) }))
    : undefined;
  ekle(is, cb, 'operator', metin, {
    ...(gorsel ? { gorsel, gorselOnizleme } : {}),
    ...(iletim ? { id: iletim.olayId, t: iletim.t, iletim: { ...iletim, hedefler: [{ id: is.id, ajan: is.ajan, durum: 'yeniTurdaYerAldi' }] } } : {}),
  });
  if (aliceDemo) {
    yayinla(durum, cb);
    sonraki(is, () => {
      ekle(is, cb, 'metin', 'Demo yanıtı: Talimatı aldım. ' + metin.replace(/^Operatör istiyor:\s*/u, '').slice(0, 160));
      ekle(is, cb, 'sonuc', 'tur bitti, 1 sn', { aliceDemo: true, turSonucu: 'tamam' });
      islemiBitir(durum, is, cb);
    }, 550);
    return;
  }
  ekle(is, cb, 'todo', 'Yapılacaklar', { todo: [
    { metin: 'İlgili dosyayı incele', durum: 'suruyor' },
    { metin: 'Değişikliği doğrula', durum: 'bekliyor' },
  ] });
  yayinla(durum, cb);
  const id = olayId();
  const t = simdi();
  const parcalar = (gorsel ? `Eklediğiniz ${gorsel} görseli aldım. ` : '')
    + 'Önce proje dosyalarını okuyup mevcut akışı kontrol ediyorum. Ardından değişikliği uygulayıp test sonucunu paylaşacağım.';
  const kelimeler = parcalar.match(/\S+\s*/g);
  const kayit = calisma(is);
  kayit.akan = { id, t, metin: '' };
  function parcaGonder() {
    const parca = kelimeler.shift();
    kayit.akan.metin += parca;
    cb({ tip: 'akis-parca', isId: is.id, olayId: id, metin: parca });
    if (kelimeler.length) {
      sonraki(is, parcaGonder, 75);
      return;
    }
    ekle(is, cb, 'metin', kayit.akan.metin, { id, t });
    delete kayit.akan;
    sonraki(is, () => {
      if (is.mod === 'plan') planSun(durum, is, cb);
      else editYap(durum, is, cb, metin);
    }, 240);
  }
  sonraki(is, parcaGonder, 380);
}

function yerelGunMetni(tarihMs) {
  const d = new Date(tarihMs);
  const y = d.getFullYear();
  const a = String(d.getMonth() + 1).padStart(2, '0');
  const g = String(d.getDate()).padStart(2, '0');
  return `${y}-${a}-${g}`;
}

export function ornekTuketim(aralik = '7', hal = '') {
  const an = Date.now();
  const gunMs = 24 * 60 * 60 * 1000;
  const gunSayisi = aralik === 'bugun' ? 1 : aralik === '30' ? 30 : 7;
  const ad = aralik === 'bugun' ? 'Bugün' : aralik === '30' ? '30 gün' : '7 gün';
  const bitGun = yerelGunMetni(an);
  const basGun = yerelGunMetni(an - (gunSayisi - 1) * gunMs);
  const aralikObj = { ad, bas: basGun, bit: bitGun };

  if (hal === 'hata') {
    throw Object.assign(new Error('Örnek tarama hatası: geçmiş dosyaları okunamadı.'), { status: 500 });
  }
  if (hal === 'bos') {
    return {
      aralik: aralikObj,
      tarama: { durum: 'hazir', islenen: 0, toplam: 0 },
      saglayicilar: { claude: null, gpt: null, gemini: null },
      gunler: [],
      projeler: [],
      modeller: [],
      kazanc: { isSayisi: 0, toplamIsMs: 0, kaplananMs: 0, ortusenMs: 0, sureyiBilinmeyen: 0, arkaToken: null, isler: [] },
      notlar: ['Bu aralıkta okunabilir kayıt bulunamadı.'],
    };
  }

  const ornekIsler = (adet) => Array.from({ length: adet }, (_, i) => {
    const bitMs = an - (18 + i * 37) * dakika;
    const basMs = bitMs - (14 + (i % 5) * 9) * dakika;
    const ajan = i % 3 === 0 ? 'claude' : i % 3 === 1 ? 'gpt' : 'neon';
    const gorevler = [
      'Ürün kartı bileşenini dar ekrana uyarla',
      'Menü fiyat ve kategori verisini doğrula',
      'WebSocket yeniden bağlanma akışını test et',
      'Sayfa başlıklarını ve uzun gezinme metinlerini incele',
      'Analiz ekranı tüketim grafiğini çiz',
      'Oturum başlıklarını sadeleştir',
      'API durum sözleşmesi kontrolleri',
      'Proje grubu sıralamasını düzenle',
    ];
    return {
      id: `kazanc-is-${i + 1}`,
      ajan,
      gorev: gorevler[i % gorevler.length],
      basladi: new Date(basMs).toISOString(),
      bitti: new Date(bitMs).toISOString(),
    };
  });

  if (hal === 'tek') {
    const gunler = Array.from({ length: gunSayisi }, (_, i) => ({
      gun: yerelGunMetni(an - (gunSayisi - 1 - i) * gunMs),
      claude: 92_000 + (i % 4) * 34_000,
      gpt: null,
      gemini: null,
    }));
    const claudeToplam = gunler.reduce((t, g) => t + (g.claude || 0), 0);
    const onb = Math.round(claudeToplam * 0.77);
    const yaz = Math.round(claudeToplam * 0.11);
    const gir = Math.round(claudeToplam * 0.08);
    const cik = Math.max(0, claudeToplam - onb - yaz - gir);
    return {
      aralik: aralikObj,
      tarama: { durum: 'hazir', islenen: 118, toplam: 118 },
      saglayicilar: {
        claude: { girdi: gir, cikti: cik, onbellekOkuma: onb, onbellekYazma: yaz, toplam: claudeToplam, istek: 86, veriBasi: basGun },
        gpt: null,
        gemini: null,
      },
      gunler,
      projeler: [
        { ad: 'QR Menü', claude: Math.round(claudeToplam * 0.62), gpt: null, gemini: null, toplam: Math.round(claudeToplam * 0.62) },
        { ad: 'Orkestra', claude: claudeToplam - Math.round(claudeToplam * 0.62), gpt: null, gemini: null, toplam: claudeToplam - Math.round(claudeToplam * 0.62) },
      ],
      modeller: [
        { model: 'claude-opus-5-5', saglayici: 'claude', girdi: gir, cikti: cik, onbellekOkuma: onb, onbellekYazma: yaz, toplam: claudeToplam },
      ],
      kazanc: {
        isSayisi: 4,
        toplamIsMs: 92 * dakika,
        kaplananMs: 92 * dakika,
        ortusenMs: 0,
        sureyiBilinmeyen: 0,
        arkaToken: null,
        isler: ornekIsler(4).map((x) => ({ ...x, ajan: 'claude' })),
      },
      notlar: ['Yalnız Claude oturum kayıtları bulundu; GPT ve Gemini için veri yok.'],
    };
  }

  if (hal === 'seyrek') {
    const aktifIndeksler = new Set([2, 9, 17, 24, 29]);
    const gunler = Array.from({ length: 30 }, (_, i) => {
      const gun = yerelGunMetni(an - (29 - i) * gunMs);
      if (!aktifIndeksler.has(i)) return { gun, claude: null, gpt: null, gemini: null };
      return { gun, claude: 140_000 + (i % 3) * 45_000, gpt: i >= 24 ? 64_000 : null, gemini: i === 29 ? 38_000 : null };
    });
    return {
      aralik: { ad: '30 gün', bas: yerelGunMetni(an - 29 * gunMs), bit: bitGun },
      tarama: { durum: 'hazir', islenen: 343, toplam: 343 },
      saglayicilar: {
        claude: { girdi: 68_000, cikti: 26_000, onbellekOkuma: 678_000, onbellekYazma: 98_000, toplam: 870_000, istek: 94, veriBasi: gunler[2].gun },
        gpt: { girdi: 19_000, cikti: 8_000, onbellekOkuma: 94_000, onbellekYazma: 7_000, toplam: 128_000, istek: 18, veriBasi: gunler[24].gun },
        gemini: { girdi: 6_000, cikti: 3_000, onbellekOkuma: 29_000, onbellekYazma: 0, toplam: 38_000, istek: 5, veriBasi: gunler[29].gun },
      },
      gunler,
      projeler: [
        { ad: 'Orkestra', claude: 520_000, gpt: 84_000, gemini: 38_000, toplam: 642_000 },
        { ad: 'Örnek Mimarlık', claude: 350_000, gpt: 44_000, gemini: null, toplam: 394_000 },
      ],
      modeller: [
        { model: 'claude-opus-5-5', saglayici: 'claude', girdi: 68_000, cikti: 26_000, onbellekOkuma: 678_000, onbellekYazma: 98_000, toplam: 870_000 },
        { model: 'gpt-6.2-sol', saglayici: 'gpt', girdi: 19_000, cikti: 8_000, onbellekOkuma: 94_000, onbellekYazma: 7_000, toplam: 128_000 },
      ],
      kazanc: {
        isSayisi: 5,
        toplamIsMs: 148 * dakika,
        kaplananMs: 112 * dakika,
        ortusenMs: 36 * dakika,
        sureyiBilinmeyen: 0,
        arkaToken: 166_000,
        isler: ornekIsler(5),
      },
      notlar: ['Son 30 günün 25 gününde kayıtlı çalışma yok.'],
    };
  }

  // Normal, taranıyor veya uzun proje adı hâlleri — gerçekçi milyar ölçeği (~%96 önbellek okuması)
  const carpan = aralik === 'bugun' ? 0.22 : aralik === '30' ? 2.6 : 1;
  const olcek = (n) => Math.round(n * carpan);
  const taraniyor = hal === 'taraniyor';
  const c = { girdi: olcek(18_400_000), cikti: olcek(8_600_000), onbellekOkuma: olcek(1_110_000_000), onbellekYazma: olcek(16_500_000), toplam: olcek(1_153_500_000), istek: Math.max(4, olcek(487)), veriBasi: basGun };
  const g = { girdi: olcek(6_400_000), cikti: olcek(2_800_000), onbellekOkuma: olcek(174_600_000), onbellekYazma: olcek(2_100_000), toplam: olcek(185_900_000), istek: Math.max(2, olcek(142)), veriBasi: yerelGunMetni(an - Math.min(6, gunSayisi - 1) * gunMs) };
  const m = { girdi: olcek(4_800_000), cikti: olcek(1_900_000), onbellekOkuma: olcek(159_400_000), onbellekYazma: 0, toplam: olcek(166_100_000), istek: Math.max(1, olcek(40)), veriBasi: basGun };
  const cYeni = c.girdi + c.cikti + c.onbellekYazma;
  const gYeni = g.girdi + g.cikti + g.onbellekYazma;
  const mYeni = m.girdi + m.cikti + m.onbellekYazma;

  const gunOranlari = aralik === 'bugun'
    ? [[1, 1, 1]]
    : aralik === '30'
      ? Array.from({ length: 30 }, (_, i) => {
          const aktif = i % 3 !== 0 || i >= 24;
          if (!aktif) return [null, null, null];
          const f = 0.04 + ((i * 7) % 5) * 0.015;
          return [f, i >= 23 ? f * 2.1 : null, i % 4 === 0 ? f * 1.4 : null];
        })
      : [
          [0.09, 0.08, null],
          [0.14, 0.14, 0.12],
          [0.08, 0.11, 0.08],
          [0.31, 0.28, 0.26],
          [0.13, 0.14, 0.18],
          [0.11, 0.12, 0.15],
          [0.14, 0.13, 0.21],
        ];

  const gunler = gunOranlari.map(([rc, rg, rm], i) => ({
    gun: yerelGunMetni(an - (gunOranlari.length - 1 - i) * gunMs),
    claude: rc === null ? null : Math.round(c.toplam * rc),
    gpt: rg === null ? null : Math.round(g.toplam * rg),
    gemini: rm === null ? null : Math.round(m.toplam * rm),
  }));
  const gunlerYeni = gunOranlari.map(([rc, rg, rm], i) => ({
    gun: yerelGunMetni(an - (gunOranlari.length - 1 - i) * gunMs),
    claude: rc === null ? null : Math.round(cYeni * rc),
    gpt: rg === null ? null : Math.round(gYeni * rg),
    gemini: rm === null ? null : Math.round(mYeni * rm),
  }));

  const projeSatiri = (ad, payC, payG, payM) => ({
    ad,
    claude: payC === null ? 0 : Math.round(c.toplam * payC),
    gpt: payG === null ? 0 : Math.round(g.toplam * payG),
    gemini: payM === null ? 0 : Math.round(m.toplam * payM),
    toplam: (payC === null ? 0 : Math.round(c.toplam * payC))
      + (payG === null ? 0 : Math.round(g.toplam * payG))
      + (payM === null ? 0 : Math.round(m.toplam * payM)),
  });
  const projeYeniSatiri = (ad, payC, payG, payM) => ({
    ad,
    claude: payC === null ? 0 : Math.round(cYeni * payC),
    gpt: payG === null ? 0 : Math.round(gYeni * payG),
    gemini: payM === null ? 0 : Math.round(mYeni * payM),
    toplam: (payC === null ? 0 : Math.round(cYeni * payC))
      + (payG === null ? 0 : Math.round(gYeni * payG))
      + (payM === null ? 0 : Math.round(mYeni * payM)),
  });

  const projePaylari = hal === 'uzun'
    ? [
        ['kurumsal-musteri-yonetim-paneli-cok-uzun-klasor-adi-ve-arsiv-belgeleri-2026-son-surum', 0.50, 0.45, 0.42],
        ['ornek-mimarlik-uc-boyutlu-tanitim-filmi-ve-web-sunumu-uretim-alani', 0.30, 0.32, 0.35],
        ['Diğer', 0.20, 0.23, 0.23],
      ]
    : [
        ['Orkestra', 0.48, 0.52, 0.56],
        ['QR Menü', 0.24, 0.28, 0.26],
        ['Örnek Mimarlık', 0.14, 0.12, 0.18],
        ['Atlas Peyzaj', 0.09, 0.08, 0],
        ['Diğer', 0.05, 0, 0],
      ];
  const projeler = projePaylari.map(([ad, pc, pg, pm]) => projeSatiri(ad, pc, pg, pm));
  const projelerYeni = projePaylari.map(([ad, pc, pg, pm]) => projeYeniSatiri(ad, pc, pg, pm));

  const modeller = [
    { model: 'claude-opus-5-5', saglayici: 'claude', girdi: Math.round(c.girdi * 0.72), cikti: Math.round(c.cikti * 0.7), onbellekOkuma: Math.round(c.onbellekOkuma * 0.75), onbellekYazma: Math.round(c.onbellekYazma * 0.74), toplam: Math.round(c.toplam * 0.74) },
    { model: 'claude-sonnet-4-6', saglayici: 'claude', girdi: c.girdi - Math.round(c.girdi * 0.72), cikti: c.cikti - Math.round(c.cikti * 0.7), onbellekOkuma: c.onbellekOkuma - Math.round(c.onbellekOkuma * 0.75), onbellekYazma: c.onbellekYazma - Math.round(c.onbellekYazma * 0.74), toplam: c.toplam - Math.round(c.toplam * 0.74) },
    { model: 'gpt-6.2-sol', saglayici: 'gpt', girdi: g.girdi, cikti: g.cikti, onbellekOkuma: g.onbellekOkuma, onbellekYazma: g.onbellekYazma, toplam: g.toplam },
    { model: 'gemini-4-neon-high', saglayici: 'gemini', girdi: m.girdi, cikti: m.cikti, onbellekOkuma: m.onbellekOkuma, onbellekYazma: m.onbellekYazma, toplam: m.toplam },
  ];

  const toplamIsMs = olcek(522 * dakika);
  const kaplananMs = olcek(318 * dakika);
  const ortusenMs = Math.max(0, toplamIsMs - kaplananMs);
  const isler = ornekIsler(aralik === 'bugun' ? 4 : aralik === '30' ? 12 : 8);

  return {
    aralik: aralikObj,
    tarama: taraniyor ? { durum: 'taraniyor', islenen: 120, toplam: 343 } : { durum: 'hazir', islenen: 343, toplam: 343 },
    saglayicilar: { claude: c, gpt: g, gemini: m },
    gunler,
    gunlerYeni,
    projeler,
    projelerYeni,
    modeller,
    kazanc: {
      isSayisi: isler.length,
      toplamIsMs,
      kaplananMs,
      ortusenMs,
      sureyiBilinmeyen: aralik === 'bugun' ? 0 : 1,
      arkaToken: g.toplam + m.toplam,
      isler,
    },
    notlar: [
      taraniyor ? 'Tarama sürerken okunan kadarı gösteriliyor.' : 'Claude alt ajanları dahildir; Codex yerel geçmişi son 7 günü kapsar.',
      'Gemini yalnız bulunan şerit kayıtlarını kapsar; etkileşimli oturumlar eksiktir.',
      'Arka ajan tokenı, oturum kimliği eşleşen GPT ve Gemini şeritlerini kapsar.',
    ],
  };
}

export function demoEylem(durum, cb, yol, govde, method) {
  const { pathname, searchParams } = new URL(yol, 'https://demo.invalid/');
  const proje = searchParams.get('proje');
  if (pathname === '/api/durum') return structuredClone(durum);
  const yontem = (method || (govde === undefined ? 'GET' : 'POST')).toUpperCase();

  // Demo: Kaynaklar (asset kütüphanesi), Bağlam paketleri ve Hazır ayarlar
  if (pathname.startsWith('/api/kaynaklar') || pathname.startsWith('/api/baglam-paketleri') || pathname.startsWith('/api/hazir-ayarlar')) {
    if (!durum._kaynaklar) {
      const logoSvg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#18325a"/><path d="M16 42 26 22l10 14 6-8 6 14Z" fill="#5294ff"/><circle cx="44" cy="20" r="5" fill="#ffb340"/></svg>');
      durum._kaynaklar = {
        revizyon: 2,
        kayitlar: [
          { id: 'k-logo', proje: projeler[0], ad: 'Ana logo (onaylı)', tur: 'logo', yol: projeler[0] + '\\assets\\logo.svg', not: 'Baskı ve menü başlığı', eklendi: simdi(), guncellendi: simdi(), kayitBoyut: 18420, kayitMtimeMs: Date.now() - 86400000, kullanimSayisi: 4, durum: 'guncel', durumMetni: 'Güncel', onizlemeVar: true, demoOnizleme: logoSvg },
          { id: 'k-rehber', proje: projeler[0], ad: 'Marka rehberi ve tipografi', tur: 'belge', yol: projeler[0] + '\\docs\\marka-rehberi.pdf', eklendi: simdi(), guncellendi: simdi(), kayitBoyut: 412800, mevcutBoyut: 428120, mevcutMtimeMs: Date.now() - 1200000, kullanimSayisi: 3, durum: 'degisti', durumMetni: 'Değişti', onizlemeVar: false },
          { id: 'k-video', proje: projeler[4], ad: 'Referans tanıtım videosu', tur: 'video', yol: projeler[4] + '\\referans-tanitim.mp4', eklendi: simdi(), guncellendi: simdi(), kayitBoyut: 9420000, kullanimSayisi: 1, durum: 'guncel', durumMetni: 'Güncel', onizlemeVar: false },
          { id: 'k-url', proje: projeler[1], ad: 'Canlı site referansı', tur: 'baglanti', yol: 'https://ornek.invalid/tasarim', eklendi: simdi(), guncellendi: simdi(), kullanimSayisi: 2, durum: 'baglanti', durumMetni: 'Bağlantı', onizlemeVar: false },
          { id: 'k-yok', proje: projeler[2], ad: 'Eski fiyat listesi (taşındı)', tur: 'belge', yol: projeler[2] + '\\eski-fiyatlar.xlsx', eklendi: simdi(), guncellendi: simdi(), kullanimSayisi: 0, durum: 'yok', durumMetni: 'Dosya yerinde yok', onizlemeVar: false },
        ],
      };
    }
    if (!durum._paketler) {
      durum._paketler = {
        'marka-rehberi': [projeler[0] + '\\assets\\logo.svg', projeler[0] + '\\docs\\marka-rehberi.pdf'],
        'panel-tasarim': [projeler[2] + '\\docs\\TASARIM-CAM.md', projeler[2] + '\\public\\nova-dugme.css'],
      };
    }
    if (!durum._hazirAyarlar) {
      const an = simdi();
      durum._hazirAyarlar = {
        revizyon: 1,
        geriAl: new Map(),
        kayitlar: [
          { id: 'ornek-site-incelemesi', ad: 'Site incelemesi', aciklama: 'Masaüstü ve mobil yerleşim, taşma, metin ve erişilebilirlik kontrolü.', model: 'en-uygun', efor: '', calismaModu: 'otomatik', izinModu: 'plan', yonerge: 'Siteyi masaüstü ve dar ekranda incele; kırık düzen, yatay taşma ve erişilebilirlik sorunlarını raporla.', kaynakIds: ['k-logo'], paketAdlari: [], projeSecimi: 'sor', ornek: true, olusturuldu: an, guncellendi: an },
          { id: 'ornek-hata-avi', ad: 'Hata avı', aciklama: 'Hatayı yeniden üret, kök nedeni bul ve en küçük düzeltmeyle doğrula.', model: 'en-uygun', efor: '', calismaModu: 'kalite', izinModu: 'acceptEdits', yonerge: 'Bildirilen hatayı önce yeniden üret, kök nedeni bul, en küçük düzeltmeyi uygula ve testle doğrula.', kaynakIds: [], paketAdlari: ['panel-tasarim'], projeSecimi: 'sor', ornek: true, olusturuldu: an, guncellendi: an },
          { id: 'ornek-arastirma-ozet', ad: 'Araştırma ve özet', aciklama: 'Belgeler ve kaynaklar üzerinden kısa karar özeti ve risk listesi.', model: 'en-uygun', efor: '', calismaModu: 'ekonomik', izinModu: 'plan', yonerge: 'Konuyu ilgili belgeler üzerinden araştır; kısa karar özeti ve açık riskleri çıkar.', kaynakIds: ['k-rehber', 'k-yok'], paketAdlari: [], projeSecimi: 'sor', ornek: true, olusturuldu: an, guncellendi: an },
          { id: 'ornek-metin-duzeltme', ad: 'Metin düzeltme', aciklama: 'Sade, günlük Türkçe düzenleme ve tutarlılık kontrolü.', model: 'en-uygun', efor: '', calismaModu: 'ekonomik', izinModu: 'acceptEdits', yonerge: 'Metni sade, günlük ve akıcı Türkçeye çevir; yazım ve tutarlılık hatalarını düzelt.', kaynakIds: [], paketAdlari: [], projeSecimi: 'sor', ornek: true, olusturuldu: an, guncellendi: an },
          { id: 'ornek-test-turu', ad: 'Test turu', aciklama: 'Kenar durumları, birim/entegrasyon testleri ve kanıt.', model: 'en-uygun', efor: '', calismaModu: 'otomatik', izinModu: 'acceptEdits', yonerge: 'Değişen akışlar için kenar durumlarını listele, testleri çalıştır ve sonucu raporla.', kaynakIds: [], paketAdlari: [], projeSecimi: 'sor', ornek: true, olusturuldu: an, guncellendi: an },
        ],
      };
    }

    if (pathname === '/api/baglam-paketleri') {
      if (yontem === 'GET') return { paketler: structuredClone(durum._paketler) };
      if (yontem === 'POST') {
        const ad = String(govde?.ad || '').trim();
        const girdiler = Array.isArray(govde?.girdiler) ? govde.girdiler.filter(Boolean) : [];
        if (!ad || !girdiler.length) throw gecersizIstek('Ad ve en az bir girdi gerekli.');
        durum._paketler[ad] = girdiler;
        return { ad, girdiler };
      }
    }
    const paketSil = pathname.match(/^\/api\/baglam-paketleri\/([^/]+)$/);
    if (paketSil && yontem === 'DELETE') {
      const ad = decodeURIComponent(paketSil[1]);
      if (!(ad in durum._paketler)) throw bulunamadi('Paket yok.');
      delete durum._paketler[ad];
      return { ok: true };
    }

    if (pathname === '/api/kaynaklar') {
      if (yontem === 'GET') return { surum: 1, revizyon: durum._kaynaklar.revizyon, kaynaklar: structuredClone(durum._kaynaklar.kayitlar) };
      if (yontem === 'POST') {
        const hamYol = String(govde?.yol || '').trim();
        if (!hamYol) throw gecersizIstek('Dosya yolu veya bağlantı gerekli.');
        if (/\.env|credentials|secret|id_rsa|\.key$|\.pem$/i.test(hamYol)) throw Object.assign(new Error('Gizli dosyalar kaynak olarak eklenemez.'), { status: 403 });
        if (durum._kaynaklar.kayitlar.some((k) => k.yol.toLowerCase() === hamYol.toLowerCase() && (k.proje || '') === (govde?.proje || ''))) {
          throw cakisma('Bu kaynak bu projede zaten kayıtlı.');
        }
        const baglanti = /^https?:\/\//i.test(hamYol);
        const kayit = {
          id: 'k-' + Date.now(),
          proje: govde?.proje || '',
          ad: (govde?.ad || hamYol.split(/[\\/]/).at(-1) || hamYol).slice(0, 120),
          tur: baglanti ? 'baglanti' : (govde?.tur || 'belge'),
          yol: hamYol,
          ...(govde?.not ? { not: govde.not } : {}),
          eklendi: simdi(), guncellendi: simdi(), kullanimSayisi: 0,
          durum: baglanti ? 'baglanti' : 'guncel',
          durumMetni: baglanti ? 'Bağlantı' : 'Güncel',
          onizlemeVar: false,
        };
        durum._kaynaklar.kayitlar.unshift(kayit);
        durum._kaynaklar.revizyon += 1;
        return { ok: true, revizyon: durum._kaynaklar.revizyon, kaynak: structuredClone(kayit) };
      }
    }
    if (pathname === '/api/kaynaklar/geri-al' && yontem === 'POST') {
      const kuyruk = durum._kaynaklar.geriAl;
      const kayit = kuyruk?.get(govde?.geriAlId);
      if (!kayit) throw bulunamadi('Geri alma kaydı bulunamadı.');
      const { kaynak, sira } = kayit;
      if (durum._kaynaklar.kayitlar.some((k) => k.yol.toLowerCase() === kaynak.yol.toLowerCase() && k.proje === kaynak.proje)) {
        throw cakisma('Bu kaynak bu projede zaten kayıtlı.');
      }
      durum._kaynaklar.kayitlar.splice(sira, 0, kaynak);
      kuyruk.delete(govde.geriAlId);
      durum._kaynaklar.revizyon += 1;
      return { ok: true, revizyon: durum._kaynaklar.revizyon, kaynak: structuredClone(kaynak) };
    }
    const kaynakIdEsles = pathname.match(/^\/api\/kaynaklar\/([^/]+)$/);
    if (kaynakIdEsles) {
      const id = decodeURIComponent(kaynakIdEsles[1]);
      const idx = durum._kaynaklar.kayitlar.findIndex((k) => k.id === id);
      if (idx < 0) throw bulunamadi('Kaynak bulunamadı.');
      const k = durum._kaynaklar.kayitlar[idx];
      if (yontem === 'PUT') {
        if (govde?.surumuGuncelle) { k.durum = 'guncel'; k.durumMetni = 'Güncel'; }
        if (govde?.kullanimArtir) k.kullanimSayisi = (k.kullanimSayisi || 0) + 1;
        if (govde?.ad) k.ad = govde.ad;
        durum._kaynaklar.revizyon += 1;
        return { ok: true, revizyon: durum._kaynaklar.revizyon, kaynak: structuredClone(k) };
      }
      if (yontem === 'DELETE') {
        durum._kaynaklar.kayitlar.splice(idx, 1);
        durum._kaynaklar.revizyon += 1;
        durum._kaynaklar.geriAl ??= new Map();
        const geriAlId = crypto.randomUUID();
        durum._kaynaklar.geriAl.set(geriAlId, { kaynak: k, sira: idx });
        return { ok: true, revizyon: durum._kaynaklar.revizyon, geriAlId, not: 'Kütüphaneden çıkarıldı. Diskteki dosya silinmedi.' };
      }
    }

    if (pathname === '/api/hazir-ayarlar') {
      if (yontem === 'GET') return { surum: 1, revizyon: durum._hazirAyarlar.revizyon, ayarlar: structuredClone(durum._hazirAyarlar.kayitlar) };
      if (yontem === 'POST') {
        const ad = String(govde?.ad || '').trim();
        if (!ad) throw gecersizIstek('Hazır ayar adı gerekli.');
        if (durum._hazirAyarlar.kayitlar.some((a) => a.ad.toLocaleLowerCase('tr-TR') === ad.toLocaleLowerCase('tr-TR'))) {
          throw cakisma('Bu adda bir hazır ayar zaten var.');
        }
        const ayar = {
          id: 'ha-' + Date.now(), ad,
          model: govde?.model || 'en-uygun', efor: govde?.efor || '',
          calismaModu: govde?.calismaModu || 'otomatik', izinModu: govde?.izinModu === 'acceptEdits' ? 'acceptEdits' : 'plan',
          yonerge: String(govde?.yonerge || '').trim(),
          kaynakIds: Array.isArray(govde?.kaynakIds) ? govde.kaynakIds : [],
          paketAdlari: Array.isArray(govde?.paketAdlari) ? govde.paketAdlari : [],
          projeSecimi: govde?.projeSecimi === 'sabit' ? 'sabit' : 'sor',
          ...(govde?.proje ? { proje: govde.proje } : {}),
          olusturuldu: simdi(), guncellendi: simdi(),
        };
        durum._hazirAyarlar.kayitlar.unshift(ayar);
        durum._hazirAyarlar.revizyon += 1;
        return { ok: true, revizyon: durum._hazirAyarlar.revizyon, ayar: structuredClone(ayar) };
      }
    }
    if (pathname === '/api/hazir-ayarlar/geri-al' && yontem === 'POST') {
      const kayit = durum._hazirAyarlar.geriAl.get(govde?.geriAlId);
      if (!kayit) throw bulunamadi('Geri alınacak kayıt bulunamadı.');
      durum._hazirAyarlar.geriAl.delete(govde.geriAlId);
      durum._hazirAyarlar.kayitlar.splice(Math.min(kayit.sira, durum._hazirAyarlar.kayitlar.length), 0, kayit.ayar);
      durum._hazirAyarlar.revizyon += 1;
      return { ok: true, revizyon: durum._hazirAyarlar.revizyon, ayar: structuredClone(kayit.ayar) };
    }
    const haOnizle = pathname.match(/^\/api\/hazir-ayarlar\/([^/]+)\/onizle$/);
    if (haOnizle && yontem === 'POST') {
      const ayar = durum._hazirAyarlar.kayitlar.find((a) => a.id === decodeURIComponent(haOnizle[1]));
      if (!ayar) throw bulunamadi('Hazır ayar bulunamadı.');
      const uyarilar = [];
      const kaynakSonuc = (ayar.kaynakIds || []).map((id) => {
        const k = durum._kaynaklar.kayitlar.find((x) => x.id === id);
        if (!k) { uyarilar.push(`Kayıp kaynak: ${id}`); return { id, ad: id, durum: 'kayip', mesaj: 'Kütüphaneden çıkarılmış.' }; }
        if (k.durum === 'yok') { uyarilar.push(`Kayıp dosya: ${k.ad}`); return { id: k.id, ad: k.ad, yol: k.yol, durum: 'yok', mesaj: 'Dosya yerinde yok.' }; }
        if (k.durum === 'degisti') { uyarilar.push(`Değişen kaynak: ${k.ad}`); return { id: k.id, ad: k.ad, yol: k.yol, durum: 'degisti', mesaj: 'Dosya değişti.' }; }
        return { id: k.id, ad: k.ad, yol: k.yol, durum: 'hazir', mesaj: 'Güncel' };
      });
      const paketSonuc = (ayar.paketAdlari || []).map((ad) => {
        const g = durum._paketler[ad];
        if (!g) { uyarilar.push(`Kayıp paket: ${ad}`); return { ad, girdiSayisi: 0, kayipSayisi: 0, durum: 'yok', mesaj: 'Bağlam paketi bulunamadı.' }; }
        return { ad, girdiSayisi: g.length, kayipSayisi: 0, durum: 'hazir', mesaj: `${g.length} öğe hazır.`, girdiler: [...g] };
      });
      const modelKayit = yetenekler.modeller.find((m) => m.id === ayar.model);
      const limitAnahtar = { claude: 'claude', gpt: 'codex', gemini: 'neon' }[modelKayit?.ajan];
      const limit = limitAnahtar ? durum.limitler?.[limitAnahtar] : undefined;
      const limitDolu = limit && (limit.mod === 'DUR' || (limit.bes?.kullanilan ?? 0) >= 100 || (limit.hafta?.kullanilan ?? 0) >= 100);
      const model = !ayar.model || ayar.model === 'en-uygun'
        ? { istenen: 'en-uygun', ad: 'En uygun (otomatik)', durum: 'en-uygun', mesaj: 'Belirli şirkete bağlı değil; gönderirken uygun model seçilir.' }
        : !modelKayit
          ? (uyarilar.push(`"${ayar.model}" bugün kullanılabilir modeller arasında yok.`), { istenen: ayar.model, ad: ayar.model, durum: 'yok', mesaj: `"${ayar.model}" bugün kullanılabilir modeller arasında yok.` })
          : limitDolu
            ? (uyarilar.push(`${modelKayit.ad} limiti dolu.`), { istenen: ayar.model, ad: modelKayit.ad, ajan: modelKayit.ajan, durum: 'limit-dolu', mesaj: `${modelKayit.ad} limiti şu an dolu.`, ...(limit.bes?.sifir ? { yenilenme: limit.bes.sifir } : {}) })
            : { istenen: ayar.model, ad: modelKayit.ad, ajan: modelKayit.ajan, durum: 'uygun', mesaj: `${modelKayit.ad} kullanıma hazır.` };
      const projeBilgi = ayar.projeSecimi === 'sabit' && ayar.proje
        ? { secimi: 'sabit', yol: ayar.proje, durum: 'hazir', mesaj: `Sabit proje: ${ayar.proje.split(/[\\/]/).at(-1)}` }
        : { secimi: 'sor', durum: 'sor', mesaj: 'Her seferinde komut kutusundaki seçili proje kullanılır.' };
      return { ayar: structuredClone(ayar), model, kaynaklar: kaynakSonuc, paketler: paketSonuc, proje: projeBilgi, uyarilar, hazirBaglamYollari: kaynakSonuc.filter((k) => k.yol && k.durum !== 'yok').map((k) => k.yol) };
    }
    const haCogalt = pathname.match(/^\/api\/hazir-ayarlar\/([^/]+)\/cogalt$/);
    if (haCogalt && yontem === 'POST') {
      const a = durum._hazirAyarlar.kayitlar.find((x) => x.id === decodeURIComponent(haCogalt[1]));
      if (!a) throw bulunamadi('Hazır ayar bulunamadı.');
      const adlar = new Set(durum._hazirAyarlar.kayitlar.map((x) => x.ad.toLocaleLowerCase('tr-TR')));
      let kopyaAd = a.ad + ' (kopya)';
      for (let n = 2; adlar.has(kopyaAd.toLocaleLowerCase('tr-TR')); n++) kopyaAd = `${a.ad} (kopya ${n})`;
      const kopya = { ...structuredClone(a), id: 'ha-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), ad: kopyaAd, ornek: false, olusturuldu: simdi(), guncellendi: simdi() };
      durum._hazirAyarlar.kayitlar.unshift(kopya);
      durum._hazirAyarlar.revizyon += 1;
      return { ok: true, revizyon: durum._hazirAyarlar.revizyon, ayar: structuredClone(kopya) };
    }
    const haIdEsles = pathname.match(/^\/api\/hazir-ayarlar\/([^/]+)$/);
    if (haIdEsles) {
      const id = decodeURIComponent(haIdEsles[1]);
      const idx = durum._hazirAyarlar.kayitlar.findIndex((x) => x.id === id);
      if (idx < 0) throw bulunamadi('Hazır ayar bulunamadı.');
      if (yontem === 'PUT') {
        Object.assign(durum._hazirAyarlar.kayitlar[idx], govde, { guncellendi: simdi() });
        durum._hazirAyarlar.revizyon += 1;
        return { ok: true, revizyon: durum._hazirAyarlar.revizyon, ayar: structuredClone(durum._hazirAyarlar.kayitlar[idx]) };
      }
      if (yontem === 'DELETE') {
        const [silinen] = durum._hazirAyarlar.kayitlar.splice(idx, 1);
        durum._hazirAyarlar.revizyon += 1;
        const geriAlId = 'ga-' + Date.now();
        durum._hazirAyarlar.geriAl.set(geriAlId, { ayar: silinen, sira: idx });
        return { ok: true, revizyon: durum._hazirAyarlar.revizyon, geriAlId, silinen: structuredClone(silinen) };
      }
    }
  }
  if (pathname === '/api/tuketim') {
    const aralik = searchParams.get('aralik') || '7';
    const hal = searchParams.get('hal')
      || (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('tuketimHal') || '' : '');
    return ornekTuketim(aralik, hal);
  }
  if (pathname === '/api/limitler/yenile') {
    const okundu = simdi();
    for (const limit of Object.values(durum.limitler ?? {})) {
      if (limit) limit.okundu = okundu;
    }
    yayinla(durum, cb);
    return { ok: true, okundu };
  }
  if (pathname === '/api/alice/hafiza' || pathname === '/api/alice/hatirlatma' || pathname === '/api/alice/kasa/ara') {
    durum.hafiza ??= {
      notlar: [{ id: 'n1', not: 'Toplantıları sabah 10\'dan önce koyma', tarih: simdi() }],
      hatirlatmalar: [{ id: 'h1', metin: 'Menü fotoğraflarını müşteriye gönder', zaman: new Date(Date.now() + 86400000).toISOString(), olusturma: simdi() }],
      olaylar: ['10:12 · Stüdyo Sitesi · Menü verisi bağlamı tamamlandı', '09:40 · Panel · Sabah özeti okundu'],
    };
    const h = durum.hafiza;
    if (pathname === '/api/alice/kasa/ara') return { sonuclar: h.olaylar.filter((o) => o.toLocaleLowerCase('tr').includes(String(govde?.sorgu ?? '').toLocaleLowerCase('tr'))).map((parca) => ({ dosya: 'Gunluk/demo.md', parca })) };
    const anahtar = pathname === '/api/alice/hafiza' ? 'notlar' : 'hatirlatmalar';
    if (govde?.islem === 'ekle') h.notlar.push({ id: 'n' + Date.now(), not: String(govde.not), tarih: simdi() });
    if (govde?.islem === 'sil') h[anahtar] = h[anahtar].filter((o) => o.id !== govde.id);
    return { ok: true, notlar: h.notlar, hatirlatmalar: h.hatirlatmalar, olaylar: h.olaylar, kasa: true };
  }
  if (pathname === '/api/alice/ek' || pathname === '/api/alice/ek/baglanti') {
    // Demo eki: dosya sunucuya gitmez; kısa bir okuma süresinden sonra örnek içerik döner.
    const ad = pathname === '/api/alice/ek' ? String(searchParams.get('ad') || 'dosya') : String(govde?.url || '').replace(/^https?:\/\/(www\.)?/, '').slice(0, 60);
    const tip = String(searchParams.get('tip') || '');
    const tur = pathname !== '/api/alice/ek' ? 'baglanti' : tip.startsWith('image/') ? 'gorsel' : tip.startsWith('video/') ? 'video' : tip.startsWith('audio/') ? 'ses' : /pdf|word|presentation|sheet/.test(tip) ? 'belge' : 'metin';
    const gun = new Date().toISOString().slice(0, 10);
    const icerik = { gorsel: 'Demo: görselde bir logo ve "Nova" yazısı var.', video: 'Demo: 00:00 açılış, 00:04 ürün yakın plan. Konuşma: "Yeni menümüz hazır."',
      ses: 'Demo: "Yarın saat onda toplantı var."', belge: 'Demo: teklif belgesi, üç madde.', metin: 'Demo: metin dosyasının içeriği.', baglanti: 'Demo: sayfa bir fiyat listesi anlatıyor.' }[tur];
    return new Promise((coz) => setTimeout(() => coz({ tur, ad, okundu: true, icerik, kasaDosyasi: `Ekler/${gun}/demo-${tur}.md`,
      ...(tur === 'metin' || tur === 'baglanti' ? {} : { yol: `C:\\Work\\nova\\data\\alice-kasa\\Ekler\\${gun}\\${ad}` }) }), tur === 'video' ? 1800 : 700));
  }
  if (pathname === '/api/baskan') {
    durum.baskan ??= { mod: 'otomatik', ucretliApi: false, ucretliModeller: [] };
    if (govde) Object.assign(durum.baskan, govde.mod ? { mod: govde.mod } : {}, typeof govde.ucretliApi === 'boolean' ? { ucretliApi: govde.ucretliApi } : {});
    return { ayar: { ...durum.baskan }, modlar: [], havuz: [] };
  }
  if (pathname === '/api/dikte') {
    return new Promise((sonuc) => setTimeout(() => sonuc({ metin: 'Demo dikte metni.' }), 1000));
  }
  if (pathname === '/api/anlat') {
    const metin = govde.metin.trim();
    const ornek = /^cloud tarafına söyle orkestrayı aç[.!?]?$/iu.test(metin);
    const talimat = ornek ? 'Anladığım: Orkestrayı açması için Claude’a söyle.'
      : 'Anladığım: ' + metin.replace(/\bcloud\b/gi, 'Claude').replace(/\bkodeks\b/gi, 'Codex');
    return { talimat, ozet: ornek ? 'Orkestrayı aç' : metin.slice(0, 60), belirsiz: ornek ? ['Claude'] : [] };
  }
  if (pathname === '/api/alice/onay-iste') {
    const { islem, ozet, talimat, hedef, isId: govdeIsId, proje: govdeProje, model } = govde ?? {};
    if (!onayMetniGecerli(islem, 80) || !onayMetniGecerli(ozet, 400) || !onayMetniGecerli(talimat, 4000)
      || (hedef !== undefined && (!hedef || typeof hedef !== 'object' || Array.isArray(hedef)))
      || [govdeIsId, hedef?.isId].some((id) => id !== undefined && !onayMetniGecerli(id, 200))
      || [govdeProje, hedef?.proje].some((yol) => yol !== undefined && !onayMetniGecerli(yol, 500))) {
      throw gecersizIstek('geçersiz onay isteği gövdesi');
    }
    const isId = (govdeIsId ?? hedef?.isId)?.trim();
    const hamProje = (govdeProje ?? hedef?.proje)?.trim();
    if (!isId && !hamProje) throw gecersizIstek('hedef gerekli');
    if (isId && !durum.isler.some((is) => is.id === isId && is.tur === 'baskan')) throw bulunamadi('hedef iş bulunamadı');
    let proje;
    if (hamProje) {
      const adaylar = onayProjeleri(durum, hamProje);
      if (adaylar.length > 1) throw Object.assign(cakisma('proje belirsiz'), { adaylar });
      [proje] = adaylar;
      if (!proje) throw bulunamadi('hedef proje bulunamadı');
    }
    if (model) demoModeli(model);
    const onayId = olayId();
    durum.aliceOnaylari.push({ onayId, islem: islem.trim(), ozet: ozet.trim(), talimat: talimat.trim(),
      hedef: { isId, proje }, ...(model ? { model } : {}), durum: 'bekliyor', t: simdi() });
    yayinla(durum, cb);
    return { onayId };
  }
  if (pathname === '/api/alice/onay') {
    const { onayId, karar, kaynak } = govde ?? {};
    if (!onayMetniGecerli(onayId, 200) || !['evet', 'hayir'].includes(karar) || typeof kaynak !== 'string') {
      throw gecersizIstek('geçersiz onay gövdesi');
    }
    if (kaynak !== 'kart') throw gecersizIstek('onay yalnız ekrandaki karttan verilebilir');
    const onay = durum.aliceOnaylari.find((onay) => onay.onayId === onayId.trim());
    if (!onay) throw bulunamadi('onay isteği bulunamadı');
    if (onay.durum !== 'bekliyor') throw cakisma('bu onay isteği zaten işlendi');
    const { hedef, talimat, model } = onay;
    const mesaj = { metin: talimat, ...(model ? { model } : {}) };
    if (karar === 'hayir') {
      onay.durum = 'reddedildi';
      yayinla(durum, cb);
      return { ok: true };
    }
    let isId = hedef.isId;
    onay.durum = 'iletiliyor';
    try {
      yayinla(durum, cb);
      if (isId) {
        if (!durum.isler.some((is) => is.id === isId && is.tur === 'baskan')) throw bulunamadi('hedef iş bulunamadı');
        demoEylem(durum, cb, '/api/is/' + encodeURIComponent(isId) + '/mesaj', mesaj);
      } else {
        if (!durum.projeler.includes(hedef.proje)) throw gecersizIstek('proje klasörü bulunamadı');
        ({ id: isId } = demoEylem(durum, cb, '/api/komut', { ...mesaj, proje: hedef.proje }));
      }
    } catch (sorun) {
      onay.durum = 'bekliyor';
      yayinla(durum, cb);
      throw sorun;
    }
    onay.durum = 'onaylandi';
    yayinla(durum, cb);
    return { ok: true, isId };
  }
  if (pathname === '/api/yetenekler') return {
    ...yetenekler,
    skiller: [...yetenekler.skiller, ...(proje ? [{ ad: 'proje-kontrol', aciklama: 'Bu projenin teslim adımlarını kontrol et.', kaynak: 'proje' }] : [])],
  };
  if (pathname === '/api/dosyalar') {
    if (!durum.projeler.includes(proje)) throw bulunamadi();
    const q = (searchParams.get('q') || '').toLocaleLowerCase('tr-TR');
    const dosyalar = (ornekDosyalar[proje.split('\\').at(-1)] || []).filter((dosya) => {
      let konum = -1;
      return [...q].every((harf) => (konum = dosya.toLocaleLowerCase('tr-TR').indexOf(harf, konum + 1)) !== -1);
    });
    return { dosyalar: dosyalar.slice(0, 40) };
  }
  if (pathname === '/api/oturumlar') {
    if (!durum.projeler.includes(proje)) throw bulunamadi();
    return { oturumlar: oturumListesi(durum, proje) };
  }
  if (pathname === '/api/oturum/' + encodeURIComponent(proje && desktopKimligi(proje)) + '/akis' && durum.projeler.includes(proje)) {
    return { etkinlik: desktopGecmisi(proje) };
  }
  if (pathname === '/api/proje') {
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,59}$/u.test(govde.ad)) throw new Error('Geçerli bir klasör adı yazın.');
    const yol = kok + govde.ad;
    if (durum.projeler.includes(yol)) throw new Error('Bu proje zaten var.');
    durum.projeler.push(yol);
    durum.projeKartlari.push({ yol, ad: govde.ad, grup: 'diger' });
    yayinla(durum, cb);
    return { yol };
  }
  if (pathname === '/api/komut') {
    const id = 'baskan-' + (durum.isler.length + 1) + '-' + Date.now();
    const { proje, metin, model = modeller.claude, mod = varsayilanMod, devam } = govde;
    const secim = demoModeli(model);
    if (devam && devam !== desktopKimligi(proje)) throw bulunamadi();
    const etkinlik = devam ? desktopGecmisi(proje) : [];
    const is = {
      id, ajan: secim.ajan, tur: 'baskan', rol: 'yonetim', durum: 'calisiyor', mesajAlir: true,
      proje, model: secim.id, mod, sessionId: devam || 'oturum-' + id, basladi: simdi(), etkinlik,
      gorev: etkinlik[0]?.metin || metin.split(/\r?\n/)[0].slice(0, 120) || 'Görsel incelemesi',
    };
    durum.isler.unshift(is);
    turBaslat(durum, is, cb, { ...govde, model: undefined });
    return { id };
  }
  const seritDurdur = pathname.match(/^\/api\/serit\/([^/]+)\/durdur$/);
  if (seritDurdur) {
    const serit = durum.isler.find((kayit) => kayit.id === decodeURIComponent(seritDurdur[1]) && kayit.tur === 'serit');
    if (!serit) throw bulunamadi('Şerit bulunamadı.');
    if (serit.durum !== 'calisiyor') throw cakisma('Şerit zaten çalışmıyor.');
    serit.durum = 'durduruldu';
    serit.bitti = simdi();
    serit.ozet = 'Şerit durduruldu.';
    yayinla(durum, cb);
    return { ok: true };
  }
  const eslesme = pathname.match(/^\/api\/is\/([^/]+)\/([^/]+)$/);
  const is = eslesme && durum.isler.find((is) => is.id === decodeURIComponent(eslesme[1]));
  if (!is) throw bulunamadi();
  switch (eslesme[2]) {
    case 'akis':
      if (is.tur === 'serit') return { etkinlik: (is.sonSatirlar || []).map((metin, i) => ({
        id: 'log-' + is.id + '-' + i, t: simdi(), tur: 'metin', metin,
      })) };
      return { etkinlik: structuredClone([...(is.etkinlik || []), ...calisma(is).kuyruk.map(demoBekleyenOlay)]) };
    case 'rapor':
      if (!is.raporVar) throw new Error('hata');
      return { metin: ornekRapor(is) };
    case 'mesaj': {
      if (govde.model) demoModeli(govde.model);
      const kayit = calisma(is);
      const id = govde.mesajId ?? olayId();
      if (is.etkinlik?.some((o) => o.id === id) || kayit.kuyruk.some((o) => o.iletim?.olayId === id)) return { ok: true };
      const iletim = { isId: is.id, olayId: id, t: simdi(), hedefler: [{ id: is.id, ajan: is.ajan, durum: 'kuyrukta' }] };
      const ileti = { ...govde, iletim };
      if (is.durum === 'calisiyor' || is.soru || is.sira || is.etkinlik?.some((o) => o.plan?.durum === 'bekliyor' || o.izin?.durum === 'bekliyor')) {
        kayit.kuyruk.push(ileti);
        is.sira = kayit.kuyruk.length;
        cb({ tip: 'akis', isId: is.id, etkinlik: demoBekleyenOlay(ileti) });
      } else turBaslat(durum, is, cb, ileti);
      break;
    }
    case 'ayar':
      Object.assign(is, govde);
      break;
    case 'plan': {
      const bekleyen = is.etkinlik?.findLast((o) => o.plan?.durum === 'bekliyor');
      if (govde === undefined) {
        const id = searchParams.get('olayId');
        const olay = id !== null ? is.etkinlik?.find((o) => o.id === id && o.plan)
          : bekleyen || is.etkinlik?.findLast((o) => o.plan);
        if (!olay) throw bulunamadi();
        const sorgu = searchParams.get('bolum');
        if (!sorgu) return { baslik: 'Plan', metin: olay.plan.metin };
        const bolum = olay.plan.bolumler.find(({ no, baslik }) => String(no) === sorgu || baslik === sorgu);
        if (!bolum) throw bulunamadi();
        return { baslik: bolum.baslik, metin: bolum.baslik };
      }
      if (!bekleyen || govde.olayId !== bekleyen.id || govde.ozet !== bekleyen.plan.ozet) throw cakisma('Plan değişti, yeniden bak');
      const olay = bekleyen;
      ekle(is, cb, 'plan', olay.metin, { ...olay, plan: { ...olay.plan, durum: govde.onay ? 'onaylandi' : 'duzeltildi' } });
      is.durum = 'calisiyor';
      sonraki(is, () => {
        if (govde.onay) editYap(durum, is, cb, '');
        else planSun(durum, is, cb, govde.not || 'Planı yeniden düzenledim.');
      }, 450);
      break;
    }
    case 'son-yanit': {
      const etkinlik = is.etkinlik ?? [];
      const sonuc = etkinlik.findLastIndex(({ tur, metin }) => tur === 'sonuc' && /^tur bitti, \d+ sn$/u.test(metin));
      if (sonuc < 0) throw bulunamadi();
      const operator = etkinlik.slice(0, sonuc).findLastIndex(({ tur }) => tur === 'operator');
      return { metin: etkinlik.slice(operator + 1, sonuc).filter(({ tur }) => tur === 'metin').map(({ metin }) => metin).join('\n\n'), olayId: etkinlik[sonuc].id };
    }
    case 'izin': {
      const olay = is.etkinlik.find((o) => o.id === govde.olayId && o.izin?.durum === 'bekliyor');
      if (!olay) throw bulunamadi('Bekleyen izin yok.');
      const izin = govde.karar === 'izin';
      ekle(is, cb, 'izin', olay.metin, { ...olay, izin: { durum: izin ? 'verildi' : 'reddedildi' } });
      if (izin) {
        is.durum = 'calisiyor';
        bashCalistir(durum, is, cb);
      } else islemiBitir(durum, is, cb);
      break;
    }
    case 'geri-al': {
      if (!is.geriAlinabilir || is.durum === 'calisiyor') throw cakisma('Geri alınacak tur yok.');
      const ozet = { dosyalar: ['src/components/menu/UrunKarti.tsx'], ekleme: 12, silme: 4, nokta: 'demo-tur' };
      if (govde.dene) return ozet;
      is.geriAlinabilir = false;
      ekle(is, cb, 'metin', 'Son turun dosya değişiklikleri geri alındı: src/components/menu/UrunKarti.tsx.');
      return ozet;
    }
    case 'durdur': {
      const kayit = calisma(is);
      clearTimeout(kayit.zaman);
      if (kayit.akan) {
        ekle(is, cb, 'metin', kayit.akan.metin, { id: kayit.akan.id, t: kayit.akan.t });
        delete kayit.akan;
      }
      delete is.soru;
      for (const olay of is.etkinlik || []) {
        if (olay.plan?.durum === 'bekliyor') ekle(is, cb, 'plan', olay.metin, { ...olay, plan: { ...olay.plan, durum: 'duzeltildi' } });
        if (olay.izin?.durum === 'bekliyor') ekle(is, cb, 'izin', olay.metin, { ...olay, izin: { durum: 'reddedildi' } });
        if (olay.tur === 'arac' && olay.arac?.durum === 'calisiyor') {
          ekle(is, cb, 'arac', olay.metin, { ...olay, arac: { ...olay.arac, durum: 'hata', cikti: 'Tur durduruldu.' } });
        }
      }
      ekle(is, cb, 'sonuc', 'Tur durduruldu. Oturum mesaj bekliyor.');
      islemiBitir(durum, is, cb);
      break;
    }
    case 'kapat':
      clearTimeout(calisma(is).zaman);
      calisma(is).kuyruk.length = 0;
      is.sira = 0;
      is.durum = 'kapali';
      is.bitti = simdi();
      delete is.soru;
      ekle(is, cb, 'sonuc', 'Oturum kapatıldı.');
      break;
    case 'cevap':
      is.durum = 'calisiyor';
      delete is.soru;
      ekle(is, cb, 'operator', Object.values(govde.cevaplar).join(' · '));
      bashCalistir(durum, is, cb);
      break;
    default:
      throw bulunamadi();
  }
  yayinla(durum, cb);
  return { ok: true };
}

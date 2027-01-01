// Panelin sunucu ile arayüz arasındaki sözleşmesi. Sunucu her değişiklikte tam bir `Durum` yollar.
// Bu dosyayı yalnız başkan değiştirir; şeritler okur.

export type Ajan = 'claude' | 'gpt' | 'gemini';

// Eski defter, kota ve iş kayıtlarının sağlayıcı anahtarı.
export const ESKI_GEMINI_AJANI = 'ne' + 'on';
export type ModelAjani = 'claude' | 'gpt' | 'gemini';

/** baskan: panelden açılan Claude oturumu · oturum: operatörün masaüstündeki Claude Code oturumu · serit: GPT/Gemini şeridi */
export type IsTuru = 'baskan' | 'oturum' | 'serit';

export type Rol = 'yonetim' | 'kod' | 'arastirma' | 'inceleme' | 'resim' | 'video';

/**
 * calisiyor: şu an çalışıyor · bekliyor: başkan oturumu tur bitirdi, mesaj bekliyor ya da soru sordu
 * bosta: masaüstü oturumu 2 dk'dan uzun süredir sessiz (yalnız Teslimler'de görünür)
 * tamam / kota (limit doldu) / hata / ihlal (OWNS dışına yazdı) / yarida (süreç öldü, bitiş kaydı yok) / kapali (oturum kapatıldı)
 * durduruldu: operatör durdurdu; nötr sonuçtur, uyarı üretmez ve başarısız sayılmaz
 */
export type IsDurumu = 'calisiyor' | 'bekliyor' | 'bosta' | 'tamam' | 'kota' | 'hata' | 'ihlal' | 'yarida' | 'durduruldu' | 'kapali';

export type EtkinlikTuru =
  | 'metin'
  | 'arac'
  | 'sonuc'
  | 'hata'
  | 'operator'
  | 'dusunce'
  | 'plan'
  | 'todo'
  | 'izin';

export interface EtkinlikArac {
  ad: string;
  ozet: string;
  girdi?: string;
  cikti?: string;
  durum: 'calisiyor' | 'tamam' | 'hata';
}

export interface EtkinlikTodoOge {
  metin: string;
  durum: 'bekliyor' | 'suruyor' | 'bitti';
}

export interface PlanBolum {
  no: number;
  baslik: string;
}

export interface EtkinlikPlan {
  metin: string;
  /** Sunucu içi kesilmemiş tam plan metni (uzun planlarda bölüm okuma ve özet için; dış yanıtlarda çıkarılır) */
  tamMetin?: string;
  durum: 'bekliyor' | 'onaylandi' | 'duzeltildi';
  /** kesilmemiş tam plan metninin SHA-256 hex ilk 12 hanesi */
  ozet: string;
  /** `#`/`##` başlıklarından ya da numaralı satırlardan çıkarılan bölümler */
  bolumler: PlanBolum[];
}

export interface EtkinlikIzin {
  durum: 'bekliyor' | 'verildi' | 'reddedildi';
}

export type IletimDurumu = 'gonderildi' | 'kuyrukta' | 'yeniTurdaYerAldi' | 'oncekiTalimatlaCalisiyor' | 'oncedenBitti' | 'bilinmiyor';

export interface IletimHedefi {
  id: string;
  ajan: Is['ajan'];
  durum: IletimDurumu;
}

export interface IletimKaydi {
  isId: string;
  olayId: string;
  t: string;
  hedefler: IletimHedefi[];
}

export interface DevirBolumu {
  ad: string;
  durum: 'aktarildi' | 'kisaltildi' | 'yok';
  kaynaklar: string[];
  eksikKaynaklar?: string[];
  aktarilan: number;
  toplam: number;
}

export interface Etkinlik {
  /** her olayın kalıcı kimliği (güncelleme için) */
  id: string;
  t: string;
  tur: EtkinlikTuru;
  /** metin: tam cevap; diğerleri: tek satıra indirilmiş özet */
  metin: string;
  arac?: EtkinlikArac;
  /** Edit/Write/MultiEdit için birleşik fark, ≤ 20000 kr */
  fark?: string;
  /** operatör mesajındaki görsel sayısı */
  gorsel?: number;
  /** Operatörün yazdığı metin; `metin` ajana eklenen iç talimatı da taşıyorsa ekranda bu gösterilir. */
  gorunen?: string;
  /** Açık soruya yazılan cevap; turun asıl talimatı sayılmaz. */
  soruYaniti?: true;
  todo?: EtkinlikTodoOge[];
  plan?: EtkinlikPlan;
  izin?: EtkinlikIzin;
  /** Cevabı yazan model ve efor; sohbette her cevabın üstünde görünür. Bilinmiyorsa boş kalır, tahmin edilmez. */
  model?: string;
  efor?: string;
  /** Model kimliği bilinmeyen yedek işlerde yalnız sağlayıcı bellidir. */
  ajan?: ModelAjani;
  /** Cevabı ana model değil, onun çağırdığı yardımcı ajan yazdı. */
  yardimci?: boolean;
  iletim?: IletimKaydi;
  /** Kuyrukta gösterilen operatör satırı henüz yürütülen turun parçası değil. */
  operatorIslenmedi?: true;
  devir?: DevirBolumu[];
  turSonucu?: 'tamam' | 'hata';
}

export type GorselTipi = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export interface GorselEk {
  tip: GorselTipi;
  veri: string;
}

export type ClaudeMod = 'bypassPermissions' | 'acceptEdits' | 'plan';
export type ClaudeEfor = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface YetenekSecenek {
  ajan?: ModelAjani;
  id: string;
  ad: string;
}

export interface ModelGrubu {
  ajan: ModelAjani;
  ad: 'Claude' | 'GPT' | 'Gemini';
  varsayilan: string;
  modeller: { id: string; ad: string }[];
}

export interface ModelKatalogu {
  varsayilan: string;
  gruplar: ModelGrubu[];
  guncellendi: string;
}

export type YetenekTuru = 'uzman' | 'skill';
export type YetenekYetkisi = 'oku' | 'yaz';

export interface SkillBilgi {
  ad: string;
  aciklama: string;
  kaynak: 'nova' | 'kullanici' | 'proje' | 'komut';
  tur?: YetenekTuru;
  yetki?: YetenekYetkisi;
}

export interface YeteneklerYanit {
  modeller: YetenekSecenek[];
  eforlar: YetenekSecenek[];
  modlar: YetenekSecenek[];
  skiller: SkillBilgi[];
}

export interface OturumOzet {
  sessionId: string;
  baslik: string;
  son: string;
  mesaj: number;
  durum: IsDurumu;
  kaynak: 'panel' | 'alice' | 'uygulama';
  model: string;
}

export interface IsBaglamKirilim {
  girdi?: number;
  onbellekOkuma?: number;
  onbellekYazma?: number;
  cikti?: number;
  sistem?: number;
  araclar?: number;
  sohbet?: number;
}

export interface IsBaglam {
  kullanilan: number;
  pencere?: number;
  /** Ölçülen bağlam alt alanları; yalnız gerçek ölçüm varsa doldurulur. */
  alanlar?: IsBaglamKirilim;
  /** Özetleme / sıkıştırma eşiği (token veya 0..1 oran); bilinmiyorsa boş kalır. */
  ozetlemeEsigi?: number;
}

export interface SoruSecenek { label: string; description?: string }
export interface Soru { question: string; header?: string; multiSelect?: boolean; options: SoruSecenek[] }
export interface BekleyenSoru { id: string; sorular: Soru[]; t: string }

/** Şeritte durumun ilk gözlendiği an. 0 bilinmiyor/bitti, 1 çalışma, 2 doğrulanmış bekleme. */
export type Gecis = readonly [zamanMs: number, kod: 0 | 1 | 2];

export interface Is {
  id: string;
  ajan: Ajan | ModelAjani;
  tur: IsTuru;
  kaynak?: 'panel' | 'alice' | 'uygulama' | 'serit';
  /** ör. "gpt-6.2-sol", "gemini-4-pro-high", "claude-opus-5-5" */
  model: string;
  efor?: string;
  mod?: string;
  sessionId?: string;
  /** şeridin bağlı olduğu ana oturum kimliği (başkan iş id veya oturum sessionId) */
  ana?: string;
  anaKaynak?: 'kayit' | 'tahmin';
  /** Son 15 dakikaya değen durum değişimleri, eskiden yeniye. */
  gecisler?: Gecis[];
  /** çalışırken sıraya girmiş bekleyen mesaj sayısı */
  sira?: number;
  baglam?: IsBaglam;
  maliyet?: number;
  rol: Rol;
  /** tek satır başlık */
  gorev: string;
  /** tam klasör yolu; arayüz son parçasını gösterir */
  proje: string;
  durum: IsDurumu;
  basladi: string;
  bitti?: string;
  /** son hareket (oturum/başkan için son yazma anı) */
  sonHareket?: string;
  /** teslim özeti, en çok 400 karakter */
  ozet?: string;
  degisen?: string[];
  /** rapor metni okunabilir mi (GET /api/is/:id/rapor) */
  raporVar?: boolean;
  /** çalışan şeritte günlüğün son satırları (en çok 12) */
  sonSatirlar?: string[];
  /** başkan ve oturumlarda son etkinlikler, eskiden yeniye (durumda en çok 20) */
  etkinlik?: Etkinlik[];
  /** yalnız panel başkanında: operatörün cevaplaması gereken soru */
  soru?: BekleyenSoru;
  /** yalnız panel başkanında: mesaj gönderilebilir mi */
  mesajAlir?: boolean;
  /** yalnız açık Claude oturumunda: son turun dosya değişiklikleri geri alınabilir mi */
  geriAlinabilir?: boolean;
  /** şerit bitiş çıkış kodu (ör. 9: kota doldu) */
  cikis?: number;
  hata?: string;
}

export type Mod = 'BOL' | 'NORMAL' | 'SIKI' | 'DUR';

export interface Pencere {
  /** kullanılan yüzde, 0-100; okunamadi true ise sayısal yedek görünümde gösterilmez. */
  kullanilan: number;
  okunamadi?: true;
  /** sıfırlanma saati geçti, yeni dönem henüz ölçülmedi; okunamadi ile birlikte gelir */
  yenilendi?: true;
  /** sıfırlanma anı, ISO */
  sifir?: string;
  /** haftalık pencerede geçen zaman yüzdesi (tempo için) */
  gecen?: number;
}

export interface Limit {
  mod: Mod;
  bes: Pencere;
  hafta: Pencere;
  /** okunma anı */
  okundu: string;
  /** ör. "Codex kotası bitti, 42 dk sonra açılır" */
  not?: string;
}

export interface Plan {
  gptSerit: number;
  geminiSerit: number;
  bolusum: string;
  baskan: string;
}

export type BekleyenKararTuru = 'soru' | 'izin' | 'plan' | 'harici';

export interface BekleyenKarar {
  id: string;
  isId: string;
  tur: BekleyenKararTuru;
  baslik: string;
  proje: string;
  ajan: Ajan;
  ilkT: string;
  ozet: string;
}

export type UyariTuru = 'serit-basarisiz' | 'limit' | 'saglik';

export interface Uyari {
  id: string;
  tur: UyariTuru;
  ajan?: Ajan;
  metin: string;
  t: string;
  isId?: string;
}

export type AliceOnayDurumu = 'bekliyor' | 'iletiliyor' | 'onaylandi' | 'reddedildi';

export interface AliceOnayHedef {
  isId?: string;
  proje?: string;
  klasorOlustur?: boolean;
}

export interface AliceOnay {
  elle?: true;
  tamYetki?: true;
  model?: { ajan: ModelAjani; model: string };
  onayId: string;
  islem: string;
  ozet: string;
  talimat: string;
  hedef: AliceOnayHedef;
  durum: AliceOnayDurumu;
  t: string;
}

/** Ayardaki `projeGruplari` kimliği ya da `diger`. */
export type ProjeGrubu = string;

export interface ProjeGrupGorunumu {
  id: string;
  ad: string;
  kapali?: boolean;
}

export interface ProjeKarti {
  yol: string;
  ad: string;
  grup: ProjeGrubu;
  sonT?: string;
}

export type HaftaSonucu = 'tamam' | 'sorunlu' | 'limit' | 'durduruldu' | 'diger';

/** `isler` penceresinden (bitenSaat) çıkmış ama son 7 günde bitmiş işlerin özeti; `isler` ile çakışmaz. */
export interface HaftaOzeti {
  /** gun: yerel tarih, YYYY-AA-GG */
  gunler: { gun: string; ajan: Ajan; sonuc: HaftaSonucu; adet: number }[];
  /** yeniden eskiye, en çok 20 */
  basarisizlar: Pick<Is, 'id' | 'ajan' | 'tur' | 'model' | 'gorev' | 'proje' | 'durum' | 'basladi' | 'bitti' | 'ozet' | 'hata' | 'cikis'>[];
}

export interface Durum {
  t: string;
  /** şu an çalışan (durum 'calisiyor') iş sayıları */
  sayac: Record<Ajan, number>;
  limitler: Partial<Record<Ajan, Limit>>;
  plan?: Plan;
  /** çalışanlar ve bekleyenler önce, sonra bitenler yeniden eskiye */
  isler: Is[];
  /** komut kutusu için proje klasörleri, tam yol */
  projeler: string[];
  /** komut kutusu için gruplanmış proje kartları */
  projeKartlari: ProjeKarti[];
  /** Panelin proje bölümleri, gösterim sırasıyla (ayardan). */
  projeGruplari?: ProjeGrupGorunumu[];
  /** operatör kararı bekleyen soru/izin/plan ve harici oturum beklemeleri (eskiden yeniye) */
  bekleyenler: BekleyenKarar[];
  hafta?: HaftaOzeti;
  /** son 2 saatteki başarısız şeritler ve aktif limit/kota uyarıları */
  uyarilar: Uyari[];
  /** Nova sesli asistanının ekrandaki kart onayı istekleri */
  aliceOnaylari: AliceOnay[];
}

// ---------------------------------------------------------------- HTTP API --
// Hepsi aynı kökenden; durum değiştirenler `x-orkestra-token` başlığı ister (sayfaya gömülü).
// Tüm /api uçları x-orkestra-token başlığı ister (token adreste kabul edilmez; yalnız /ws ?t= alır).
// GET  /api/durum                         -> Durum   (tokensiz: yalnız { hazir: true })
// GET  /api/yetenekler?proje=<yol>        -> YeteneklerYanit
// GET  /api/dosyalar?proje=<yol>&q=<metin>-> { dosyalar: string[] }
// GET  /api/oturumlar?proje=<yol>         -> { oturumlar: OturumOzet[] }
// GET  /api/is/:id/akis                   -> { etkinlik: Etkinlik[] }
// GET  /api/is/:id/plan?bolum=<no|ad>&olayId=<id> -> { baslik: string, metin: string }
// GET  /api/is/:id/son-yanit              -> { metin: string, olayId: string }
// GET  /api/oturum/:sessionId/akis?proje= -> { etkinlik: Etkinlik[] }
// GET  /api/is/:id/rapor                  -> { metin: string }   (yalnız raporVar ise)
// POST /api/komut   { proje, metin, model?, efor?, mod?, gorseller?, devam?, yeniIs?, klasorOlustur? } -> { id }
// GET /api/klasor?yol=<mutlak yol>&ara=<ad parçası> -> { yol, ogeler }
// GET  /api/modeller -> ModelKatalogu
// POST /api/is/:id/mesaj { metin, gorseller?, model? } -> { ok }
// POST /api/is/:id/ayar  { model?, efor?, mod? } -> { ok }
// POST /api/is/:id/plan  { onay, not?, olayId?, ozet? } -> { ok }   (olayId/ozet uyuşmazsa 409)
// POST /api/is/:id/izin  { olayId, karar }-> { ok }
// POST /api/is/:id/durdur                 -> { ok }   turu keser, oturum mesaj bekler
// POST /api/serit/:id/durdur              -> { ok }   defterdeki şerit süreç ağacını sonlandırır, iş durduruldu olur
// POST /api/is/:id/kapat                  -> { ok }
// POST /api/is/:id/cevap { soruId, cevaplar: Record<string,string> } -> { ok }   bekleyen soruya cevap
// POST Ses API yolu oturum                  -> { belirtec, model, bitis }
// POST Ses API yolu onay-iste { islem, ozet, talimat, isId?, proje? } -> { onayId }
// POST Ses API yolu onay { onayId, karar: 'evet'|'hayir', kaynak: 'kart' } -> { ok, isId? }
// POST /api/dikte  (gövde: ham ses, content-type audio/webm|audio/ogg|audio/wav, en çok 15 MB)
//                                         -> { metin: string, sure: number }   yerel Whisper ile Türkçe yazıya döker
// WS   /ws?t=<token>                      -> sunucudan SunucuMesaji
export type SunucuMesaji =
  | { tip: 'durum'; durum: Durum }
  | { tip: 'akis'; isId: string; etkinlik: Etkinlik }
  | { tip: 'akis-parca'; isId: string; olayId: string; metin: string };

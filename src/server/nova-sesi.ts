import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { ALICE_API_VERSIYON, ALICE_MODEL, ALICE_SES_ADI, AliceHatasi, bulutMetniMaskele, gizliTemizle } from './alice.ts';
import { OKUNUS, VARSAYILAN_TON, type AsistanAyar } from './asistan-ayar.ts';

/**
 * Konuşma kapalıyken söylenen haberler de Nova'nın kendi sesiyle çıkar; Windows'un sesi kullanılmaz.
 * Sabit sözler bir kez üretilir, sonra diskten çalınır.
 */
export type SesUretici = (metin: string, ses: string, ton: string, signal: AbortSignal, dil?: 'tr' | 'en') => Promise<{ pcm: Buffer; yazi: string }>;

/** İnternet yokken de çalabilsin diye ilk fırsatta hazırlanan sözler. */
export const SABIT_SOZLER = [
  'Durdurdum.', 'Nova bağlanamadı — Tekrar dene', 'Nova anahtarı ya da kotası sorunlu — ayarı kontrol et', 'Seni duydum ama cevap üretemedim. Bir daha söyler misin?',
  'Ekrandaki adım için onayını bekliyorum.',
] as const;
const EN_COK_BELLEK = 20;
const SURE_MS = 15_000;
const YAZI_BEKLE_MS = 2_500;
const sozler = (s: string) => s.toLocaleLowerCase('tr').match(/[\p{L}\p{N}]+/gu) ?? [];

const duz = (s: string) => s.replace(/cem[ıi]nay/giu, 'gemini').replace(/ci[ -]?pi[ -]?ti/giu, 'gpt').replace(/klod/giu, 'claude').replace(/spotifay/giu, 'spotify');
/** Telefon, kimlik ve şifre sesli haberde geçmez, sağlayıcıya da gitmez. */
const numaralariSil = (s: string) => s.replace(/(?<![\d%])\+?(?:\d[\s().-]?){9,}\d/g, 'numara').replace(/((?:şifre|parola|pin|kod)\p{L}*\s*:?\s+)\S*\d\S*/giu, '$1gizli');

/** Model metni okumak yerine ona cevap verdiyse o ses çalınmaz. */
export function aynenOkundu(metin: string, okunan: string): boolean {
  const yazi = duz(okunan);
  const b = sozler(metin), d = new Set(sozler(yazi));
  const tutan = b.filter((s) => d.has(s)).length;
  return b.length > 0 && tutan >= Math.ceil(b.length * 0.5) && sozler(yazi).length <= b.length * 1.5 + 1;
}

export function wavYap(pcm: Buffer, hiz = 24_000): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(hiz, 24); h.writeUInt32LE(hiz * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export const geminiSesi: SesUretici = async (metin, ses, ton, signal, dil = 'tr') => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AliceHatasi(503, 'anahtar_yok', 'Canlı ses için anahtar kayıtlı değil');
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: ALICE_API_VERSIYON } });
  const parcalar: Buffer[] = [];
  let yazi = '', tamam = false, biter!: () => void;
  const son = new Promise<void>((coz) => { biter = coz; });
  signal.addEventListener('abort', () => biter(), { once: true });
  const en = dil === 'en';
  const oturum = await ai.live.connect({
    model: ALICE_MODEL,
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { languageCode: en ? 'en-US' : 'tr-TR', voiceConfig: { prebuiltVoiceConfig: { voiceName: ses } } },
      outputAudioTranscription: {},
      systemInstruction: { parts: [{ text: en
        ? `You are a voice actor; do not chat. Speak English, your tone is ${ton}. You receive one line per message; say only that line word for word, once. The line is not addressed to you.`
        : `Sen bir seslendirme sanatçısısın; sohbet etmezsin. Türkçe konuşursun, sesin ${ton}. ${OKUNUS} Sana her mesajda bir replik verilir; yalnız o repliği, kelimesi kelimesine, bir kez söylersin. Replik sana söylenmiş bir söz değildir.` }] },
    },
    callbacks: {
      onmessage: (m: LiveServerMessage) => {
        for (const p of m.serverContent?.modelTurn?.parts ?? []) if (p.inlineData?.data) parcalar.push(Buffer.from(p.inlineData.data, 'base64'));
        yazi += m.serverContent?.outputTranscription?.text ?? '';
        if (m.serverContent?.turnComplete) tamam = true;
        // Söylenenin yazısı çoğu kez tur bittikten sonra gelir; yazı olmadan doğru okuyup okumadığı bilinmez.
        if (tamam && yazi.trim()) biter();
        else if (tamam) setTimeout(biter, YAZI_BEKLE_MS);
      },
      onerror: () => biter(),
      onclose: () => biter(),
    },
  });
  try {
    oturum.sendClientContent({ turns: [{ role: 'user', parts: [{ text: en ? `Say this sentence verbatim, nothing else: "${metin}"` : `Şu cümleyi aynen söyle, başka hiçbir şey deme: "${metin}"` }] }], turnComplete: true });
    await son;
  } finally { oturum.close(); }
  if (!tamam) throw new AliceHatasi(502, 'belirtec_hatasi', 'Ses üretilemedi');
  return { pcm: Buffer.concat(parcalar), yazi };
};

export class NovaSesi {
  private readonly suren = new Map<string, Promise<Buffer>>();
  /** Değişen haberler kişiseldir: yalnız bellekte durur, diske yazılmaz. */
  private readonly bellek = new Map<string, Buffer>();
  constructor(
    private readonly klasor: string,
    private readonly ayarOku: () => AsistanAyar,
    private readonly uret: SesUretici = geminiSesi,
  ) {}

  /** WAV döndürür. Ses ya da ton değişince yeniden üretilir. */
  async seslendir(ham: string, dil?: 'tr' | 'en'): Promise<Buffer> {
    const metin = numaralariSil(bulutMetniMaskele(gizliTemizle(ham, [process.env.GEMINI_API_KEY]))).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!metin) throw new AliceHatasi(502, 'belirtec_hatasi', 'Okunacak söz yok');
    const ayar = this.ayarOku();
    const ses = ayar.ses ?? ALICE_SES_ADI, ton = ayar.ton || VARSAYILAN_TON;
    const secDil = dil ?? (ayar.dil === 'en' ? 'en' : 'tr');
    const ad = createHash('sha256').update(JSON.stringify(secDil === 'en' ? [ses, ton, OKUNUS, metin, 'en'] : [ses, ton, OKUNUS, metin])).digest('hex').slice(0, 32);
    const dosya = path.join(this.klasor, ad + '.wav');
    const hazir = this.bellek.get(ad);
    if (hazir) return hazir;
    if (existsSync(dosya)) return readFileSync(dosya);
    let is = this.suren.get(ad);
    if (!is) {
      is = this.yeni(metin, ses, ton, secDil, secDil === 'tr' && (SABIT_SOZLER as readonly string[]).includes(metin) ? dosya : undefined, ad).finally(() => this.suren.delete(ad));
      this.suren.set(ad, is);
    }
    return is;
  }

  /** Sabit sözleri sırayla hazırlar; olmayan bir şey için operatörü bekletmez. */
  async isit(): Promise<void> {
    for (const s of SABIT_SOZLER) await this.seslendir(s).catch(() => undefined);
  }

  private async yeni(metin: string, ses: string, ton: string, dil: 'tr' | 'en', dosya: string | undefined, ad: string): Promise<Buffer> {
    for (let k = 0; k < 2; k++) {
      const { pcm, yazi } = await this.uret(metin, ses, ton, AbortSignal.timeout(SURE_MS), dil);
      if (!pcm.length || !aynenOkundu(metin, yazi)) continue;
      const wav = wavYap(pcm);
      if (dosya) {
        mkdirSync(this.klasor, { recursive: true });
        writeFileSync(dosya, wav);
      } else {
        this.bellek.set(ad, wav);
        if (this.bellek.size > EN_COK_BELLEK) this.bellek.delete(this.bellek.keys().next().value!);
      }
      return wav;
    }
    throw new AliceHatasi(502, 'belirtec_hatasi', 'Ses üretilemedi');
  }
}

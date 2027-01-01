// Operatörün sözünü gerçek sese çevirir: metin → Gemini Live sesi → 16 kHz PCM (diske saklanır).
// Nova'yı yazıyla değil, mikrofondan gelen sesle denemek için.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Modality } from '@google/genai';
import { ALICE_API_VERSIYON, ALICE_MODEL } from '../../src/server/alice.ts';

const KLASOR = path.resolve(import.meta.dirname, '../../.orkestra/butun/operator');
const sozler = (s: string) => s.toLocaleLowerCase('tr').match(/[\p{L}\p{N}]+/gu) ?? [];

function hizDusur(pcm24: Int16Array): Int16Array {
  const cikti = new Int16Array(Math.floor(pcm24.length * 2 / 3));
  for (let i = 0; i < cikti.length; i++) {
    const k = i * 1.5, a = Math.floor(k);
    cikti[i] = Math.round(pcm24[a]! + ((pcm24[a + 1] ?? pcm24[a]!) - pcm24[a]!) * (k - a));
  }
  return cikti;
}

async function oku(metin: string, k = 0): Promise<{ pcm: Int16Array; yazi: string }> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!, httpOptions: { apiVersion: ALICE_API_VERSIYON } });
  const parca: Buffer[] = [];
  let yazi = '', biter!: () => void;
  const son = new Promise<void>((r) => { biter = r; });
  const o = await ai.live.connect({
    model: ALICE_MODEL,
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { languageCode: 'tr-TR', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
      outputAudioTranscription: {},
      systemInstruction: { parts: [{ text: 'Sen bir seslendirmensin. Verilen metni günlük, rahat Türkçe konuşmayla BAŞTAN SONA aynen söyle. Cevap verme, ekleme, atlama.' }] },
    },
    callbacks: {
      onmessage: (m: any) => {
        for (const p of m.serverContent?.modelTurn?.parts ?? []) if (p.inlineData?.data) parca.push(Buffer.from(p.inlineData.data, 'base64'));
        yazi += m.serverContent?.outputTranscription?.text ?? '';
        if (m.serverContent?.turnComplete) biter();
      },
      onerror: () => biter(), onclose: () => biter(),
    },
  });
  o.sendClientContent({ turns: [{ role: 'user', parts: [{ text: k % 2 ? `Şu cümleyi bir oyuncu gibi aynen söyle, başka hiçbir şey deme: "${metin}"` : `Metin: «${metin}»` }] }], turnComplete: true });
  await Promise.race([son, new Promise((r) => setTimeout(r, 25_000))]);
  o.close();
  const b = Buffer.concat(parca);
  return { pcm: hizDusur(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1)))), yazi };
}

export async function operatorSesi(metin: string): Promise<Int16Array> {
  mkdirSync(KLASOR, { recursive: true });
  const dosya = path.join(KLASOR, createHash('sha1').update(metin).digest('hex').slice(0, 16) + '.pcm');
  if (existsSync(dosya)) { const b = readFileSync(dosya); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
  const beklenen = sozler(metin);
  let son = '';
  for (let k = 0; k < 5; k++) {
    // Aynı anda açık oturum sınırı dolmuş olabilir; biraz bekleyip yeniden dener.
    if (k) await new Promise((r) => setTimeout(r, 2_500 * k));
    const { pcm, yazi } = await oku(metin, k).catch((h: unknown) => { son = String((h as Error)?.message ?? h).slice(0, 80); return { pcm: new Int16Array(0), yazi: '' }; });
    if (yazi) son = yazi;
    const duyulan = new Set(sozler(yazi)), enAz = beklenen.length <= 4 ? 1 : beklenen.length * 0.6;
    if (pcm.length > 3000 && beklenen.filter((s) => duyulan.has(s)).length >= enAz) {
      writeFileSync(dosya, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
      return pcm;
    }
  }
  throw new Error(`Operatör sesi üretilemedi: ${metin.slice(0, 40)} (${son.slice(0, 80)})`);
}

// Doğrudan çalıştırılırsa senaryolardaki bütün sözleri önceden hazırlar.
if (process.argv[1]?.endsWith('operator-sesi.mts')) {
  const kod = readFileSync(path.join(import.meta.dirname, 'senaryolar.mts'), 'utf8');
  const liste = [...new Set([...kod.matchAll(/(?:soyle\(|^\s+|\[|, )(['"])((?:(?!\1).){6,260}[.!?])\1/gmu)].map((m) => m[2]!))];
  let i = 0, hata = 0;
  await Promise.all([0, 1].map(async () => { while (i < liste.length) { const s = liste[i++]!; await operatorSesi(s).catch((h) => { hata++; console.log(h.message); }); } }));
  console.log(`${liste.length} söz, ${hata} hata`);
  process.exit(0);
}

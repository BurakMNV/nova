// Ajan komut satırının ham çıktısı (Codex/Gemini başlığı, onay uyarısı, ajana giden briefin
// yankısı) kullanıcıya gösterilmez. Sohbette ve kartlarda sade bir satır görünür; ham metin
// isteyene kapalı "Ham çıktı" bölümünde kalır.
const HAM_ISARET = [
  /^Reading additional input from stdin/mu,
  /^OpenAI Codex v\d/mu,
  /^WARNING: .*approval/mu,
  /^(?:workdir|sandbox|approval): /mu,
  /^Loaded cached credentials/mu,
  // Sunucunun sadeleştirdiği günlükte de Codex bölüm başlıkları kalır.
  /^(?:codex|exec|thinking|tokens used)$/mu,
];
const CLI_BOLUM = /^(?:\[[^\]]*\]\s*)?(?:(?:codex|exec|thinking|tokens used|file update|apply_patch|mcp)$|ERROR:)/u;
const ONAY_REDDI = /(?:approval|onay)[^\n]{0,80}(?:reject|denied|declin|reddedil|yapılmadı)|(?:reject|denied|declin)[^\n]{0,80}approval/iu;
const HATA_SATIRI = /^(?:Error|error)\b[:\s]|\b(?:stream disconnected|unexpected status|timed? ?out|not found|permission denied|EACCES|ENOENT|usage limit|rate limit)\b/u;

export function hamCiktiMi(metin) {
  const m = String(metin || '');
  return HAM_ISARET.some((d) => d.test(m));
}

export function hamCiktiOzeti(metin) {
  const m = String(metin || '');
  const ajan = /OpenAI Codex|codex exec|^codex$/imu.test(m) ? 'Codex' : /Gemini|Loaded cached credentials/iu.test(m) ? 'Gemini' : 'Ajan';
  const satirlar = [];
  const kesin = [];
  let yankida = false;
  let onay = false;
  for (const satir of m.split(/\r?\n/u)) {
    const yalin = satir.trim();
    if (yalin === 'user') { yankida = true; continue; }
    if (yankida && !CLI_BOLUM.test(yalin)) continue;
    yankida = false;
    if (/^WARNING: /u.test(yalin)) continue;
    if (ONAY_REDDI.test(yalin)) onay = true;
    if (/^(?:\[[^\]]*\]\s*)?ERROR\b/u.test(yalin)) kesin.push(yalin.replace(/^(?:\[[^\]]*\]\s*)?ERROR[:\s]+/u, '').slice(0, 160));
    else if (HATA_SATIRI.test(yalin)) satirlar.push(yalin.replace(/^(?:Error|error)[:\s]+/u, '').slice(0, 160));
  }
  // CLI'nin kendi ERROR satırı öncelikli; yoksa hata gibi görünen son satır.
  const hata = kesin.at(-1) || satirlar.at(-1);
  const parcalar = [hata ? `${ajan} işi bitmedi: ${hata}` : `${ajan} işi rapor vermeden durdu.`];
  if (onay) parcalar.push('Bir adım onay istedi; komut satırında onay verilemediği için o adım yapılmadı.');
  return parcalar.join(' ');
}

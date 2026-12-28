import type { SkillBilgi, YeteneklerYanit, YetenekSecenek } from '../../shared/model.ts';
import { frontmatterOku, yetenekBilgisineCevir, yetenekleriListele } from '../uzmanlar.ts';

export { frontmatterOku };

export const VARSAYILAN_MODELLER: YetenekSecenek[] = [
  { id: 'claude-opus-5-6', ad: 'Opus 5.6' },
];

export const VARSAYILAN_EFORLAR: YetenekSecenek[] = [];

export const VARSAYILAN_MODLAR: YetenekSecenek[] = [
  { id: 'bypassPermissions', ad: 'Tam yetki' },
  { id: 'acceptEdits', ad: 'Düzenlemeleri onayla' },
  { id: 'plan', ad: 'Plan' },
];

/**
 * Nova hazır uzman/skill'leri, `claudeHome` altındaki kullanıcı skill/komutları ve
 * proje skill/komutlarından birleşik listeyi döndürür.
 * Öncelik: kullanıcı > Nova hazır > proje. Listenin başında Nova uzmanlar ve skill'ler gelir.
 */
export function skilleriOku(claudeHome: string, proje?: string): SkillBilgi[] {
  return yetenekleriListele(claudeHome, proje).map(yetenekBilgisineCevir);
}

export function yetenekleriTopla(secenek: {
  claudeHome: string;
  proje?: string;
  modeller?: YetenekSecenek[];
}): YeteneklerYanit {
  const modeller = secenek.modeller && secenek.modeller.length > 0
    ? secenek.modeller
    : VARSAYILAN_MODELLER;
  return {
    modeller,
    eforlar: VARSAYILAN_EFORLAR,
    modlar: VARSAYILAN_MODLAR,
    skiller: skilleriOku(secenek.claudeHome, secenek.proje),
  };
}

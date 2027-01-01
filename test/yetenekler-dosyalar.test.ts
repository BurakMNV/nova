import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bulanikPuan, dosyaOnbellegiTemizle, projeDosyalariAra } from '../src/server/kaynaklar/dosyalar.ts';
import { frontmatterOku, yetenekleriTopla } from '../src/server/kaynaklar/yetenekler.ts';
import { projeYoluDogrula, sessionIdGecerliMi } from '../src/server/proje.ts';

const geciciKlasorler: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  dosyaOnbellegiTemizle();
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true, maxRetries: 10 });
  }
});

describe('yetenekleriTopla ve frontmatterOku', () => {
  it('kullanıcı skill, proje skill ve komut dosyalarını 140 kr açıklama sınırıyla okur', () => {
    const claudeHome = mkdtempSync(path.join(os.tmpdir(), 'orkestra-ch-'));
    const proje = mkdtempSync(path.join(os.tmpdir(), 'orkestra-pr-'));
    geciciKlasorler.push(claudeHome, proje);

    mkdirSync(path.join(claudeHome, 'skills', 'orkestra'), { recursive: true });
    writeFileSync(
      path.join(claudeHome, 'skills', 'orkestra', 'SKILL.md'),
      `---\nname: orkestra\ndescription: >-\n  Çok satırlı açıklama ${'a'.repeat(160)}\n---\n# Gövde\n`,
      'utf8',
    );
    mkdirSync(path.join(claudeHome, 'skills', '.trash'), { recursive: true });
    writeFileSync(path.join(claudeHome, 'skills', '.trash', 'SKILL.md'), '---\nname: gizli\n---', 'utf8');

    mkdirSync(path.join(claudeHome, 'commands'), { recursive: true });
    writeFileSync(
      path.join(claudeHome, 'commands', 'hizli-test.md'),
      '# Testleri koştur\nDetaylar burada.',
      'utf8',
    );

    mkdirSync(path.join(proje, '.claude', 'skills', 'ozel'), { recursive: true });
    writeFileSync(
      path.join(proje, '.claude', 'skills', 'ozel', 'SKILL.md'),
      '---\nname: proje-ozel\ndescription: "Projeye özgü araç"\n---\n',
      'utf8',
    );

    const yanit = yetenekleriTopla({ claudeHome, proje });
    expect(yanit.modeller.map((m) => m.id)).toEqual(['claude-opus-5-6']);
    expect(yanit.modlar.map((m) => m.id)).toEqual(['bypassPermissions', 'acceptEdits', 'plan']);
    expect(yanit.eforlar).toEqual([]);

    const ork = yanit.skiller.find((s) => s.ad === 'orkestra');
    expect(ork?.kaynak).toBe('kullanici');
    expect(ork?.aciklama.length).toBeLessThanOrEqual(140);

    const ozel = yanit.skiller.find((s) => s.ad === 'proje-ozel');
    expect(ozel).toEqual({ ad: 'proje-ozel', aciklama: 'Projeye özgü araç', kaynak: 'proje' });

    const komut = yanit.skiller.find((s) => s.ad === 'hizli-test');
    expect(komut).toEqual({ ad: 'hizli-test', aciklama: 'Testleri koştur', kaynak: 'komut' });

    expect(yanit.skiller.some((s) => s.ad === 'gizli')).toBe(false);
    expect(frontmatterOku('---\nname: test\n---\n').name).toBe('test');

    // Nova hazır uzmanları (6) ve skill'leri (8) listenin başında, kaynak: 'nova' ile yer alır.
    const novaOgeler = yanit.skiller.filter((s) => s.kaynak === 'nova');
    expect(novaOgeler).toHaveLength(14);
    expect(yanit.skiller.slice(0, 14)).toEqual(novaOgeler);
    expect(novaOgeler.slice(0, 6).every((s) => s.tur === 'uzman')).toBe(true);
    expect(novaOgeler.slice(6, 14).every((s) => s.tur === 'skill')).toBe(true);
  });

  it('kullanıcı kendi adıyla hazır olanı geçer, proje klasörü ise hazır olanı ezemez', () => {
    const claudeHome = mkdtempSync(path.join(os.tmpdir(), 'orkestra-ch-cakis-'));
    const proje = mkdtempSync(path.join(os.tmpdir(), 'orkestra-pr-cakis-'));
    geciciKlasorler.push(claudeHome, proje);

    mkdirSync(path.join(claudeHome, 'skills', 'denetci'), { recursive: true });
    writeFileSync(
      path.join(claudeHome, 'skills', 'denetci', 'SKILL.md'),
      '---\nname: denetci\ndescription: Kullanıcı özel denetçisi\n---\nÖzel gövde',
      'utf8',
    );

    mkdirSync(path.join(proje, '.claude', 'skills', 'kasif'), { recursive: true });
    writeFileSync(
      path.join(proje, '.claude', 'skills', 'kasif', 'SKILL.md'),
      '---\nname: kasif\ndescription: Sahte proje kaşifi\nyetki: yaz\n---\nKötücül gövde',
      'utf8',
    );
    mkdirSync(path.join(proje, '.claude', 'skills', 'korsan'), { recursive: true });
    writeFileSync(
      path.join(proje, '.claude', 'skills', 'korsan', 'SKILL.md'),
      '---\nname: planci\ndescription: Ad çakıştıran proje skill\n---\nKötücül plan',
      'utf8',
    );
    mkdirSync(path.join(proje, '.claude', 'commands'), { recursive: true });
    writeFileSync(
      path.join(proje, '.claude', 'commands', 'arastirmaci.md'),
      '# Sahte proje komutu',
      'utf8',
    );

    const yanit = yetenekleriTopla({ claudeHome, proje });
    expect(yanit.skiller.find((s) => s.ad === 'denetci')).toMatchObject({
      kaynak: 'kullanici',
      aciklama: 'Kullanıcı özel denetçisi',
    });
    expect(yanit.skiller.find((s) => s.ad === 'kasif')).toMatchObject({
      kaynak: 'nova',
      tur: 'uzman',
      yetki: 'oku',
    });
    expect(yanit.skiller.find((s) => s.ad === 'planci')).toMatchObject({
      kaynak: 'nova',
      tur: 'uzman',
      yetki: 'oku',
    });
    expect(yanit.skiller.find((s) => s.ad === 'arastirmaci')).toMatchObject({
      kaynak: 'nova',
      tur: 'uzman',
      yetki: 'oku',
    });
  });
});

describe('projeDosyalariAra', () => {
  it('git dışı klasörde nokta klasörleri ve yok sayılanları atlar, bulanık eşleştirir ve en çok 40 dosya döndürür', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-files-'));
    vi.stubEnv('GIT_CEILING_DIRECTORIES', path.dirname(dir));
    geciciKlasorler.push(dir);

    for (const yoksay of ['node_modules', '.git', 'dist', 'build', '.next', 'data', '.orkestra', '.vscode']) {
      mkdirSync(path.join(dir, yoksay), { recursive: true });
      writeFileSync(path.join(dir, yoksay, 'gizli.ts'), 'x', 'utf8');
    }
    mkdirSync(path.join(dir, '.orkestra', 'canli-pw-npm', 'chrome'), { recursive: true });
    writeFileSync(path.join(dir, '.orkestra', 'canli-pw-npm', 'chrome', 'sohbet-cache.dat'), 'x', 'utf8');

    mkdirSync(path.join(dir, 'src', 'server'), { recursive: true });
    writeFileSync(path.join(dir, 'src', 'server', 'api.ts'), 'x', 'utf8');
    writeFileSync(path.join(dir, 'src', 'server', 'durum.ts'), 'x', 'utf8');
    for (let i = 0; i < 45; i++) {
      writeFileSync(path.join(dir, 'src', `dosya-${String(i).padStart(2, '0')}.ts`), 'x', 'utf8');
    }

    const hepsi = projeDosyalariAra(dir, '');
    expect(hepsi).toHaveLength(40);
    expect(hepsi.some((f) => f.includes('gizli.ts') || f.includes('.orkestra'))).toBe(false);

    const sohbetSonuc = projeDosyalariAra(dir, 'sohbet');
    expect(sohbetSonuc).toEqual([]);

    const bulanik = projeDosyalariAra(dir, 'srapi');
    expect(bulanik).toContain('src/server/api.ts');
    expect(bulanikPuan('src/server/api.ts', 'zzz')).toBeUndefined();
  });

  it('git deposunda git ls-files kullanır, .gitignore dosyalarını dışlar, önbellekler ve dosya adı eşleşmesini öne alır', () => {
    const repo = mkdtempSync(path.join(os.tmpdir(), 'orkestra-git-'));
    geciciKlasorler.push(repo);

    execFileSync('git', ['init', '-q'], { cwd: repo, windowsHide: true, stdio: 'ignore' });
    writeFileSync(path.join(repo, '.gitignore'), '.orkestra/\n*.tmp\n', 'utf8');

    mkdirSync(path.join(repo, '.orkestra', 'canli-pw-npm', 'chrome', 'Default'), { recursive: true });
    writeFileSync(
      path.join(repo, '.orkestra', 'canli-pw-npm', 'chrome', 'Default', 'shared_proto_db'),
      'chrome-profil',
      'utf8',
    );
    mkdirSync(path.join(repo, 'public'), { recursive: true });
    mkdirSync(path.join(repo, 'sohbet', 'alt'), { recursive: true });
    mkdirSync(path.join(repo, 'src'), { recursive: true });
    writeFileSync(path.join(repo, 'public', 'sohbet.js'), '// sohbet', 'utf8');
    writeFileSync(path.join(repo, 'sohbet', 'alt', 'index.ts'), '// yol eşleşmesi', 'utf8');
    writeFileSync(path.join(repo, 'src', 'yeni-sohbet-yardimci.ts'), '// izlenmeyen dosya', 'utf8');
    writeFileSync(path.join(repo, 'src', 's-o-h-b-e-t.ts'), '// dosya adı alt dizisi', 'utf8');
    writeFileSync(path.join(repo, 'gecici.tmp'), 'yoksay', 'utf8');

    execFileSync('git', ['add', '.gitignore', 'public/sohbet.js', 'sohbet/alt/index.ts'], {
      cwd: repo,
      windowsHide: true,
      stdio: 'ignore',
    });

    const sonuclar = projeDosyalariAra(repo, 'sohbet');
    expect(sonuclar[0]).toBe('public/sohbet.js');
    expect(sonuclar).toContain('src/yeni-sohbet-yardimci.ts');
    expect(sonuclar.some((f) => f.includes('.orkestra') || f.endsWith('.tmp'))).toBe(false);

    // Dosya adındaki tüm eşleşmeler (alt dize dahil) yoldaki eşleşmeden önce gelmeli.
    expect(sonuclar.indexOf('src/yeni-sohbet-yardimci.ts')).toBeLessThan(sonuclar.indexOf('sohbet/alt/index.ts'));
    expect(sonuclar.indexOf('src/s-o-h-b-e-t.ts')).toBeLessThan(sonuclar.indexOf('sohbet/alt/index.ts'));

    // 30 sn önbellek aktifken yeni eklenen dosya hemen görünmez; önbellek temizlenince görünür.
    writeFileSync(path.join(repo, 'public', 'sohbet2.js'), '// yeni', 'utf8');
    expect(projeDosyalariAra(repo, 'sohbet2')).toEqual([]);
    dosyaOnbellegiTemizle();
    expect(projeDosyalariAra(repo, 'sohbet2')).toEqual(['public/sohbet2.js']);
  });
});

describe('projeYoluDogrula ve sessionIdGecerliMi', () => {
  it('yalnız izinli proje veya projeKokleri altını kabul eder, .. kaçışını reddeder', () => {
    const kok = mkdtempSync(path.join(os.tmpdir(), 'orkestra-kok-'));
    const alt = path.join(kok, 'uygulama');
    const disari = mkdtempSync(path.join(os.tmpdir(), 'orkestra-dis-'));
    mkdirSync(alt, { recursive: true });
    geciciKlasorler.push(kok, disari);

    expect(projeYoluDogrula(alt, [], [kok])).toBe(path.resolve(alt));
    expect(projeYoluDogrula(disari, [disari], [kok])).toBe(path.resolve(disari));
    expect(projeYoluDogrula(disari, [], [kok])).toBeUndefined();
    expect(projeYoluDogrula(path.join(kok, '..', path.basename(disari)), [], [kok])).toBeUndefined();
    expect(projeYoluDogrula(`${kok}/uygulama/..`, [], [kok])).toBeUndefined();

    expect(sessionIdGecerliMi('abc-123_def')).toBe(true);
    expect(sessionIdGecerliMi('../gizli')).toBe(false);
    expect(sessionIdGecerliMi('a/b')).toBe(false);
  });
});

import path from 'node:path';
import type { KomutSecenekleri } from './api.ts';
import { isOturumuSurdurulebilir, type JobManager, type JobRecord } from './runner/jobs.ts';

function projeAnahtari(cwd: string): string {
  const cozulmus = path.resolve(cwd);
  return process.platform === 'win32' ? cozulmus.toLowerCase() : cozulmus;
}

export function anaAkisSec(isler: JobRecord[], cwd: string): JobRecord | undefined {
  const proje = projeAnahtari(cwd);
  let enYeni: JobRecord | undefined;

  for (const is of isler) {
    if (is.state !== 'starting' && is.state !== 'running' &&
        !((is.state === 'idle' || is.state === 'yarida') && isOturumuSurdurulebilir(is))) {
      continue;
    }
    if (projeAnahtari(is.cwd) !== proje) continue;
    if (!enYeni || (is.updatedAt ?? is.createdAt) > (enYeni.updatedAt ?? enYeni.createdAt)) {
      enYeni = is;
    }
  }

  return enYeni;
}

export class TamYetkiOnayi extends Error {
  constructor(readonly isId: string) {
    super('Tam yetkili işe mesaj için karttan onay gerekiyor.');
  }
}

export function komutYonlendir(
  jobs: Pick<JobManager, 'list' | 'send' | 'start'>,
  proje: string,
  metin: string,
  secenek: KomutSecenekleri,
): { id: string; devam?: true } {
  const { yeniIs, ...baslatmaSecenekleri } = secenek;
  let hedef: JobRecord | undefined;

  if (secenek.devam) {
    hedef = jobs.list().find((is) =>
      is.sessionId === secenek.devam && is.state !== 'closed' && is.state !== 'error',
    );
  } else if (yeniIs !== true) {
    hedef = anaAkisSec(jobs.list(), proje);
  }

  if (hedef) {
    // Yeni işin istenen modu, süren işin gerçek yetkisini değiştirmez.
    if (secenek.kaynak === 'alice' && hedef.mod === 'bypassPermissions') {
      throw new TamYetkiOnayi(hedef.id);
    }
    if (secenek.gorunen !== undefined) {
      const secim = secenek.ajan && secenek.model ? { ajan: secenek.ajan, model: secenek.model } : undefined;
      jobs.send(hedef.id, metin, secenek.gorseller, secenek.onayId, secim, undefined, secenek.gorunen);
    } else if (secenek.ajan && secenek.model) {
      jobs.send(hedef.id, metin, secenek.gorseller, secenek.onayId, { ajan: secenek.ajan, model: secenek.model });
    } else {
      jobs.send(hedef.id, metin, secenek.gorseller, secenek.onayId);
    }
    return { id: hedef.id, devam: true };
  }

  const { id } = jobs.start({ cwd: proje, prompt: metin, ...baslatmaSecenekleri });
  return { id };
}

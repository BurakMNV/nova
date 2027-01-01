import { homedir } from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { FastifyInstance } from 'fastify';

import { aralikAdlari, gunAdi, ozetle } from './tuketim/hesap.ts';
import type { AralikAdi, Tarama, TuketimOzeti } from './tuketim/hesap.ts';
import type { TarayiciMesaji, TuketimKaynaklari } from './tuketim/tarayici.ts';

const EN_COK_YENIDEN_BASLAT = 5;

export class TuketimServisi {
  private worker?: Worker;
  private tarama: Tarama = { durum: 'taraniyor', islenen: 0, toplam: 0 };
  private ozetler?: Record<AralikAdi, TuketimOzeti>;
  private sonTarama = 0;
  private bekliyor = false;
  private kapali = false;
  private cokmeSayisi = 0;
  private yenidenZamanlayici?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly kaynaklar: TuketimKaynaklari,
    private readonly yenilemeMs = 15_000,
    private readonly yenidenBaslatMs = 5_000,
  ) {}

  baslat(): void {
    if (this.worker || this.kapali || this.yenidenZamanlayici || this.cokmeSayisi > EN_COK_YENIDEN_BASLAT) return;
    try {
      const worker = new Worker(new URL('./tuketim/tarayici.ts', import.meta.url), { workerData: this.kaynaklar, execArgv: [] });
      this.worker = worker;
      worker.on('message', (mesaj: TarayiciMesaji) => {
        if (this.worker !== worker) return;
        if (mesaj.tur === 'hata') this.taramayiBitir({ ...this.tarama, durum: 'hata' });
        else if (mesaj.tur === 'sonuc') {
          this.cokmeSayisi = 0;
          this.ozetler = mesaj.ozetler;
          this.taramayiBitir(mesaj.tarama);
        } else this.tarama = mesaj.tarama;
      });
      const dustu = () => {
        if (this.worker !== worker) return;
        this.worker = undefined;
        this.yenidenBaslatPlanla();
      };
      worker.on('error', dustu);
      worker.on('exit', dustu);
      worker.unref();
    } catch {
      this.yenidenBaslatPlanla();
    }
  }

  private yenidenBaslatPlanla(): void {
    this.taramayiBitir({ ...this.tarama, durum: 'hata' });
    if (this.kapali || this.yenidenZamanlayici || ++this.cokmeSayisi > EN_COK_YENIDEN_BASLAT) return;
    const gecikme = Math.min(60_000, this.yenidenBaslatMs * 2 ** (this.cokmeSayisi - 1));
    this.yenidenZamanlayici = setTimeout(() => {
      this.yenidenZamanlayici = undefined;
      this.baslat();
    }, gecikme);
    this.yenidenZamanlayici.unref();
  }

  private taramayiBitir(tarama: Tarama): void {
    this.tarama = tarama;
    this.bekliyor = false;
    this.sonTarama = Date.now();
  }

  oku(ad: AralikAdi) {
    const suAn = Date.now();
    const gunDegisti = this.sonTarama > 0 && gunAdi(suAn) !== gunAdi(this.sonTarama);
    if (!this.bekliyor && !this.kapali && (gunDegisti || suAn - this.sonTarama >= this.yenilemeMs)) {
      this.baslat();
      if (this.worker) {
        this.bekliyor = true;
        this.tarama = { durum: 'taraniyor', islenen: 0, toplam: 0 };
        try {
          this.worker.postMessage('tara');
        } catch {
          this.taramayiBitir({ ...this.tarama, durum: 'hata' });
        }
      }
    }
    const ozet = this.ozetler?.[ad] ?? ozetle(ad, this.kaynaklar.simdi ?? Date.now(), { claude: [], gpt: [], gemini: [] }, [], []);
    return { ...ozet, tarama: this.tarama };
  }

  async kapat(): Promise<void> {
    this.kapali = true;
    if (this.yenidenZamanlayici) {
      clearTimeout(this.yenidenZamanlayici);
      this.yenidenZamanlayici = undefined;
    }
    const worker = this.worker;
    this.worker = undefined;
    await worker?.terminate();
  }
}

export function tuketimServisi(claudeHome: string, veriKlasoru: string, projeler: readonly string[],
  projeKokleri: readonly string[] = []): TuketimServisi {
  return new TuketimServisi({ claudeProjeleri: path.join(claudeHome, 'projects'),
    gptOturumlari: path.join(process.env.CODEX_HOME?.trim() || path.join(homedir(), '.codex'), 'sessions'),
    defter: path.join(claudeHome, 'orkestra', 'defter.jsonl'), geminiProjeleri: projeler,
    geminiProjeKokleri: projeKokleri, veriKlasoru });
}

export function tuketimApi(app: FastifyInstance, servis: TuketimServisi): void {
  app.addHook('onClose', async () => servis.kapat());
  app.get<{ Querystring: { aralik?: AralikAdi } }>('/api/tuketim', {
    schema: { querystring: { type: 'object', properties: { aralik: { type: 'string', enum: aralikAdlari, default: '7' } } } },
  }, (req, reply) => {
    reply.header('cache-control', 'no-store');
    return servis.oku(req.query.aralik ?? '7');
  });
}

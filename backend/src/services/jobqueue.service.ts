/*
 * Antrean TUGAS di dalam proses (in-memory job queue).
 * Dipakai agar generate Bab / olah data / PPT bisa berjalan di latar belakang:
 * klien cukup memicu tugas lalu MEM-POLL status {status, progress, label}.
 * Jika tab ditutup / jaringan putus, tugas tetap lanjut dan hasilnya tersimpan;
 * saat klien membuka lagi, ia cukup re-attach lewat daftar tugas aktif.
 *
 * FRONTEND mengunci diri pada kontrak: { status, progress, label } (+ hasil/error).
 * status: 'menunggu' | 'berjalan' | 'selesai' | 'gagal' | 'dibatal'.
 *
 * Pembatalan bersifat KOOPERATIF: tugas harus memeriksa `ctx.dibatal()` pada titik
 * aman (mis. sebelum panggilan AI berikutnya / sebelum menyimpan) dan sebaiknya
 * berhenti dengan melempar galat. Permintaan batal saat tugas masih 'menunggu'
 * langsung menandainya 'dibatal' dan tak pernah dijalankan.
 *
 * Catatan: queue ini murni in-memory (tanpa Redis) supaya tetap jalan di staging
 * yang tidak menyediakan Redis. Bila kelak REDIS_URL tersedia, mekanisme ini bisa
 * diganti ke bullmq/ioredis tanpa mengubah kontrak endpoint (status/progress/label).
 */

export type StatusJob = 'menunggu' | 'berjalan' | 'selesai' | 'gagal' | 'dibatal';

export interface InfoJob {
  id: string;
  tipe: string;
  proyekId: string;
  userId: string;
  status: StatusJob;
  progress: number; // 0..100
  label: string;
  hasil?: any;
  error?: string;
  dibuat: number;
  diperbarui: number;
}

export interface KonteksJob {
  /** Perbarui progres (0..100) + label tahap yang ditampilkan di UI. */
  set: (progress: number, label: string) => void;
  /** true bila ada permintaan pembatalan — berhenti pada titik aman terdekat. */
  dibatal: () => boolean;
}

type Tugas = (ctx: KonteksJob) => Promise<any>;

export interface MetaJob {
  tipe: string;
  proyekId?: string;
  userId?: string;
  label?: string;
  /** Dipanggil SEKALI bila tugas berakhir 'gagal' atau 'dibatal' (mis. refund kredit). */
  onGagal?: () => void | Promise<void>;
}

const jobs = new Map<string, InfoJob>();
const tugasMap = new Map<string, Tugas>();
const gagalCbMap = new Map<string, () => void | Promise<void>>();
const batalMap = new Set<string>();
const antrean: string[] = [];

const KONKUREN = Math.max(1, parseInt(process.env.JOB_CONKURENSI || '2', 10));
const TTL_SELESAI = Math.max(60_000, parseInt(process.env.JOB_TTL_MS || String(30 * 60 * 1000), 10));
let aktif = 0;

/** Status akhir (tak akan berubah lagi). */
const terminal = (s: StatusJob) => s === 'selesai' || s === 'gagal' || s === 'dibatal';

/** Buang tugas yang sudah berakhir lebih lama dari TTL. */
function bersihkan() {
  const batas = Date.now() - TTL_SELESAI;
  for (const [id, j] of jobs) {
    if (terminal(j.status) && j.diperbarui < batas) {
      jobs.delete(id); tugasMap.delete(id); gagalCbMap.delete(id); batalMap.delete(id);
    }
  }
}

async function panggilGagal(id: string) {
  const cb = gagalCbMap.get(id);
  if (!cb) return;
  gagalCbMap.delete(id);
  try { await cb(); } catch { /* callback refund tak boleh menjatuhkan antrean */ }
}

function jalankanBerikut() {
  while (aktif < KONKUREN && antrean.length) {
    const id = antrean.shift()!;
    const info = jobs.get(id);
    const tugas = tugasMap.get(id);
    if (!info || !tugas) continue;
    aktif++;
    info.status = 'berjalan';
    info.progress = Math.max(info.progress, 5);
    info.label = info.label || 'Memproses...';
    info.diperbarui = Date.now();
    void (async () => {
      try {
        const hasil = await tugas({
          set: (p, l) => {
            const jj = jobs.get(id);
            if (!jj) return;
            jj.progress = Math.max(0, Math.min(100, Math.round(p)));
            if (l) jj.label = l;
            jj.diperbarui = Date.now();
          },
          dibatal: () => batalMap.has(id),
        });
        const jj = jobs.get(id);
        if (jj) {
          if (batalMap.has(id) || jj.status === 'dibatal') {
            jj.status = 'dibatal'; jj.label = 'Dibatalkan';
          } else {
            jj.status = 'selesai'; jj.progress = 100; jj.label = 'Selesai'; jj.hasil = hasil;
          }
          jj.diperbarui = Date.now();
        }
      } catch (e: any) {
        const jj = jobs.get(id);
        if (jj) {
          if (batalMap.has(id) || jj.status === 'dibatal') {
            jj.status = 'dibatal'; jj.label = 'Dibatalkan';
          } else {
            jj.status = 'gagal'; jj.label = 'Gagal'; jj.error = e?.message || String(e);
          }
          jj.diperbarui = Date.now();
        }
      } finally {
        const jj = jobs.get(id);
        if (jj && (jj.status === 'gagal' || jj.status === 'dibatal')) await panggilGagal(id);
        aktif--;
        batalMap.delete(id);
        bersihkan();
        jalankanBerikut();
      }
    })();
  }
}

/** Tambahkan tugas ke antrean. Mengembalikan info publik (tanpa referensi tugas). */
export function antreJob(meta: MetaJob, tugas: Tugas): InfoJob {
  bersihkan();
  const id = 'job_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  const info: InfoJob = {
    id,
    tipe: meta.tipe,
    proyekId: meta.proyekId || '',
    userId: meta.userId || '',
    status: 'menunggu',
    progress: 0,
    label: meta.label || 'Menunggu antrean',
    dibuat: Date.now(),
    diperbarui: Date.now(),
  };
  jobs.set(id, info);
  tugasMap.set(id, tugas);
  if (meta.onGagal) gagalCbMap.set(id, meta.onGagal);
  antrean.push(id);
  jalankanBerikut();
  return { ...info };
}

/** Ambil satu tugas (publik, lengkap dengan `hasil`) berdasarkan id. */
export function ambilJob(id: string): InfoJob | undefined {
  const j = jobs.get(id);
  return j ? { ...j } : undefined;
}

/**
 * Batalkan tugas.
 * - 'menunggu' → langsung 'dibatal' + callback onGagal (tak pernah dijalankan).
 * - 'berjalan' → tandai permintaan batal; tugas berhenti pada titik aman, lalu
 *   runner menetapkan 'dibatal' + callback onGagal.
 * - terminal    → no-op (kembalikan apa adanya).
 */
export function batalkanJob(id: string): InfoJob | undefined {
  const info = jobs.get(id);
  if (!info) return undefined;
  if (terminal(info.status)) return { ...info };
  if (info.status === 'menunggu') {
    const i = antrean.indexOf(id);
    if (i >= 0) antrean.splice(i, 1);
    info.status = 'dibatal';
    info.label = 'Dibatalkan';
    info.diperbarui = Date.now();
    void panggilGagal(id);
  } else {
    batalMap.add(id);
    info.label = 'Membatalkan...';
    info.diperbarui = Date.now();
  }
  return { ...info };
}

export interface FilterJob { proyekId?: string; userId?: string; aktif?: boolean; tipe?: string; }

/**
 * Daftar tugas, terbaru dulu. `aktif=true` → hanya menunggu/berjalan.
 * `hasil` besar (mis. base64 PPT) sengaja DIBUANG dari daftar — ambil per tugas
 * lewat `ambilJob`.
 */
export function daftarJob(filter: FilterJob = {}): InfoJob[] {
  bersihkan();
  return [...jobs.values()]
    .filter((j) => (!filter.proyekId || j.proyekId === filter.proyekId))
    .filter((j) => (!filter.userId || j.userId === filter.userId))
    .filter((j) => (!filter.tipe || j.tipe === filter.tipe))
    .filter((j) => (!filter.aktif || j.status === 'menunggu' || j.status === 'berjalan'))
    .sort((a, b) => b.dibuat - a.dibuat)
    .map(({ hasil: _hasil, ...rest }) => ({ ...rest }));
}

/** Ringkasan antrean (untuk health/monitoring). */
export function statistikJob() {
  let dibatal = 0;
  for (const j of jobs.values()) if (j.status === 'dibatal') dibatal++;
  return { total: jobs.size, aktif, menunggu: antrean.length, dibatal, konkurensi: KONKUREN };
}

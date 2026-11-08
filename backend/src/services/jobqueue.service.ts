/*
 * Antrean TUGAS DETERMINISTIK di dalam proses (in-memory job queue).
 * Dipakai agar generate Bab (atau tugas panjang lain) bisa berjalan di latar
 * belakang: klien cukup memicu tugas lalu MEM-POLL status {status, progress, label}.
 * Jika tab ditutup / jaringan putus, tugas tetap lanjut dan hasilnya tersimpan;
 * saat klien membuka lagi, ia cukup re-attach lewat daftar tugas aktif.
 *
 * Catatan: queue ini murni in-memory (tanpa Redis) supaya tetap jalan di staging
 * yang tidak menyediakan Redis. Bila kelak REDIS_URL tersedia, mekanisme ini bisa
 * diganti ke bullmq/ioredis tanpa mengubah kontrak endpoint (status/progress/label).
 */

export type StatusJob = 'menunggu' | 'berjalan' | 'selesai' | 'gagal';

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
}

type Tugas = (ctx: KonteksJob) => Promise<any>;

const jobs = new Map<string, InfoJob>();
const tugasMap = new Map<string, Tugas>();
const antrean: string[] = [];

const KONKUREN = Math.max(1, parseInt(process.env.JOB_CONKURENSI || '2', 10));
const TTL_SELESAI = Math.max(60_000, parseInt(process.env.JOB_TTL_MS || String(30 * 60 * 1000), 10));
let aktif = 0;

/** Buang tugas yang sudah selesai/gagal lebih lama dari TTL. */
function bersihkan() {
  const batas = Date.now() - TTL_SELESAI;
  for (const [id, j] of jobs) {
    if ((j.status === 'selesai' || j.status === 'gagal') && j.diperbarui < batas) {
      jobs.delete(id); tugasMap.delete(id);
    }
  }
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
    Promise.resolve()
      .then(() => tugas({
        set: (p, l) => {
          const jj = jobs.get(id);
          if (!jj) return;
          jj.progress = Math.max(0, Math.min(100, Math.round(p)));
          if (l) jj.label = l;
          jj.diperbarui = Date.now();
        },
      }))
      .then((hasil) => {
        const jj = jobs.get(id);
        if (jj) { jj.status = 'selesai'; jj.progress = 100; jj.label = 'Selesai'; jj.hasil = hasil; jj.diperbarui = Date.now(); }
      })
      .catch((e: any) => {
        const jj = jobs.get(id);
        if (jj) { jj.status = 'gagal'; jj.label = 'Gagal'; jj.error = e?.message || String(e); jj.diperbarui = Date.now(); }
      })
      .finally(() => { aktif--; bersihkan(); jalankanBerikut(); });
  }
}

/** Tambahkan tugas ke antrean. Mengembalikan info publik (tanpa referensi tugas). */
export function antreJob(meta: { tipe: string; proyekId?: string; userId?: string; label?: string }, tugas: Tugas): InfoJob {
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
  antrean.push(id);
  jalankanBerikut();
  return { ...info };
}

/** Ambil satu tugas (publik) berdasarkan id. */
export function ambilJob(id: string): InfoJob | undefined {
  const j = jobs.get(id);
  return j ? { ...j } : undefined;
}

export interface FilterJob { proyekId?: string; userId?: string; aktif?: boolean; tipe?: string; }

/** Daftar tugas, terbaru dulu. `aktif=true` → hanya menunggu/berjalan. */
export function daftarJob(filter: FilterJob = {}): InfoJob[] {
  bersihkan();
  return [...jobs.values()]
    .filter((j) => (!filter.proyekId || j.proyekId === filter.proyekId))
    .filter((j) => (!filter.userId || j.userId === filter.userId))
    .filter((j) => (!filter.tipe || j.tipe === filter.tipe))
    .filter((j) => (!filter.aktif || j.status === 'menunggu' || j.status === 'berjalan'))
    .sort((a, b) => b.dibuat - a.dibuat)
    .map((j) => ({ ...j }));
}

/** Ringkasan antrean (untuk health/monitoring). */
export function statistikJob() {
  return { total: jobs.size, aktif, menunggu: antrean.length, konkurensi: KONKUREN };
}

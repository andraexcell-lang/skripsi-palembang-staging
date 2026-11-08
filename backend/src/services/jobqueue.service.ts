/*
 * Antrean TUGAS di dalam proses (in-memory job queue) + STATE OPSIONAL DI REDIS.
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
 * Bila `REDIS_URL` diisi (ioredis sudah tersedia), status tugas dipersistenkan:
 *  - hasil/riwayat bertahan saat backend restart (tugas yang terhenti ditandai gagal
 *    + kreditnya direfund sekali),
 *  - instance lain bisa MELIHAT & MEMBATALKAN tugas (state + pub/sub bersama),
 *  - kuota per user tetap dihitung per instance (lihat catatan di statistikJob).
 * Eksekusi tetap di instance yang menerima tugas (closure tidak diserialisasi).
 * Tanpa REDIS_URL, semuanya kembali murni in-memory seperti sebelumnya.
 */

import { addCredits } from './credits.service';
import {
  RefundJob, simpanRekaman, muatSemuaRekaman, ambilRekaman, tandaiBatalRedis,
  langgananBatal, refundSekali,
} from './jobstore.service';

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
  /** Percobaan yang sudah dijalankan (1..maksPercobaan+1). */
  percobaan?: number;
  /** Jumlah retry otomatis yang diizinkan (di luar percobaan pertama). */
  maksPercobaan?: number;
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
  /** Jumlah retry otomatis bila tugas melempar galat (default env JOB_RETRY / 1). */
  retry?: number;
  /** Refund otomatis sekali saat tugas gagal/dibatalkan/terhenti restart. */
  refund?: RefundJob;
  /** Dipanggil SEKALI bila tugas berakhir 'gagal' atau 'dibatal' (mis. refund kredit). */
  onGagal?: () => void | Promise<void>;
}

const jobs = new Map<string, InfoJob>();
const tugasMap = new Map<string, Tugas>();
const gagalCbMap = new Map<string, () => void | Promise<void>>();
const refundMap = new Map<string, RefundJob>();
const batalMap = new Set<string>();
const antrean: string[] = [];

const KONKUREN = Math.max(1, parseInt(process.env.JOB_CONKURENSI || '2', 10));
const TTL_SELESAI = Math.max(60_000, parseInt(process.env.JOB_TTL_MS || String(30 * 60 * 1000), 10));
/** 0 = tanpa batas. Default 5 tugas aktif per user. */
const MAKS_PER_USER = Math.max(0, parseInt(process.env.JOB_MAKS_PER_USER || '5', 10));
const RETRY_DEFAULT = Math.max(0, parseInt(process.env.JOB_RETRY || '1', 10));
const RETRY_JEDA_MS = Math.max(200, parseInt(process.env.JOB_RETRY_JEDA_MS || '1200', 10));
const RETRY_MAKS = Math.max(5, parseInt(process.env.JOB_RETRY_MAKS || '5', 10));
let aktif = 0;

/** Status akhir (tak akan berubah lagi). */
const terminal = (s: StatusJob) => s === 'selesai' || s === 'gagal' || s === 'dibatal';

/** Salinan publik tanpa detail internal. */
function publik(j: InfoJob): InfoJob {
  const { ...salin } = j;
  return salin;
}

/** Buang tugas yang sudah berakhir lebih lama dari TTL. */
function bersihkan() {
  const batas = Date.now() - TTL_SELESAI;
  for (const [id, j] of jobs) {
    if (terminal(j.status) && j.diperbarui < batas) {
      jobs.delete(id); tugasMap.delete(id); gagalCbMap.delete(id); refundMap.delete(id); batalMap.delete(id);
    }
  }
}

/** Simpan snapshot ke Redis (best-effort, tanpa menunggu). */
function persist(id: string) {
  const j = jobs.get(id);
  if (j) void simpanRekaman(publik(j), refundMap.get(id));
}

async function panggilGagal(id: string) {
  // Refund deklaratif diprioritaskan (idempoten lintas restart berkat refundSekali).
  const ref = refundMap.get(id);
  if (ref) {
    refundMap.delete(id);
    if (await refundSekali(ref.ref)) {
      try { await addCredits(ref.userId, ref.jumlah, ref.ref); } catch { /* refund tak boleh menjatuhkan antrean */ }
    }
    return;
  }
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
    persist(id);
    void (async () => {
      const maks = Math.max(1, Math.min(RETRY_MAKS, (info.maksPercobaan ?? RETRY_DEFAULT) + 1));
      let hasil: any;
      let galatTerakhir: any;
      for (let attempt = 1; attempt <= maks; attempt++) {
        const jm = jobs.get(id);
        if (jm) { jm.percobaan = attempt; jm.diperbarui = Date.now(); }
        try {
          hasil = await tugas({
            set: (p, l) => {
              const jj = jobs.get(id);
              if (!jj) return;
              jj.progress = Math.max(0, Math.min(100, Math.round(p)));
              if (l) jj.label = l;
              jj.diperbarui = Date.now();
              persist(id);
            },
            dibatal: () => batalMap.has(id),
          });
          galatTerakhir = undefined;
          break;
        } catch (e: any) {
          galatTerakhir = e;
          const jj = jobs.get(id);
          if (jj) {
            jj.percobaan = attempt;
            jj.diperbarui = Date.now();
            if (batalMap.has(id) || jj.status === 'dibatal') persist(id);
          }
          const dibatalkan = batalMap.has(id) || jj?.status === 'dibatal';
          if (dibatalkan || attempt >= maks) break;
          const jj2 = jobs.get(id);
          if (jj2) { jj2.label = `Percobaan ulang ${attempt + 1}/${maks}...`; jj2.diperbarui = Date.now(); persist(id); }
          await new Promise((r) => setTimeout(r, RETRY_JEDA_MS * attempt));
          if (batalMap.has(id)) break;
        }
      }
      const jj = jobs.get(id);
      if (jj) {
        if (batalMap.has(id) || jj.status === 'dibatal') {
          jj.status = 'dibatal'; jj.label = 'Dibatalkan';
        } else if (galatTerakhir) {
          jj.status = 'gagal'; jj.label = 'Gagal'; jj.error = galatTerakhir?.message || String(galatTerakhir);
        } else {
          jj.status = 'selesai'; jj.progress = 100; jj.label = 'Selesai'; jj.hasil = hasil;
        }
        jj.diperbarui = Date.now();
        persist(id);
      }
      try {
        const jj2 = jobs.get(id);
        if (jj2 && (jj2.status === 'gagal' || jj2.status === 'dibatal')) await panggilGagal(id);
      } finally {
        aktif--;
        batalMap.delete(id);
        bersihkan();
        jalankanBerikut();
      }
    })();
  }
}

/** Tambahkan tugas ke antrean. Melempar `KUOTA_ANTREAN` bila kuota user penuh. */
export function antreJob(meta: MetaJob, tugas: Tugas): InfoJob {
  bersihkan();
  if (meta.userId && MAKS_PER_USER > 0) {
    const aktifUser = [...jobs.values()].filter((j) => j.userId === meta.userId && !terminal(j.status)).length;
    if (aktifUser >= MAKS_PER_USER) {
      const err: any = new Error(`Terlalu banyak tugas aktif (maks ${MAKS_PER_USER}). Tunggu salah satu selesai atau batalkan dulu.`);
      err.code = 'KUOTA_ANTREAN';
      err.maks = MAKS_PER_USER;
      throw err;
    }
  }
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
    percobaan: 0,
    maksPercobaan: Math.max(0, Math.min(RETRY_MAKS, meta.retry ?? RETRY_DEFAULT)),
  };
  jobs.set(id, info);
  tugasMap.set(id, tugas);
  if (meta.refund) refundMap.set(id, meta.refund);
  if (meta.onGagal) gagalCbMap.set(id, meta.onGagal);
  antrean.push(id);
  persist(id);
  jalankanBerikut();
  return publik(info);
}

/** Ambil satu tugas (publik, lengkap dengan `hasil`) berdasarkan id. */
export function ambilJob(id: string): InfoJob | undefined {
  const j = jobs.get(id);
  return j ? publik(j) : undefined;
}

/** Ambil dari memori, lalu fallback ke Redis (tugas milik instance lain/restart). */
export async function ambilJobAsync(id: string): Promise<InfoJob | undefined> {
  const lokal = ambilJob(id);
  if (lokal) return lokal;
  const rec = await ambilRekaman(id);
  return rec ? publik(rec.info) : undefined;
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
  if (terminal(info.status)) return publik(info);
  if (info.status === 'menunggu') {
    const i = antrean.indexOf(id);
    if (i >= 0) antrean.splice(i, 1);
    info.status = 'dibatal';
    info.label = 'Dibatalkan';
    info.diperbarui = Date.now();
    persist(id);
    void tandaiBatalRedis(id);
    void panggilGagal(id);
  } else {
    batalMap.add(id);
    info.label = 'Membatalkan...';
    info.diperbarui = Date.now();
    persist(id);
    void tandaiBatalRedis(id);
  }
  return publik(info);
}

export interface FilterJob { proyekId?: string; userId?: string; aktif?: boolean; tipe?: string; }

function cocok(j: InfoJob, filter: FilterJob): boolean {
  return (!filter.proyekId || j.proyekId === filter.proyekId)
    && (!filter.userId || j.userId === filter.userId)
    && (!filter.tipe || j.tipe === filter.tipe)
    && (!filter.aktif || j.status === 'menunggu' || j.status === 'berjalan');
}

/**
 * Daftar tugas, terbaru dulu. `aktif=true` → hanya menunggu/berjalan.
 * `hasil` besar (mis. base64 PPT) sengaja DIBUANG dari daftar — ambil per tugas
 * lewat `ambilJob`/`ambilJobAsync`.
 */
export function daftarJob(filter: FilterJob = {}): InfoJob[] {
  bersihkan();
  return [...jobs.values()]
    .filter((j) => cocok(j, filter))
    .sort((a, b) => b.dibuat - a.dibuat)
    .map(({ hasil: _hasil, ...rest }) => ({ ...rest }));
}

/** Versi lintas instance: gabungkan memori + rekaman Redis. */
export async function daftarJobAsync(filter: FilterJob = {}): Promise<InfoJob[]> {
  const peta = new Map<string, InfoJob>();
  for (const j of daftarJob(filter)) peta.set(j.id, j);
  for (const rec of await muatSemuaRekaman()) {
    if (!peta.has(rec.info.id) && cocok(rec.info, filter)) {
      const { hasil: _hasil, ...rest } = rec.info;
      peta.set(rec.info.id, rest as InfoJob);
    }
  }
  return [...peta.values()].sort((a, b) => b.dibuat - a.dibuat);
}

/** Ringkasan antrean (untuk health/monitoring). */
export function statistikJob() {
  let dibatal = 0;
  for (const j of jobs.values()) if (j.status === 'dibatal') dibatal++;
  return {
    total: jobs.size, aktif, menunggu: antrean.length, dibatal,
    konkurensi: KONKUREN, kuotaPerUser: MAKS_PER_USER, retry: RETRY_DEFAULT,
  };
}

/**
 * Dipanggil sekali saat boot (setelah env dimuat). Memulihkan tugas dari Redis:
 *  - tugas terminal → riwayat/hasil kembali tersedia;
 *  - tugas menunggu/berjalan → ditandai gagal (server restart) + refund sekali.
 * Tanpa REDIS_URL fungsi ini no-op.
 */
export async function siapkanAntrean(): Promise<void> {
  const rekanan = await muatSemuaRekaman();
  let dipulihkan = 0;
  let direfund = 0;
  for (const rec of rekanan) {
    if (jobs.has(rec.info.id)) continue;
    const info = publik(rec.info);
    const terbengkalai = !terminal(info.status);
    if (terbengkalai) {
      info.status = 'gagal';
      info.label = 'Gagal (server restart)';
      info.error = 'Tugas terhenti karena server restart sebelum selesai. Silakan jalankan ulang.';
      info.diperbarui = Date.now();
      if (rec.refund && await refundSekali(rec.refund.ref)) {
        try { await addCredits(rec.refund.userId, rec.refund.jumlah, rec.refund.ref); direfund++; } catch { /* abaikan */ }
      }
      await simpanRekaman(info);
    }
    jobs.set(info.id, info);
    dipulihkan++;
  }
  await langgananBatal((id) => {
    const j = jobs.get(id);
    if (!j || terminal(j.status)) return;
    if (j.status === 'menunggu') {
      const i = antrean.indexOf(id);
      if (i >= 0) antrean.splice(i, 1);
      j.status = 'dibatal';
      j.label = 'Dibatalkan';
      j.diperbarui = Date.now();
      persist(id);
      void panggilGagal(id);
    } else {
      batalMap.add(id);
      j.label = 'Membatalkan...';
      j.diperbarui = Date.now();
      persist(id);
    }
  });
  if (rekanan.length) {
    console.log(`[jobqueue] ${dipulihkan} rekaman dipulihkan dari Redis${direfund ? `, ${direfund} refund restart` : ''}.`);
  }
}
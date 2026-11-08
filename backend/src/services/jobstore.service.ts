/*
 * Penyimpanan status tugas antrean secara OPSIONAL di Redis (ioredis).
 *
 * Tujuan:
 *  - Tugas & hasilnya tidak hilang saat backend restart (state dipulihkan saat boot).
 *  - Instance lain dapat MELIHAT & MEMBATALKAN tugas (state bersama + pub/sub batal).
 *  - Dedupe/kuota dapat dicek lintas instance.
 *
 * Catatan penting: EKSEKUSI tugas tetap berjalan di instance yang menerimanya
 * (fungsi tugas adalah closure, tidak bisa diserialisasi). Redis di sini adalah
 * lapisan state/koordinasi; bukan worker terdistribusi penuh. Bila REDIS_URL tidak
 * diisi, semua fungsi menjadi no-op dan antrean tetap in-memory seperti sebelumnya.
 */
import type { InfoJob } from './jobqueue.service';

export interface RefundJob { userId: string; jumlah: number; ref: string }
export interface RekamanJob { info: InfoJob; refund?: RefundJob }

const PREFIX = 'antre:';
const KEY_INDEX = `${PREFIX}index`;
const KEY_JOB = (id: string) => `${PREFIX}job:${id}`;
const KEY_BATAL = (id: string) => `${PREFIX}batal:${id}`;
const KEY_REFUND = (ref: string) => `${PREFIX}refund:${ref}`;
const CH_BATAL = `${PREFIX}batal`;

const TTL_TERMINAL_MS = Math.max(60_000, parseInt(process.env.JOB_TTL_MS || String(30 * 60 * 1000), 10));
const TTL_KUNCI_MS = 7 * 24 * 60 * 60 * 1000;

let klienPromise: Promise<any | null> | null = null;
let nonaktif = false;
let sudahPeringatkan = false;

async function klien(): Promise<any | null> {
  if (!process.env.REDIS_URL || nonaktif) return null;
  if (!klienPromise) {
    klienPromise = (async () => {
      try {
        const mod: any = await import('ioredis');
        const Redis = mod.default || mod.Redis;
        const r = new Redis(process.env.REDIS_URL, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          retryStrategy: (times: number) => Math.min(times * 500, 5000),
        });
        r.on('error', (e: any) => {
          if (!sudahPeringatkan) {
            sudahPeringatkan = true;
            console.warn('[jobstore] Redis bermasalah → fallback in-memory:', e?.message || e);
          }
        });
        await r.connect();
        console.log('[jobstore] Redis aktif — status tugas dipersistenkan.');
        return r;
      } catch (e: any) {
        nonaktif = true;
        console.warn('[jobstore] REDIS_URL diisi tetapi koneksi gagal → fallback in-memory:', e?.message || e);
        return null;
      }
    })();
  }
  return klienPromise;
}

function terminal(s: string) {
  return s === 'selesai' || s === 'gagal' || s === 'dibatal';
}

/** true bila Redis dikonfigurasi & (setidaknya) belum dinyatakan gagal. */
export function redisSiap(): boolean {
  return !!process.env.REDIS_URL && !nonaktif;
}

/** Simpan snapshot tugas (best-effort; kegagalan tidak boleh mengganggu antrean). */
export async function simpanRekaman(info: InfoJob, refund?: RefundJob): Promise<void> {
  const r = await klien();
  if (!r) return;
  try {
    const ttl = terminal(info.status) ? TTL_TERMINAL_MS : 0;
    const key = KEY_JOB(info.id);
    const isi = JSON.stringify({ info, refund } satisfies RekamanJob);
    if (ttl) await r.set(key, isi, 'PX', ttl);
    else await r.set(key, isi);
    await r.zadd(KEY_INDEX, info.dibuat, info.id);
    // Buang id kedaluwarsa dari indeks (murah, hanya saat ditulis).
    await r.zremrangebyscore(KEY_INDEX, 0, Date.now() - TTL_TERMINAL_MS);
  } catch { /* best-effort */ }
}

/** Muat semua rekaman yang masih tersimpan. */
export async function muatSemuaRekaman(): Promise<RekamanJob[]> {
  const r = await klien();
  if (!r) return [];
  try {
    const ids: string[] = await r.zrange(KEY_INDEX, 0, -1);
    if (!ids.length) return [];
    const raw: (string | null)[] = await r.mget(ids.map(KEY_JOB));
    const hasil: RekamanJob[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (!raw[i]) { await r.zrem(KEY_INDEX, ids[i]); continue; }
      try { hasil.push(JSON.parse(raw[i] as string)); } catch { /* lewati rusak */ }
    }
    return hasil;
  } catch { return []; }
}

/** Ambil satu rekaman (dari Redis) bila tidak ada di memori instance ini. */
export async function ambilRekaman(id: string): Promise<RekamanJob | undefined> {
  const r = await klien();
  if (!r) return undefined;
  try {
    const raw = await r.get(KEY_JOB(id));
    return raw ? JSON.parse(raw) : undefined;
  } catch { return undefined; }
}

/** Tandai permintaan batal lintas instance + broadcast ke runner yang memegang tugas. */
export async function tandaiBatalRedis(id: string): Promise<void> {
  const r = await klien();
  if (!r) return;
  try {
    await r.set(KEY_BATAL(id), '1', 'PX', TTL_KUNCI_MS);
    await r.publish(CH_BATAL, id);
  } catch { /* best-effort */ }
}

/** Berlangganan sinyal batal lintas instance. */
export async function langgananBatal(cb: (id: string) => void): Promise<void> {
  const r = await klien();
  if (!r) return;
  try {
    const sub = r.duplicate({ lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
    sub.on('error', () => { /* diamkan */ });
    await sub.connect();
    await sub.subscribe(CH_BATAL);
    sub.on('message', (_ch: string, id: string) => { if (id) cb(id); });
  } catch { /* best-effort */ }
}

/**
 * Klaim hak refund sekali saja (idempoten lintas instance/restart).
 * Mengembalikan true bila pemanggil HARUS melakukan refund.
 */
export async function refundSekali(ref: string): Promise<boolean> {
  const r = await klien();
  if (!r) return true; // tanpa Redis: biarkan pemanggil (single instance) melakukan refund
  try {
    const ok = await r.set(KEY_REFUND(ref), '1', 'NX', 'PX', TTL_KUNCI_MS);
    return ok === 'OK';
  } catch { return false; } // ragu → jangan refund ganda
}

/** Kunci dedupe singkat lintas instance (NX). */
export async function kunciSekali(kunci: string, ttlMs = 60_000): Promise<boolean> {
  const r = await klien();
  if (!r) return true;
  try {
    return (await r.set(`${PREFIX}kunci:${kunci}`, '1', 'NX', 'PX', ttlMs)) === 'OK';
  } catch { return true; }
}
/*
 * Notifikasi lintas-tab untuk tugas antrean (job queue).
 *
 * Ketika sebuah tab menyelesaikan / menggagalkan / membatalkan tugas, tab lain
 * yang menampilkan proyek yang sama tidak tahu apa-apa sampai ia mem-poll
 * sendiri. Util ini menyiarkan peristiwa TERMINAL ke tab lain di peramban yang
 * sama supaya tab tersebut bisa menyegarkan tampilan lebih cepat:
 *   - utamanya lewat `BroadcastChannel` (cepat, tanpa I/O),
 *   - cadangan `localStorage` + event `storage` bila BroadcastChannel tak ada.
 *
 * Tab PENGIRIM tidak menerima pesannya sendiri: baik BroadcastChannel maupun
 * event `storage` tidak mengirim balik ke tab asal — jadi tidak ada loop.
 * Semua operasi defensif: kegagalan (peramban lama, storage penuh) tidak boleh
 * mengganggu alur utama.
 */

export interface PeristiwaJob {
  /** id tugas (job_…) */
  id: string;
  /** proyek terkait — penerima menyaring agar hanya menyegarkan proyek yang relevan */
  proyekId?: string;
  /** tipe tugas, mis. `bab:bab4`, `olah:spss`, `ppt` */
  tipe?: string;
  status: 'selesai' | 'gagal' | 'dibatal';
  /** epoch ms saat peristiwa dibuat */
  waktu: number;
}

export type PendengarJob = (p: PeristiwaJob) => void;

const NAMA_KANAL = 'sp:job-terminal';
const KUNCI_STORAGE = 'sp:job-terminal:terakhir';

const pendengar = new Set<PendengarJob>();
let kanal: BroadcastChannel | null = null;
let kanalDicoba = false;
let storageSiap = false;

function sebar(p: PeristiwaJob) {
  for (const cb of pendengar) {
    try { cb(p); } catch { /* satu pendengar gagal tak boleh menghentikan lainnya */ }
  }
}

/** Pasang sekali listener `storage` sebagai cadangan lintas-tab. */
function pastikanStorage() {
  if (storageSiap || typeof window === 'undefined') return;
  storageSiap = true;
  try {
    window.addEventListener('storage', (e) => {
      if (e.key !== KUNCI_STORAGE || !e.newValue) return;
      try {
        const p = JSON.parse(e.newValue) as PeristiwaJob;
        if (p && typeof p.id === 'string') sebar(p);
      } catch { /* abaikan */ }
    });
  } catch { /* abaikan */ }
}

/** Buat kanal sekali (bila didukung). */
function ambilKanal(): BroadcastChannel | null {
  if (kanalDicoba) return kanal;
  kanalDicoba = true;
  try {
    if (typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function') {
      kanal = new window.BroadcastChannel(NAMA_KANAL);
      kanal.onmessage = (e: MessageEvent) => {
        const p = e.data as PeristiwaJob;
        if (p && typeof p === 'object' && typeof p.id === 'string') sebar(p);
      };
    }
  } catch { kanal = null; }
  return kanal;
}

/**
 * Siarkan peristiwa terminal tugas ke tab lain. Aman dipanggil berkali-kali.
 * Dilewati total di lingkungan tanpa `window` (SSR).
 */
export function siarkanJob(p: Omit<PeristiwaJob, 'waktu'> & { waktu?: number }) {
  if (typeof window === 'undefined') return;
  const peristiwa: PeristiwaJob = { waktu: Date.now(), ...p };
  pastikanStorage();
  const k = ambilKanal();
  if (k) {
    try { k.postMessage(peristiwa); return; } catch { /* jatuh ke cadangan storage */ }
  }
  try { window.localStorage.setItem(KUNCI_STORAGE, JSON.stringify(peristiwa)); } catch { /* penuh/diblokir */ }
}

/** Berlangganan peristiwa terminal dari tab lain. Kembalikan fungsi berhenti. */
export function langgananJob(cb: PendengarJob): () => void {
  if (typeof window === 'undefined') return () => {};
  pastikanStorage();
  ambilKanal();
  pendengar.add(cb);
  return () => { pendengar.delete(cb); };
}

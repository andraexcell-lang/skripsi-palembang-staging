/**
 * Pemetaan nama variabel per proyek — GENERIK untuk semua proyek Tridinanti.
 *
 * Nama variabel TIDAK boleh di-hardcode ke satu proyek. Sumber utama:
 * `content.referensiPool.model` (hasil parse judul oleh mesin referensi);
 * cadangan: `parseModelJudul(judul)`. Dipakai oleh jalur EKSPOR (DOCX) dan
 * generator prompt agar seluruh naskah konsisten dengan judul proyek.
 */

import { parseModelJudul, type ModelPenelitian } from './referensiJurnal';

export type VariabelTampil = { kode: string; nama: string };

export type PetaVariabel = {
  model: ModelPenelitian | null;
  /** Variabel bebas berurutan (X1, X2, …). */
  x: VariabelTampil[];
  /** Nama variabel terikat (Title Case). */
  y: string;
  /** Nama variabel mediasi/intervening (Title Case) atau null. */
  z: string | null;
  /** Peta kode → nama tampil, mis. { X1: 'Budaya Kerja Digital', Y: 'Kinerja ASN', Z: '…' }. */
  nama: Record<string, string>;
  /** true bila model dikenali dari judul. */
  ada: boolean;
};

/** Singkatan yang tetap HURUF BESAR di tengah nama variabel. */
const AKRONIM = new Set([
  'ASN', 'POS', 'TI', 'EE', 'KNF', 'HRD', 'PT', 'CV', 'SDM', 'PNS', 'PPPK', 'TNI',
  'POLRI', 'BUMN', 'UMKM', 'CSR', 'KIP', 'NIK', 'DKI', 'DIY', 'ROI', 'KPI', 'SOP',
  'IT', 'HR', 'MSDM', 'PLS', 'SEM', 'SPSS', 'UU', 'PERDA', 'APBD', 'APBN', 'PDAM',
  'BUMD', 'RSUD', 'BPJS', 'PKB', 'PBB', 'ESDM', 'BPS', 'BMKG', 'CPNS', 'OPD', 'KUA',
]);

/** Kata sambung yang tetap huruf kecil (kecuali di awal nama). */
const KECIL = new Set([
  'dan', 'di', 'ke', 'dari', 'yang', 'untuk', 'pada', 'dengan', 'melalui',
  'terhadap', 'atau', 'serta', 'sebagai', 'dalam', 'oleh', 'demi', 'bagi', 'juga',
  'secara', 'antara',
]);

/** "BUDAYA KERJA DIGITAL" → "Budaya Kerja Digital"; "KINERJA ASN" → "Kinerja ASN". */
export function titleCaseNama(s: string): string {
  const kata = String(s || '').trim().replace(/\s+/g, ' ').split(' ');
  return kata.map((w, i) => {
    if (!w) return w;
    const inti = w.replace(/[^A-Za-z0-9]/g, '');
    if (!inti) return w;
    if (AKRONIM.has(inti.toUpperCase())) return w.toUpperCase();
    if (/[0-9]/.test(w)) return w;
    const lc = w.toLowerCase();
    if (i > 0 && KECIL.has(lc)) return lc;
    return w.charAt(0).toUpperCase() + lc.slice(1);
  }).join(' ');
}

/** Ambil model penelitian proyek (referensiPool.model → parseModelJudul(judul)). */
export function modelProyek(p: any): ModelPenelitian | null {
  const m = p?.content?.referensiPool?.model;
  let jd: ModelPenelitian | null = null;
  try {
    const judul = String(p?.judul || '');
    if (judul) jd = parseModelJudul(judul);
  } catch { /* abaikan */ }
  if (m && Array.isArray(m.x) && m.x.length && m.y) {
    // Model tersimpan tanpa variabel mediasi padahal judul menyiratkan mediasi
    // ("… memediasi/memoderasi …") → pakai hasil parse judul yang lengkap.
    if (!m.m && jd?.m) return jd;
    return m as ModelPenelitian;
  }
  return jd;
}

/** Peta nama variabel tampil untuk sebuah proyek. */
export function petaVariabelProyek(p: any): PetaVariabel {
  const model = modelProyek(p);
  const nama: Record<string, string> = {};
  const x: VariabelTampil[] = [];
  if (model) {
    for (const v of model.x) {
      const kode = String(v.kode || '').toUpperCase();
      if (!kode) continue;
      const nm = titleCaseNama(v.nama);
      nama[kode] = nm;
      x.push({ kode, nama: nm });
    }
    if (model.y) nama.Y = titleCaseNama(model.y);
    if (model.m) nama.Z = titleCaseNama(model.m);
  }
  return { model, x, y: nama.Y || '', z: nama.Z || null, nama, ada: !!model };
}

/** Awalan kode butir kuesioner dari nama variabel ("Kompensasi Non Finansial" → "KNF"). */
export function awalanKode(nama: string, kodeFallback = ''): string {
  const inti = String(nama || '').split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ''))
    .filter((w) => w && !KECIL.has(w.toLowerCase()));
  const aw = inti.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
  return aw || String(kodeFallback || '').toUpperCase();
}

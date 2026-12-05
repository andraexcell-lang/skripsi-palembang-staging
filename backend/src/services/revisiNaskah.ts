/**
 * Revisi naskah deterministik (11 poin penyesuaian owner).
 *
 * Diterapkan saat EKSPOR (dan dapat dipakai ulang) agar naskah final DOCX
 * selalu memenuhi aturan tanpa bergantung pada kepatuhan model bahasa:
 *  1. paragraf 3–5 baris (rapikanParagraf) — panjang baris ditaksir dari
 *     lebar teks A4 Tridinanti (margin 3,5/3,0 cm, TNR 12, spasi 1,5).
 *  4. sapu frasa terlarang (SapuFrasaTerlarang).
 *  5. 1.3 Pembatasan Masalah → 2 paragraf mengalir.
 *  6. indikator Bab II tanpa "Saya" (tanpaSaya).
 *  8. buang kalimat non-definisi (moderasi) & glitch Arab.
 * 10. buang narasi setelah tabel "Hasil Penelitian yang Relevan".
 *  3. bodynote APA 7 versi Inggris (& / et al.).
 *
 * Nama variabel TIDAK di-hardcode di modul ini — panjang efektif simbol
 * (X1/X2/Y/Z) ditaksir dari peta nama proyek via `setNamaVariabelProyek()`.
 */

import { petaVariabelProyek } from './variabelProyek';

/** Peta kode simbol → nama tampil (dipakai `panjangEfektif`). */
let NAMA_VAR: Record<string, string> = {};

/** Setel peta nama variabel proyek (dipanggil `terapkanRevisiNaskah`). */
export function setNamaVariabelProyek(map: Record<string, string>): void {
  NAMA_VAR = map && typeof map === 'object' ? map : {};
}

/** Hilangkan imbuhan "Saya " di awal indikator → jadikan frasa (pokok 6). */
export function tanpaSaya(teks: string): string {
  const s = String(teks ?? '').trim();
  const m = s.match(/^Saya\s+([\s\S]+)$/i);
  if (m) return m[1].charAt(0).toLowerCase() + m[1].slice(1);
  return s;
}

/** Balikkan frasa indikator menjadi pernyataan kuesioner (Lampiran tetap kalimat). */
export function pernyataanKuesioner(frasa: string): string {
  const s = String(frasa ?? '').trim();
  if (!s) return s;
  if (/^[a-z]/.test(s)) return `Saya ${s}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Buang semua karakter/skrip Arab (glitch transliterasi, pokok 8). */
function buangGlitchArab(t: string): string {
  return t.replace(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g, '');
}

/**
 * Sinkronkan sufiks tahun kutipan dengan Daftar Pustaka. Mesin menulis Daftar
 * Pustaka tanpa sufiks ("Pereira (2023)"), sedangkan naskah kerap memakai
 * "Pereira (2023a)"/"(2023b)". Runtuhkan sufiks huruf pada tahun sehingga
 * kutipan dan Daftar Pustaka selalu sinkron (Pereira (2023a) → Pereira (2023)).
 */
export function sapuSufiksTahun(t: string): string {
  return String(t ?? '').replace(/\b((?:19|20)\d{2})[a-e](?=\b)/gi, '$1');
}

/** Pokok 4: buang frasa yang dilarang tampil di naskah. */
export function sapuFrasaTerlarang(t: string): string {
  let s = String(t ?? '');
  s = s.replace(/\bResearch gap disusun dari seluruhan jurnal pada daftar mesin referensi sebagai berikut\.?/gi,
    'Celah penelitian yang mendasari penelitian ini dapat ditelusuri sebagai berikut.');
  s = s.replace(/\s*dalam Buku Ajar Manajemen Kompensasi/gi, '');
  s = s.replace(/\s*dalam studi mereka/gi, '');
  s = s.replace(/(^|[\s(])(?:misalnya|mis)\.[ \t]*/gim, '$1');
  s = s.replace(/(^|[\s(])(?:misalnya|mis)\s+/gim, '$1');
  // Istilah internal mesin ("mesin referensi") tidak boleh tampil di naskah.
  s = s.replace(/daftar\s+jurnal\s+mesin\s+referensi/gi, 'daftar 21 jurnal acuan');
  s = s.replace(/daftar\s+mesin\s+referensi/gi, 'daftar jurnal acuan');
  s = s.replace(/mesin\s+referensi/gi, 'jurnal acuan');
  return s;
}

/**
 * Himpunan nama keluarga (surname) yang dikenal dari pool referensi + unggahan.
 * Dipakai agar nama keluarga dua kata ("Mega Desiana") tidak dipangkas jadi
 * "Desiana", sementara nama depan ("Jorge Flores") tetap jadi "Flores".
 */
/** Apakah token berupa inisial ("L.", "L.P", "H. N.") — bukan nama kata penuh. */
function apakahInisial(w: string): boolean {
  return /^(?:[\p{Lu}]\.)*[\p{Lu}]\.?$/u.test(String(w || '').trim());
}

/**
 * Pisah satu penulis menjadi nama keluarga + nama depan. Menangani format
 * yang muncul dari metadata jurnal/buku yang berbeda:
 *  - "Family, Given"               → { fam: Family, given: Given }
 *  - "Sinambela L.P"               → { fam: Sinambela, given: L.P }   (Family + Initials)
 *  - "F. (Ferdy) Leuhery"          → { fam: Leuhery, given: F. }      (Initials + (Full) Family)
 *  - "H. N. (Hairum) Purba"        → { fam: Purba, given: H. N. }
 *  - "Jorge Flores"                → { fam: Flores, given: Jorge }    (Given Family)
 */
function pisahNamaPenulis(author: string): { fam: string; given: string } {
  let a = String(author || '').trim().replace(/\s+/g, ' ');
  a = a.replace(/^[,;&\s]+/, '').replace(/[,;&\s]+$/, '').trim();
  if (!a) return { fam: '', given: '' };
  // Nama lengkap dalam tanda kurung dibuang (mis. "(Ferdy)").
  const inti = a.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!inti) return { fam: a, given: '' };
  if (inti.includes(',')) {
    const i = inti.indexOf(',');
    return { fam: inti.slice(0, i).trim(), given: inti.slice(i + 1).trim() };
  }
  const kata = inti.split(/\s+/).filter(Boolean);
  if (kata.length <= 1) return { fam: kata[0] || inti, given: '' };
  const rest = kata.slice(1);
  // "Family Initials" tanpa koma → keluarga = token pertama.
  if (!apakahInisial(kata[0]) && rest.every(apakahInisial)) {
    return { fam: kata[0], given: rest.join(' ') };
  }
  // Umumnya "… Family" → keluarga = kata terakhir.
  return { fam: kata[kata.length - 1], given: kata.slice(0, -1).join(' ') };
}

/** Nama keluarga penulis tunggal (dipakai bodynote, himpunan nama & dedup). */
export function keluargaDariPenulis(author: string): string {
  return pisahNamaPenulis(author).fam;
}

function himpunanNamaKeluarga(p: any): Set<string> {
  const set = new Set<string>();
  const tambah = (authors: string) => {
    for (const seg of String(authors || '').split(';')) {
      const s = seg.trim().replace(/\s+/g, ' ');
      if (!s) continue;
      const fam = keluargaDariPenulis(s);
      if (fam && fam.length >= 2) set.add(fam.toLowerCase());
    }
  };
  const pool = p?.content?.referensiPool;
  if (pool) {
    for (const j of (Array.isArray(pool.jurnal) ? pool.jurnal : [])) tambah(j?.authors);
    for (const arr of Object.values(pool.bukuPerVar || {})) {
      for (const b of (Array.isArray(arr) ? arr : []) as any[]) tambah(b?.authors);
    }
    for (const d of Object.values(pool.dimSource || {})) {
      const m = String((d as any)?.label || '').match(/^(.+?)\s*\(\d{4}\)/);
      if (m) tambah(m[1]);
    }
  }
  for (const r of (Array.isArray(p?.identitas?.refs) ? p.identitas.refs : [])) tambah(r?.authors);
  return set;
}

/**
 * Pokok 3 (revisi owner): bodynote APA 7 versi Inggris — 1 penulis
 * "Flores (2023)", 2 penulis "Marcelina & Archianti (2024)", 3+ penulis
 * "Dukhaykh et al. (2026)". Menangani nama depan ("Jorge Flores"), daftar
 * berpemisah titik-koma ("Dukhaykh, Suad; Al-Humaid, Norah; Al-Ajlan, Nojoud"),
 * dan kata pengantar ("Menurut …") yang tidak ikut dipangkas.
 */
export function bodynoteInggris(t: string, families?: Set<string>): string {
  let s = String(t ?? '');
  const famSet = families instanceof Set ? families : new Set<string>();
  const kenal = (x: string) => famSet.has(String(x).toLowerCase().replace(/\s+/g, ' ').trim());
  // Token nama: kata berkapital (boleh berhyphen / inisial "O.") atau
  // nama lengkap dalam tanda kurung "(Ferdy)".
  const TOK = `[\\p{Lu}](?:\\.[\\p{Lu}]?|[\\p{L}'’\\-])*`;
  const PAR = `\\([^)\\n]{1,40}\\)`;
  const ATOM = `(?:${PAR}|${TOK})`;
  // Pemisah antarnama TIDAK memuat baris baru agar tak melintasi baris tabel.
  const SEP = `(?:[ \\t]*[,;][ \\t]*(?:(?:dan|serta|and|dkk|&)[ \\t]+)?|[ \\t]+(?:dan|serta|and)[ \\t]+|[ \\t]*&[ \\t]*|[ \\t]+)`;
  const RUN = `${ATOM}(?:${SEP}${ATOM}){0,16}`;
  // Kata pengantar sitasi yang bukan bagian nama.
  const LEAD = `(?:Menurut|Berdasarkan|Sejalan|Selaras|Seperti|Adapun|Sedangkan|Namun|Sementara|Penelitian|Hasil|Studi|Kajian|Temuan|Data|Uji|Analisis|Teori|Sumber|Tabel|Gambar|Para|Buku|Contoh|Misalnya)`;
  // Nama keluarga dari satu penulis (format "Family, Given", "Family Initials",
  // "Initials (Full) Family", atau "Given Family").
  const surname = (author: string): string => {
    const a = String(author || '').trim().replace(/\s+/g, ' ');
    if (!a) return '';
    if (kenal(a)) return a;
    return keluargaDariPenulis(a);
  };
  // Normalisasi daftar penulis → APA 7 (1, 2 pakai "&", 3+ jadi "et al.").
  const rapikan = (list: string): string => {
    let body = String(list || '').trim();
    let lead = '';
    const ml = body.match(new RegExp(`^((?:${LEAD})[ \\t]+)*`, 'u'));
    if (ml && ml[1]) { lead = ml[1]; body = body.slice(ml[1].length); }
    // Label sumber kisi-kisi "… berdasarkan Dimensi dan Indikator <penulis>"
    // BUKAN bagian nama penulis → buang sebelum normalisasi APA agar tidak
    // menghasilkan "Dimensi et al.". Tetap generik untuk tabel kisi-kisi.
    body = body
      .replace(/^(?:dimensi|indikator)\s+(?:dan|serta|&|and)\s+(?:dimensi|indikator)\s+/i, '')
      .replace(/^(?:dimensi|indikator)\s+/i, '')
      .trim();
    let nama: string[];
    if (body.includes(';')) {
      nama = body.split(';').map(surname).filter(Boolean);
    } else {
      nama = body.replace(/[ \t]*&[ \t]*/g, ', ')
        .replace(/[ \t]+(?:dan|serta|and)[ \t]+/gi, ', ')
        .split(',').map(surname).filter(Boolean);
    }
    let inti: string;
    if (!nama.length) inti = body.trim();
    else if (nama.length === 1) inti = nama[0];
    else if (nama.length === 2) inti = `${nama[0]} & ${nama[1]}`;
    else inti = `${nama[0]} et al.`;
    return `${lead}${inti}`.trim();
  };
  // 1) Kutipan naratif: "Menurut Jorge Flores (2023)", "A, B, dan C (2019)".
  s = s.replace(new RegExp(`(?:^|[\\s(])(${RUN})(?=[ \\t]*\\(\\d{4}[a-z]?\\))`, 'gu'),
    (m: string, run: string) => m.slice(0, m.length - run.length) + rapikan(run));
  // 2) Kutipan dalam kurung: "(A, B, dan C, 2019)" / "(A & B, 2019)".
  s = s.replace(new RegExp(`\\([ \\t]*(${RUN})[ \\t]*,[ \\t]*((?:19|20)\\d{2}[a-z]?)[ \\t]*\\)`, 'gu'),
    (_m: string, run: string, thn: string) => `(${rapikan(run)}, ${thn})`);
  // 3) "dkk." → "et al."; rapikan spasi ganda.
  s = s.replace(/\bdkk\.?/gi, 'et al.');
  s = s.replace(/[ \t]{2,}/g, ' ');
  return s;
}

/**
 * Daftar Pustaka APA 7: ubah penulis menjadi "Surname, I.; Surname2, I."
 * ("Dukhaykh, Suad; Al-Humaid, Norah" → "Dukhaykh, S.; Al-Humaid, N.").
 */
export function initialsApa(authors: string): string {
  const raw = String(authors || '').trim();
  if (!raw) return '';
  const inisialSatu = (fam: string, given: string): string => {
    if (!given) return fam;
    const inisial = (given.replace(/\([^)]*\)/g, ' ').match(/[\p{L}]+/gu) || [])
      .map((w) => `${w[0].toUpperCase()}.`).join(' ');
    return inisial ? `${fam}, ${inisial}` : fam;
  };
  // Pisah per penulis: ';' ("Fam, Given; Fam, Given") atau daftar koma-APA
  // ("Hair, J. F., Black, W. C., & Anderson, R. E.") yang TIDAK boleh dianggap
  // satu penulis bernama depan panjang.
  let bagian: string[];
  if (raw.includes(';')) {
    bagian = raw.split(';');
  } else {
    const grup = [...raw.matchAll(/(?:^|[,\s])([\p{Lu}][\p{L}'.\- ]*?),\s*((?:[\p{Lu}]\.\s*)+)/gu)];
    const ekor = grup.length ? raw.slice(grup[grup.length - 1].index + grup[grup.length - 1][0].length) : '';
    if (grup.length >= 2 || (grup.length === 1 && /[,&]/.test(ekor))) {
      bagian = [...raw.replace(/\s*&\s*/g, ', ').matchAll(/([\p{Lu}][\p{L}'.\- ]*?),\s*((?:[\p{Lu}]\.\s*)+)(?=\s*(?:,|$))/gu)]
        .map((m) => `${m[1].trim()}, ${m[2].trim()}`);
    } else {
      bagian = [raw];
    }
  }
  return bagian.map((seg) => {
    const s = seg.trim().replace(/^[,;&\s]+|[,;&\s]+$/g, '').trim();
    if (!s) return '';
    const { fam, given } = pisahNamaPenulis(s);
    return inisialSatu(fam, given);
  }).filter(Boolean).join('; ');
}

/** Pokok 8: buang kalimat non-definisi (relasi/moderasi) dari blok "a. Pengertian". */
function pengertianBersih(bab2: string): string {
  const lines = String(bab2 ?? '').split('\n');
  let dalamPengertian = false;
  const keluar: string[] = [];
  for (const l of lines) {
    const t = l.trim();
    if (/^a\.\s*Pengertian\b/i.test(t)) { dalamPengertian = true; keluar.push(l); continue; }
    if (/^b\.\s*Faktor/i.test(t) || /^c\.\s*Dimensi/i.test(t)) dalamPengertian = false;
    if (!dalamPengertian || !t) { keluar.push(l); continue; }
    // Buang kalimat yang hanya melaporkan efek/moderasi antarvariabel.
    const kalimat = pecahKalimat(t).filter((s) => !/\bmemoderasi\b/i.test(s));
    keluar.push(kalimat.join(' ').replace(/\s{2,}/g, ' ').trim());
  }
  return keluar.join('\n');
}

/** Pisah kalimat dengan perlindungan singkatan umum. */
export function pecahKalimat(t: string): string[] {
  const prot = String(t ?? '')
    .replace(/\b(et al|dkk|dsb|dll|No|Vol|hlm|Gambar|Tabel|Prof|Dr|Ir|Hj|vs|etc)\.(\s)/gi, '$1\u0000$2')
    .replace(/\b([A-Z])\.(\s+[A-Z])/g, '$1\u0000$2');
  return prot.split(/(?<=[.!?])\s+/).map((s) => s.replace(/\u0000/g, '.').trim()).filter(Boolean);
}

/** Pokok 6: indikator pada blok "c. Dimensi dan Indikator" dijadikan frasa. */
function indikatorTanpaSaya(bab2: string): string {
  const lines = String(bab2 ?? '').split('\n');
  let dalam = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^c\.\s*Dimensi dan Indikator/i.test(t)) { dalam = true; continue; }
    // Hanya label sub-bagian yang menutup blok — BUKAN indikator "b. Saya …".
    if (dalam && (/^\d+\.\d/.test(t) || /^[a-d]\.\s+(?:Pengertian|Faktor|Dimensi|Definisi)\b/i.test(t))) dalam = false;
    if (!dalam) continue;
    const m = lines[i].match(/^(\s*[a-e]\.\s+)(Saya\s+[\s\S]+)$/);
    if (m) lines[i] = m[1] + tanpaSaya(m[2]);
  }
  return lines.join('\n');
}

/** Owner: sub-bab Hipotesis hanya memuat baris H1–H7 (persis seperti contoh),
 *  TANPA kalimat pengantar, "Sintesis teoritis", maupun "Bukti empiris".
 *  Blok yang TIDAK berisi baris "H1:"…"H7:" (mis. AI menulis pasangan
 *  "H01/Ha1" atau rumusan bernomor) dibiarkan UTUH — jangan dikosongkan. */
function buangSintesisHipotesis(bab2: string): string {
  const asli = String(bab2 ?? '');
  const lines = asli.split('\n');
  let dalam = false;
  let mulaiH = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^\d+(?:\.\d+)*\s+Hipotesis\s+Penelitian/i.test(t)) { dalam = true; continue; }
    // sub-bab berikutnya (mis. 2.5 …) atau bab baru menutup blok hipotesis
    if (dalam && (/^\d+(?:\.\d+)*\s+[A-Z]/.test(t) || /^BAB\s+[IVX]/i.test(t))) dalam = false;
    if (!dalam) continue;
    if (/^H[1-7]\s*[.:]/i.test(t)) {
      mulaiH = true;
      // Selaraskan dengan contoh owner: tanpa anotasi simbol "(X1)"/"(Y)"/"(M)".
      lines[i] = t
        .replace(/\s*\((?:X1|X2|Y|Z|M)\)/g, '')
        .replace(/[ \t]+$/, '');
      continue;
    }
    if (/^(?:Sintesis\s+teoritis|Bukti\s+empiris)\b/i.test(t)) { lines[i] = ''; continue; }
    // Buang kalimat pengantar sebelum H pertama agar isi = baris H saja.
    if (!mulaiH && t) lines[i] = '';
  }
  // Tidak ada baris H1–H7 → blok ini bukan format yang ditargetkan: biarkan utuh
  // (sebelumnya seluruh isi hipotesis terhapus karena tak ada baris "^Hn:").
  if (!mulaiH) return asli;
  return lines.join('\n');
}

/** Pokok 10: buang narasi setelah tabel "Hasil Penelitian yang Relevan". */
function buangNarasiSetelahTabelPenelitian(bab2: string): string {
  const lines = String(bab2 ?? '').split('\n');
  let head = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('|') && /Peneliti,\s*Tahun,\s*Judul/i.test(lines[i])) { head = i; break; }
  }
  if (head < 0) return bab2;
  let i = head;
  while (i < lines.length && lines[i].trim().startsWith('|')) i++;
  // pertahankan baris "Sumber:" tepat di bawah tabel
  let j = i;
  while (j < lines.length && !lines[j].trim()) j++;
  const simpanSumber = /^Sumber\s*:/i.test((lines[j] || '').trim());
  const out = lines.slice(0, simpanSumber ? j + 1 : i);
  let m = simpanSumber ? j + 1 : i;
  while (m < lines.length && !/^\s*2\.3\b/.test(lines[m]) && !/^\s*#{0,6}\s*2\.3\b/.test(lines[m])) m++;
  return [...out, '', ...lines.slice(m)].join('\n');
}

/** Pokok 5: 1.3 Pembatasan Masalah → 2 paragraf mengalir. */
function pembatasanDuaParagraf(bab1: string): string {
  const lines = String(bab1 ?? '').split('\n');
  const start = lines.findIndex((l) => /^1\.3\s+Pembatasan Masalah\s*$/i.test(l.trim()));
  if (start < 0) return bab1;
  let end = start + 1;
  while (end < lines.length && !/^1\.4\s+/.test(lines[end].trim())) end++;
  const isi: string[] = [];
  for (let i = start + 1; i < end; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (/^\d+\.\s+/.test(t)) isi.push(t.replace(/^\d+\.\s+/, '').trim());
  }
  if (isi.length < 2) return bab1; // sudah mengalir
  // Paragraf 1 = cakupan variabel; paragraf 2 = subjek + periode.
  let pisah = isi.findIndex((s) => /^subjek\b/i.test(s));
  if (pisah <= 0) pisah = Math.max(1, isi.length - 1);
  const p1 = isi.slice(0, pisah).join(' ').replace(/\s{2,}/g, ' ').trim();
  const p2 = isi.slice(pisah).join(' ').replace(/\s{2,}/g, ' ').trim();
  const hasil = [lines[start], '', p1, '', p2, ''];
  return [...lines.slice(0, start), ...hasil, ...lines.slice(end)].join('\n');
}

// ---- Pokok 1 (owner): paragraf 6–8 baris ------------------------------------
// Lebar teks Tridinanti ±14,5 cm (A4, margin kiri 3,5 / kanan 3,0 cm), TNR 12,
// spasi 1,5 → ±71 karakter/baris. Jumlah baris = ceil(karakter / 71), sehingga
// 6 baris mulai > 5×71 = 355 karakter dan 8 baris maksimal 8×71 = 568 karakter.
const MAX_BARIS = 568;
const MIN_BARIS = 356;

function isNarasi(l: string): boolean {
  const t = l.trim();
  if (!t) return false;
  if (t.startsWith('|')) return false;
  if (/^(Judul\s+(?:Tabel|Gambar)\s*:|Sumber\s*:|Catatan\s*:|BAB\b|LAMPIRAN\b|DAFTAR\b)/i.test(t)) return false;
  if (/^H[1-7]\s*[.:]/i.test(t)) return false;          // baris hipotesis, jangan digabung
  if (/^\d+(?:\.\d+)*\.?\s/.test(t)) return false;   // judul bernomor / daftar angka
  if (/^[a-e]\.\s/i.test(t)) return false;           // daftar huruf
  if (/^#{1,6}\s/.test(t)) return false;
  if (/[=Σ√λ²]/.test(t) && !/[.!?]\s*$/.test(t)) return false;
  // label/pendek tanpa tanda baca akhir bukan paragraf narasi
  if (t.length < 60 && !/[.!?]["'’”)]?$/.test(t)) return false;
  return true;
}

function isBlokNarasi(p: string): boolean {
  const baris = p.split('\n').filter((x) => x.trim());
  return baris.length === 1 && isNarasi(baris[0]);
}

// Perkiraan panjang setelah simbol variabel (X1/X2/Y/Z/M) diganti nama variabel
// di generator (Bab I/II). Dipakai agar pemecahan paragraf akurat. Bila peta nama
// proyek tersedia, panjang dihitung dari selisih (nama − simbol); bila tidak,
// memakai taksiran bawaan (panjang nama umum pada model mediasi).
const PANJANG_BAWAAN: Record<string, number> = { X1: 22, X2: 29, Y: 16, Z: 18, M: 18 };
function panjangEfektif(t: string): number {
  const s = String(t);
  let total = s.length;
  const tukar: Record<string, number> = {};
  for (const kode of Object.keys(NAMA_VAR)) {
    const nama = NAMA_VAR[kode];
    if (nama) tukar[kode] = Math.max(0, nama.length - kode.length);
  }
  for (const kode of Object.keys(NAMA_VAR).length ? Object.keys(NAMA_VAR) : Object.keys(PANJANG_BAWAAN)) {
    const n = (s.match(new RegExp(`\\b${kode}\\b`, 'g')) || []).length;
    if (!n) continue;
    const d = Object.prototype.hasOwnProperty.call(tukar, kode)
      ? tukar[kode]
      : PANJANG_BAWAAN[kode] || 0;
    total += n * d;
  }
  return total;
}

function potongKlausa(s: string): string[] {
  const out: string[] = [];
  const bagian = s.split(/(?<=[;:])\s+/);
  for (const b of bagian) {
    if (panjangEfektif(b) <= MAX_BARIS) { out.push(b); continue; }
    const koma = b.split(/(?<=,)\s+/);
    let cur = '';
    for (const k of koma) {
      if (panjangEfektif(k) > MAX_BARIS) {
        if (cur) { out.push(cur); cur = ''; }
        let w = '';
        for (const tok of k.split(' ')) {
          if (w && panjangEfektif(w + ' ' + tok) > MAX_BARIS) { out.push(w); w = tok; }
          else w = w ? `${w} ${tok}` : tok;
        }
        if (w) out.push(w);
        continue;
      }
      if (cur && panjangEfektif(cur + ' ' + k) > MAX_BARIS) { out.push(cur); cur = k; }
      else cur = cur ? `${cur} ${k}` : k;
    }
    if (cur) out.push(cur);
  }
  return out;
}

function pecahPanjang(p: string): string[] {
  const sents = pecahKalimat(p);
  const out: string[] = [];
  let cur = '';
  for (const s of sents) {
    // Kalimat tunggal terlalu panjang (tanpa titik internal) → potong per klausa/kata.
    if (panjangEfektif(s) > MAX_BARIS) {
      if (cur.trim()) { out.push(cur.trim()); cur = ''; }
      for (const c of potongKlausa(s)) out.push(c);
      continue;
    }
    if (cur && panjangEfektif(cur + ' ' + s) > MAX_BARIS) { out.push(cur.trim()); cur = s; }
    else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [p];
}

/** Susun ulang deretan paragraf narasi yang berurutan agar tiap paragraf
 *  ±6–8 baris. Paragraf dapat digabung/dipecah pada batas kalimat sehingga
 *  tidak ada paragraf yang terlalu pendek maupun terlalu panjang. */
function susunUlangNarasi(run: string[]): string[] {
  if (run.length <= 1) return run;
  // Kumpulkan unit kalimat (urutan dipertahankan); pecah kalimat yang tunggal
  // terlalu panjang agar tidak ada paragraf melebihi batas atas.
  const units: string[] = [];
  for (const p of run) {
    for (const s of pecahKalimat(p)) {
      if (panjangEfektif(s) > MAX_BARIS) units.push(...potongKlausa(s));
      else units.push(s);
    }
  }
  if (units.length <= 1) return run;
  const total = units.reduce((a, s) => a + panjangEfektif(s) + 1, 0);
  const IDEAL = Math.round((MIN_BARIS + MAX_BARIS) / 2);
  const target = Math.max(MIN_BARIS, total / Math.max(1, Math.round(total / IDEAL)));
  const out: string[] = [];
  let cur = '';
  for (const s of units) {
    if (!cur) { cur = s; continue; }
    if (panjangEfektif(cur) >= target || panjangEfektif(`${cur} ${s}`) > MAX_BARIS) {
      out.push(cur); cur = s;
    } else {
      cur = `${cur} ${s}`;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Atur ulang paragraf narasi agar tiap paragraf ±6–8 baris. */
export function rapikanParagraf(t: string): string {
  const parts = String(t ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  // Tahap 1: pecah paragraf yang kepanjangan (narasi satu baris maupun baris
  // narasi di dalam blok multi-baris).
  const blocks: string[] = [];
  for (const p of parts) {
    const baris = p.split('\n');
    if (baris.length === 1) {
      if (isNarasi(baris[0]) && panjangEfektif(p) > MAX_BARIS) blocks.push(...pecahPanjang(p));
      else blocks.push(p);
      continue;
    }
    const baru: string[] = [];
    for (const b of baris) {
      const bt = b.trim();
      if (bt && isNarasi(bt) && panjangEfektif(bt) > MAX_BARIS) baru.push(...pecahPanjang(bt));
      else baru.push(b);
    }
    blocks.push(baru.join('\n'));
  }
  // Tahap 2: susun ulang tiap "run" paragraf narasi berurutan. Judul, tabel,
  // gambar, dan blok multi-baris menjadi pemisah run sehingga tidak dilintasi.
  const out: string[] = [];
  let i = 0;
  while (i < blocks.length) {
    if (!isBlokNarasi(blocks[i])) { out.push(blocks[i]); i++; continue; }
    let j = i;
    while (j < blocks.length && isBlokNarasi(blocks[j])) j++;
    out.push(...susunUlangNarasi(blocks.slice(i, j)));
    i = j;
  }
  return out.join('\n\n');
}

/** Ganti header kisi-kisi "No. Butir Pernyataan" → "Item Pernyataan". */
export function gantiHeaderKisiKisi(t: string): string {
  return String(t ?? '')
    .replace(/No\.?\s*Butir\s+Pernyataan/gi, 'Item Pernyataan')
    .replace(/Butir\s+Pernyataan/gi, 'Item Pernyataan');
}

/**
 * Revisi owner: tambahkan hierarki penomoran pada Bab III C (3.3), D (3.4),
 * dan E (3.5) yang semula hanya label tebal tanpa nomor.
 *   3.3.x Variabel … ; 3.3.x.1 Definisi Konseptual ; 3.3.x.2 Definisi Operasional
 *   3.4.1 Sumber Data ; 3.4.2 Teknik Pengumpulan Data ; 3.4.3 Skala Pengukuran
 *   3.5.1 Evaluasi Measurement Model … (+ 3.5.1.1 … 3.5.1.3)
 *   3.5.2 Evaluasi Structural Model … (+ 3.5.2.1 … 3.5.2.5)
 */
export function nomoriBab3(t: string): string {
  const lines = String(t ?? '').split('\n');
  let seksi = '';
  let nVar = 0;
  let noVar = ''; // nomor variabel aktif (mis. "3.3.1") — dipakai label a/b/c
  const ganti = (l: string, nomor: string) => {
    const m = l.match(/^(\s*)(.*)$/);
    return `${m ? m[1] : ''}${nomor} ${m ? m[2] : l}`;
  };
  const out = lines.map((l) => {
    const s = l.trim();
    if (/^3\.3\s/.test(s)) { seksi = '3.3'; nVar = 0; noVar = ''; return l; }
    if (/^3\.4\s/.test(s)) { seksi = '3.4'; return l; }
    if (/^3\.5\s/.test(s)) { seksi = '3.5'; return l; }
    if (/^3\.6\s/.test(s)) { seksi = '3.6'; return l; }
    // Heading variabel boleh sudah bernomor ("3.3.1 Variabel … (Y)") atau polos
    // ("Variabel … (Y)") — keduanya dihitung agar label a/b/c tetap menempel.
    const mv = s.match(/^(?:(\d+(?:\.\d+)+)\.?\s+)?Variabel\s+.+\((?:X1|X2|Y|Z)\)\s*$/);
    if (/^\d+\.\d/.test(s) && !mv) return l; // sudah bernomor — jangan gandakan
    if (seksi === '3.3') {
      if (mv) {
        nVar++;
        if (mv[1]) { noVar = mv[1]; return l; } // sudah bernomor
        noVar = `3.3.${nVar}`;
        return ganti(l, noVar);
      }
      if (/^Definisi Konseptual\s*$/.test(s) && noVar) return ganti(l, `${noVar}.1`);
      if (/^Definisi Operasional\s*$/.test(s) && noVar) return ganti(l, `${noVar}.2`);
      // Heading "c) Kisi-Kisi Instrumen" tepat sebelum tabel kisi-kisi variabel.
      // Judul Tabel tetap di baris berikutnya (jadi caption tabel), bukan heading.
      if (/^Judul\s+Tabel\s*:\s*Kisi-Kisi\s+Instrumen/i.test(s) && noVar) {
        return `${noVar}.3 Kisi-Kisi Instrumen\n${l}`;
      }
    }
    if (seksi === '3.4') {
      if (/^Sumber Data\s*$/.test(s)) return ganti(l, '3.4.1');
      if (/^Teknik Pengumpulan Data\s*$/.test(s)) return ganti(l, '3.4.2');
      if (/^Skala Pengukuran\s*$/.test(s)) return ganti(l, '3.4.3');
    }
    if (seksi === '3.5') {
      if (/^Evaluasi Measurement Model\b/.test(s)) return ganti(l, '3.5.1');
      if (/^Evaluasi Structural Model\b/.test(s)) return ganti(l, '3.5.2');
      if (/^Convergent Validity\s*$/.test(s)) return ganti(l, '3.5.1.1');
      if (/^Discriminant Validity\s*$/.test(s)) return ganti(l, '3.5.1.2');
      if (/^Construct Reliability\s*$/.test(s)) return ganti(l, '3.5.1.3');
      if (/^Koefisien Determinasi\b/.test(s)) return ganti(l, '3.5.2.1');
      if (/^Effect Size\b/.test(s)) return ganti(l, '3.5.2.2');
      if (/^Predictive Relevance\b/.test(s)) return ganti(l, '3.5.2.3');
      if (/^Uji Koefisien Jalur\b/.test(s)) return ganti(l, '3.5.2.4');
      if (/^Pengujian Mediasi\b/.test(s)) return ganti(l, '3.5.2.5');
    }
    return l;
  });
  return out.join('\n');
}

/** Tabel 2.1: judul & sumber final (permintaan owner, revisi terbaru).
 *
 * Judul apa pun yang diawali "Hasil Penelitian yang Relevan" (termasuk imbuhan
 * "… (21 Jurnal Unik Tahun 2022–2026)") dinormalkan menjadi persis
 * "Hasil Penelitian yang Relevan"; sumber tepat di bawah tabel dinormalkan
 * menjadi "Data diolah Peneliti (2026).". */
function rapikanTabelPenelitianBab2(t: string): string {
  const lines = String(t ?? '').split('\n');
  let cariSumber = false;
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (/^Judul\s+Tabel\s*:/i.test(s)) {
      if (/^Judul\s+Tabel\s*:\s*Hasil\s+Penelitian\s+yang\s+Relevan\b/i.test(s)) {
        lines[i] = lines[i].replace(/^(\s*)Judul\s+Tabel\s*:.*$/i, '$1Judul Tabel: Hasil Penelitian yang Relevan');
        cariSumber = true;
      } else {
        cariSumber = false;
      }
      continue;
    }
    if (/^Sumber\s*:/i.test(s) && cariSumber) {
      lines[i] = lines[i].replace(/^(\s*)Sumber\s*:.*$/i, '$1Sumber: Data diolah Peneliti (2026).');
      cariSumber = false;
    }
  }
  return lines.join('\n');
}

/**
 * Bab III — permintaan owner (revisi terbaru):
 *  • Tabel 3.1: judul disederhanakan menjadi "Jadwal Penelitian".
 *  • Sumber Tabel 3.1 → "Sumber: Data diolah Peneliti (2026).".
 *  • Semua sumber tabel Kisi-Kisi Instrumen Variabel dinormalkan ke APA 7
 *    tanpa akhiran ", Diadaptasi …" → mis. "Sumber: Dukhaykh et al. (2026)".
 *    (Tabel Skala Likert Sugiyono TIDAK diubah.)
 */
function rapikanSumberBab3(t: string): string {
  const lines = String(t ?? '').split('\n');
  let kisi = false;
  let jadwal = false;
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (!s) continue;
    if (/^Judul\s+Tabel\s*:\s*Jadwal\s+(?:Pelaksanaan\s+)?Penelitian\b/i.test(s)) {
      lines[i] = lines[i].replace(/^(\s*)Judul\s+Tabel\s*:.*$/i, '$1Judul Tabel: Jadwal Penelitian');
      kisi = false;
      jadwal = true;
      continue;
    }
    if (/^Judul\s+Tabel\s*:\s*Kisi-?Kisi\s+Instrumen\s+Variabel/i.test(s)) { kisi = true; jadwal = false; continue; }
    if (/^Judul\s+Tabel\s*:/i.test(s)) { kisi = false; jadwal = false; continue; }
    if (/^Sumber\s*:/i.test(s)) {
      // Sumber Tabel 3.1 (jadwal penelitian): apa pun aslinya → seragam.
      if (jadwal || /^Sumber\s*:\s*Data\s+Primer\b/i.test(s)) {
        lines[i] = lines[i].replace(/^(\s*)Sumber\s*:.*$/i, '$1Sumber: Data diolah Peneliti (2026).');
        kisi = false;
        jadwal = false;
        continue;
      }
      // Sumber tabel Kisi-Kisi → APA 7 (et al. untuk 3+ penulis), tanpa ", Diadaptasi"
      if (kisi) {
        const m = s.match(/^Sumber\s*:\s*(.+?)\s*\((\d{4})\)/i);
        if (m) {
          const nama = m[1].split(/[,&]+/).map((x) => x.trim()).filter(Boolean);
          const label = nama.length >= 3 ? `${nama[0]} et al.` : nama.join(' & ');
          if (label) {
            lines[i] = lines[i].replace(/^(\s*)Sumber\s*:.*$/i, `$1Sumber: ${label} (${m[2]})`);
          }
        }
        kisi = false;
        continue;
      }
    }
  }
  return lines.join('\n');
}

/**
 * Sisipkan blok gambar kerangka berpikir deterministik bila AI tidak menuliskan
 * bagan. Baris "Judul Gambar: … Kerangka Berpikir …" + bagan (X1/X2/(Z)/Y)
 * diubah oleh jalur EKSPOR menjadi SATU gambar (gambarKerangkaMediasi) beserta
 * caption "Gambar n.n Kerangka Berpikir" — sehingga Daftar Gambar terisi untuk
 * SEMUA proyek, tanpa bergantung pada kepatuhan model menulis ASCII art.
 */
function sisipGambarKerangka(bab2: string): string {
  const lines = String(bab2 ?? '').split('\n');
  const iKer = lines.findIndex((l) =>
    /^\s*#{0,6}\s*\d+(?:\.\d+)*\.?\s+Kerangka\s+Berpikir\b/i.test(l)
    || /^\s*#{0,6}\s*Kerangka\s+Berpikir\s*$/i.test(l));
  if (iKer < 0) return bab2;
  // Batas sub-bab berikutnya (2.4 … / BAB …) atau akhir bab. WAJIB multi-level
  // (memuat titik, mis. "2.4") supaya butir bernomor "1. Pengaruh …" di dalam
  // seksi kerangka TIDAK dianggap batas — gambar disisipkan setelah butir 1–7.
  let akhir = lines.length;
  for (let i = iKer + 1; i < lines.length; i++) {
    if (/^\s*#{0,6}\s*\d+\.\d+(?:\.\d+)*\.?\s+[A-Z]/.test(lines[i])
      || /^\s*#{0,6}\s*BAB\s+[IVX]/i.test(lines[i].trim())) { akhir = i; break; }
  }
  // Bila sudah ada blok gambar (AI menulis bagan / re-ekspor), jangan gandakan.
  if (lines.slice(iKer, akhir).some((l) => /^\s*Judul\s+Gambar\s*:/i.test(l))) return bab2;
  const blok = [
    '',
    'Judul Gambar: Kerangka Berpikir',
    '(X1) → (Z)',
    '(X2) → (Z)',
    '(Z) → (Y)',
    '(X1) → (Y)',
    '(X2) → (Y)',
    '',
  ];
  return [...lines.slice(0, akhir), ...blok, ...lines.slice(akhir)].join('\n');
}

/** Terapkan seluruh revisi untuk satu bab. */
export function terapkanRevisiNaskah(bab: string, p: any, t: string): string {
  let s = String(t ?? '');
  if (!s.trim()) return s;
  // Peta nama variabel proyek untuk taksiran panjang paragraf (generik).
  setNamaVariabelProyek(petaVariabelProyek(p).nama);
  s = buangGlitchArab(s);
  // Perbaiki salah tulis label "Sumber:" yang ikut tersimpan di konten
  // (mis. "Sugar: Sugiyono (2023)" → "Sumber: Sugiyono (2023)").
  s = s.replace(/^(\s*)Sugar(\s*:)/gim, '$1Sumber$2');
  // Paragraf penutup definisi variabel Bab II → wording owner (poin 7).
  s = s.replace(/Berdasarkan berbagai pendapat tersebut, dapat disimpulkan bahwa/gi,
    'Berdasarkan beberapa definisi di atas, dapat disimpulkan bahwa');
  s = sapuFrasaTerlarang(s);
  if (bab === 'bab2') {
    s = rapikanTabelPenelitianBab2(s);
    s = pengertianBersih(s);
    s = indikatorTanpaSaya(s);
    s = buangNarasiSetelahTabelPenelitian(s);
    s = buangSintesisHipotesis(s);
    s = sisipGambarKerangka(s);
  }
  if (bab === 'bab3' || bab === 'lampiran') s = gantiHeaderKisiKisi(s);
  // Hierarki penomoran Bab III (C/D/E) sebelum sitasi & paragraf disusun ulang.
  if (bab === 'bab3') s = nomoriBab3(s);
  if (bab === 'bab3') s = rapikanSumberBab3(s);
  // Bodynote APA 7 (& / et al.) dijalankan SETELAH transformasi konten agar
  // sitasi kanonik yang baru disisipkan ikut ternormalkan.
  s = bodynoteInggris(s, himpunanNamaKeluarga(p));
  // Sufiks tahun (2023a/2023b) diruntuhkan agar sinkron dengan Daftar Pustaka.
  s = sapuSufiksTahun(s);
  s = rapikanParagraf(s);
  // Pokok 5 (1.3 → 2 paragraf) dijalankan TERAKHIR supaya kedua paragraf tidak
  // ikut dipecah oleh rapikanParagraf.
  if (bab === 'bab1') s = pembatasanDuaParagraf(s);
  return s;
}

/*
 * Generator dataset kuisioner (khusus admin/demo) — data numerik yang DIJAMIN
 * lolos mesin uji deterministik yang sama (SPSS & SmartPLS). Bukan tabel angka
 * tempelan: data benar-benar dikorelasi lalu diverifikasi ulang sebelum dikirim
 * (rejection sampling dengan seed tetap → reprodusibel).
 *
 * Skripnya memakai model laten X1, X2 → Y; butir Likert 1–5 dibangkitkan dari
 * skor laten + galat, sehingga item–total correlation & AVE tinggi.
 */
import { analisisSPSS } from './olahdata.service';
import { analisisSmartPLS } from './smartpls.service';
import { analisisEViews } from './eviews.service';

export interface OpsiGenerate {
  n?: number;
  x1?: number;
  x2?: number;
  y?: number;
  seed?: number;
  demografi?: boolean;
}

export interface HasilGenerate {
  csv: string;
  header: string[];
  rows: (string | number)[][];
  n: number;
  grup: Record<string, string[]>;
  verifikasi: { spss: boolean; smartpls: boolean; lulus: boolean; upaya: number; seed: number; catatan: string[] };
}

/* ------------------------------ RNG seed tetap ------------------------------ */
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp15 = (x: number) => Math.max(1, Math.min(5, Math.round(x)));

/** Undi kode 1..k sesuai bobot probabilitas. */
function undi(rnd: () => number, bobot: number[]): number {
  const total = bobot.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < bobot.length; i++) {
    r -= bobot[i];
    if (r <= 0) return i + 1;
  }
  return bobot.length;
}

interface Inti { header: string[]; rows: (string | number)[][]; grup: Record<string, string[]>; }

/** Bangkitkan satu kandidat dataset (butir Likert + demografi kode angka). */
function buatKandidat(n: number, it: { X1: number; X2: number; Y: number }, seed: number, demografi: boolean): Inti {
  const rnd = mulberry32(seed);
  const normal = () => {
    const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  const header: string[] = ['Responden'];
  if (demografi) header.push('jenis_kelamin', 'usia', 'pendidikan');

  const grup: Record<string, string[]> = { X1: [], X2: [], Y: [] };
  const kolomButir: string[] = [];
  for (const k of ['X1', 'X2', 'Y'] as const) {
    for (let j = 1; j <= it[k]; j++) { const nm = `${k}.${j}`; grup[k].push(nm); kolomButir.push(nm); }
  }
  header.push(...kolomButir);

  const rows: (string | number)[][] = [];
  for (let i = 0; i < n; i++) {
    // Sinyal laten diperkuat & noise butir diturunkan (0,30) agar outer loading
    // SmartPLS tetap > 0,70 walau jumlah butir banyak dan n kecil, tanpa membuat
    // jawaban menumpuk di ujung skala 1–5 (efek plafon).
    const l1 = 3.5 + 0.85 * normal();
    const l2 = 3.5 + 0.85 * normal();
    const ly = 0.6 * l1 + 0.4 * l2 + 0.35 * normal();
    const lat = { X1: l1, X2: l2, Y: ly } as Record<string, number>;
    const row: (string | number)[] = [i + 1];
    if (demografi) {
      row.push(undi(rnd, [0.52, 0.48]));              // jenis_kelamin: 1 L / 2 P
      row.push(undi(rnd, [0.15, 0.34, 0.30, 0.16, 0.05])); // usia 1..5
      row.push(undi(rnd, [0.22, 0.20, 0.44, 0.10, 0.04])); // pendidikan 1..5
    }
    for (const k of ['X1', 'X2', 'Y'] as const) {
      for (let j = 0; j < it[k]; j++) row.push(clamp15(lat[k] + 0.3 * normal()));
    }
    rows.push(row);
  }
  return { header, rows, grup };
}

/* ------------------------------ Verifikasi ------------------------------ */
type HasilSpss = ReturnType<typeof analisisSPSS>;
type HasilPls = ReturnType<typeof analisisSmartPLS>;

function periksaSpss(h: HasilSpss): { ok: boolean; catatan: string[] } {
  const c: string[] = [];
  const a: any = h.angka;
  // Validitas: semua item valid
  const itemKurang = Object.values(a.item as Record<string, any[]>).flat().filter((it: any) => !it.valid);
  if (itemKurang.length) c.push(`validitas: ${itemKurang.length} item < r-tabel`);
  // Reliabilitas
  const alphaRendah = Object.entries(a.reliabilitas as Record<string, number>).filter(([, v]) => v < 0.7);
  if (alphaRendah.length) c.push(`reliabilitas < 0,70: ${alphaRendah.map(([k]) => k).join(', ')}`);
  // Asumsi klasik
  if (a.normalitas && !(a.normalitas.sig > 0.05)) c.push(`normalitas sig=${a.normalitas.sig}`);
  const vifTinggi = Object.entries(a.vif as Record<string, number>).filter(([, v]) => !(v > 0 && v < 10));
  if (vifTinggi.length) c.push(`VIF tidak wajar: ${vifTinggi.map(([k]) => k).join(', ')}`);
  if (a.glejser) {
    const hetero = Object.entries(a.glejser as Record<string, any>).filter(([, v]) => !(v.sig > 0.05));
    if (hetero.length) c.push(`heteroskedastisitas: ${hetero.map(([k]) => k).join(', ')}`);
  }
  // Regresi + hipotesis
  const r = a.regresi;
  if (!r) c.push('regresi tidak dihitung');
  else {
    if (!(r.sigF < 0.05)) c.push(`F sig=${r.sigF}`);
    for (const k of (a.prediktor as string[])) {
      const ko = r.koef[k];
      if (!ko || !(ko.B > 0) || !(ko.t > 1.96) || !(ko.sig < 0.05)) c.push(`prediktor ${k} tidak signifikan positif (B=${ko?.B}, t=${ko?.t})`);
    }
  }
  return { ok: c.length === 0, catatan: c };
}

function periksaSmartPls(h: HasilPls): { ok: boolean; catatan: string[] } {
  const c: string[] = [];
  const a: any = h.angka;
  const outer = a.outer;
  const loadingRendah = Object.entries(outer.item as Record<string, any[]>)
    .flatMap(([k, arr]) => arr.filter((it: any) => Math.abs(it.loading) < 0.7).map(() => k));
  if (loadingRendah.length) c.push(`loading < 0,70 pada ${[...new Set(loadingRendah)].join(', ')}`);
  const aveRendah = Object.entries(outer.ave as Record<string, number>).filter(([, v]) => v < 0.5);
  if (aveRendah.length) c.push(`AVE < 0,50: ${aveRendah.map(([k]) => k).join(', ')}`);
  const crRendah = Object.entries(outer.cr as Record<string, number>).filter(([, v]) => v < 0.7);
  if (crRendah.length) c.push(`CR < 0,70: ${crRendah.map(([k]) => k).join(', ')}`);
  const alphaRendah = Object.entries(outer.alpha as Record<string, number>).filter(([, v]) => v < 0.7);
  if (alphaRendah.length) c.push(`alpha < 0,70: ${alphaRendah.map(([k]) => k).join(', ')}`);
  // HTMT diskriminan
  const keys: string[] = a.variabel;
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const v = a.diskriminan.htmt[keys[i]][keys[j]];
    if (typeof v === 'number' && v >= 0.9) c.push(`HTMT ${keys[i]}–${keys[j]}=${v}`);
  }
  // Path signifikan
  const jalur = (a.jalur as any[]).filter((x) => !x.sig);
  if (jalur.length) c.push(`jalur tidak signifikan: ${jalur.map((x) => `${x.dari}→${x.ke}`).join(', ')}`);
  if (!(a.jalur as any[]).length) c.push('tidak ada jalur struktural');
  // VIF inner
  const vifTinggi = Object.entries(a.vif as Record<string, number>).filter(([, v]) => v >= 5);
  if (vifTinggi.length) c.push(`VIF inner ≥5: ${vifTinggi.map(([k]) => k).join(', ')}`);
  // SRMR
  if (!(a.srmr < 0.1)) c.push(`SRMR=${a.srmr}`);
  return { ok: c.length === 0, catatan: c };
}

/* ------------------------------ Publik ------------------------------ */
const DEFAULT = { n: 110, x1: 10, x2: 10, y: 10, seed: 20261108 };

/** Bangkitkan dataset yang diverifikasi lulus SPSS + SmartPLS (rejection sampling). */
export function generateKuisioner(opsi: OpsiGenerate = {}): HasilGenerate {
  const n = Math.max(30, Math.min(600, Math.round(opsi.n ?? DEFAULT.n)));
  const it = {
    X1: Math.max(3, Math.min(20, Math.round(opsi.x1 ?? DEFAULT.x1))),
    X2: Math.max(3, Math.min(20, Math.round(opsi.x2 ?? DEFAULT.x2))),
    Y: Math.max(3, Math.min(20, Math.round(opsi.y ?? DEFAULT.y))),
  };
  const demografi = opsi.demografi !== false;
  const seedAwal = opsi.seed ?? DEFAULT.seed;

  let catatan: string[] = [];
  let upaya = 0;
  for (let t = 0; t < 300; t++) {
    upaya = t + 1;
    const seed = seedAwal + t;
    const kandidat = buatKandidat(n, it, seed, demografi);
    const csv = [kandidat.header.join(','), ...kandidat.rows.map((r) => r.join(','))].join('\n');
    let spss: HasilSpss, pls: HasilPls;
    try {
      spss = analisisSPSS(csv);
      pls = analisisSmartPLS(csv);
    } catch (e: any) {
      catatan = [`${e.message}`];
      continue;
    }
    const s = periksaSpss(spss);
    const p = periksaSmartPls(pls);
    if (s.ok && p.ok) {
      return {
        csv, header: kandidat.header, rows: kandidat.rows, n, grup: kandidat.grup,
        verifikasi: { spss: true, smartpls: true, lulus: true, upaya, seed, catatan: [] },
      };
    }
    catatan = [...s.catatan.map((x) => `SPSS: ${x}`), ...p.catatan.map((x) => `SmartPLS: ${x}`)];
  }
  throw new Error(`Gagal menemukan dataset yang lulus setelah ${upaya} percobaan. Catatan terakhir: ${catatan.slice(0, 5).join(' | ')}`);
}

/* ==================== Generator data panel (EViews) ==================== */
export interface OpsiPanelGenerate {
  entitas?: number;
  periode?: number;
  x?: number;
  seed?: number;
}

export interface HasilPanelGenerate {
  csv: string;
  header: string[];
  rows: (string | number)[][];
  n: number;
  entitas: number;
  periode: number;
  verifikasi: { lulus: boolean; upaya: number; seed: number; model?: string; catatan: string[] };
}

interface IntiPanel { header: string[]; rows: (string | number)[][]; }

/** Bangkitkan satu kandidat data panel (entitas × periode) stasioner & berkorelasi. */
function buatKandidatPanel(e: number, t: number, kx: number, seed: number): IntiPanel {
  const rnd = mulberry32(seed);
  const normal = () => {
    const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const xNama = Array.from({ length: kx }, (_, j) => `X${j + 1}`);
  const header = ['id', 'tahun', ...xNama, 'Y'];
  const rows: (string | number)[][] = [];
  const tahunAwal = 2015;
  for (let i = 0; i < e; i++) {
    const id = `E${String(i + 1).padStart(2, '0')}`;
    const mu = xNama.map((_, j) => 50 - 8 * j + 6 * normal()); // level per entitas
    const alpha = 4 * normal();                                // efek individu (Fixed/Random)
    let prev = mu.map((m) => m + 1.2 * normal());
    for (let p = 0; p < t; p++) {
      const x = mu.map((m, j) => m + 0.35 * (prev[j] - m) + (1.4 - 0.15 * j) * normal());
      const y = alpha + x.reduce((s, xv, j) => s + (0.55 - 0.05 * j) * xv, 0) + 2.2 * normal();
      rows.push([id, tahunAwal + p, ...x.map((v) => +v.toFixed(3)), +y.toFixed(3)]);
      prev = x;
    }
  }
  return { header, rows };
}

function periksaPanel(h: any): { ok: boolean; catatan: string[] } {
  const c: string[] = [];
  const a = h.angka;
  if (!a.chow.sig) c.push(`Chow p=${a.chow.p} (efek individu tidak terdeteksi)`);
  if (String(a.model).startsWith('Pooled')) c.push('model terpilih Pooled');
  if (!(a.pooled.sigF < 0.05)) c.push(`F pooled sig=${a.pooled.sigF}`);
  if (!(a.normalitas.sig > 0.05)) c.push(`normalitas sig=${a.normalitas.sig}`);
  const vifTinggi = Object.entries(a.vif as Record<string, number>).filter(([, v]) => !(v > 0 && v < 10));
  if (vifTinggi.length) c.push(`VIF tidak wajar: ${vifTinggi.map(([k]) => k).join(', ')}`);
  const nonStasioner = Object.entries(a.unitRoot as Record<string, any>).filter(([, v]) => !v || !v.stasioner).map(([k]) => k);
  if (nonStasioner.length) c.push(`tidak stasioner: ${nonStasioner.join(', ')}`);
  const koef = String(a.model).startsWith('Fixed') ? a.fixed.koef
    : String(a.model).startsWith('Random') ? a.random.koef : a.pooled.koef;
  for (const nm of h.prediktor as string[]) {
    const kk = koef[nm];
    if (!kk || !(kk.B > 0) || !(kk.t > 1.96) || !(kk.sig < 0.05)) c.push(`${nm} tidak signifikan positif (B=${kk?.B}, t=${kk?.t})`);
  }
  return { ok: c.length === 0, catatan: c };
}

/** Bangkitkan data panel yang diverifikasi lulus uji EViews (Chow/Hausman/LM/ADF). */
export function generatePanelEviews(opsi: OpsiPanelGenerate = {}): HasilPanelGenerate {
  const e = Math.max(3, Math.min(60, Math.round(opsi.entitas ?? 12)));
  const t = Math.max(6, Math.min(24, Math.round(opsi.periode ?? 8)));
  const kx = Math.max(1, Math.min(5, Math.round(opsi.x ?? 2)));
  const seedAwal = opsi.seed ?? 20261120;

  let catatan: string[] = [];
  let upaya = 0;
  for (let s = 0; s < 300; s++) {
    upaya = s + 1;
    const seed = seedAwal + s;
    const kandidat = buatKandidatPanel(e, t, kx, seed);
    const csv = [kandidat.header.join(','), ...kandidat.rows.map((r) => r.join(','))].join('\n');
    let hasil: any;
    try { hasil = analisisEViews(csv, { entity: 'id', time: 'tahun', y: 'Y' }); }
    catch (err: any) { catatan = [err.message]; continue; }
    const periksa = periksaPanel(hasil);
    if (periksa.ok) {
      return {
        csv, header: kandidat.header, rows: kandidat.rows, n: hasil.n, entitas: e, periode: t,
        verifikasi: { lulus: true, upaya, seed, model: hasil.angka.model, catatan: [] },
      };
    }
    catatan = periksa.catatan;
  }
  throw new Error(`Gagal menemukan data panel yang lulus setelah ${upaya} percobaan. Catatan: ${catatan.slice(0, 5).join(' | ')}`);
}

export interface OpsiForm {
  judul?: string;
  n?: number;
  x1?: number;
  x2?: number;
  y?: number;
  demografi?: boolean;
}

interface OpsiAppsScript { judul: string; header: string[]; rows: (string | number)[][]; item: { X1: number; X2: number; Y: number }; demografi: boolean; }

/** Bangun kode Google Apps Script: buat Form + Spreadsheet, isi respons. */
export function skripAppsScript(o: OpsiAppsScript): string {
  const judul = o.judul?.trim() || 'Kuisioner Penelitian';
  const data = o.rows.map((r) => r.slice());
  const jkLabel = ['Laki-laki', 'Perempuan'];
  const usiaLabel = ['< 25 tahun', '25–34 tahun', '35–44 tahun', '45–54 tahun', '≥ 55 tahun'];
  const didikLabel = ['SMA/SMK', 'D3', 'S1', 'S2', 'S3'];

  const itemJudul = (k: string, jml: number) =>
    Array.from({ length: jml }, (_, j) => `${k}${j + 1}. Pernyataan ${k} butir ${j + 1}`);

  return `/**
 * ${judul}
 * Skrip ini membuat Google Form + Spreadsheet dan mengisi respons.
 * Cara pakai:
 *   1. Buka https://script.google.com → New project.
 *   2. Hapus isi editor, tempel seluruh skrip ini, lalu Save.
 *   3. Klik Run (fungsi "buatFormDanSpreadsheet") → izinkan akses.
 *   4. Buka menu Executions → lihat log: link Form & Spreadsheet.
 */
function buatFormDanSpreadsheet() {
  var JUDUL = ${JSON.stringify(judul)};
  var HEADER = ${JSON.stringify(o.header)};
  var DATA = ${JSON.stringify(data)};
  var JK = ${JSON.stringify(jkLabel)};
  var USIA = ${JSON.stringify(usiaLabel)};
  var DIDIK = ${JSON.stringify(didikLabel)};
  var SKALA = ['1', '2', '3', '4', '5'];

  // 1) Form
  var form = FormApp.create(JUDUL);
  form.setDescription('Mohon isi identitas dan seluruh pernyataan sesuai kondisi Anda.');
  form.setCollectEmail(false);

  ${o.demografi ? `form.addSectionHeaderItem().setTitle('Identitas Responden');
  form.addMultipleChoiceItem().setTitle('Jenis Kelamin').setChoiceValues(JK).setRequired(true);
  form.addMultipleChoiceItem().setTitle('Usia').setChoiceValues(USIA).setRequired(true);
  form.addMultipleChoiceItem().setTitle('Pendidikan Terakhir').setChoiceValues(DIDIK).setRequired(true);` : ''}

  var konstruk = ${JSON.stringify({ X1: itemJudul('X1', o.item.X1), X2: itemJudul('X2', o.item.X2), Y: itemJudul('Y', o.item.Y) })};
  ['X1', 'X2', 'Y'].forEach(function (k) {
    form.addSectionHeaderItem().setTitle('Bagian ' + k);
    form.addGridItem()
      .setTitle('Penilaian ' + k + ' (1 = sangat tidak setuju, 5 = sangat setuju)')
      .setRows(konstruk[k])
      .setColumns(SKALA)
      .setRequired(true);
  });

  // 2) Spreadsheet tujuan respons + sheet data siap-olah
  var ss = SpreadsheetApp.create(JUDUL + ' — Respons');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  var sheet = ss.insertSheet('Data Olah');
  DATA.forEach(function (row) { sheet.appendRow(row); });
  sheet.getRange(1, 1, 1, HEADER.length).setFontWeight('bold');
  sheet.setFrozenRows(1);

  Logger.log('Selesai.');
  Logger.log('Link Form        : ' + form.getPublishedUrl());
  Logger.log('Link Spreadsheet : ' + ss.getUrl());
  Logger.log('Jumlah respons terisi: ' + DATA.length);
}
`;
}

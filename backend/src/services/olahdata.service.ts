/*
 * Service "Olah Data SPSS" — angka DETERMINISTIK (bukan AI), paritas §5/§12.
 * Dipakai oleh: POST /files/spss (kompatibilitas) & POST /:id/olah-data/spss.
 */
import {
  pearson, cronbachAlpha, korelasiItemTotal, regresiOLS, vif, durbinWatson,
  glejser, ujiNormalitasKS, rTabel, deskriptif, rata2, kategoriAlpha, HasilRegresi,
} from '../lib/statistik';

export interface Kolom { nama: string; data: number[]; }

export interface HasilOlahData {
  n: number;
  variabel: string[];
  yKey: string | null;
  prediktor: string[];
  angka: Record<string, any>;
  markdown: string;
  ringkas: string;
  demografi?: DistDemografi[];
  peringatan?: string;
}

/* ----------------------------- Parsing ----------------------------- */
const numOf = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

/** Ubah teks CSV/TSV menjadi kolom numerik yang barisnya selaras. */
export function parseTabel(teks: string): { header: string[]; kolom: Kolom[]; n: number } {
  const baris = String(teks || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (baris.length < 2) return { header: [], kolom: [], n: 0 };
  const hitung = (s: string, c: string) => s.split(c).length - 1;
  const delim = hitung(baris[0], ';') > hitung(baris[0], ',') ? ';' : hitung(baris[0], '\t') > hitung(baris[0], ',') ? '\t' : ',';
  const pisah = (l: string) => l.split(delim).map((v) => v.trim().replace(/^"|"$/g, ''));
  const header = pisah(baris[0]);
  const raw = baris.slice(1).map(pisah);
  // kolom numerik saja (rasio nilai valid ≥ 0.9), lalu baris diselaraskan
  const idx = header.map((_, j) => j).filter((j) => {
    const ok = raw.filter((r) => Number.isFinite(numOf(r[j]))).length;
    return raw.length > 0 && ok / raw.length >= 0.9;
  });
  const barisOk = raw.filter((r) => idx.every((j) => Number.isFinite(numOf(r[j]))));
  const kolom: Kolom[] = idx.map((j) => ({ nama: header[j], data: barisOk.map((r) => numOf(r[j])) }));
  return { header, kolom, n: barisOk.length };
}

export interface KolomTeks { nama: string; data: string[]; }

/** Tabel lengkap: kolom numerik + kolom kategorikal (untuk uji beda/chi-square). */
export interface TabelPenuh {
  header: string[];
  numerik: Kolom[];
  kategorikal: KolomTeks[];
  n: number;
}

/** Parse CSV/TSV menjadi kolom numerik & kategorikal yang barisnya selaras. */
export function parseTabelPenuh(teks: string): TabelPenuh {
  const baris = String(teks || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (baris.length < 2) return { header: [], numerik: [], kategorikal: [], n: 0 };
  const hitung = (s: string, c: string) => s.split(c).length - 1;
  const delim = hitung(baris[0], ';') > hitung(baris[0], ',') ? ';' : hitung(baris[0], '\t') > hitung(baris[0], ',') ? '\t' : ',';
  const pisah = (l: string) => l.split(delim).map((v) => v.trim().replace(/^"|"$/g, ''));
  const header = pisah(baris[0]);
  const raw = baris.slice(1).map(pisah);
  const isNum = (j: number) => {
    const ok = raw.filter((r) => Number.isFinite(numOf(r[j]))).length;
    return raw.length > 0 && ok / raw.length >= 0.9;
  };
  const isKat = (j: number) => {
    const ok = raw.filter((r) => String(r[j] ?? '').trim() !== '').length;
    return !isNum(j) && raw.length > 0 && ok / raw.length >= 0.9;
  };
  const idxNum = header.map((_, j) => j).filter(isNum);
  const idxKat = header.map((_, j) => j).filter(isKat);
  const rowsOk = raw.filter((r) => idxNum.every((j) => Number.isFinite(numOf(r[j]))));
  return {
    header,
    numerik: idxNum.map((j) => ({ nama: header[j], data: rowsOk.map((r) => numOf(r[j])) })),
    kategorikal: idxKat.map((j) => ({ nama: header[j], data: rowsOk.map((r) => String(r[j] ?? '').trim()) })),
    n: rowsOk.length,
  };
}

/* ------------------- Karakteristik Responden (Demografi) ------------------- */
export interface DistDemografi {
  /** Judul kategori, mis. "Jenis Kelamin". */
  label: string;
  /** Nama kolom sumber pada data mentah. */
  kolom: string;
  baris: { kategori: string; frekuensi: number; persen: number }[];
  total: number;
}

/** Pola nama kolom demografi + peta kode→label (bila data memakai kode angka). */
const DEMOGRAFI_POLA: { pola: RegExp; label: string; peta?: Record<string, string> }[] = [
  { pola: /jenis[_\s-]?kelamin|\bkelamin\b|gender|\bsex\b|laki.?laki|perempuan/i, label: 'Jenis Kelamin', peta: { '1': 'Laki-laki', '2': 'Perempuan' } },
  { pola: /\busia\b|\bumur\b|\bage\b|kelompok[_\s-]?usia/i, label: 'Usia', peta: { '1': '< 25 tahun', '2': '25–34 tahun', '3': '35–44 tahun', '4': '45–54 tahun', '5': '≥ 55 tahun' } },
  { pola: /pendidikan|education|kualifikasi|ijazah|tingkat.?pendidikan/i, label: 'Pendidikan', peta: { '1': 'SMA/SMK', '2': 'D3', '3': 'S1', '4': 'S2', '5': 'S3' } },
  { pola: /masa[_\s-]?kerja|pengalaman[_\s-]?kerja|tenure|masa[_\s-]?bakti|lama.?kerja/i, label: 'Masa Kerja', peta: { '1': '< 5 tahun', '2': '5–10 tahun', '3': '> 10 tahun' } },
];

/** Susun distribusi frekuensi & persentase tiap kolom demografi yang dikenali. */
export function demografiDariTabel(t: TabelPenuh): DistDemografi[] {
  const hasil: DistDemografi[] = [];
  const cocok = (pola: RegExp, nama: string) => pola.test(nama) || pola.test(String(nama || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const d of DEMOGRAFI_POLA) {
    const kat = t.kategorikal.find((c) => cocok(d.pola, c.nama));
    const num = kat ? null : t.numerik.find((c) => cocok(d.pola, c.nama));
    const kolom = kat?.nama ?? num?.nama;
    if (!kolom) continue;
    const nilai = (kat ? kat.data : num!.data.map((v) => String(v))).map((v) => String(v).trim());
    const freq = new Map<string, number>();
    for (const v of nilai) if (v) freq.set(v, (freq.get(v) || 0) + 1);
    const total = [...freq.values()].reduce((a, b) => a + b, 0);
    if (!total) continue;
    const ambil = (k: string) => (d.peta && d.peta[k]) || k;
    let entri = [...freq.entries()].map(([k, c]) => ({ kategori: ambil(k), frekuensi: c, persen: +((c / total) * 100).toFixed(1) }));
    if (d.peta) {
      const urut = Object.keys(d.peta).map((k) => d.peta![k]);
      entri = entri.sort((a, b) => {
        const ia = urut.indexOf(a.kategori), ib = urut.indexOf(b.kategori);
        return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      });
    } else {
      entri = entri.sort((a, b) => b.frekuensi - a.frekuensi);
    }
    hasil.push({ label: d.label, kolom, baris: entri, total });
  }
  return hasil;
}

/** Deteksi pengelompokan variabel dari nama kolom (X1, X2, M, Z, Y ...). */
export function deteksiVariabel(kolom: Kolom[]): Record<string, string[]> {
  const grup: Record<string, string[]> = {};
  for (const k of kolom) {
    const m = String(k.nama).trim().match(/^([A-Za-z]+\d*)/);
    const base = (m ? m[1] : '').toUpperCase();
    if (!/^(X\d*|M\d*|Z\d*|Y\d*)$/.test(base)) continue;
    (grup[base] ||= []).push(k.nama);
  }
  return grup;
}

/* --------------------------- Tabel Markdown --------------------------- */
function tabelMd(head: string[], rows: (string | number)[][]): string {
  const l = (r: (string | number)[]) => '| ' + r.map((c) => String(c)).join(' | ') + ' |';
  return [l(head), '| ' + head.map(() => '---').join(' | '), ...rows.map(l)].join('\n');
}

const f3 = (v: number) => (Number.isFinite(v) ? +v.toFixed(3) : '—');

/* ------------------------------ Analisis ------------------------------ */
export function analisisSPSS(teks: string, mapping?: Record<string, string[]>): HasilOlahData {
  const { kolom, n } = parseTabel(teks);
  if (!kolom.length || n < 3) {
    throw new Error(`Data tidak terbaca atau terlalu kecil (n=${n}, kolom numerik=${kolom.length}). Perlu ≥3 responden & kolom angka.`);
  }

  // Karakteristik responden (demografi) — diambil dari kolom kategorikal/kode pada data mentah.
  let demografi: DistDemografi[] = [];
  try { demografi = demografiDariTabel(parseTabelPenuh(teks)); } catch { demografi = []; }

  // Pemetaan variabel: pakai `mapping` bila diberikan, jika tidak deteksi otomatis.
  let grup: Record<string, string[]> = {};
  if (mapping && Object.keys(mapping).length) {
    for (const [k, arr] of Object.entries(mapping)) {
      const ada = (arr || []).filter((nm) => kolom.some((c) => c.nama === nm));
      if (ada.length) grup[k.toUpperCase()] = ada;
    }
  }
  if (!Object.keys(grup).length) grup = deteksiVariabel(kolom);
  const keys = Object.keys(grup).sort();
  if (keys.length < 2) {
    throw new Error('Tidak menemukan ≥2 kelompok variabel dari nama kolom. Beri nama kolom seperti X1.1…, X2.1…, Y.1… atau kirim `mapping`.');
  }

  const yKey = keys.find((k) => /^Y/.test(k)) || null;
  let prediktor = keys.filter((k) => /^X/.test(k));
  if (!prediktor.length) prediktor = keys.filter((k) => k !== yKey);

  const total: Record<string, number[]> = {};
  for (const k of keys) {
    const items = grup[k].map((nm) => kolom.find((c) => c.nama === nm)!.data);
    total[k] = Array.from({ length: n }, (_, i) => items.reduce((s, it) => s + it[i], 0));
  }

  // --- Deskriptif (total skor) ---
  const deskriptifTotal: Record<string, ReturnType<typeof deskriptif>> = {};
  for (const k of keys) deskriptifTotal[k] = deskriptif(total[k]);

  // --- Validitas & reliabilitas per variabel ---
  const rT = rTabel(n);
  const itemStat: Record<string, any[]> = {};
  const reliabilitas: Record<string, number> = {};
  for (const k of keys) {
    const items = grup[k].map((nm) => kolom.find((c) => c.nama === nm)!.data);
    const rItem = korelasiItemTotal(items);
    reliabilitas[k] = cronbachAlpha(items);
    itemStat[k] = grup[k].map((nm, j) => ({
      item: nm,
      mean: f3(rata2(items[j])),
      sd: f3(deskriptif(items[j]).sd),
      r: rItem[j],
      valid: Math.abs(rItem[j]) >= rT,
    }));
  }

  // --- Regresi berganda (total Y ~ total X…) + asumsi klasik ---
  let regresi: HasilRegresi | null = null;
  let normalitas: any = null, vifs: number[] = [], dw: number | null = null, glej: HasilRegresi | null = null;
  if (yKey && prediktor.length) {
    const y = total[yKey];
    const xs = prediktor.map((k) => total[k]);
    regresi = regresiOLS(y, xs, prediktor);
    if (regresi) {
      normalitas = ujiNormalitasKS(regresi.residual);
      vifs = vif(xs);
      dw = durbinWatson(regresi.residual);
      glej = glejser(y, xs, prediktor);
    }
  }

  // ---------------- Angka terstruktur ----------------
  const angka: Record<string, any> = {
    n, variabel: keys, yKey, prediktor,
    deskriptif: deskriptifTotal,
    demografi,
    item: itemStat,
    reliabilitas,
    vif: Object.fromEntries(prediktor.map((k, j) => [k, vifs[j] ?? null])),
    normalitas, dw,
    glejser: glej ? Object.fromEntries(prediktor.map((k, j) => [k, { t: glej!.t[j + 1], sig: glej!.sig[j + 1] }])) : null,
    regresi: regresi ? {
      R: regresi.r, R2: regresi.r2, R2adj: regresi.r2adj, F: regresi.f, sigF: regresi.sigF, n: regresi.n,
      konstanta: regresi.koef[0],
      koef: Object.fromEntries(prediktor.map((k, j) => [k, { B: regresi!.koef[j + 1], SE: regresi!.se[j + 1], t: regresi!.t[j + 1], sig: regresi!.sig[j + 1] }])),
    } : null,
  };

  // ---------------- Markdown (siap tempel & siap prompt Bab IV) ----------------
  const md: string[] = [];
  md.push(`**Olah Data SPSS (deterministik, n=${n})** — angka dihitung sistem, bukan dikarang AI.`);

  if (demografi.length) {
    md.push('\n#### Karakteristik Responden (Distribusi Frekuensi & Persentase)');
    for (const d of demografi) {
      md.push(`\n**${d.label}** (kolom: ${d.kolom})`);
      md.push(tabelMd([d.label, 'Frekuensi', 'Persentase (%)'],
        [...d.baris.map((b) => [b.kategori, b.frekuensi, b.persen]), ['Total', d.total, 100]]));
    }
  }

  md.push('\n#### Analisis Statistik Deskriptif (total skor)');
  md.push(tabelMd(['Variabel', 'N', 'Mean', 'SD', 'Min', 'Maks'],
    keys.map((k) => [k, n, f3(deskriptifTotal[k].mean), f3(deskriptifTotal[k].sd), deskriptifTotal[k].min, deskriptifTotal[k].max])));

  md.push('\n#### Uji Validitas (korelasi item–total terkoreksi, Pearson)');
  md.push(tabelMd(['Variabel', 'Item', 'r hitung', `r tabel (n=${n})`, 'Keterangan'],
    keys.flatMap((k) => itemStat[k].map((it: any) => [k, it.item, it.r, rT, it.valid ? 'Valid' : 'Tidak valid']))));

  md.push('\n#### Uji Reliabilitas (Cronbach\'s Alpha)');
  md.push(tabelMd(['Variabel', 'Jumlah Item', 'Alpha', 'Kategori'],
    keys.map((k) => [k, grup[k].length, reliabilitas[k], kategoriAlpha(reliabilitas[k])])));

  if (regresi) {
    md.push('\n#### Uji Asumsi Klasik');
    md.push(`- **Normalitas** (Kolmogorov–Smirnov atas residual): D = ${normalitas.D}, sig = ${normalitas.sig} → ${normalitas.sig > 0.05 ? 'normal' : 'tidak normal'}.`);
    md.push(`- **Multikolinearitas** (VIF): ${prediktor.map((k, j) => `${k} = ${vifs[j]}`).join(', ')} → ${vifs.every((v) => v < 10) ? 'bebas multikolinearitas' : 'ada multikolinearitas'}.`);
    md.push(`- **Heteroskedastisitas** (uji Glejser): ${prediktor.map((k, j) => `${k} (t=${glej!.t[j + 1]}, sig=${glej!.sig[j + 1]})`).join(', ')} → ${prediktor.every((_, j) => glej!.sig[j + 1] > 0.05) ? 'tidak ada gejala' : 'ada gejala'}.`);
    md.push(`- **Autokorelasi** (Durbin–Watson): d = ${dw} (rentang bebas 1,55–2,46).`);

    md.push('\n#### Analisis Regresi Linear Berganda');
    md.push(`Model: Y (${yKey}) = ${regresi.koef[0]} ${prediktor.map((k, j) => `${regresi!.koef[j + 1] >= 0 ? '+' : '−'} ${Math.abs(regresi!.koef[j + 1])}·${k}`).join(' ')}`);
    md.push(tabelMd(['Variabel', 'B', 'Std. Error', 't', 'Sig.'],
      regresi.nama.map((nm, j) => [nm, regresi!.koef[j], regresi!.se[j], regresi!.t[j], regresi!.sig[j]])));
    md.push(tabelMd(['R', 'R²', 'R² adj', 'F', 'Sig. F', 'N'], [[regresi.r, regresi.r2, regresi.r2adj, regresi.f, regresi.sigF, regresi.n]]));
  } else {
    md.push('\n> Regresi tidak dijalankan (perlu satu variabel terikat **Y** dan minimal satu prediktor **X**).');
  }

  const r0 = angka.regresi;
  const ringkas = r0
    ? `Regresi: R²=${r0.R2}; ${prediktor.map((k) => `${k} B=${r0.koef[k].B} (t=${r0.koef[k].t}, sig=${r0.koef[k].sig})`).join('; ')}`
    : `Deskriptif ${keys.join(', ')} (n=${n}); regresi belum bisa dijalankan`;

  const peringatan = keys.length < 2 ? 'Hanya satu kelompok variabel terdeteksi.' : undefined;
  return { n, variabel: keys, yKey, prediktor, angka, markdown: md.join('\n'), ringkas, demografi, peringatan };
}

/*
 * Service "SPSS Lanjutan" — uji statistik DETERMINISTIK (bukan AI), pelengkap
 * analisisSPSS. Mode: korelasi, uji beda (Levene + t/ANOVA atau Mann-Whitney/
 * Kruskal-Wallis), uji berpasangan (paired t/Wilcoxon), chi-square + Cramér's V,
 * MRA (moderasi), dan Sobel (mediasi).
 *
 * Semua angka dihitung murni TypeScript dari data pengguna.
 */
import {
  pearson, deskriptif, tCdf, fCdf, regresiOLS,
  leveneTest, anovaOneWay, tTestIndependent, mannWhitney, kruskalWallis,
  tTestPaired, wilcoxonPaired, chiSquareTest, sobelTest, mra,
} from '../lib/statistik';
import { parseTabelPenuh, HasilOlahData, Kolom } from './olahdata.service';

export type ModeLanjutan = 'korelasi' | 'uji-beda' | 'uji-berpasangan' | 'chi-square' | 'mra' | 'sobel' | 'deskriptif';

export interface OpsiLanjutan {
  mode?: ModeLanjutan;
  grup?: string;
  variabel?: string[];
  korelasi?: string[];
  x?: string;
  m?: string;
  y?: string;
  pre?: string;
  post?: string;
  baris?: string;
  kolom?: string;
}

const f3 = (v: number) => (Number.isFinite(v) ? +v.toFixed(3) : '—');
const bintang = (p: number) => (p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '');
const tabelMd = (head: string[], rows: (string | number)[][]) =>
  [ '| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |',
    ...rows.map((r) => '| ' + r.map((c) => String(c)).join(' | ') + ' |') ].join('\n');

const nama = (s?: string) => String(s || '').trim().toLowerCase();
function ambilNum(t: ReturnType<typeof parseTabelPenuh>, nm?: string): Kolom | undefined {
  if (!nm) return undefined;
  return t.numerik.find((c) => nama(c.nama) === nama(nm));
}
function ambilKat(t: ReturnType<typeof parseTabelPenuh>, nm?: string) {
  if (!nm) return undefined;
  return t.kategorikal.find((c) => nama(c.nama) === nama(nm));
}

/** Korelasi Pearson + p-value tiap pasangan. */
function pPearson(r: number, n: number): number {
  if (n < 3 || Math.abs(r) >= 1) return r === 0 ? 1 : 0;
  const t = r * Math.sqrt((n - 2) / (1 - r * r));
  return 2 * (1 - tCdf(Math.abs(t), n - 2));
}

function modeKorelasi(t: ReturnType<typeof parseTabelPenuh>, opsi: OpsiLanjutan): HasilOlahData {
  const dipilih = opsi.korelasi?.length ? opsi.korelasi.map((n) => ambilNum(t, n)).filter(Boolean) as Kolom[] : t.numerik;
  if (dipilih.length < 2) throw new Error('Mode korelasi butuh minimal 2 kolom angka. Tentukan `korelasi` berisi nama kolom.');
  const n = t.n;
  const matriks: Record<string, Record<string, { r: number; p: number }>> = {};
  for (const a of dipilih) {
    matriks[a.nama] = {};
    for (const b of dipilih) {
      const r = +pearson(a.data, b.data).toFixed(3);
      matriks[a.nama][b.nama] = { r, p: +pPearson(r, n).toFixed(4) };
    }
  }
  const md: string[] = [];
  md.push(`**Korelasi Pearson (deterministik, n=${n})** — angka dihitung sistem, bukan dikarang AI.`);
  md.push('\n#### Matriks Korelasi');
  md.push(tabelMd(['Variabel', ...dipilih.map((c) => c.nama)],
    dipilih.map((a) => [a.nama, ...dipilih.map((b) => {
      const v = matriks[a.nama][b.nama];
      return `${v.r}${bintang(v.p)}`;
    })])));
  md.push('\n> Tanda: * p<0,05; ** p<0,01; *** p<0,001. Diagonal = 1 (korelasi variabel dengan dirinya).');
  md.push('\n#### Signifikansi Pasangan');
  const pasangan: (string | number)[][] = [];
  for (let i = 0; i < dipilih.length; i++) for (let j = i + 1; j < dipilih.length; j++) {
    const a = dipilih[i].nama, b = dipilih[j].nama, v = matriks[a][b];
    pasangan.push([`${a} – ${b}`, v.r, v.p, v.p < 0.05 ? 'Signifikan' : 'Tidak signifikan']);
  }
  md.push(tabelMd(['Pasangan', 'r', 'p', 'Keterangan'], pasangan));
  const kuat = pasangan.filter((r) => Math.abs(Number(r[1])) >= 0.5);
  const ringkas = `Korelasi n=${n}: ${pasangan.length} pasangan; ${kuat.length} berkorelasi kuat (|r|≥0,5)`;
  return { n, variabel: dipilih.map((c) => c.nama), yKey: dipilih[dipilih.length - 1].nama, prediktor: dipilih.slice(0, -1).map((c) => c.nama), angka: { n, mode: 'korelasi', matriks }, markdown: md.join('\n'), ringkas };
}

function kelompokDari(grup: { nama: string; data: string[] }): { label: string; nilai: number[] }[] {
  const map: Record<string, number[]> = {};
  grup.data.forEach((g, i) => { (map[g] ||= []).push(i); });
  return Object.keys(map).sort().map((label) => ({ label, nilai: map[label] }));
}

function modeUjiBeda(t: ReturnType<typeof parseTabelPenuh>, opsi: OpsiLanjutan): HasilOlahData {
  const gn = opsi.grup;
  if (!gn) throw new Error('Mode uji beda butuh nama kolom kelompok (`grup`), mis. jenis_kelamin.');
  const kat = ambilKat(t, gn);
  const num = !kat ? ambilNum(t, gn) : undefined;
  if (!kat && !num) throw new Error(`Kolom kelompok "${gn}" tidak ditemukan.`);
  const label = kat ? kat.data : num!.data.map((v) => String(v));
  const uniq = [...new Set(label)].sort();
  if (uniq.length < 2) throw new Error(`Kolom "${gn}" hanya punya satu nilai — tidak bisa menguji beda.`);

  const target = opsi.variabel?.length
    ? opsi.variabel.map((n) => ambilNum(t, n)).filter(Boolean) as Kolom[]
    : t.numerik.filter((c) => nama(c.nama) !== nama(gn));
  if (!target.length) throw new Error('Tidak ada kolom angka untuk diuji. Tentukan `variabel`.');

  const md: string[] = [];
  md.push(`**Uji Beda Rata-rata (deterministik, n=${t.n})** — kelompok: **${gn}** (${uniq.length} kategori).`);
  const angka: Record<string, any> = { n: t.n, mode: 'uji-beda', grup: gn, kategori: uniq, variabel: {} };

  for (const v of target) {
    const groups = uniq.map((u) => ({ label: u, nilai: v.data.filter((_, i) => label[i] === u) }));
    const valid = groups.filter((g) => g.nilai.length >= 2);
    if (valid.length < 2) continue;
    const arr = valid.map((g) => g.nilai);
    const lev = leveneTest(arr);
    const d = valid.map((g) => ({ label: g.label, ...deskriptif(g.nilai) }));
    md.push(`\n#### ${v.nama} menurut ${gn}`);
    md.push(tabelMd(['Kelompok', 'N', 'Mean', 'SD', 'Min', 'Maks'],
      d.map((x) => [x.label, x.n, x.mean, x.sd, x.min, x.max])));
    md.push(`\n**Levene (homogenitas varians):** F = ${lev.F} (df ${lev.df1}, ${lev.df2}); p = ${lev.p} → ${lev.p > 0.05 ? 'varians homogen' : 'varians tidak homogen (gunakan Welch/Mann-Whitney)'}.`);
    if (valid.length === 2) {
      const tt = tTestIndependent(arr[0], arr[1]);
      const mw = mannWhitney(arr[0], arr[1]);
      md.push(`\n**Uji t independen (Welch):** t = ${tt.t}; df = ${tt.df}; p = ${tt.p} → ${tt.p < 0.05 ? 'ada perbedaan signifikan' : 'tidak ada perbedaan signifikan'}.`);
      md.push(`**Mann–Whitney U (nonparametrik):** U = ${mw.U}; z = ${mw.z}; p = ${mw.p} → ${mw.p < 0.05 ? 'ada perbedaan' : 'tidak ada perbedaan'}.`);
      angka.variabel[v.nama] = { deskriptif: d, levene: lev, t: tt, mannWhitney: mw, uji: 't-independen' };
    } else {
      const an = anovaOneWay(arr);
      const kw = kruskalWallis(arr);
      md.push(`\n**ANOVA satu arah:** F = ${an.F} (df ${an.df1}, ${an.df2}); p = ${an.p} → ${an.p < 0.05 ? 'ada perbedaan signifikan' : 'tidak ada perbedaan signifikan'}.`);
      md.push(`**Kruskal–Wallis (nonparametrik):** H = ${kw.H} (df ${kw.df}); p = ${kw.p} → ${kw.p < 0.05 ? 'ada perbedaan' : 'tidak ada perbedaan'}.`);
      angka.variabel[v.nama] = { deskriptif: d, levene: lev, anova: an, kruskalWallis: kw, uji: 'anova' };
    }
  }
  if (!Object.keys(angka.variabel).length) throw new Error('Tidak ada variabel dengan ≥2 kelompok berisi ≥2 data.');
  const ringkas = `Uji beda ${gn} (${uniq.length} kelompok): ${Object.entries(angka.variabel).map(([k, v]: any) => `${k} ${v.uji === 'anova' ? `F=${v.anova.F}, p=${v.anova.p}` : `t=${v.t.t}, p=${v.t.p}`}`).join('; ')}`;
  return { n: t.n, variabel: Object.keys(angka.variabel), yKey: null, prediktor: [], angka, markdown: md.join('\n'), ringkas };
}

function modeBerpasangan(t: ReturnType<typeof parseTabelPenuh>, opsi: OpsiLanjutan): HasilOlahData {
  const pre = ambilNum(t, opsi.pre || opsi.x);
  const post = ambilNum(t, opsi.post || opsi.y);
  if (!pre || !post) throw new Error('Mode berpasangan butuh dua kolom angka: `pre` (sebelum) dan `post` (sesudah).');
  const n = Math.min(pre.data.length, post.data.length);
  const a = pre.data.slice(0, n), b = post.data.slice(0, n);
  const tp = tTestPaired(a, b);
  const wx = wilcoxonPaired(a, b);
  const d = Array.from({ length: n }, (_, i) => b[i] - a[i]);
  const md: string[] = [];
  md.push(`**Uji Berpasangan (deterministik, n=${n})** — ${pre.nama} (sebelum) vs ${post.nama} (sesudah).`);
  md.push(tabelMd(['Variabel', 'N', 'Mean', 'SD', 'Min', 'Maks'],
    [[`${pre.nama} (pre)`, n, deskriptif(a).mean, deskriptif(a).sd, deskriptif(a).min, deskriptif(a).max],
     [`${post.nama} (post)`, n, deskriptif(b).mean, deskriptif(b).sd, deskriptif(b).min, deskriptif(b).max],
     ['Selisih (post−pre)', n, deskriptif(d).mean, deskriptif(d).sd, deskriptif(d).min, deskriptif(d).max]]));
  md.push(`\n**Paired t-test:** t = ${tp.t}; df = ${tp.df}; p = ${tp.p} → ${tp.p < 0.05 ? 'ada perbedaan signifikan' : 'tidak ada perbedaan signifikan'} (rata-rata selisih = ${tp.bedaMean}).`);
  md.push(`**Wilcoxon signed-rank:** W = ${wx.W}; z = ${wx.z}; p = ${wx.p} → ${wx.p < 0.05 ? 'ada perbedaan' : 'tidak ada perbedaan'}.`);
  const angka = { n, mode: 'uji-berpasangan', pre: pre.nama, post: post.nama, deskriptif: { pre: deskriptif(a), post: deskriptif(b), selisih: deskriptif(d) }, pairedT: tp, wilcoxon: wx };
  const ringkas = `Berpasangan ${pre.nama}→${post.nama}: t=${tp.t}, p=${tp.p}; Wilcoxon p=${wx.p}`;
  return { n, variabel: [pre.nama, post.nama], yKey: post.nama, prediktor: [pre.nama], angka, markdown: md.join('\n'), ringkas };
}

function modeChiSquare(t: ReturnType<typeof parseTabelPenuh>, opsi: OpsiLanjutan): HasilOlahData {
  const b = ambilKat(t, opsi.baris) || undefined;
  const k = ambilKat(t, opsi.kolom) || undefined;
  if (!b || !k) throw new Error('Mode chi-square butuh dua kolom kategorikal: `baris` dan `kolom`.');
  const rb = [...new Set(b.data)].sort();
  const cb = [...new Set(k.data)].sort();
  const tabel = rb.map((r) => cb.map((c) => b.data.filter((_, i) => b.data[i] === r && k.data[i] === c).length));
  const uji = chiSquareTest(tabel);
  const md: string[] = [];
  md.push(`**Chi-square / Cramér's V (deterministik, n=${uji.n})** — ${b.nama} × ${k.nama}.`);
  md.push('\n#### Tabel Kontingensi (frekuensi observasi)');
  md.push(tabelMd([`${b.nama} \\ ${k.nama}`, ...cb], rb.map((r, i) => [r, ...tabel[i]])));
  md.push(`\n**Uji Chi-square:** χ² = ${uji.chi2}; df = ${uji.df}; p = ${uji.p} → ${uji.p < 0.05 ? 'ada asosiasi signifikan' : 'tidak ada asosiasi signifikan'}.`);
  md.push(`**Cramér's V:** ${uji.cramersV} (${uji.cramersV >= 0.5 ? 'asosiasi kuat' : uji.cramersV >= 0.3 ? 'asosiasi sedang' : 'asosiasi lemah'}).`);
  const angka = { n: uji.n, mode: 'chi-square', baris: b.nama, kolom: k.nama, kategoriBaris: rb, kategoriKolom: cb, tabel, chi2: uji.chi2, df: uji.df, p: uji.p, cramersV: uji.cramersV };
  const ringkas = `Chi-square ${b.nama}×${k.nama}: χ²=${uji.chi2}, p=${uji.p}, V=${uji.cramersV}`;
  return { n: uji.n, variabel: [b.nama, k.nama], yKey: null, prediktor: [], angka, markdown: md.join('\n'), ringkas };
}

function modeMra(t: ReturnType<typeof parseTabelPenuh>, opsi: OpsiLanjutan): HasilOlahData {
  const x = ambilNum(t, opsi.x), m = ambilNum(t, opsi.m), y = ambilNum(t, opsi.y);
  if (!x || !m || !y) throw new Error('Mode MRA butuh tiga kolom angka: `x` (prediktor), `m` (moderator), `y` (terikat).');
  const n = Math.min(x.data.length, m.data.length, y.data.length);
  const X = x.data.slice(0, n), M = m.data.slice(0, n), Y = y.data.slice(0, n);
  const langkah1 = regresiOLS(Y, [X, M], ['X', 'M']);
  const langkah2 = mra(Y, X, M);
  if (!langkah1 || !langkah2) throw new Error('Regresi MRA gagal (data terlalu kecil/singular).');
  const deltaR2 = langkah2.r2 - langkah1.r2;
  const df2 = n - 4;
  const fChange = df2 > 0 && langkah2.r2 < 1 ? (deltaR2 / 1) / ((1 - langkah2.r2) / df2) : 0;
  const pChange = 1 - fCdf(fChange, 1, Math.max(1, df2));
  const bInter = langkah2.koef[3], tInter = langkah2.t[3], pInter = langkah2.sig[3];
  const md: string[] = [];
  md.push(`**MRA — Moderated Regression Analysis (deterministik, n=${n})**`);
  md.push(`Model: ${y.nama} = a + b1·${x.nama} + b2·${m.nama} + b3·(${x.nama}×${m.nama})`);
  md.push('\n#### Langkah 1 — Model Utama (tanpa interaksi)');
  md.push(tabelMd(['Variabel', 'B', 'Std. Error', 't', 'Sig.'], langkah1.nama.map((nm, j) => [nm, langkah1.koef[j], langkah1.se[j], langkah1.t[j], langkah1.sig[j]])));
  md.push(`R² = ${langkah1.r2}; R² adj = ${langkah1.r2adj}; F = ${langkah1.f} (sig = ${langkah1.sigF}).`);
  md.push('\n#### Langkah 2 — Dengan Interaksi (moderasi)');
  md.push(tabelMd(['Variabel', 'B', 'Std. Error', 't', 'Sig.'], langkah2.nama.map((nm, j) => [nm, langkah2.koef[j], langkah2.se[j], langkah2.t[j], langkah2.sig[j]])));
  md.push(`R² = ${langkah2.r2}; R² adj = ${langkah2.r2adj}; F = ${langkah2.f} (sig = ${langkah2.sigF}).`);
  md.push(`\n**Uji perubahan R²:** ΔR² = ${f3(deltaR2)}; F change = ${f3(fChange)} (df 1, ${Math.max(1, df2)}); p = ${f3(pChange)}.`);
  md.push(`**Efek moderasi (b3):** B = ${bInter}; t = ${tInter}; p = ${pInter} → ${pInter < 0.05 ? `${m.nama} MEMODERASI hubungan ${x.nama}→${y.nama} secara signifikan` : `${m.nama} tidak memoderasi secara signifikan`}.`);
  const angka = { n, mode: 'mra', x: x.nama, m: m.nama, y: y.nama, langkah1: { R2: langkah1.r2, R2adj: langkah1.r2adj, F: langkah1.f, sigF: langkah1.sigF, koef: langkah1.koef, se: langkah1.se, t: langkah1.t, sig: langkah1.sig }, langkah2: { R2: langkah2.r2, R2adj: langkah2.r2adj, F: langkah2.f, sigF: langkah2.sigF, koef: langkah2.koef, se: langkah2.se, t: langkah2.t, sig: langkah2.sig }, deltaR2: f3(deltaR2), fChange: f3(fChange), pChange: f3(pChange) };
  const ringkas = `MRA ${x.nama}×${m.nama}→${y.nama}: ΔR²=${f3(deltaR2)}, b3=${bInter}, p=${pInter}`;
  return { n, variabel: [x.nama, m.nama, y.nama], yKey: y.nama, prediktor: [x.nama, m.nama], angka, markdown: md.join('\n'), ringkas };
}

function modeSobel(t: ReturnType<typeof parseTabelPenuh>, opsi: OpsiLanjutan): HasilOlahData {
  const x = ambilNum(t, opsi.x), m = ambilNum(t, opsi.m), y = ambilNum(t, opsi.y);
  if (!x || !m || !y) throw new Error('Mode Sobel butuh tiga kolom angka: `x` (bebas), `m` (mediator), `y` (terikat).');
  const n = Math.min(x.data.length, m.data.length, y.data.length);
  const X = x.data.slice(0, n), M = m.data.slice(0, n), Y = y.data.slice(0, n);
  const jalurA = regresiOLS(M, [X], ['X']);
  const jalurB = regresiOLS(Y, [X, M], ['X', 'M']);
  const total = regresiOLS(Y, [X], ['X']);
  if (!jalurA || !jalurB || !total) throw new Error('Regresi mediasi gagal (data terlalu kecil/singular).');
  const a = jalurA.koef[1], sa = jalurA.se[1];
  const b = jalurB.koef[2], sb = jalurB.se[2];
  const cp = jalurB.koef[1]; // c' (langsung)
  const c = total.koef[1];   // c (total)
  const sob = sobelTest(a, sa, b, sb);
  const vaf = c !== 0 ? +(sob.efek / c).toFixed(3) : null;
  const md: string[] = [];
  md.push(`**Uji Mediasi Sobel (deterministik, n=${n})** — model ${x.nama} → ${m.nama} → ${y.nama}.`);
  md.push('\n#### Koefisien Jalur');
  md.push(tabelMd(['Jalur', 'B', 'Std. Error', 't', 'Sig.'], [
    [`a: ${x.nama} → ${m.nama}`, a, sa, jalurA.t[1], jalurA.sig[1]],
    [`b: ${m.nama} → ${y.nama} (kontrol ${x.nama})`, b, sb, jalurB.t[2], jalurB.sig[2]],
    [`c′: ${x.nama} → ${y.nama} (langsung)`, cp, jalurB.se[1], jalurB.t[1], jalurB.sig[1]],
    [`c: ${x.nama} → ${y.nama} (total)`, c, total.se[1], total.t[1], total.sig[1]],
  ]));
  md.push('\n#### Uji Sobel (efek tidak langsung a×b)');
  md.push(`Efek tidak langsung = a×b = ${sob.efek}; SE = ${sob.se}; **z = ${sob.z}; p = ${sob.p}** → ${sob.p < 0.05 ? 'efek mediasi SIGNIFIKAN' : 'efek mediasi tidak signifikan'}.`);
  md.push(`VAF (indirect/total) = ${vaf === null ? '—' : vaf} → ${vaf === null ? 'tidak dapat dihitung' : vaf >= 0.8 ? 'mediasi penuh' : vaf >= 0.2 ? 'mediasi sebagian' : 'bukan mediasi (efek langsung dominan)'}.`);
  const angka = { n, mode: 'sobel', x: x.nama, m: m.nama, y: y.nama, a, sa, b, sb, cp, c, efek: sob.efek, se: sob.se, z: sob.z, p: sob.p, vaf };
  const ringkas = `Sobel ${x.nama}→${m.nama}→${y.nama}: a=${a}, b=${b}, z=${sob.z}, p=${sob.p}, VAF=${vaf ?? '—'}`;
  return { n, variabel: [x.nama, m.nama, y.nama], yKey: y.nama, prediktor: [x.nama, m.nama], angka, markdown: md.join('\n'), ringkas };
}

function modeDeskriptif(t: ReturnType<typeof parseTabelPenuh>): HasilOlahData {
  if (!t.numerik.length) throw new Error('Tidak ada kolom angka untuk dideskripsikan.');
  const md: string[] = [];
  md.push(`**Statistik Deskriptif (deterministik, n=${t.n})**`);
  md.push(tabelMd(['Variabel', 'N', 'Mean', 'SD', 'Min', 'Maks'],
    t.numerik.map((c) => { const d = deskriptif(c.data); return [c.nama, d.n, d.mean, d.sd, d.min, d.max]; })));
  const angka = { n: t.n, mode: 'deskriptif', deskriptif: Object.fromEntries(t.numerik.map((c) => [c.nama, deskriptif(c.data)])) };
  const ringkas = `Deskriptif ${t.numerik.length} variabel (n=${t.n})`;
  return { n: t.n, variabel: t.numerik.map((c) => c.nama), yKey: null, prediktor: [], angka, markdown: md.join('\n'), ringkas };
}

/* ================================ Analisis ================================ */
export function analisisSPSSLanjutan(teks: string, opsi: OpsiLanjutan = {}): HasilOlahData {
  const t = parseTabelPenuh(teks);
  if (t.n < 3 || !t.numerik.length) {
    throw new Error(`Data tidak terbaca atau terlalu kecil (n=${t.n}, kolom angka=${t.numerik.length}). Perlu ≥3 baris & kolom angka.`);
  }
  const mode = opsi.mode || 'korelasi';
  switch (mode) {
    case 'korelasi': return modeKorelasi(t, opsi);
    case 'uji-beda': return modeUjiBeda(t, opsi);
    case 'uji-berpasangan': return modeBerpasangan(t, opsi);
    case 'chi-square': return modeChiSquare(t, opsi);
    case 'mra': return modeMra(t, opsi);
    case 'sobel': return modeSobel(t, opsi);
    case 'deskriptif': return modeDeskriptif(t);
    default: throw new Error(`Mode "${mode}" tidak dikenal. Pilih: korelasi, uji-beda, uji-berpasangan, chi-square, mra, sobel, deskriptif.`);
  }
}
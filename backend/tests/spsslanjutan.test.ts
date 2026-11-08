/**
 * Uji unit mesin "SPSS Lanjutan" deterministik (tanpa server, tanpa dependensi baru).
 * Jalankan: `npm test` di folder backend.
 */
import { analisisSPSSLanjutan } from '../src/services/spsslanjutan.service';

let gagal = 0;
const cek = (nama: string, syarat: boolean, nilai?: unknown) => {
  console.log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${nilai !== undefined ? ' -> ' + JSON.stringify(nilai) : ''}`);
  if (!syarat) gagal++;
};

function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261110);
const normal = () => {
  const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

// Data sintetis: 90 responden; kelompok jenis_kelamin & kelas (kategorikal),
// pre/post (berpasangan), X→M→Y (mediasi) + M memoderasi X→Y.
const N = 90;
const header = ['jenis_kelamin', 'kelas', 'pre', 'post', 'X', 'M', 'Y'];
const baris = [header.join(',')];
for (let i = 0; i < N; i++) {
  const jk = i % 2 === 0 ? 'L' : 'P';
  const kelas = ['A', 'B', 'C'][i % 3];
  const X = +(3 + normal() * 0.8).toFixed(3);
  const M = +(1 + 0.6 * X + normal() * 0.7).toFixed(3);
  const Y = +(0.5 + 0.5 * X + 0.4 * M + normal() * 0.6).toFixed(3);
  const pre = +(50 + normal() * 8 + (kelas === 'A' ? 3 : 0)).toFixed(3);
  const post = +(pre + 4 + normal() * 3).toFixed(3); // sesudah lebih tinggi
  baris.push([jk, kelas, pre, post, X, M, Y].join(','));
}
const csv = baris.join('\n');

// ---- 1) Deskriptif ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'deskriptif' });
  cek('deskriptif: n=90', h.n === N, h.n);
  cek('deskriptif: mendeskripsikan semua kolom angka (5)', Object.keys(h.angka.deskriptif).length === 5, Object.keys(h.angka.deskriptif));
  cek('deskriptif: memuat mean X', /X/.test(h.markdown) && typeof h.angka.deskriptif.X.mean === 'number');
}

// ---- 2) Korelasi ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'korelasi', korelasi: ['X', 'M', 'Y'] });
  cek('korelasi: 3 pasangan', Object.keys(h.angka.matriks).length === 3, Object.keys(h.angka.matriks));
  cek('korelasi: diagonal = 1', h.angka.matriks.X.X.r === 1, h.angka.matriks.X.X.r);
  cek('korelasi: X–M positif', h.angka.matriks.X.M.r > 0.3, h.angka.matriks.X.M.r);
  cek('korelasi: markdown matriks', /Matriks Korelasi/.test(h.markdown));
}

// ---- 3) Uji beda (2 kelompok → t + Mann-Whitney) ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'uji-beda', grup: 'jenis_kelamin', variabel: ['X', 'Y'] });
  cek('uji-beda: 2 variabel diuji', Object.keys(h.angka.variabel).length === 2, Object.keys(h.angka.variabel));
  cek('uji-beda: memakai uji t', h.angka.variabel.X.uji === 't-independen', h.angka.variabel.X.uji);
  cek('uji-beda: Levene terhitung', typeof h.angka.variabel.X.levene.F === 'number');
  cek('uji-beda: markdown memuat Mann–Whitney', /Mann.Whitney/.test(h.markdown));
}

// ---- 4) Uji beda (3 kelompok → ANOVA + Kruskal-Wallis) ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'uji-beda', grup: 'kelas', variabel: ['pre'] });
  cek('uji-beda 3 grup: memakai ANOVA', h.angka.variabel.pre.uji === 'anova', h.angka.variabel.pre.uji);
  cek('uji-beda 3 grup: KW terhitung', typeof h.angka.variabel.pre.kruskalWallis.H === 'number');
  cek('uji-beda 3 grup: markdown memuat ANOVA', /ANOVA/.test(h.markdown));
}

// ---- 5) Uji berpasangan (paired t + Wilcoxon) ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'uji-berpasangan', pre: 'pre', post: 'post' });
  cek('berpasangan: n=90', h.n === N, h.n);
  cek('berpasangan: pairedT ada', typeof h.angka.pairedT.t === 'number', h.angka.pairedT);
  cek('berpasangan: wilcoxon ada', typeof h.angka.wilcoxon.W === 'number');
  cek('berpasangan: post>pre (bedaMean pre−post negatif)', h.angka.pairedT.bedaMean < 0, h.angka.pairedT.bedaMean);
  cek('berpasangan: signifikan', h.angka.pairedT.p < 0.05, h.angka.pairedT.p);
}

// ---- 6) Chi-square + Cramér's V ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'chi-square', baris: 'jenis_kelamin', kolom: 'kelas' });
  cek('chi-square: tabel 2x3', h.angka.tabel.length === 2 && h.angka.tabel[0].length === 3, h.angka.tabel);
  cek('chi-square: total sel = 90', h.angka.tabel.flat().reduce((a: number, b: number) => a + b, 0) === N);
  cek('chi-square: cramersV ∈ [0,1]', h.angka.cramersV >= 0 && h.angka.cramersV <= 1, h.angka.cramersV);
}

// ---- 7) MRA (moderasi) ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'mra', x: 'X', m: 'M', y: 'Y' });
  cek('mra: langkah1 & langkah2 ada', !!h.angka.langkah1 && !!h.angka.langkah2);
  cek('mra: R2 langkah2 ≥ langkah1', h.angka.langkah2.R2 >= h.angka.langkah1.R2, [h.angka.langkah1.R2, h.angka.langkah2.R2]);
  cek('mra: 4 koefisien (a,X,M,X×M)', h.angka.langkah2.koef.length === 4, h.angka.langkah2.koef.length);
  cek('mra: markdown memuat F change', /F change/.test(h.markdown));
}

// ---- 8) Sobel (mediasi) + VAF ----
{
  const h = analisisSPSSLanjutan(csv, { mode: 'sobel', x: 'X', m: 'M', y: 'Y' });
  cek('sobel: a (X→M) ada', typeof h.angka.a === 'number', h.angka.a);
  cek('sobel: b (M→Y) ada', typeof h.angka.b === 'number', h.angka.b);
  cek('sobel: z & p terhitung', typeof h.angka.z === 'number' && h.angka.p >= 0 && h.angka.p <= 1, { z: h.angka.z, p: h.angka.p });
  cek('sobel: VAF ∈ [0,1]', h.angka.vaf !== null && h.angka.vaf >= 0 && h.angka.vaf <= 1, h.angka.vaf);
  cek('sobel: markdown memuat VAF', /VAF/.test(h.markdown));
}

// ---- Determinisme ----
{
  const a = analisisSPSSLanjutan(csv, { mode: 'sobel', x: 'X', m: 'M', y: 'Y' });
  const b = analisisSPSSLanjutan(csv, { mode: 'sobel', x: 'X', m: 'M', y: 'Y' });
  cek('DETERMINISTIK: ringkas identik', a.ringkas === b.ringkas, a.ringkas);
}

// ---- Guard: input kurang / mode salah ----
{
  let pesan = '';
  try { analisisSPSSLanjutan('X,Y\n1,2', { mode: 'korelasi' }); } catch (e: any) { pesan = e.message; }
  cek('data terlalu kecil ditolak', /terlalu kecil|tidak terbaca/i.test(pesan), pesan);

  pesan = '';
  try { analisisSPSSLanjutan(csv, { mode: 'xyz' as any }); } catch (e: any) { pesan = e.message; }
  cek('mode tidak dikenal ditolak', /tidak dikenal/i.test(pesan), pesan);

  pesan = '';
  try { analisisSPSSLanjutan(csv, { mode: 'chi-square', baris: 'X', kolom: 'Y' }); } catch (e: any) { pesan = e.message; }
  cek('chi-square tanpa kolom kategorikal ditolak', /kategorikal/i.test(pesan), pesan);
}

console.log(`\n${gagal === 0 ? 'SEMUA UJI SPSS LANJUTAN LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

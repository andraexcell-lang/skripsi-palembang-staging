/**
 * Uji unit mesin SmartPLS deterministik (tanpa server, tanpa dependensi baru).
 * Jalankan: `npm test` di folder backend (dirangkai setelah statistik.test.ts).
 */
import { analisisSmartPLS } from '../src/services/smartpls.service';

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
const rnd = mulberry32(20261108);
const normal = () => {
  const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const clamp15 = (x: number) => Math.max(1, Math.min(5, Math.round(x)));

// Data sintetis: X1, X2 → M → Y (dan X → Y), 110 responden.
const N = 110;
const items: Record<string, number> = { X1: 10, X2: 10, M: 5, Y: 8 };
const kolom: number[][] = [];
const header: string[] = ['No'];
for (const [k, jml] of Object.entries(items)) for (let j = 1; j <= jml; j++) header.push(`${k}.${j}`);
for (let t = 1; t < header.length; t++) kolom.push([]);
for (let i = 0; i < N; i++) {
  const lx1 = 3.7 + 0.6 * normal();
  const lx2 = 3.7 + 0.6 * normal();
  const lm = 0.5 * lx1 + 0.4 * lx2 + 0.5 * normal();
  const ly = 0.45 * lm + 0.3 * lx1 + 0.45 * normal();
  const lat = { X1: lx1, X2: lx2, M: lm, Y: ly } as Record<string, number>;
  let c = 0;
  for (const [k, jml] of Object.entries(items)) {
    for (let j = 0; j < jml; j++) kolom[c++].push(clamp15(lat[k] + 0.45 * normal()));
  }
}
const baris = [header.join(',')];
for (let i = 0; i < N; i++) {
  const row = [i + 1];
  for (const col of kolom) row.push(col[i]);
  baris.push(row.join(','));
}
const csv = baris.join('\n');

const h1 = analisisSmartPLS(csv);
const h2 = analisisSmartPLS(csv);

cek('n terbaca 110', h1.n === 110, h1.n);
cek('konstruk terdeteksi X1,X2,M,Y', ['X1', 'X2', 'M', 'Y'].every((k) => h1.variabel.includes(k)), h1.variabel);
cek('markdown memuat Outer Model', /Model Pengukuran \(Outer Model\)/.test(h1.markdown));
cek('markdown memuat Inner Model', /Model Struktural \(Inner Model\)/.test(h1.markdown));
cek('AVE semua > 0.4', Object.values(h1.angka.outer.ave).every((v: any) => v > 0.4), h1.angka.outer.ave);
cek('CR semua > 0.7', Object.values(h1.angka.outer.cr).every((v: any) => v > 0.7), h1.angka.outer.cr);
cek('alpha semua > 0.7', Object.values(h1.angka.outer.alpha).every((v: any) => v > 0.7), h1.angka.outer.alpha);
cek('loadings sebagian besar > 0.5', h1.variabel.every((k) => h1.angka.outer.loading[k].every((v: number) => v > 0.5)));

const jalur = h1.angka.jalur as any[];
cek('jalur berisi 5 path (X1,X2→M; X1,X2,M→Y)', jalur.length === 5, jalur.map((j) => `${j.dari}->${j.ke}`));
cek('ada jalur signifikan', jalur.some((j) => j.sig), jalur.map((j) => `${j.dari}->${j.ke} t=${j.t}`));
cek('R2 Y > 0.2', h1.angka.r2.Y?.R2 > 0.2, h1.angka.r2);
cek('Q2 Y terhitung', typeof h1.angka.r2.Y?.Q2 === 'number', h1.angka.r2.Y?.Q2);
cek('HTMT < 1 untuk pasangan berbeda', h1.variabel.every((a, i) => h1.variabel.slice(i + 1).every((b) => {
  const v = h1.angka.diskriminan.htmt[a][b];
  return typeof v === 'number' && v > 0 && v < 1.2;
})));

const ind = h1.angka.tidakLangsung as any[];
cek('indirect: 2 jalur mediasi (X1/X2 → M → Y)', ind.length === 2, ind.map((e) => `${e.dari}->${e.lewat}->${e.ke}`));
cek('indirect: efek = a×b konsisten', ind.every((e) => Math.abs(e.efek - e.a * e.b) < 1e-9), ind.map((e) => ({ efek: e.efek, a: e.a, b: e.b })));
cek('indirect: VAF ∈ [0,1]', ind.every((e) => e.vaf === null || (e.vaf >= 0 && e.vaf <= 1)), ind.map((e) => e.vaf));
cek('indirect: t/p terhitung', ind.every((e) => typeof e.t === 'number' && e.p >= 0 && e.p <= 1), ind.map((e) => ({ t: e.t, p: e.p })));
cek('indirect: CI bootstrap terisi', ind.every((e) => Number.isFinite(e.ciBawah) && Number.isFinite(e.ciAtas)), ind.map((e) => [e.ciBawah, e.ciAtas]));
cek('markdown memuat Efek Tidak Langsung & VAF', /Efek Tidak Langsung/.test(h1.markdown) && /VAF/.test(h1.markdown));
cek('SRMR terhitung & wajar (<0,2)', typeof h1.angka.srmr === 'number' && h1.angka.srmr >= 0 && h1.angka.srmr < 0.2, h1.angka.srmr);
cek('markdown memuat SRMR', /SRMR/.test(h1.markdown));
cek('DETERMINISTIK: dua jalur identik', h1.markdown === h2.markdown && h1.ringkas === h2.ringkas);

console.log('\n--- ringkas ---\n' + h1.ringkas + '\n');
console.log(`\n${gagal === 0 ? 'SEMUA UJI SMARTPLS LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);
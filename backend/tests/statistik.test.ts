/**
 * Uji unit mesin statistik deterministik (tanpa server, tanpa dependensi baru).
 * Jalankan: `npm test` di folder backend.
 */
import {
  pearson, cronbachAlpha, regresiOLS, vif, durbinWatson, glejser,
  ujiNormalitasKS, rTabel, tCdf, normalCdf, kategoriAlpha, deskriptif,
} from '../src/lib/statistik';

let gagal = 0;
const cek = (nama: string, syarat: boolean, nilai?: unknown) => {
  console.log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${nilai !== undefined ? ' -> ' + JSON.stringify(nilai) : ''}`);
  if (!syarat) gagal++;
};

// ---- A. Pemeriksaan analitik ----
cek('pearson sempurna = 1', Math.abs(pearson([1, 2, 3], [2, 4, 6]) - 1) < 1e-9);
cek('pearson terbalik = -1', Math.abs(pearson([1, 2, 3], [6, 4, 2]) + 1) < 1e-9);
cek('normalCdf(0)=0.5', Math.abs(normalCdf(0) - 0.5) < 1e-3);
cek('normalCdf(1.96)≈0.975', Math.abs(normalCdf(1.96) - 0.975) < 2e-3, normalCdf(1.96));
cek('tCdf(0,10)=0.5', Math.abs(tCdf(0, 10) - 0.5) < 1e-9);
cek('tCdf(1.812,10)≈0.95', Math.abs(tCdf(1.812, 10) - 0.95) < 3e-3, tCdf(1.812, 10));
cek('rTabel(110)≈0.187', Math.abs(rTabel(110) - 0.187) < 2e-3, rTabel(110));
cek('alpha item identik = 1', Math.abs(cronbachAlpha([[1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]]) - 1) < 1e-9);

const regTepat = regresiOLS([3, 5, 7, 9], [[1, 2, 3, 4]]);
cek('OLS y=1+2x -> [1,2], R2=1', !!regTepat && regTepat.koef[0] === 1 && regTepat.koef[1] === 2 && regTepat.r2 === 1,
  regTepat && { koef: regTepat.koef, r2: regTepat.r2 });

// ---- B. Data sintetis seed (mirip template 110 responden; 10 item/variabel) ----
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261102);
const normal = () => {
  const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const clamp15 = (x: number) => Math.max(1, Math.min(5, Math.round(x)));

const N = 110, ITEM = 10;
const X1i: number[][] = Array.from({ length: ITEM }, () => []);
const X2i: number[][] = Array.from({ length: ITEM }, () => []);
const Yi: number[][] = Array.from({ length: ITEM }, () => []);
const yTotal: number[] = [];
for (let i = 0; i < N; i++) {
  const l1 = 3.8 + 0.6 * normal();
  const l2 = 3.8 + 0.6 * normal();
  const ly = 0.6 * l1 + 0.45 * l2 + 0.4 * normal();
  for (let j = 0; j < ITEM; j++) {
    X1i[j].push(clamp15(l1 + 0.5 * normal()));
    X2i[j].push(clamp15(l2 + 0.5 * normal()));
    Yi[j].push(clamp15(ly + 0.5 * normal()));
  }
  yTotal.push(Yi.reduce((s, it) => s + it[i], 0));
}
const x1Total = X1i[0].map((_, i) => X1i.reduce((s, it) => s + it[i], 0));
const x2Total = X2i[0].map((_, i) => X2i.reduce((s, it) => s + it[i], 0));

console.log('\n-- deskriptif total --');
console.log({ X1: deskriptif(x1Total), X2: deskriptif(x2Total), Y: deskriptif(yTotal) });

const a1 = cronbachAlpha(X1i), a2 = cronbachAlpha(X2i), ay = cronbachAlpha(Yi);
console.log({ alphaX1: a1, alphaX2: a2, alphaY: ay });
cek('alpha X1 > 0.7', a1 > 0.7, a1);
cek('alpha Y > 0.7', ay > 0.7, ay);
cek('kategori alpha', typeof kategoriAlpha(a1) === 'string', kategoriAlpha(a1));

const reg = regresiOLS(yTotal, [x1Total, x2Total], ['Motivasi (X1)', 'Budaya (X2)'])!;
console.log('\n-- regresi (nilai HARUS dari data, bukan AI) --');
console.table(reg.nama.map((nm, j) => ({ Variabel: nm, B: reg.koef[j], SE: reg.se[j], t: reg.t[j], sig: reg.sig[j] })));
console.log({ R: reg.r, R2: reg.r2, R2adj: reg.r2adj, F: reg.f, sigF: reg.sigF, n: reg.n });
cek('B X1 positif & signifikan', reg.koef[1] > 0 && reg.sig[1] < 0.05, reg.koef[1]);
cek('B X2 positif & signifikan', reg.koef[2] > 0 && reg.sig[2] < 0.05, reg.koef[2]);
cek('R2 wajar (>0.2)', reg.r2 > 0.2, reg.r2);

console.log('\n-- asumsi klasik --');
console.log({ vif: vif([x1Total, x2Total]) });
console.log({ dw: durbinWatson(reg.residual) });
console.log({ normalitas: ujiNormalitasKS(reg.residual) });
const gl = glejser(yTotal, [x1Total, x2Total], ['X1', 'X2'])!;
console.log({ glejser: gl.nama.map((nm, j) => ({ nm, t: gl.t[j], sig: gl.sig[j] })) });
cek('VIF mendekati 1 (tanpa multikolinearitas)', vif([x1Total, x2Total]).every((v) => v > 1 && v < 3), vif([x1Total, x2Total]));
cek('DW antara 0 dan 4', durbinWatson(reg.residual) > 0 && durbinWatson(reg.residual) < 4);

console.log(`\n${gagal === 0 ? 'SEMUA UJI STATISTIK LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);
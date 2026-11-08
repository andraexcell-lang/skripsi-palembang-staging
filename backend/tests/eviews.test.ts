/**
 * Uji unit mesin EViews data panel deterministik (tanpa server, tanpa dependensi baru).
 * Jalankan: `npm test` di folder backend.
 */
import { analisisEViews } from '../src/services/eviews.service';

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
const rnd = mulberry32(20261109);

// Panel sintetis: 8 entitas × 8 tahun, ada efek individu (agar Chow menolak pooled).
const N_ENT = 8, T = 8;
const baris = ['id,tahun,X1,X2,Y'];
for (let e = 0; e < N_ENT; e++) {
  const efek = (e - 3.5) * 0.9; // efek tetap antar-entitas
  for (let t = 0; t < T; t++) {
    const x1 = 2 + 0.4 * t + rnd() * 1.5;
    const x2 = 3 + 0.2 * e + rnd() * 1.2;
    const y = 1.5 + 0.6 * x1 + 0.35 * x2 + efek + (rnd() - 0.5) * 0.4;
    baris.push(`E${e + 1},${2022 + t},${x1.toFixed(3)},${x2.toFixed(3)},${y.toFixed(3)}`);
  }
}
const csv = baris.join('\n');

const h = analisisEViews(csv);

cek('terbaca 8 entitas', h.angka.panel.entitas === N_ENT, h.angka.panel.entitas);
cek('n observasi = 64', h.n === N_ENT * T, h.n);
cek('Y terdeteksi', h.yKey === 'Y', h.yKey);
cek('prediktor X1,X2', JSON.stringify(h.prediktor) === JSON.stringify(['X1', 'X2']), h.prediktor);
cek('Chow terhitung (p∈[0,1])', h.angka.chow.p >= 0 && h.angka.chow.p <= 1, h.angka.chow);
cek('Chow menolak pooled (efek individu nyata)', h.angka.chow.sig === true, h.angka.chow);
cek('Hausman terhitung', h.angka.hausman.p >= 0 && h.angka.hausman.p <= 1, h.angka.hausman);
cek('LM Breusch–Pagan terhitung', h.angka.lm.p >= 0 && h.angka.lm.p <= 1, h.angka.lm);
cek('model terpilih salah satu', ['Pooled OLS (CEM)', 'Fixed Effects (FEM)', 'Random Effects (REM)'].includes(h.angka.model), h.angka.model);
cek('unit root Y terhitung', !!h.angka.unitRoot.Y, h.angka.unitRoot.Y ? h.angka.unitRoot.Y.p : null);
cek('unit root X1 terhitung', !!h.angka.unitRoot.X1);
cek('markdown memuat Uji Chow', /Uji Chow/.test(h.markdown));
cek('markdown memuat Hausman', /Hausman/.test(h.markdown));
cek('markdown memuat Breusch/.LM', /Breusch|LM/.test(h.markdown));
cek('markdown memuat ADF', /ADF/.test(h.markdown));
cek('koefisien FE terbaca', typeof h.angka.fixed.koef.X1.B === 'number', h.angka.fixed.koef.X1);

// Determinisme: dua panggilan identik.
const h2 = analisisEViews(csv);
cek('DETERMINISTIK: ringkas identik', h2.ringkas === h.ringkas, h.ringkas);

// Data tanpa kolom waktu tetap bisa diproses (waktu disintesis per entitas).
const tanpaWaktu = ['id,X1,Y', ...Array.from({ length: 40 }, (_, i) => {
  const ent = `E${(i % 5) + 1}`;
  const x1 = 2 + (i % 7) * 0.5 + rnd();
  const y = 1 + 0.7 * x1 + (rnd() - 0.5) * 0.3;
  return `${ent},${x1.toFixed(3)},${y.toFixed(3)}`;
})].join('\n');
try {
  const h3 = analisisEViews(tanpaWaktu);
  cek('tanpa kolom waktu tetap jalan', h3.angka.panel.entitas === 5, h3.angka.panel.entitas);
} catch (e: any) {
  cek('tanpa kolom waktu tetap jalan', false, e.message);
}

// Guard: satu entitas harus ditolak dengan pesan jelas.
try {
  analisisEViews(['id,tahun,Y,X1', 'A,2022,1,2', 'A,2023,2,3', 'A,2024,3,4', 'A,2025,4,5', 'A,2026,5,6', 'A,2027,6,7'].join('\n'));
  cek('satu entitas ditolak', false);
} catch (e: any) {
  cek('satu entitas ditolak', /2 entitas/.test(e.message), e.message);
}

console.log(`\n${gagal === 0 ? 'SEMUA UJI EVIEWS LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);
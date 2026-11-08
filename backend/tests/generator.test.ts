/**
 * Uji generator dataset (khusus admin/demo): data harus lulus SPSS + SmartPLS.
 * Jalankan: `tsx tests/generator.test.ts` di folder backend.
 */
import { generateKuisioner, generatePanelEviews, skripAppsScript } from '../src/services/generator.service';
import { analisisSPSS } from '../src/services/olahdata.service';
import { analisisEViews } from '../src/services/eviews.service';

let gagal = 0;
const cek = (nama: string, syarat: boolean, nilai?: unknown) => {
  console.log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${nilai !== undefined ? ' -> ' + JSON.stringify(nilai) : ''}`);
  if (!syarat) gagal++;
};

const hasil = generateKuisioner({ n: 110, x1: 10, x2: 10, y: 10, demografi: true });
cek('generator lulus SPSS + SmartPLS', hasil.verifikasi.lulus && hasil.verifikasi.spss && hasil.verifikasi.smartpls, hasil.verifikasi);
cek('baris data = n', hasil.rows.length === 110, hasil.rows.length);
cek('header memuat demografi', ['jenis_kelamin', 'usia', 'pendidikan'].every((h) => hasil.header.includes(h)), hasil.header.slice(0, 6));

// Semua nilai butir dalam skala 1–5
const idxButir = hasil.header.map((h, i) => (/^[XYZ]?\d*\.\d+$|^[XYZ]\d+\.\d+$/.test(h) ? i : -1)).filter((i) => i >= 0);
const butir = hasil.rows.map((r) => idxButir.map((i) => Number(r[i])));
cek('semua butir 1–5', butir.every((row) => row.every((v) => v >= 1 && v <= 5)), idxButir.length);

// Demografi terbaca mesin SPSS
const spss = analisisSPSS(hasil.csv);
cek('SPSS mengenali 3 demografi', (spss.demografi || []).length === 3, (spss.demografi || []).map((d) => d.label));
cek('tabel demografi masuk markdown', /Karakteristik Responden/.test(spss.markdown) && /Jenis Kelamin/.test(spss.markdown));
cek('SPSS lulus (tanpa item invalid)', Object.values(spss.angka.item as Record<string, any[]>).flat().every((it: any) => it.valid));

// Skrip Apps Script
const skrip = skripAppsScript({ judul: 'Pengaruh X terhadap Y', header: hasil.header, rows: hasil.rows, item: { X1: 10, X2: 10, Y: 10 }, demografi: true });
cek('skrip memuat FormApp & SpreadsheetApp', skrip.includes('FormApp.create') && skrip.includes('SpreadsheetApp.create'));
cek('skrip memuat data respons', skrip.includes('var DATA =') && skrip.includes('var HEADER ='));
cek('skrip memuat link form & spreadsheet', skrip.includes('getPublishedUrl') && skrip.includes('ss.getUrl'));

// Regresi: konfigurasi yang dulu gagal (butir banyak, n kecil) harus tetap lulus
const sulit = generateKuisioner({ n: 78, x1: 11, x2: 12, y: 15 });
cek('generator lulus pada n=78 & butir 11/12/15', sulit.verifikasi.lulus, sulit.verifikasi);

// Beberapa konfigurasi ekstrem lain
for (const c of [{ n: 30, x1: 20, x2: 20, y: 20 }, { n: 600, x1: 20, x2: 20, y: 20 }, { n: 45, x1: 3, x2: 15, y: 8 }]) {
  const r = generateKuisioner(c);
  cek(`generator lulus n=${c.n} butir ${c.x1}/${c.x2}/${c.y}`, r.verifikasi.lulus, r.verifikasi);
}

// ---- Data panel EViews ----
const panel = generatePanelEviews({ entitas: 12, periode: 8, x: 2 });
cek('panel lulus verifikasi EViews', panel.verifikasi.lulus, panel.verifikasi);
cek('panel baris = entitas × periode', panel.rows.length === 96, panel.rows.length);
cek('header panel (id, tahun, X, Y)', panel.header[0] === 'id' && panel.header[1] === 'tahun' && panel.header.includes('Y'), panel.header);
const ev = analisisEViews(panel.csv, { entity: 'id', time: 'tahun', y: 'Y' });
cek('model panel FEM/REM (bukan Pooled)', /Fixed|Random/.test(ev.angka.model), ev.angka.model);
cek('Chow signifikan', ev.angka.chow.sig, ev.angka.chow);
cek('ADF semua variabel stasioner', Object.values(ev.angka.unitRoot as Record<string, any>).every((u: any) => u && u.stasioner));
cek('residual pooled normal', ev.angka.normalitas.sig > 0.05, ev.angka.normalitas);

console.log(`\n${gagal === 0 ? 'SEMUA UJI GENERATOR LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

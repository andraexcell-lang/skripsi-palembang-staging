/**
 * Uji generator dataset (khusus admin/demo): data harus lulus SPSS + SmartPLS.
 * Jalankan: `tsx tests/generator.test.ts` di folder backend.
 */
import { generateKuisioner, skripAppsScript } from '../src/services/generator.service';
import { analisisSPSS } from '../src/services/olahdata.service';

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

console.log(`\n${gagal === 0 ? 'SEMUA UJI GENERATOR LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

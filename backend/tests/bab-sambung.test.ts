/**
 * Uji unit logika SAMBUNGAN bab (anti-duplikasi).
 * Latar: proses "melanjutkan" dulu mengirim ULANG babPrompt lengkap sehingga model
 * menulis ulang bab dari awal (cacat: 1.1–1.7 lalu terulang). Sekarang sambungan
 * hanya dipicu bila struktur sub-bab belum lengkap + memakai prompt ringkas.
 * Jalankan: `npm test` di folder backend.
 */
import { perluSambungBab, promptLanjutanBab, varianFor } from '../src/routes/projects.routes';

let gagal = 0;
const cek = (nama: string, syarat: boolean, nilai?: unknown) => {
  console.log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${nilai !== undefined ? ' -> ' + JSON.stringify(nilai) : ''}`);
  if (!syarat) gagal++;
};

const p = { metode: 'Kuantitatif', jenis: 'skripsi' };
const subsBab1 = varianFor(p).bab1.subs.map((s, i) => `1.${i + 1} ${s.label}`);
const teksLengkap = subsBab1.map((h) => `${h}\n\nIni isi paragraf singkat untuk pengujian.\n`).join('\n');
const teksSebagian = `${subsBab1[0]}\n\nIsi 1.1.\n\n${subsBab1[1]}\n\nIsi 1.2.\n`;

// 1) Struktur sub-bab lengkap + di bawah target → JANGAN sambung (menghindari tulis ulang).
cek('lengkap & pendek → tak perlu sambung', perluSambungBab('bab1', p, teksLengkap, 25000) === false);

// 2) Struktur belum lengkap + di bawah target → perlu sambung.
cek('sebagian & pendek → perlu sambung', perluSambungBab('bab1', p, teksSebagian, 25000) === true);

// 3) Struktur belum lengkap tapi panjang sudah ≥ 95% target → jangan sambung.
const panjang = `${subsBab1[0]}\n\n${'x'.repeat(30000)}`;
cek('sebagian tapi panjang cukup → tak perlu sambung', perluSambungBab('bab1', p, panjang, 25000) === false);

// 4) Target 0 (tak terdeteksi) → jangan sambung.
cek('target 0 → tak perlu sambung', perluSambungBab('bab1', p, teksSebagian, 0) === false);

// 5) Heading tebal/markdown tetap terdeteksi sudah ada.
const tebal = subsBab1.map((h) => `**${h}**\n\nIsi.\n`).join('\n');
cek('heading tebal terdeteksi lengkap', perluSambungBab('bab1', p, tebal, 25000) === false);

// 6) Prompt sambungan TIDAK memuat penanda lama / spesifikasi struktur penuh.
const pr = promptLanjutanBab('bab1', p, teksSebagian, 25000);
cek('prompt lanjutan tanpa "=== LANJUTAN ==="', !pr.includes('=== LANJUTAN ==='));
cek('prompt lanjutan tanpa spesifikasi struktur penuh', !pr.includes('TARGET KEDALAMAN') && pr.length < 4000, pr.length);
cek('prompt lanjutan menyebut sub yang belum', pr.includes('MASIH perlu ditulis') && pr.includes('1.3'), pr.slice(0, 120));
cek('prompt lanjutan menyebut sub yang sudah', pr.includes('SUDAH ditulis') && pr.includes('1.1'));

// 7) Saat struktur lengkap, prompt (bila terpanggil) tak lagi melist sub "belum".
const prLengkap = promptLanjutanBab('bab1', p, teksLengkap, 25000);
cek('prompt lengkap: tak ada sub "belum"', !prLengkap.includes('MASIH perlu ditulis'));

console.log(`\n${gagal === 0 ? 'SEMUA UJI SAMBUNGAN BAB LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

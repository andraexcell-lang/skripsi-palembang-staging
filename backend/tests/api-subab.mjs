/**
 * Uji integrasi rute aksi sub-bab: Ringkas & Penjelasan (butuh server berjalan).
 * Jalankan: `npm run test:api` di folder backend (backend harus aktif di :5000).
 *
 * Uji ini hanya menyentuh jalur validasi — tidak memanggil AI / tidak mengubah naskah.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.API_BASE || 'http://127.0.0.1:5000';
const here = path.dirname(fileURLToPath(import.meta.url));
const env = {};
for (const line of fs.readFileSync(path.join(here, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2];
}
const EMAIL = process.env.UJI_EMAIL || 'ujistg700248@fldubai.com';
const PASSWORD = process.env.UJI_PASSWORD || 'Staging#2026Uji';

const log = (...a) => console.log(...a);
let gagal = 0;
const cek = (nama, syarat, extra) => {
  log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''}`);
  if (!syarat) gagal++;
};

const lr = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const tok = (await lr.json()).access_token;
if (!tok) { console.error('LOGIN GAGAL'); process.exit(1); }
const H = { Authorization: 'Bearer ' + tok };
log('login OK');

const api = async (p, opt = {}) => {
  const r = await fetch(`${BASE}${p}`, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, j };
};
const post = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const cr = await post('/api/projects', { judul: 'UJI SUB-BAB RINGKAS PENJELASAN 123456', jenis: 'skripsi', metode: 'Kuantitatif', tahap: 'full' });
if (!cr.j.item) { console.error('GAGAL BUAT PROYEK', cr.status, cr.j); process.exit(1); }
const id = cr.j.item.id;
log('proyek uji:', id);

try {
  // Rute harus terdaftar (bukan 404) dan menolak bab tak dikenal.
  let r = await post(`/api/projects/${id}/ringkas`, { bab: 'bab99', judul: '1.1 Latar Belakang' });
  cek('ringkas: bab tak dikenal → 400', r.status === 400, { status: r.status, err: r.j.error });

  r = await post(`/api/projects/${id}/penjelasan`, { bab: 'bab99', judul: '1.1 Latar Belakang' });
  cek('penjelasan: bab tak dikenal → 400', r.status === 400, { status: r.status, err: r.j.error });

  // Bab valid tapi belum digenerate → 400 tanpa memanggil AI.
  r = await post(`/api/projects/${id}/ringkas`, { bab: 'bab1', judul: '1.1 Latar Belakang' });
  cek('ringkas: bab kosong → 400 belum digenerate', r.status === 400 && /belum digenerate/i.test(r.j.error || ''), { status: r.status, err: r.j.error });

  r = await post(`/api/projects/${id}/penjelasan`, { bab: 'bab1', judul: '1.1 Latar Belakang' });
  cek('penjelasan: bab kosong → 400 belum digenerate', r.status === 400 && /belum digenerate/i.test(r.j.error || ''), { status: r.status, err: r.j.error });

  // Judul kosong / terlalu panjang ditolak sebelum menyentuh naskah.
  r = await post(`/api/projects/${id}/ringkas`, { bab: 'bab1', judul: 'x'.repeat(200) });
  cek('ringkas: judul >160 → 400', r.status === 400, { status: r.status, err: r.j.error });

  r = await post(`/api/projects/${id}/penjelasan`, { bab: 'bab1', judul: '' });
  cek('penjelasan: judul kosong → 400', r.status === 400, { status: r.status, err: r.j.error });

  // Proyek tak dikenal → 404.
  r = await post('/api/projects/00000000-0000-0000-0000-000000000000/ringkas', { bab: 'bab1', judul: '1.1 Latar Belakang' });
  cek('ringkas: proyek tak dikenal → 404', r.status === 404, { status: r.status });

  // Tambah Sub-bab: rute terdaftar + validasi (tanpa memanggil AI).
  r = await post(`/api/projects/${id}/sub-bab/tambah`, { bab: 'bab99', judul: 'Analisis Tambahan' });
  cek('tambah sub-bab: bab tak dikenal → 400', r.status === 400, { status: r.status, err: r.j.error });

  r = await post(`/api/projects/${id}/sub-bab/tambah`, { bab: 'bab1', judul: '' });
  cek('tambah sub-bab: judul kosong → 400', r.status === 400, { status: r.status, err: r.j.error });

  r = await post(`/api/projects/${id}/sub-bab/tambah`, { bab: 'bab1', judul: 'x'.repeat(200) });
  cek('tambah sub-bab: judul >120 → 400', r.status === 400, { status: r.status, err: r.j.error });

  r = await post(`/api/projects/${id}/sub-bab/tambah`, { bab: 'bab1', judul: 'Analisis Tambahan' });
  cek('tambah sub-bab: bab kosong → 400 belum digenerate', r.status === 400 && /belum digenerate/i.test(r.j.error || ''), { status: r.status, err: r.j.error });

  r = await post('/api/projects/00000000-0000-0000-0000-000000000000/sub-bab/tambah', { bab: 'bab1', judul: 'Analisis Tambahan' });
  cek('tambah sub-bab: proyek tak dikenal → 404', r.status === 404, { status: r.status });

  // Regresi: menyisipkan sub-bab TIDAK boleh mengubah/menghapus isi bab yang ada.
  // Semai naskah langsung ke DB (melewati normalisasi) — termasuk blok "Daftar Pustaka"
  // per bab — lalu sisipkan sub-bab manual (gratis) dan pastikan semua masih utuh.
  const { createClient } = await import('@supabase/supabase-js');
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const semai =
    '1.1 Latar Belakang\n\nParagraf uji pertama yang harus tetap ada setelah penyisipan.\n\n' +
    '1.2 Rumusan Masalah\n\nParagraf kedua yang juga harus tetap ada.\n\n' +
    'Daftar Pustaka\n\nSantoso, B. (2023). Judul Buku Uji. Penerbit.';
  const { error: eSemai } = await svc.from('projects').update({ content: { bab1: semai } }).eq('id', id);
  cek('tambah sub-bab: semai naskah uji', !eSemai, eSemai && eSemai.message);

  r = await post(`/api/projects/${id}/sub-bab/tambah`, { bab: 'bab1', judul: 'Uji Sisip', isi: 'Isi sub-bab uji yang disisipkan manual.' });
  cek('tambah sub-bab (manual): 200', r.status === 200, { status: r.status, err: r.j.error });
  const sesudah = String(r.j.content || '');
  cek('tambah sub-bab: nomor lanjut 1.3', /^1\.3 Uji Sisip/m.test(sesudah), { head: sesudah.split('\n').slice(0, 12) });
  cek('tambah sub-bab: paragraf 1.1 lama tetap ada', /Paragraf uji pertama yang harus tetap ada/.test(sesudah));
  cek('tambah sub-bab: paragraf 1.2 lama tetap ada', /Paragraf kedua yang juga harus tetap ada/.test(sesudah));
  cek('tambah sub-bab: blok daftar pustaka per bab TIDAK dihapus', /Santoso, B\. \(2023\)/.test(sesudah) && /\bDaftar Pustaka\b/.test(sesudah));
  cek('tambah sub-bab: isi manual tersimpan', /Isi sub-bab uji yang disisipkan manual/.test(sesudah));

  // Identitas naskah (halaman muka): simpan + persistensi + proyek tak dikenal.
  r = await api(`/api/projects/${id}/identitas`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nama: 'Uji Penulis', nim: '202012345', jurusan: 'Manajemen', fakultas: 'Ekonomi dan Bisnis', kampus: 'Universitas Uji', pembimbing: 'Dr. Pembimbing', kota: 'Palembang', tahun: '2026' }) });
  cek('identitas: simpan → 200', r.status === 200 && r.j.identitas?.nim === '202012345' && r.j.identitas?.kampus === 'Universitas Uji', { status: r.status, err: r.j.error });

  const pg = await api(`/api/projects/${id}`);
  cek('identitas: tersimpan di proyek', pg.j.item?.identitas?.pembimbing === 'Dr. Pembimbing' && pg.j.item?.identitas?.kota === 'Palembang', { idn: pg.j.item?.identitas });

  r = await api('/api/projects/00000000-0000-0000-0000-000000000000/identitas', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nama: 'X' }) });
  cek('identitas: proyek tak dikenal → 404', r.status === 404, { status: r.status });

  // Setelan Naskah (jumlah rumusan masalah + jatah referensi).
  r = await api(`/api/projects/${id}/setelan-naskah`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rumusan: '3', refMode: 'banyak' }) });
  cek('setelan naskah: simpan → 200', r.status === 200 && r.j.setelan?.rumusan === '3' && r.j.setelan?.refMode === 'banyak', { status: r.status, setelan: r.j.setelan });
  r = await api(`/api/projects/${id}/setelan-naskah`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rumusan: '9' }) });
  cek('setelan naskah: rumusan 9 → 400', r.status === 400, { status: r.status });
  r = await api(`/api/projects/${id}/setelan-naskah`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refMode: 'wow' }) });
  cek('setelan naskah: refMode tak dikenal → 400', r.status === 400, { status: r.status });

  // Data awal per bab (konteks, tidak masuk naskah).
  r = await api(`/api/projects/${id}/data-awal`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab1', teks: 'Data awal uji: 62% responden menyatakan ...' }) });
  cek('data awal: simpan → 200', r.status === 200 && /62%/.test(r.j.dataAwal?.bab1 || ''), { status: r.status });
  r = await api(`/api/projects/${id}/data-awal`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab99', teks: 'x' }) });
  cek('data awal: bab tak dikenal → 400', r.status === 400, { status: r.status });

  // Foto dokumentasi lampiran (data URL 1x1 PNG — tanpa AI).
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  r = await api(`/api/projects/${id}/lampiran/foto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jenis: 'salah', foto: [{ nama: 'a', dataUrl: png }] }) });
  cek('foto lampiran: jenis tak dikenal → 400', r.status === 400, { status: r.status });
  r = await api(`/api/projects/${id}/lampiran/foto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jenis: 'dokumentasi_penelitian', foto: [{ nama: 'Wawancara', dataUrl: png, w: 1, h: 1 }] }) });
  const fotoId = r.j.foto?.[0]?.id;
  cek('foto lampiran: tambah → 200 & tersimpan', r.status === 200 && !!fotoId && (r.j.semua || []).some((f) => f.id === fotoId), { status: r.status, id: fotoId });
  const pgFoto = await api(`/api/projects/${id}`);
  cek('foto lampiran: persist di proyek', (pgFoto.j.item?.content?.lampiranFoto || []).some((f) => f.id === fotoId), { n: (pgFoto.j.item?.content?.lampiranFoto || []).length });
  r = await api(`/api/projects/${id}/lampiran/foto/${fotoId}`, { method: 'DELETE' });
  cek('foto lampiran: hapus → 200', r.status === 200 && !(r.j.semua || []).some((f) => f.id === fotoId), { status: r.status });
  r = await api(`/api/projects/${id}/lampiran/foto/tidak-ada`, { method: 'DELETE' });
  cek('foto lampiran: hapus id tak dikenal → 404', r.status === 404, { status: r.status });
} finally {
  const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
  log('cleanup', id, 'HTTP', del.status);
}

if (gagal) { console.error(`\n${gagal} UJI GAGAL ❌`); process.exit(1); }
log('\nSEMUA UJI SUB-BAB RINGKAS/PENJELASAN LULUS ✅');
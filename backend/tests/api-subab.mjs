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
} finally {
  const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
  log('cleanup', id, 'HTTP', del.status);
}

if (gagal) { console.error(`\n${gagal} UJI GAGAL ❌`); process.exit(1); }
log('\nSEMUA UJI SUB-BAB RINGKAS/PENJELASAN LULUS ✅');
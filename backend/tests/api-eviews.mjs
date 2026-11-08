/**
 * Uji integrasi endpoint Olah Data EViews + ekspor RIS (butuh server berjalan).
 * Jalankan: `npm run test:api` di folder backend (backend harus aktif di :5000).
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
  return { status: r.status, j, headers: r.headers };
};

// Panel sintetis: 6 entitas × 6 tahun.
const baris = ['id,tahun,X1,X2,Y'];
for (let e = 0; e < 6; e++) {
  for (let t = 0; t < 6; t++) {
    const x1 = 2 + 0.3 * t + ((e * 7 + t * 3) % 5) * 0.2;
    const x2 = 3 + 0.2 * e + ((e * 5 + t * 2) % 4) * 0.2;
    const y = 1 + 0.5 * x1 + 0.3 * x2 + e * 0.4 + ((e + t) % 3) * 0.1;
    baris.push(`E${e + 1},${2021 + t},${x1.toFixed(2)},${x2.toFixed(2)},${y.toFixed(2)}`);
  }
}
const csv = baris.join('\n');

const cr = await api('/api/projects', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ judul: 'UJI EVIEWS PANEL 123456', jenis: 'skripsi', metode: 'Kuantitatif', tahap: 'full' }),
});
const id = cr.j.item?.id;
if (!id) { console.error('GAGAL BUAT PROYEK', cr.status, cr.j); process.exit(1); }

try {
  let r = await api(`/api/projects/${id}/olah-data/eviews`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv }),
  });
  cek('EViews: 200 & ok', r.status === 200 && r.j.ok, { status: r.status, err: r.j.error });
  cek('EViews: 6 entitas terbaca', r.j.angka?.panel?.entitas === 6, r.j.angka?.panel?.entitas);
  cek('EViews: markdown memuat Uji Chow', /Uji Chow/.test(r.j.markdown || ''));
  cek('EViews: ada Chow/Hausman/LM', !!(r.j.angka?.chow && r.j.angka?.hausman && r.j.angka?.lm), r.j.angka?.model);

  r = await api(`/api/projects/${id}/olah-data/eviews/terapkan`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hasil: { n: 36, variabel: ['X1', 'X2', 'Y'], markdown: '# ringkas uji', ringkas: 'panel uji' } }),
  });
  cek('EViews: terapkan 200 & siapBab4', r.status === 200 && r.j.siapBab4 === true, r.status);

  r = await api(`/api/projects/${id}/olah-data`);
  cek('EViews: hasil tersimpan di content.olahData', !!r.j.item?.markdown, r.j.item?.ringkas);

  // RIS: endpoint aktif — 200 berisi blok RIS, atau 400 bila tidak ada referensi.
  r = await api(`/api/projects/${id}/references/ris`);
  const risTeks = typeof r.j === 'string' ? r.j : '';
  cek('RIS: endpoint aktif (200 berisi RIS atau 400 kosong)',
    (r.status === 200 && /TY  - /.test(risTeks) && /ER  - /.test(risTeks)) ||
    (r.status === 400 && /kosong/i.test(r.j?.error || '')),
    { status: r.status, tipe: r.headers.get('content-type'), awal: risTeks.slice(0, 40) });

  // Data panel dengan satu entitas → 400 pesan jelas.
  const satu = ['id,tahun,Y,X1', ...Array.from({ length: 8 }, (_, i) => `A,${2020 + i},${1 + i},${2 + i}`)].join('\n');
  r = await api(`/api/projects/${id}/olah-data/eviews`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv: satu }),
  });
  cek('EViews: satu entitas ditolak 400', r.status === 400 && /2 entitas/i.test(r.j.error || ''), { status: r.status, err: (r.j.error || '').slice(0, 70) });
} finally {
  const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
  log('cleanup', id, 'HTTP', del.status);
}

log(`\n${gagal === 0 ? 'SEMUA UJI EVIEWS/RIS LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);
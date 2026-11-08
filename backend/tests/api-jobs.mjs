/**
 * Uji integrasi endpoint ANTREAN TUGAS (job queue) — kontrak status/progress/label
 * + guardrail sebelum antre. TIDAK memicu generate AI (agar cepat & offline-safe).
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
  return { status: r.status, j };
};
const postJson = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const cr = await api('/api/projects', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ judul: 'UJI JOB QUEUE 123456', jenis: 'skripsi', metode: 'Kuantitatif', tahap: 'full' }),
});
const id = cr.j.item?.id;
if (!id) { console.error('GAGAL BUAT PROYEK', cr.status, cr.j); process.exit(1); }

try {
  // bab tidak dikenal → 400
  let r = await postJson(`/api/projects/${id}/jobs/bab`, { bab: 'bab99' });
  cek('antre: bab tak dikenal 400', r.status === 400, r.status);

  // Bab V tanpa Bab IV → 422 BAB5_BUTUH_BAB4
  r = await postJson(`/api/projects/${id}/jobs/bab`, { bab: 'bab5' });
  cek('antre: Bab V tanpa Bab IV 422 BAB5_BUTUH_BAB4', r.status === 422 && r.j.code === 'BAB5_BUTUH_BAB4', { status: r.status, code: r.j.code });

  // Bab IV tanpa data → 422 BAB4_BUTUH_DATA
  r = await postJson(`/api/projects/${id}/jobs/bab`, { bab: 'bab4' });
  cek('antre: Bab IV tanpa data 422 BAB4_BUTUH_DATA', r.status === 422 && r.j.code === 'BAB4_BUTUH_DATA', { status: r.status, code: r.j.code });

  // Daftar tugas kosong
  r = await api(`/api/projects/${id}/jobs`);
  cek('antre: GET /jobs → items kosong', r.status === 200 && Array.isArray(r.j.items) && r.j.items.length === 0, r.j.items?.length);
  cek('antre: statistik konkurensi ≥ 1', r.j.statistik?.konkurensi >= 1, r.j.statistik);

  // ?aktif=1
  r = await api(`/api/projects/${id}/jobs?aktif=1`);
  cek('antre: GET /jobs?aktif=1 → 200', r.status === 200 && Array.isArray(r.j.items), r.status);

  // Tugas tak dikenal → 404
  r = await api(`/api/projects/${id}/jobs/job_tidak_ada`);
  cek('antre: job tak dikenal 404', r.status === 404, r.status);

  // Proyek tak dikenal → 404
  r = await api(`/api/projects/00000000-0000-0000-0000-000000000000/jobs`);
  cek('antre: proyek tak dikenal 404', r.status === 404, r.status);
} finally {
  const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
  log('cleanup', id, 'HTTP', del.status);
}

log(`\n${gagal === 0 ? 'SEMUA UJI JOB QUEUE LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

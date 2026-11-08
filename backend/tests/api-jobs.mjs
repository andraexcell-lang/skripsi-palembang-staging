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

  // ---- Antrean OLAH DATA deterministik (SPSS) — tanpa AI ----
  const csv = 'Responden,X1,X2,Y\n' +
    Array.from({ length: 12 }, (_, i) => `${i + 1},${3 + (i % 3)},${2 + (i % 3)},${3 + ((i + 1) % 3)}`).join('\n');

  r = await postJson(`/api/projects/${id}/jobs/olah`, { alat: 'xxx', csv });
  cek('antre olah: alat tak dikenal 400', r.status === 400, r.status);

  r = await postJson(`/api/projects/${id}/jobs/olah`, { alat: 'spss', csv: '' });
  cek('antre olah: data kosong 400', r.status === 400, r.status);

  r = await postJson(`/api/projects/${id}/jobs/olah`, { alat: 'spss', csv });
  cek('antre olah: enqueue 202 + job', r.status === 202 && !!r.j.job?.id, { status: r.status, job: r.j.job?.id });
  const jobOlah = r.j.job?.id;

  // Poll sampai terminal (analisis deterministik cepat).
  let jr = null;
  for (let i = 0; i < 80 && jobOlah; i++) {
    jr = await api(`/api/projects/${id}/jobs/${jobOlah}`);
    const st = jr.j?.job?.status;
    if (st === 'selesai' || st === 'gagal' || st === 'dibatal') break;
    await new Promise((res) => setTimeout(res, 250));
  }
  const jOlah = jr?.j?.job;
  cek('antre olah: selesai', jOlah?.status === 'selesai', jOlah?.status || jr?.status);
  cek('antre olah: hasil markdown ada', typeof jOlah?.hasil?.markdown === 'string' && jOlah.hasil.markdown.length > 20);

  // Daftar tidak membawa `hasil` (cegah payload besar).
  const listJobs = await api(`/api/projects/${id}/jobs`);
  cek('antre olah: daftar tanpa hasil', (listJobs.j.items || []).every((x) => !('hasil' in x)));

  // Unduh hasil non-biner (analisis) → 409 (hanya berkas biner seperti PPTX yang bisa diunduh).
  r = await api(`/api/projects/${id}/jobs/${jobOlah}/unduh`);
  cek('antre olah: unduh non-biner 409', r.status === 409, r.status);

  // ---- Kontrak PEMBATALAN ----
  r = await api(`/api/projects/${id}/jobs/job_tidak_ada`, { method: 'DELETE' });
  cek('batal: job tak dikenal 404', r.status === 404, r.status);

  r = await postJson(`/api/projects/${id}/jobs/olah`, { alat: 'spss', csv });
  if (r.status === 402) {
    log('SKIP batal berjalan: kredit tidak cukup untuk tugas kedua');
  } else {
    const jobBatal = r.j.job?.id;
    cek('batal: enqueue 202 + job', r.status === 202 && !!jobBatal, r.status);
    r = await api(`/api/projects/${id}/jobs/${jobBatal}`, { method: 'DELETE' });
    cek('batal: DELETE ok:true + job', r.status === 200 && r.j.ok === true && !!r.j.job, { status: r.status, st: r.j.job?.status });
    const stBatal = r.j.job?.status;
    cek('batal: status dibatal/selesai', stBatal === 'dibatal' || stBatal === 'selesai', stBatal);
    // GET setelah batal tetap konsisten (terminal).
    const after = await api(`/api/projects/${id}/jobs/${jobBatal}`);
    const stAfter = after.j?.job?.status;
    cek('batal: GET konsisten terminal', stAfter === 'dibatal' || stAfter === 'selesai', stAfter);
  }

  // ---- PPT: validasi tanpa memicu AI ----
  r = await postJson(`/api/projects/${id}/jobs/ppt`, { materi: 'pendek' });
  cek('antre ppt: materi < 50 → 400', r.status === 400, r.status);

  // Unduh job tak dikenal → 404
  r = await api(`/api/projects/${id}/jobs/job_tidak_ada/unduh`);
  cek('antre: unduh job tak dikenal 404', r.status === 404, r.status);
} finally {
  const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
  log('cleanup', id, 'HTTP', del.status);
}

log(`\n${gagal === 0 ? 'SEMUA UJI JOB QUEUE LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

/**
 * Uji integrasi guardrail Bab IV sadar-metode (butuh server berjalan).
 * Jalankan: `npm run test:api` di folder backend (backend harus aktif di :5000).
 *
 * Akun uji dapat dioverride lewat env:
 *   API_BASE, UJI_EMAIL, UJI_PASSWORD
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

const buat = async (metode, tahap = 'full') => {
  const cr = await api('/api/projects', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ judul: `UJI GUARDRAIL METODE ${metode} ${tahap} 123456`, jenis: 'skripsi', metode, tahap }),
  });
  if (!cr.j.item) { console.error('GAGAL BUAT PROYEK', cr.status, cr.j); process.exit(1); }
  return cr.j.item.id;
};

const idKual = await buat('Kualitatif');
const idKuan = await buat('Kuantitatif');
const idCamp = await buat('Mixed Method');
const idProp = await buat('Kuantitatif', 'proposal');
log('proyek uji:', { idKual, idKuan, idCamp, idProp });

try {
  // ---- KUALITATIF ----
  let r = await api(`/api/projects/${idKual}/bab4/kesiapan`);
  cek('KUAL: kesiapan metode=kualitatif', r.j.metode === 'kualitatif', r.j.metode);
  cek('KUAL: butuhData=true, siap=false', r.j.butuhData === true && r.j.siap === false, { b: r.j.butuhData, s: r.j.siap });
  cek('KUAL: aksi utama dataBab4 lebih dulu', Object.keys(r.j.aksi || {})[0] === 'dataBab4', Object.keys(r.j.aksi || {}));

  r = await api(`/api/projects/${idKual}/generate-bab`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab4' }) });
  cek('KUAL: generate Bab IV tanpa data ditolak 422', r.status === 422 && r.j.code === 'BAB4_BUTUH_DATA', { status: r.status, code: r.j.code });
  cek('KUAL: wording menyebut kualitatif', /kualitatif/i.test(r.j.error || ''), (r.j.error || '').slice(0, 80));
  cek('KUAL: respon galat membawa metode', r.j.metode === 'kualitatif', r.j.metode);

  // tempel transkrip (>= 40 karakter)
  const transkrip = 'TRANSKRIP WAWANCARA\nInforman 1: "Motivasi kerja meningkat setelah budaya kerja digital diterapkan."\nInforman 2: "Koordinasi antardivisi kini lebih cepat dan terukur."';
  r = await api(`/api/projects/${idKual}/data-bab4`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teks: transkrip }) });
  cek('KUAL: data-bab4 tersimpan 200', r.status === 200 && r.j.ok, r.status);

  r = await api(`/api/projects/${idKual}/bab4/kesiapan`);
  cek('KUAL: setelah tempel siap=true & jenis=dataBab4', r.j.siap === true && r.j.jenis === 'dataBab4', { s: r.j.siap, jenis: r.j.jenis });

  // ---- KUANTITATIF ----
  r = await api(`/api/projects/${idKuan}/bab4/kesiapan`);
  cek('KUAN: kesiapan metode=kuantitatif', r.j.metode === 'kuantitatif', r.j.metode);
  cek('KUAN: aksi utama olahData lebih dulu', Object.keys(r.j.aksi || {})[0] === 'olahData', Object.keys(r.j.aksi || {}));
  r = await api(`/api/projects/${idKuan}/generate-bab`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab4' }) });
  cek('KUAN: galat 422 & wording olah data', r.status === 422 && /hasil olah data/i.test(r.j.error || ''), { status: r.status, err: (r.j.error || '').slice(0, 60) });

  // ---- CAMPURAN ----
  r = await api(`/api/projects/${idCamp}/bab4/kesiapan`);
  cek('CAMP: kesiapan metode=campuran', r.j.metode === 'campuran', r.j.metode);
  r = await api(`/api/projects/${idCamp}/generate-bab`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab4' }) });
  cek('CAMP: galat 422 & wording campuran', r.status === 422 && /campuran|mixed/i.test(r.j.error || ''), { status: r.status });

  // ---- GUARDRAIL BAB V: butuh Bab IV dulu (semua metode) ----
  r = await api(`/api/projects/${idKuan}/generate-bab`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab5' }) });
  cek('BAB V KUAN: ditolak 422 code BAB5_BUTUH_BAB4', r.status === 422 && r.j.code === 'BAB5_BUTUH_BAB4', { status: r.status, code: r.j.code });
  cek('BAB V KUAN: wording menyebut Bab IV', /Bab IV/i.test(r.j.error || ''), (r.j.error || '').slice(0, 80));

  r = await api(`/api/projects/${idKual}/generate-bab`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab5' }) });
  cek('BAB V KUAL: ditolak 422 code BAB5_BUTUH_BAB4', r.status === 422 && r.j.code === 'BAB5_BUTUH_BAB4', { status: r.status, code: r.j.code });

  // ---- PROPOSAL: IV–V terkunci → tidak butuh data ----
  r = await api(`/api/projects/${idProp}/bab4/kesiapan`);
  cek('PROPOSAL: butuhData=false (Bab IV terkunci)', r.j.butuhData === false, r.j.butuhData);
} finally {
  for (const id of [idKual, idKuan, idCamp, idProp]) {
    const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
    log('cleanup', id, 'HTTP', del.status);
  }
}

log(`\n${gagal === 0 ? 'SEMUA UJI GUARDRAIL METODE LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);
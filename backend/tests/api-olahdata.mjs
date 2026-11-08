/**
 * Uji integrasi API Olah Data SPSS + guardrail Bab IV (butuh server berjalan).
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

// ---- login ----
const lr = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const tok = (await lr.json()).access_token;
if (!tok) { console.error('LOGIN GAGAL'); process.exit(1); }
const H = { Authorization: 'Bearer ' + tok };
log('login OK');

// ---- buat proyek uji ----
const cr = await fetch(`${BASE}/api/projects`, {
  method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
  body: JSON.stringify({ judul: 'UJI OLAH DATA SPSS DAN GUARDRAIL BAB IV', jenis: 'skripsi', metode: 'Kuantitatif', tahap: 'full' }),
});
const crj = await cr.json();
if (!crj.item) { console.error('GAGAL BUAT PROYEK', cr.status, crj); process.exit(1); }
const ID = crj.item.id;
log('proyek uji:', ID);

const api = async (p, opt = {}) => {
  const r = await fetch(`${BASE}${p}`, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, j };
};

try {
  // 1. kesiapan awal
  let r = await api(`/api/projects/${ID}/bab4/kesiapan`);
  cek('kesiapan awal: siap=false', r.status === 200 && r.j.siap === false, r.j);
  cek('kesiapan awal: metode=kuantitatif', r.j.metode === 'kuantitatif', r.j.metode);

  // 2. generate Bab IV tanpa data -> 422
  r = await api(`/api/projects/${ID}/generate-bab`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bab: 'bab4' }) });
  cek('generate Bab IV tanpa data ditolak 422', r.status === 422 && r.j.code === 'BAB4_BUTUH_DATA', { status: r.status, code: r.j.code });

  // 3. siapkan CSV 110x30 (X1.1..10, X2.1..10, Y.1..10)
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(20261102);
  const normal = () => { const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const clamp15 = (x) => Math.max(1, Math.min(5, Math.round(x)));
  const header = ['No'];
  for (const v of ['X1', 'X2', 'Y']) for (let j = 1; j <= 10; j++) header.push(`${v}.${j}`);
  const baris = [header.join(',')];
  for (let i = 0; i < 110; i++) {
    const l1 = 3.8 + 0.6 * normal(), l2 = 3.8 + 0.6 * normal();
    const ly = 0.6 * l1 + 0.45 * l2 + 0.4 * normal();
    const row = [i + 1];
    for (let j = 0; j < 10; j++) row.push(clamp15(l1 + 0.5 * normal()));
    for (let j = 0; j < 10; j++) row.push(clamp15(l2 + 0.5 * normal()));
    for (let j = 0; j < 10; j++) row.push(clamp15(ly + 0.5 * normal()));
    baris.push(row.join(','));
  }
  const csv = baris.join('\n');
  log('CSV dibuat:', csv.split('\n').length - 1, 'responden x', header.length - 1, 'item');

  // 4. olah data spss
  const fd = new FormData();
  fd.append('file', new Blob([csv], { type: 'text/csv' }), 'uji-110x30.csv');
  let resp = await fetch(`${BASE}/api/projects/${ID}/olah-data/spss`, { method: 'POST', headers: H, body: fd });
  const hasil = await resp.json();
  cek('olah-data/spss HTTP 200', resp.status === 200 && hasil.ok, resp.status);
  cek('n terbaca 110', hasil.n === 110, hasil.n);
  cek('variabel X1,X2,Y terdeteksi', ['X1', 'X2', 'Y'].every((v) => (hasil.variabel || []).includes(v)), hasil.variabel);
  cek('regresi ada', !!hasil.angka?.regresi, hasil.angka?.regresi);
  cek('R2 wajar', hasil.angka?.regresi?.R2 > 0.2, hasil.angka?.regresi?.R2);
  cek('X1 signifikan', hasil.angka?.regresi?.koef?.X1?.sig < 0.05, hasil.angka?.regresi?.koef?.X1);
  cek('X2 signifikan', hasil.angka?.regresi?.koef?.X2?.sig < 0.05, hasil.angka?.regresi?.koef?.X2);
  cek('markdown berisi tabel', /Analisis Regresi Linear Berganda/.test(hasil.markdown || ''));
  cek('alpha > 0.7', Object.values(hasil.angka?.reliabilitas || {}).every((a) => a > 0.7), hasil.angka?.reliabilitas);
  log('\n--- ringkas ---\n' + hasil.ringkas + '\n');

  // 5. belum disimpan -> kesiapan tetap false
  r = await api(`/api/projects/${ID}/bab4/kesiapan`);
  cek('sebelum terapkan: siap=false', r.j.siap === false, r.j.jenis);

  // 6. terapkan (Jadikan Data Bab IV)
  r = await api(`/api/projects/${ID}/olah-data/spss/terapkan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hasil }) });
  cek('terapkan: siapBab4=true', r.status === 200 && r.j.siapBab4 === true, r.j);

  // 7. kesiapan setelah simpan
  r = await api(`/api/projects/${ID}/bab4/kesiapan`);
  cek('sesudah terapkan: siap=true & jenis=olahData', r.j.siap === true && r.j.jenis === 'olahData', { jenis: r.j.jenis, ringkas: (r.j.ringkas || '').slice(0, 80) });

  // 8. GET olah-data tersimpan
  r = await api(`/api/projects/${ID}/olah-data`);
  cek('GET olah-data mengembalikan item', !!r.j.item && r.j.item.n === 110, r.j.item?.n);

  // 9. prompt Bab IV harus memuat data (bukan simulasi)
  const pr = await api(`/api/projects/${ID}`);
  cek('content.tabulasi & olahData tersimpan', !!pr.j.item.content?.tabulasi && !!pr.j.item.content?.olahData, { tabulasi: pr.j.item.content?.tabulasi?.length, olahData: !!pr.j.item.content?.olahData });
} finally {
  const del = await fetch(`${BASE}/api/projects/${ID}`, { method: 'DELETE', headers: H });
  log('\ncleanup proyek uji: HTTP', del.status);
}

log(`\n${gagal === 0 ? 'SEMUA UJI API LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);
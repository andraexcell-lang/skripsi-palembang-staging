/**
 * Uji integrasi API Olah Data SmartPLS (butuh server berjalan).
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

const cr = await api('/api/projects', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ judul: 'UJI OLAH DATA SMARTPLS 123456', jenis: 'skripsi', metode: 'Kuantitatif', tahap: 'full' }),
});
if (!cr.j.item) { console.error('GAGAL BUAT PROYEK', cr.status, cr.j); process.exit(1); }
const ID = cr.j.item.id;
log('proyek uji:', ID);

// Data sintetis X1, X2 → M → Y (110 responden; 10/10/5/8 indikator).
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261108);
const normal = () => { const u = Math.max(rnd(), 1e-9), v = Math.max(rnd(), 1e-9); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const clamp15 = (x) => Math.max(1, Math.min(5, Math.round(x)));
const struktur = { X1: 10, X2: 10, M: 5, Y: 8 };
const header = ['No'];
for (const [k, jml] of Object.entries(struktur)) for (let j = 1; j <= jml; j++) header.push(`${k}.${j}`);
const baris = [header.join(',')];
for (let i = 0; i < 110; i++) {
  const lx1 = 3.7 + 0.6 * normal(), lx2 = 3.7 + 0.6 * normal();
  const lm = 0.5 * lx1 + 0.4 * lx2 + 0.5 * normal();
  const ly = 0.45 * lm + 0.3 * lx1 + 0.45 * normal();
  const lat = { X1: lx1, X2: lx2, M: lm, Y: ly };
  const row = [i + 1];
  for (const [k, jml] of Object.entries(struktur)) for (let j = 0; j < jml; j++) row.push(clamp15(lat[k] + 0.45 * normal()));
  baris.push(row.join(','));
}
const csv = baris.join('\n');
log('CSV dibuat:', baris.length - 1, 'responden x', header.length - 1, 'indikator');

try {
  // 1. Kesiapan awal
  let r = await api(`/api/projects/${ID}/bab4/kesiapan`);
  cek('kesiapan awal: siap=false', r.j.siap === false, r.j.siap);

  // 2. Olah SmartPLS + simpan langsung jadi data Bab IV
  const fd = new FormData();
  fd.append('file', new Blob([csv], { type: 'text/csv' }), 'uji-smartpls.csv');
  let resp = await fetch(`${BASE}/api/projects/${ID}/olah-data/smartpls?simpan=1`, { method: 'POST', headers: H, body: fd });
  const hasil = await resp.json();
  cek('olah-data/smartpls HTTP 200', resp.status === 200 && hasil.ok, resp.status);
  cek('n terbaca 110', hasil.n === 110, hasil.n);
  cek('konstruk X1,X2,M,Y terdeteksi', ['X1', 'X2', 'M', 'Y'].every((k) => (hasil.variabel || []).includes(k)), hasil.variabel);
  cek('outer model: AVE ada', !!hasil.angka?.outer?.ave, hasil.angka?.outer?.ave);
  cek('outer model: CR semua > 0.7', Object.values(hasil.angka?.outer?.cr || {}).every((v) => v > 0.7), hasil.angka?.outer?.cr);
  cek('jalur struktural = 5', (hasil.angka?.jalur || []).length === 5, (hasil.angka?.jalur || []).map((j) => `${j.dari}->${j.ke}`));
  cek('R2 Y > 0.2', hasil.angka?.r2?.Y?.R2 > 0.2, hasil.angka?.r2?.Y?.R2);
  cek('markdown outer+inner', /Outer Model/.test(hasil.markdown || '') && /Inner Model/.test(hasil.markdown || ''));
  cek('disimpan=true', hasil.disimpan === true, hasil.disimpan);
  log('\n--- ringkas ---\n' + hasil.ringkas + '\n');

  // 3. Kesiapan setelah simpan → terbuka
  r = await api(`/api/projects/${ID}/bab4/kesiapan`);
  cek('sesudah simpan: siap=true & jenis=olahData', r.j.siap === true && r.j.jenis === 'olahData', { siap: r.j.siap, jenis: r.j.jenis });

  // 4. GET olah-data tersimpan
  r = await api(`/api/projects/${ID}/olah-data`);
  cek('GET olah-data mengembalikan item', !!r.j.item && r.j.item.n === 110, r.j.item?.n);
} finally {
  const del = await fetch(`${BASE}/api/projects/${ID}`, { method: 'DELETE', headers: H });
  log('\ncleanup proyek uji: HTTP', del.status);
}

log(`\n${gagal === 0 ? 'SEMUA UJI API SMARTPLS LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

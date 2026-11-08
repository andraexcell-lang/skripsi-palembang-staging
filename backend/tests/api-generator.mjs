/**
 * Uji integrasi API generator (khusus admin): /akses-demo, /generate-kuisioner,
 * /google-form-script. Butuh server berjalan di :5000 dan akun admin.
 * Jalankan: `node tests/api-generator.mjs`.
 * Override akun: API_BASE, UJI_EMAIL, UJI_PASSWORD.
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

let gagal = 0;
const cek = (nama, syarat, extra) => {
  console.log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''}`);
  if (!syarat) gagal++;
};

const lr = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const tok = (await lr.json()).access_token;
if (!tok) { console.error('LOGIN GAGAL'); process.exit(1); }
const H = { Authorization: 'Bearer ' + tok };
console.log('login OK');

const api = async (p, opt = {}) => {
  const r = await fetch(`${BASE}${p}`, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};

const akses = await api('/api/files/akses-demo');
cek('akses-demo 200 & admin', akses.status === 200 && akses.body?.admin === true, akses.body);

const gen = await api('/api/files/generate-kuisioner', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ n: 110, x1: 10, x2: 10, y: 10, demografi: true }),
});
cek('generate-kuisioner lulus verifikasi', gen.status === 200 && gen.body?.verifikasi?.lulus === true, gen.body?.verifikasi);
cek('generate-kuisioner punya CSV + XLSX', typeof gen.body?.csv === 'string' && typeof gen.body?.xlsx === 'string');
cek('header memuat demografi', ['jenis_kelamin', 'usia', 'pendidikan'].every((h) => (gen.body?.header || []).includes(h)));

const gf = await api('/api/files/google-form-script', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ judul: 'UJI GENERATOR', n: 110, x1: 10, x2: 10, y: 10 }),
});
cek('google-form-script ok', gf.status === 200 && typeof gf.body?.script === 'string');
cek('skrip memuat FormApp + SpreadsheetApp', /FormApp\.create/.test(gf.body?.script || '') && /SpreadsheetApp\.create/.test(gf.body?.script || ''));
cek('skrip memuat data respons', /var DATA =/.test(gf.body?.script || ''));

const panel = await api('/api/files/generate-panel', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ entitas: 12, periode: 8, x: 2 }),
});
cek('generate-panel lulus verifikasi EViews', panel.status === 200 && panel.body?.verifikasi?.lulus === true, panel.body?.verifikasi);
cek('generate-panel punya CSV + XLSX', typeof panel.body?.csv === 'string' && typeof panel.body?.xlsx === 'string');

console.log(`\n${gagal === 0 ? 'SEMUA UJI API GENERATOR LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

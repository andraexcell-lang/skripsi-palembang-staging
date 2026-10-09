/* Diff daftar tabel DB produksi vs DB clone (staging) — persiapan verifikasi clone.
 *
 * Pakai (PowerShell):
 *   node tools/cek-tabel-clone.js
 *
 * Sumber kredensial:
 *   PRODUKSI : backend/.env lokal, atau ../Skripsi-Palembang/backend/.env (folder clone)
 *   STAGING  : env STAGING_SUPABASE_URL + STAGING_SERVICE_ROLE_KEY,
 *              atau file backend/.env.staging (JANGAN commit — rahasia)
 *
 * Metode: GET {url}/rest/v1/ (OpenAPI PostgREST) → daftar skema (tabel + view)
 * dibandingkan dua arah. Tanpa SQL, tanpa merusak apa pun.
 */
const fs = require('fs');
const path = require('path');

const bacaEnv = (p) => {
  try {
    const o = {};
    for (const l of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in o)) o[m[1]] = m[2];
    }
    return o;
  } catch { return {}; }
};

const prodEnv = { ...bacaEnv(path.join(__dirname, '..', 'backend', '.env')),
  ...bacaEnv(path.join(__dirname, '..', '..', 'Skripsi-Palembang', 'backend', '.env')) };
const stagingEnv = { ...bacaEnv(path.join(__dirname, '..', 'backend', '.env.staging')),
  STAGING_SUPABASE_URL: process.env.STAGING_SUPABASE_URL || '',
  STAGING_SERVICE_ROLE_KEY: process.env.STAGING_SERVICE_ROLE_KEY || '' };

const prodUrl = prodEnv.SUPABASE_URL || '';
const prodKey = prodEnv.SUPABASE_SERVICE_ROLE_KEY || '';
const stgUrl = stagingEnv.STAGING_SUPABASE_URL || '';
const stgKey = stagingEnv.STAGING_SERVICE_ROLE_KEY || '';

// Keluar dengan jeda kecil: process.exit langsung setelah fetch di Windows bisa
// memicu assertion libuv (socket keep-alive masih menutup) → exit code -1073740791.
const tutup = (kode) => setTimeout(() => process.exit(kode), 150);

async function daftarSkema(url, key) {
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/openapi+json' },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  // PostgREST v12 = components.schemas; versi lama = definitions
  const s = (j.components && j.components.schemas) || j.definitions || {};
  return Object.keys(s).sort();
}

(async () => {
  if (!prodUrl || !prodKey) { console.error('URL/key produksi tak ditemukan (backend/.env)'); process.exit(2); }
  const prod = await daftarSkema(prodUrl, prodKey);
  if (!stgUrl || !stgKey) {
    console.log(`PRODUKSI: ${prod.length} skema (staging belum diisi — isi backend/.env.staging dulu):`);
    console.log('  ' + prod.join(', '));
    return tutup(0);
  }
  const stg = await daftarSkema(stgUrl, stgKey);
  const hilang = prod.filter((x) => !stg.includes(x));
  const lebih = stg.filter((x) => !prod.includes(x));
  console.log(`produksi: ${prod.length} skema · staging: ${stg.length} skema`);
  if (!hilang.length && !lebih.length) { console.log('SAMA PERSIS ✓'); return tutup(0); }
  if (hilang.length) console.log(`HILANG di staging (${hilang.length}): ${hilang.join(', ')}`);
  if (lebih.length) console.log(`LEBIH di staging (${lebih.length}): ${lebih.join(', ')}`);
  return tutup(1);
})().catch((e) => { console.error('ERR', e.message); tutup(2); });

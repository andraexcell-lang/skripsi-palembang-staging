/**
 * Uji integrasi endpoint Olah Data SPSS Lanjutan + preview kolom + template .xlsx.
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
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('json')) {
    const j = await r.json().catch(() => ({}));
    return { status: r.status, j, headers: r.headers };
  }
  const buf = await r.arrayBuffer();
  return { status: r.status, buf, j: {}, headers: r.headers };
};

// Data 60 responden dengan kolom kategorikal + numerik.
const header = ['Responden', 'jenis_kelamin', 'kelas', 'pre', 'post', 'X', 'M', 'Y'];
const baris = [header.join(',')];
for (let i = 0; i < 60; i++) {
  const jk = i % 2 === 0 ? 'L' : 'P';
  const kelas = ['A', 'B', 'C'][i % 3];
  const X = 3 + ((i * 7) % 5) * 0.3;
  const M = 1 + 0.6 * X + ((i * 3) % 4) * 0.2;
  const Y = 0.5 + 0.5 * X + 0.4 * M + ((i * 5) % 3) * 0.1;
  const pre = 50 + (i % 9);
  const post = pre + 4 + (i % 3);
  baris.push([i + 1, jk, kelas, pre.toFixed(2), post.toFixed(2), X.toFixed(2), M.toFixed(2), Y.toFixed(2)].join(','));
}
const csv = baris.join('\n');

const cr = await api('/api/projects', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ judul: 'UJI SPSS LANJUTAN 123456', jenis: 'skripsi', metode: 'Kuantitatif', tahap: 'full' }),
});
const id = cr.j.item?.id;
if (!id) { console.error('GAGAL BUAT PROYEK', cr.status, cr.j); process.exit(1); }

const postJson = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

try {
  // Preview kolom
  let r = await postJson(`/api/projects/${id}/olah-data/preview`, { csv });
  cek('preview: 200 & n=60', r.status === 200 && r.j.n === 60, { status: r.status, n: r.j.n });
  cek('preview: numerik memuat X,M,Y,pre,post', ['X', 'M', 'Y', 'pre', 'post'].every((k) => (r.j.numerik || []).includes(k)), r.j.numerik);
  cek('preview: kategorikal memuat jenis_kelamin,kelas', ['jenis_kelamin', 'kelas'].every((k) => (r.j.kategorikal || []).includes(k)), r.j.kategorikal);

  // Korelasi
  r = await postJson(`/api/projects/${id}/olah-data/spss/lanjutan`, { csv, mapping: JSON.stringify({ mode: 'korelasi', korelasi: ['X', 'M', 'Y'] }) });
  cek('korelasi: 200 & markdown', r.status === 200 && /Matriks Korelasi/.test(r.j.markdown || ''), { status: r.status, err: r.j.error });

  // Uji beda
  r = await postJson(`/api/projects/${id}/olah-data/spss/lanjutan`, { csv, opsi: JSON.stringify({ mode: 'uji-beda', grup: 'jenis_kelamin', variabel: ['Y'] }) });
  cek('uji-beda: 200 & Levene', r.status === 200 && /Levene/.test(r.j.markdown || ''), { status: r.status });

  // Chi-square
  r = await postJson(`/api/projects/${id}/olah-data/spss/lanjutan`, { csv, mode: 'chi-square', baris: 'jenis_kelamin', kolom: 'kelas' });
  cek('chi-square: 200 & Cramér', r.status === 200 && /Cram/.test(r.j.markdown || ''), { status: r.status });

  // Sobel + VAF
  r = await postJson(`/api/projects/${id}/olah-data/spss/lanjutan`, { csv, mode: 'sobel', x: 'X', m: 'M', y: 'Y' });
  cek('sobel: 200 & VAF', r.status === 200 && /VAF/.test(r.j.markdown || '') && typeof r.j.angka?.vaf === 'number', { status: r.status, vaf: r.j.angka?.vaf });

  // Mode salah → 400
  r = await postJson(`/api/projects/${id}/olah-data/spss/lanjutan`, { csv, mode: 'salah' });
  cek('mode salah: 400', r.status === 400 && /tidak dikenal/i.test(r.j.error || ''), { status: r.status });

  // Terapkan → tersimpan
  r = await postJson(`/api/projects/${id}/olah-data/spss/lanjutan/terapkan`, { hasil: { n: 60, variabel: ['X', 'M', 'Y'], markdown: '# uji lanjutan', ringkas: 'lanjutan uji' } });
  cek('terapkan: 200 & siapBab4', r.status === 200 && r.j.siapBab4 === true, r.status);
  r = await api(`/api/projects/${id}/olah-data`);
  cek('terapkan: tersimpan di content.olahData', !!r.j.item?.markdown, r.j.item?.ringkas);

  // Template .xlsx
  const t = await api('/api/files/template-olahdata');
  cek('template: 200 & xlsx non-kosong', t.status === 200 && t.buf.byteLength > 500 && /spreadsheetml/.test(t.headers.get('content-type') || ''), { status: t.status, bytes: t.buf?.byteLength, ct: t.headers.get('content-type') });
} finally {
  const del = await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: H });
  log('cleanup', id, 'HTTP', del.status);
}

log(`\n${gagal === 0 ? 'SEMUA UJI SPSS LANJUTAN/RIS LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
process.exit(gagal === 0 ? 0 : 1);

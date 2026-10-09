# Setup Clone Staging (terpisah dari produksi)

Tujuan: lingkungan kedua — kode, deploy, DAN data — supaya eksperimen
(struktur Tridinanti, roadmap "agen cerdas") tidak menyentuh produksi.

- Repo clone : https://github.com/andraexcell-lang/skripsi-palembang-staging (privat)
- Repo lama  : `skripsi-palembang-saas` + Vercel/Railway lama = PRODUKSI, jangan disentuh
- Folder lokal: `Skripsi-Palembang-Staging/` (kerja eksperimen di sini)

## 1. Supabase — DB baru

1. supabase.com → New Project (region Singapore, nama bebas mis. `sp-staging`).
2. SQL Editor → buka `backend/supabase/clone-setup-bundle.sql` → **Run sekali**.
3. Catat: Project URL, `anon` key, `service_role` key.
4. Verifikasi: daftar tabel DB baru = DB produksi
   (cek via REST `/rest/v1/` → OpenAPI; atau bandingkan di dashboard).

## 2. Railway — backend clone

1. railway.app → New Project → **Deploy from GitHub** → repo `skripsi-palembang-staging`.
2. Service → Settings → Root Directory = `backend`.
3. Variables (isi semua — lihat tabel bawah) → deploy jalan otomatis.
4. Settings → Networking → Generate Domain → catat URL.
5. Cek `https://<domain-baru>/health` → `{status:ok}`.

| Key | Isi clone |
|---|---|
| `PORT` | `5000` |
| `GEMINI_API_KEY` | sama dengan produksi (kuota berbagi; opsional: key baru di AI Studio) |
| `SUPABASE_URL` | URL Supabase **BARU** |
| `SUPABASE_ANON_KEY` | anon key **BARU** |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role **BARU** |
| `MIDTRANS_SERVER_KEY` | (kosong = mock) |
| `MIDTRANS_IS_PRODUCTION` | `false` |
| `FRONTEND_URL` | isi sesudah langkah 3 (URL Vercel clone) |

## 3. Vercel — frontend clone

1. vercel.com → Add New → Project → import repo `skripsi-palembang-staging`.
2. Root Directory = `frontend`.
3. Environment Variables:
   - `NEXT_PUBLIC_API_URL` = URL Railway **baru** (tanpa trailing slash)
   - `NEXT_PUBLIC_SUPABASE_URL` = Supabase **baru**
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon **baru**
4. Deploy → catat URL (mis. `skripsi-palembang-staging.vercel.app`).

## 4. Tutup lingkaran

- Railway `FRONTEND_URL` = URL Vercel clone → redeploy.
- Checklist: `/health` OK · register akun uji baru di clone · login masuk
  dashboard · saldo tampil · generate 1 bab = 10 kredit (mock billing).

## Aturan kerja

- Eksperimen (fitur baru, template kampus, uji prompt) = folder Staging + repo staging.
- Produksi hanya menerima perubahan yang sudah diverifikasi →
  promosi manual (cherry-pick / merge `staging` → `skripsi-palembang-saas`).
- Backup sebelum regen/konten apa pun tetap berlaku di clone.

# SPESIFIKASI — Guardrail Bab IV (gap #5) & Modul “Olah Data SPSS” minimal

> **Proyek:** `Skripsi-Palembang-Staging` (`E:\Proyek Bawaan\Skripsi-Palembang-Staging`)
> **Tanggal:** 9 November 2026 · **Status:** DIIMPLEMENTASIKAN (Guardrail Bab IV/V sadar-metode · auto-trigger Bab IV · Olah Data SPSS/SmartPLS/EViews deterministik · SPSS Lanjutan · SmartPLS VAF/SRMR · ekspor RIS · template `.xlsx` · job queue generik bab/olah/PPT + pembatalan + refund terpusat · integrasi Studio penuh · uji otomatis `npm test`/`npm run test:api`)
> **Rujukan paritas:** `E:\MANTRA CLONE\mantra-clone\docs\PIPELINE-MANTRA-RISET-LIVE.md` §5, §6, §10.5, §12
> **Titik-pulang:** `E:\Backup Skripsi Staging\2026-11-08_2301` (kata kunci: `KEMBALIKAN KE BACKUP`)

---

## Bagian 0 — Ringkasan §3–§4 rujukan (bekal desain)

**§3 Wizard input** — field: judul; jenis (Skripsi/Tesis/Disertasi/Artikel); metode (10 opsi: Kualitatif, Kuantitatif, Kuantitatif–Data Sekunder, Studi Pustaka, PTK, R&D, Mixed, Hukum Normatif, Hukum Empiris, Eksperimen); tahap (**Proposal** = Bab I–III, IV–V terkunci / **Penuh** = I–V); identitas; pedoman kampus (opsional, +2 kredit); struktur bab kustom; data awal; **cari fenomena internet**; pengaturan sitasi (tahun min, asal, gaya, bahasa, indeks). Kontrak pembuatan: `POST /api/proyek/create` (multipart) → `{ok, projectId}`.

**§4 Mesin generate** —
- **Job queue + polling**: studio menampilkan “Menunggu giliran…” / “Menulis <label sub-bab>…”, progres `{ok, status, progress, label}`; konten **mengalir** (RSC streaming) per sub-bab.
- **Generate per bab**: Server Action dengan `(projectId, babKey)`.
- **Biaya**: dipotong **sekali per bab** (sub-bab berikutnya gratis). Bab I/II/III = −7; **Bab IV = −7**; **Bab V = −3**; Lampiran gratis; PPT −8; Prediksi soal −2; tulis ulang −1; ringkas/perkaya gratis; pedoman +2.
- **Fase**: front matter (sekali) → **pengumpulan referensi + DOI** antar-bab (`Pustaka (n)` naik 0→9→49) → penulisan sub-bab dengan sitasi inline yang bisa diklik → semua bab selesai → ekspor.
- **Dialog per bab**: Bab II = Bagan Kerangka Berpikir; **Bab III = Populasi (Lemeshow) + Desain + Alat olah data (SPSS/SmartPLS/…)**.

**Kondisi mesin kita saat ini** (yang jadi dasar spesifikasi):
- `backend/src/routes/projects.routes.ts` sudah punya: `BAB_LIST`, varian struktur per metode, `babPrompt()`, `normalisasiBab()`, `generate-bab`, `generate-bab-stream`, `generate-subbab(-stream)`, `refsUntuk()`, `susunDaftarPustaka()`, ekspor DOCX.
- **Sudah ada (parsial)**: `POST /:id/tabulasi` (unggah xlsx/csv → `content.tabulasi`) dan aturan prompt `tabulasiNote` yang menyebut tabulasi sebagai **“satu-satunya sumber angka”** Bab IV (baris ±1078–1083).
- **Celah nyata**: generate Bab IV **tidak diblokir** walau `content.tabulasi` kosong (komentar kode mengakui: *“tanpa data, agen tetap simulasi”*). → inilah **gap #5**.
- **Celah nyata ke-2**: `POST /files/spss` hanya menghitung **statistik deskriptif** (mean/sd/min/max) lalu minta AI menarasikan — **belum ada** validitas, reliabilitas, asumsi klasik, regresi. → inilah yang diganti/dilengkapi **modul Olah Data SPSS**.

---

## Bagian 1 — SPESIFIKASI GAP #5: Guardrail Anti-Fabrikasi Bab IV

### 1.1 Tujuan
Bab IV (dan sub-bab Bab IV) **tidak bisa digenerate** bila belum ada sumber data hasil olah data. Menutup praktik mengarang angka. Prinsip paritas: **“no data → no Bab IV”**.

### 1.2 Definisi “sumber data Bab IV”
Satu fungsi tunggal `sumberDataBab4(p)` mengembalikan `{ ada, jenis, panjang, ringkas }` berdasarkan prioritas:

| Prioritas | Kunci `content` | Asal | Dipakai untuk |
|---|---|---|---|
| 1 | `olahData` *(baru)* | Modul Olah Data SPSS (Bagian 2) | Kuantitatif |
| 2 | `tabulasi` *(sudah ada)* | Unggahan xlsx/csv mentah (`POST /:id/tabulasi`) | Kuantitatif |
| 3 | `dataBab4` *(baru)* | Tempel teks / unggah hasil SPSS manual atau transkrip | Kuantitatif & Kualitatif |

**Aturan per metode:**
- `metode === 'Kuantitatif'` (atau Kuantitatif–Data Sekunder / Eksperimen): wajib ada #1 **atau** #2 **atau** #3 berisi angka.
- `metode === 'Kualitatif'` / lain: wajib ada #3 (hasil wawancara/observasi) — olah data kuantitatif tidak berlaku.
- `tahap === 'proposal'`: Bab IV–V memang terkunci (sudah ditangani terpisah) → guardrail tidak relevan.

### 1.3 Fungsi validasi (murni, tanpa efek samping)
```ts
// di projects.routes.ts
function sumberDataBab4(p: any): { ada: boolean; jenis: 'olahData'|'tabulasi'|'dataBab4'|null; panjang: number; ringkas: string }
function babButuhData(p: any, bab: string): boolean   // true jika bab==='bab4'
                                                    // dan tidak sedang mode proposal
```
Validasi **dipanggil SEBELUM `consumeCredits`** agar kredit tidak terpotong saat ditolak.

### 1.4 Endpoint baru

**a) `GET /api/projects/:id/bab4/kesiapan`** (auth)
```json
{ "siap": true,
  "jenis": "olahData",
  "ringkas": "Regresi: R2=0,623; X1 B=0,633 (t=10,685); X2 B=0,448 (t=7,583)",
  "panjang": 4821,
  "aksi": { "olahData": "/api/projects/:id/olah-data/spss",
            "tabulasi": "/api/projects/:id/tabulasi",
            "dataBab4": "/api/projects/:id/data-bab4" } }
```
Dipakai frontend untuk **enable/disable tombol “Generate Bab IV”** + memunculkan dialog “Masukkan Hasil Olah Data”.

**b) `POST /api/projects/:id/data-bab4`** (auth, multipart `file` **atau** JSON `{ teks }`)
- Terima PDF/DOCX ≤10 MB (pakai util `pdf.ts` / `mammoth` yang sudah dipakai di `files.routes.ts`) **atau** teks tempel.
- Simpan ke `content.dataBab4` (maks 20.000 kar, sama seperti `tabulasi`).
- Balikan `{ ok, chars, baris, preview }`.

**c) `DELETE /api/projects/:id/data-bab4`** — hapus kunci dari `content`.

### 1.5 Perubahan endpoint generate (4 titik)
| Endpoint | Baris | Perubahan |
|---|---|---|
| `POST /:id/generate-bab` | 1131 | Sebelum `consumeCredits`: bila `babButuhData(p,bab) && !sumberDataBab4(p).ada` → `422 { error, code:'BAB4_BUTUH_DATA', aksi }`. |
| `POST /:id/generate-bab-stream` | 1160 | Sama; balikan via SSE `event: error` + `code:'BAB4_BUTUH_DATA'`, lalu `res.end()` — **sebelum** `send('cost', …)`. |
| `POST /:id/generate-subbab` | 1532 | Bila `bab==='bab4'` tambah validasi sama (sebelum potong kredit). |
| `POST /:id/generate-subbab-stream` | 1574 | Sama, via SSE. |

Bentuk galat konsisten:
```json
{ "error": "Bab IV memerlukan hasil olah data. Unggah/pilih data dulu (Olah Data SPSS, tabulasi, atau tempel hasil).",
  "code": "BAB4_BUTUH_DATA",
  "aksi": { "olahData": "...", "tabulasi": "...", "dataBab4": "..." } }
```

### 1.6 Perubahan prompt
Perluas `tabulasiNote` (baris 1078–1083) menjadi `dataBab4Note` yang menggabungkan ketiga sumber, tetap dengan instruksi keras:
> “DATA HASIL OLAH DATA (milik penulis — **satu-satunya sumber angka**): seluruh angka/tabel pada Bab IV WAJIB diambil PERSIS dari data ini; angka yang tidak ada **DILARANG dikarang**; bila data tidak mencukupi suatu analisis, sajikan tanpa mengarang angka.”

Karena validasi sudah menjamin data ada, teks ini kini **selalu** terpasang pada Bab IV (bukan lagi kondisional-oportunistik).

### 1.7 Frontend (Studio)
- Tab **BAB 4** → cek `GET /:id/bab4/kesiapan`:
  - `siap=false` → tombol **“Generate Bab IV” disabled** + dialog **“Masukkan Hasil Olah Data”** (3 pilihan: buka Olah Data · unggah tabulasi · tempel/unggah hasil).
  - `siap=true` → tombol aktif + tampilkan ringkas sumber.
- Setelah modul Olah Data menekan **“Jadikan Data Bab IV”** → `siap=true` → opsi auto-trigger generate (paritas §12.4).

### 1.8 Non-goal
- Tidak memblokir Bab I–III, Bab V, Lampiran.
- Tidak menghapus kemampuan simulasi di **staging** untuk uji; sediakan flag `?paksa=1` khusus admin bila benar-benar perlu (default **mati**).
- Tidak menyentuh logika penomoran/pustaka yang sudah stabil.

---

## Bagian 2 — RANCANGAN MODUL “OLAH DATA SPSS” (minimal)

### 2.1 Prinsip
- **Angka = deterministik** (dihitung di server, bukan AI). **Narasi/interpretasi = AI** (opsional, di belakang tombol). Paritas §12.3 (“BUKAN AI”).
- **Tanpa dependensi baru**: parsing Excel pakai `xlsx` (sudah dipakai); statistik ditulis sendiri di `backend/src/lib/statistik.ts`.
- **Biaya**: 3 kredit per analisis (`FEATURE_COSTS.spss = 3`, sudah ada).

### 2.2 Alur (1 layar)
```
Unggah .xlsx/.csv ──► Deteksi kolom & pemetaan X1/X2/Y ──► Pilih uji (checklist) ──► Jalankan ──► Tabel + interpretasi ──► [Jadikan Data Bab IV]
```

### 2.3 Endpoint

**a) `POST /api/projects/:id/olah-data/spss`** — `multipart` (`file`) atau JSON (`{ csv, mapping? }`)
- Langkah:
  1. Parse (`XLSX.read`) → matriks `rows` (header + baris).
  2. **Pemetaan variabel**: deteksi otomatis dari nama kolom via regex `^(X1|X2|M|Y)[._\-]?\d*$` (case-insensitive); kolom tak cocok → dapat diisi manual lewat `mapping = { X1:[namaKolom…], X2:[…], Y:[…] }`.
  3. Validasi minimal: ≥2 variabel, tiap variabel ≥2 butir, n ≥ 30 (untuk r-tabel).
  4. Hitung (lihat 2.4).
  5. Balikan `{ n, variabel, tabel, angka, markdown, catatan }`.
- Kredit dipotong **setelah** penghitungan sukses (bila gagal → refund), atau sebelum dengan refund bila error (konsisten dengan `/files/spss`).

**b) `POST /api/projects/:id/olah-data/spss/terapkan`** (JSON `{ hasil }` atau `{ hasilId }`)
- Tulis hasil ke:
  - `content.olahData` = objek `{ dibuat, n, variabel, angka, markdown }`
  - sekaligus `content.tabulasi` = `markdown` (agar prompt lama & ekspor lain tetap kompatibel).
- Balikan `{ ok:true, siapBab4:true }` → FE menawarkan **auto-trigger generate Bab IV** (paritas §12.4).

**c) `GET /api/projects/:id/olah-data`** — daftar hasil tersimpan. **d) `DELETE /:id/olah-data`** — hapus.

### 2.4 Uji yang dihitung (MVP)
| Kelompok | Uji | Rumus ringkas | Output |
|---|---|---|---|
| Univariat | Deskriptif | mean, SD, min, maks per variabel & per item | Tabel |
| Instrumen | **Validitas** | Pearson item–total (corrected), r-tabel (df=n−2, α=.05) | Tabel r hitung vs r tabel + status |
| Instrumen | **Reliabilitas** | Cronbach’s α = k/(k−1)·(1−Σs²ᵢ/s²ₜot) | α per variabel + kategori |
| Asumsi | **Normalitas** | Kolmogorov–Smirnov pada residual (CDF normal) + sig. | K-S, sig |
| Asumsi | **Multikolinearitas** | VIFⱼ = 1/(1−R²ⱼ) | VIF per prediktor |
| Asumsi | **Heteroskedastisitas** | Uji Glejser: OLS |residual| ~ X | t, sig |
| Asumsi | **Autokorelasi** | Durbin–Watson | d |
| Hipotesis | **Regresi berganda** | OLS: Y = a + b₁X₁ + b₂X₂ … | B, SE, t, sig, konstanta |
| Hipotesis | **Uji F & R²** | ANOVA F, R, R², adj-R² | Tabel |
| (opsional) | Korelasi | Pearson antar variabel | Matriks |

Rumus ditulis memakai aljabar matriks (`X'X`, invers Gauss–Jordan); nilai p memakai CDF-t (regularized incomplete beta). Untuk MVP boleh mulai dengan pendekatan normal bila n besar, lalu ditingkatkan.

### 2.5 Bentuk keluaran (contoh)
```json
{
  "n": 110, "variabel": ["X1","X2","Y"],
  "angka": {
    "deskriptif": { "X1": {"mean":37.927,"sd":6.004}, "X2": {...}, "Y": {...} },
    "reliabilitas": { "X1":0.901, "X2":0.898, "Y":0.905 },
    "normalitas": { "ks":0.071, "sig":0.337 },
    "vif": { "X1":1.001, "X2":1.001 },
    "glejser": { "X1":{"t":0.65,"sig":0.516}, "X2":{"t":0.34,"sig":0.733} },
    "dw": 1.98,
    "regresi": { "R":0.789, "R2":0.623, "F":88.349, "sigF":0.000,
                 "konstanta":-0.606,
                 "koef": { "X1":{"B":0.633,"t":10.685,"sig":0.000},
                           "X2":{"B":0.448,"t":7.583,"sig":0.000} } }
  },
  "markdown": "### Tabel 4.1 ... (tabel gaya SPSS)"
}
```

### 2.6 Frontend
- Halaman **`/dashboard/olah-data`** (atau tab dalam Studio): form unggah + pemetaan kolom + checklist uji + tombol **Jalankan** + hasil (tabel + narasi) + tombol **“Jadikan Data Bab IV”**.
- Setelah “Jadikan Data Bab IV” → redirect ke Studio tab Bab IV → auto-trigger generate (opsional).

### 2.7 Relasi dengan guardrail (Bagian 1)
`content.olahData` adalah sumber **prioritas-1** pada `sumberDataBab4()`. Jadi: **Olah Data → “Jadikan Data Bab IV” → guardrail terbuka → Bab IV digenerate dari angka nyata.**

---

## Bagian 3 — Rencana implementasi (urutan aman)

1. **`lib/statistik.ts`** (baru): helper murni (mean, sd, pearson, alpha, OLS, VIF, DW, Glejser, CDF-t, CDF-normal). + unit-test kecil.
2. **`/files/spss` → delegate**: jadikan pembungkus tipis ke modul baru (kompatibilitas klien lama).
3. **Endpoint Olah Data** (2.3 a–d) di `projects.routes.ts` (atau file baru `olahdata.routes.ts` agar rapi).
4. **Guardrail §1.3–1.6**: `sumberDataBab4()`, `babButuhData()`, 4 titik validasi, endpoint kesiapan & data-bab4.
5. **Frontend**: tombol disable + dialog; halaman Olah Data; tombol “Jadikan Data Bab IV”.
6. **Verifikasi**: `npx tsc --noEmit` (EXIT 0), uji API dengan data template 110×30 (uji sintetis) → cocokkan R²≈0,62, X1 B≈0,63, X2 B≈0,45 (acuan §12.3); uji bahwa Bab IV **ditolak 422** tanpa data dan **lolos** sesudah “Jadikan Data Bab IV”.
7. **Ekspor**: pastikan tabel Olah Data terikut ke DOCX Bab IV.

## Bagian 4 — Risiko & mitigasi
- **Angka tetap berbeda dari SPSS asli** (metode normalitas/heteroskedastisitas bisa sedikit beda) → dokumentasikan rumus; sediakan catatan interpretasi.
- **Kredit** → selalu refund bila analisis/generate gagal.
- **Data sensitif** (xlsx responden) → hanya disimpan di `content` proyek; jangan di-log.
- **Regresi sesi kerja**: titik-pulang tersedia (`KEMBALIKAN KE BACKUP`).

---

## Bagian 5 — IMPLEMENTASI LANJUTAN (8 November 2026)

### 5.1 Guardrail Bab IV **sadar-metode**
Prinsip “no data → no Bab IV” berlaku untuk **semua** metode, tetapi framing/wording menyesuaikan metode:
- Helper `golonganMetodeBab4(p)` memakai `varianMetode()`:
  - `kuantitatif | rnd | eksakta` → **kuantitatif** (sumber = angka: `olahData` → `tabulasi` → `dataBab4`).
  - `mixed | ptk` → **campuran** (butuh angka **dan** transkrip/analisis tema).
  - sisanya (`kualitatif`, `pustaka`, `hukum_*`) → **kualitatif** (sumber = transkrip/observasi & analisis tema).
- `dataBab4Note(p)` memakai aturan keras berbeda: kualitatif → “satu-satunya sumber temuan/kutipan/tafsir”; kuantitatif → “satu-satunya sumber angka”.
- `galatButuhData(id, p)` mengembalikan `{ error, code:'BAB4_BUTUH_DATA', metode, aksi }` dengan **urutan aksi** menyesuaikan metode (kualitatif: `dataBab4` dulu; kuantitatif: `olahData` dulu). Dipakai di 4 titik generate + endpoint `GET /:id/bab4/kesiapan` (kini mengembalikan `metode` & `petunjuk`).
- Frontend Studio (`studio/[id]/page.tsx`): panel & dialog Bab IV menyesuaikan metode — kualitatif menyembunyikan blok SPSS/unggah tabel dan menampilkan **1. Tempel/unggah transkrip & analisis tema**; mixed menampilkan keduanya; kuantitatif tetap SPSS/angka.

### 5.2 Olah Data **SmartPLS** deterministik
- Service baru `backend/src/services/smartpls.service.ts` (`analisisSmartPLS`) — **murni TypeScript, tanpa dependensi baru**, memakai ulang `parseTabel`/`deteksiVariabel`/`lib/statistik.ts`:
  - Model pengukuran: PLS **Mode A** (reflective), skema bobot **faktor**, skor konstruk distandarkan, iterasi hingga konvergen.
  - Outer: outer loadings, **AVE**, **Composite Reliability** `(Σλ)² / ((Σλ)² + Σ(1−λ²))`, **Cronbach's Alpha**; validitas diskriminan **Fornell–Larcker** & **HTMT (< 0,90)**.
  - Inner: koefisien jalur, **bootstrapping deterministik** (500 sub-sampel, **seed tetap `20261108`** → hasil **reprodusibel**), t/p, **VIF**, **R²**, **Q² (Stone–Geisser, leave-one-out)**, **f²**.
  - Interpretasi & markdown dirangkai deterministik dari angka (bukan `aiGenerate`).
- Endpoint:
  - `POST /api/projects/:id/olah-data/smartpls` (`multipart` `file` **atau** JSON `{ csv, mapping? }`, `?simpan=1` untuk langsung jadi data Bab IV; biaya `smartpls` = 5 kredit).
  - `POST /api/projects/:id/olah-data/smartpls/terapkan` (JSON `{ hasil }`) → menulis `content.olahData` + `content.tabulasi` (memakai ulang `simpanOlahData` agar guardrail langsung kompatibel).
  - `POST /api/files/smartpls` (kompatibilitas, balikan `lengkap: { angka, markdown, ringkas }`).
- Frontend `/dashboard/olah-data`: cabang `smartpls` kini **deterministik** (bukan AI), mendukung unggah `.xlsx/.csv` seperti SPSS, menampilkan `lengkap.markdown` via `MdView`, unduh "Jadikan Data Bab IV" lewat `.../smartpls/terapkan`.

### 5.3 Uji otomatis (masuk repo)
- `npm test` (unit, tanpa server): `backend/tests/statistik.test.ts` + `backend/tests/smartpls.test.ts`.
- `npm run test:api` (integrasi, butuh backend `:5000`): `backend/tests/api-olahdata.mjs`, `api-guardrail-metode.mjs`, `api-smartpls.mjs` (akun & `API_BASE` dapat dioverride via env `UJI_EMAIL`/`UJI_PASSWORD`/`API_BASE`).
- `backend/tsconfig.json` di-`include: ["src/**/*.ts"]` agar folder `tests/` tidak ikut build produksi.

### 5.4 Verifikasi sesi ini
- `npx tsc --noEmit` backend & frontend → **EXIT 0**.
- `npm test` → **28/28 assertion LULUS** (statistik + SmartPLS, termasuk uji determinisme: dua pemanggilan menghasilkan markdown identik).
- `npm run test:api` → **SPSS + guardrail 3 metode + SmartPLS LULUS**.
- UI: panel/dialog Bab IV kualitatif (Studio) & halaman Olah Data SmartPLS (unggah → jalankan → `MdView` → Jadikan Data Bab IV) terverifikasi pada proyek uji sementara, lalu dihapus.

---

## Bagian 6 — IMPLEMENTASI LANJUTAN (9 November 2026)

Empat alur ditambahkan di atas fondasi Bagian 1–5. Semua tetap **deterministik** (dihitung murni TypeScript, bukan `aiGenerate`), **tanpa dependensi baru**, dan menjaga prinsip **“no data → no Bab IV”** dengan framing per metode.

### 6.1 Guardrail Bab V + auto-trigger Bab IV
- **Guardrail Bab V**: Bab V (Penutup) memerlukan `content.bab4` yang **tidak kosong** — simpulan/saran bersumber dari temuan Bab IV. Bila belum ada, server menolak `422 { error, code:'BAB5_BUTUH_BAB4' }` (juga via SSE `error`), **sebelum** potong kredit.
- Helper baru di `projects.routes.ts`: `babButuhBab4()`, `galatButuhBab5()`, `galatSebelumGenerate(id, p, bab)` — dipakai seragam di **semua** titik generate (bab, sub-bab, stream, & antrean). `GET /:id/bab4/kesiapan` kini menyertakan `bab4Ada`.
- Bab IV/V otomatis **dilewati/dikunci** bila `tahap` diawali `proposal`.
- **Auto-trigger setelah “Jadikan Data Bab IV”**: halaman Olah Data mengarahkan ke Studio dengan `?bab4auto=1`; Studio menunggu `kesiapan.siap` lalu langsung men-generate Bab IV (lalu membersihkan query).
- Frontend Studio menangani error `BAB5_BUTUH_BAB4` (pesan + arah pindah ke Bab IV). Uji: `tests/api-guardrail-metode.mjs` diperluas (Bab V + proposal).

### 6.2 Olah Data **EViews** (data panel) deterministik + ekspor RIS
- Primitif baru di `lib/statistik.ts`: `gammaP`, `chi2Cdf`.
- Service baru `backend/src/services/eviews.service.ts` (`analisisEViews`) — regresi data panel:
  - **Pemilihan model**: uji **Chow** (pooled vs fixed), **Hausman** (fixed vs random), **LM Breusch–Pagan** (pooled vs random).
  - Estimasi **Pooled**, **Fixed Effects**, **Random Effects**; uji **ADF–Fisher** (stasioneritas panel), ringkasan koefisien/t/p, R².
  - Markdown & interpretasi dirangkai deterministik.
- Endpoint:
  - `POST /api/projects/:id/olah-data/eviews` (+ `/eviews/terapkan`), biaya `eviews` = 5 kredit.
  - `POST /api/files/eviews` (kompatibilitas, balikan `lengkap: { angka, markdown, ringkas }`).
  - `GET /api/projects/:id/references/ris` — unduh Daftar Pustaka `.ris` siap impor ke Mendeley/Zotero.
- Frontend: kartu **Olah Data EViews** di `/dashboard/olah-data`; tombol unduh RIS Studio memakai endpoint server.
- Uji: `tests/eviews.test.ts` + `tests/api-eviews.mjs`.

### 6.3 SPSS Lanjutan, SmartPLS VAF/SRMR, template & pemetaan variabel
- **SPSS Lanjutan** (`backend/src/services/spsslanjutan.service.ts`, `analisisSPSSLanjutan`) — 7 mode deterministik:
  `korelasi | uji-beda | uji-berpasangan | chi-square | mra | sobel | deskriptif`.
  - Primitif baru di `lib/statistik.ts`: `leveneTest`, `anovaOneWay`, `tTestIndependent`, `mannWhitney`, `kruskalWallis`, `tTestPaired`, `wilcoxonPaired`, `chiSquareTest`, `sobelTest`, `mra`.
  - `uji-beda`: Levene + (t independen/Welch + Mann–Whitney untuk 2 grup) atau (ANOVA + Kruskal–Wallis untuk ≥3 grup).
  - `chi-square`: tabel kontingensi + Cramér's V. `mra`: interaksi X×M + uji *R² change* (F change). `sobel`: efek tidak langsung a×b + VAF.
  - `olahdata.service.ts` diperluas: `parseTabelPenuh`/`TabelPenuh` (kolom numerik & kategorikal) untuk preview pemetaan.
- **SmartPLS VAF/SRMR** (`smartpls.service.ts`): efek tidak langsung X→M→Y (produk a×b dengan **CI persentil bootstrap** deterministik), **VAF**, **SRMR** (kecocokan model), plus markdown/interpretasi/ringkas.
- Endpoint:
  - `POST /:id/olah-data/preview` — daftar kolom (numerik/kategorikal) tanpa potong kredit → UI pemetaan variabel.
  - `POST /:id/olah-data/spss/lanjutan` (+ `/terapkan`) — biaya mengikuti fitur `spss` (3 kredit).
  - `GET /api/files/template-olahdata` — unduh template `.xlsx` (sheet **Petunjuk** + **Data** contoh), gratis.
- Frontend `/dashboard/olah-data`: kartu **SPSS Lanjutan** dengan pemilih mode, input pemetaan variabel dinamis per mode, tombol **Muat Kolom** (preview) & **Unduh Template .xlsx**.
- Uji: `tests/spsslanjutan.test.ts`, `tests/smartpls.test.ts` (VAF/SRMR), `tests/api-spsslanjutan.mjs`.

### 6.4 Job queue + polling/resilience + pembatalan (diperluas 9 Nov 2026)
- Service `backend/src/services/jobqueue.service.ts` — antrean **in-memory** (tanpa Redis agar tetap jalan di staging): konkurensi `JOB_CONKURENSI` (default 2), TTL hasil `JOB_TTL_MS` (default 30 menit), API `antreJob`/`ambilJob`/`batalkanJob`/`daftarJob`/`statistikJob`.
- **Status**: `menunggu | berjalan | selesai | gagal | dibatal` (terminal = `selesai|gagal|dibatal`). Kontrak UI tetap `{ status, progress, label }` + `hasil`/`error`.
- **Pembatalan kooperatif**: `batalkanJob` langsung menandai `dibatal` bila masih menunggu (tugas tak pernah jalan) atau menyetel bendera batal bila berjalan; tugas memeriksa `ctx.dibatal()` pada titik aman lalu berhenti. **Refund dipusatkan** lewat callback `MetaJob.onGagal` (dipanggil sekali pada `gagal` ATAU `dibatal`).
- Endpoint:
  - `POST /:id/jobs/bab` — antre generate bab (guardrail + kredit + **dedup** + cached). `force`/`ulang` sama-sama dihitung sebagai **tulis ulang** (1 kredit).
  - `POST /:id/jobs/olah` — antre olah data deterministik (`alat` = `spss|smartpls|eviews|spss-lanjutan`); hasil = objek analisis pada `job.hasil`.
  - `POST /:id/jobs/ppt` — antre pembuatan PPTX; berkas biner disimpan sebagai base64 pada `job.hasil`.
  - `DELETE /:id/jobs/:jobId` — batalkan tugas (menunggu/berjalan).
  - `GET /:id/jobs/:jobId/unduh` — unduh hasil biner (mis. `.pptx`) setelah `selesai`.
  - `GET /:id/jobs` (`?aktif=1`) — daftar tugas (**tanpa** `hasil` agar payload kecil); `GET /:id/jobs/:jobId` — status + hasil lengkap.
- **Integrasi penuh di Studio**: dispatcher tunggal `jalankanGenerate` menghormati toggle antrean; dipakai oleh tombol “Mulai Generate”, **auto-trigger Bab IV** (`?bab4auto=1`), dialog **Bagan** & **Metodologi**, **Generate Ulang**, dan **Generate Lampiran**. Rantai Bab I→II→III→Lampiran direplikasi pada `cekJob` (bukan hanya jalur stream). Banner progres + tombol **Batalkan**.
- **Olah Data**: toggle antrean + banner progres + Batalkan untuk keempat alat deterministik; hasil poll mengisi `lengkap`/markdown sehingga “Jadikan Data Bab IV” tetap berfungsi.
- **PPT**: bila mode antrean aktif, `POST /:id/jobs/ppt` lalu unduh otomatis via `GET /:id/jobs/:jobId/unduh` saat selesai.
- **Resilience**: tugas berjalan di latar belakang sehingga tetap lanjut walau tab ditutup; saat Studio dibuka lagi, ia **re-attach** lewat `GET /:id/jobs?aktif=1` dan melanjutkan polling (interval 2,5 dtk).
- Uji: `tests/jobqueue.test.ts` (sukses/gagal, filter, konkurensi, **batal menunggu/berjalan**, no-op terminal, `daftarJob` tanpa `hasil`, statistik `dibatal`), `tests/api-jobs.mjs` (kontrak, guardrail, **antre olah + batal + validasi PPT + unduh**).

### 6.5 Verifikasi sesi ini
- `npx tsc --noEmit` **backend & frontend** → **EXIT 0**.
- `npm test` → **LULUS** (statistik, SmartPLS, EViews, SPSS Lanjutan, job queue; termasuk uji determinisme & pembatalan).
- `npm run test:api` → **LULUS** (Olah Data, guardrail metode, SmartPLS, EViews/RIS, SPSS Lanjutan/RIS, Job Queue: antre olah + batal + unduh).
- Semua uji integrasi memakai proyek sementara lalu dihapus; tidak ada Bab IV nyata yang dibuat pada proyek Gorontalo.

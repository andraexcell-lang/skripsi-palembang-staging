# ANALISIS PLUGIN WORD MILIK MANTRARISET.COM (produk referensi)

> **Metode: analisis statis (bagian 1–8) + tes langsung terkendali (bagian 9–11).**
> Biner TIDAK dimodifikasi; plugin dioperasikan sebagai user via UI Automation, dengan
> izin tertulis pemilik akun. Tanggal analisis: 2026-10-10 s/d 2026-10-11. Artefak di
> `%TEMP%\opencode\plugin-analisis\` (installer, hasil ekstrak `hasil\`,
> `laporan-analisis.txt`, `strings-semua.txt`, `halaman-panel.html`, `chunk-panel.js`, `pr210.diff`)
> dan `%TEMP%\opencode\` (dokumen tes, skrip uji UIA, struktur JSON).

## 1. Cara membuka paketnya

- Unduhan resmi: `https://mantrariset.com/unduh/MantraRisetWordSetup.exe`
  (2.263.326 byte, SHA256 `87675474…053D2D74C` — cocok dengan yang tercatat sebelumnya).
- Installer **Inno Setup 6.7.0** (loader revision 2). Rilis resmi `innoextract` 1.9 & snapshot
  gagal total; dibangun khusus `innoextract 1.10-dev + PR #210`
  (dukungan Inno 6.4.2–7.0.2, commit `376a13e`) di container Docker Ubuntu.
  PR #210 menambal persis perubahan 6.7.0: `StoredSize` blok 4→8 byte, 5 field string
  `UsePrevious*` baru, set opsi header/file dipaksa 8 byte (`shUnusedPadding=56`),
  `Level` Integer→Byte, dst.
- Metadata Inno: ProductName "Mantra Riset untuk Word", ProductVersion **2.4.2**,
  **NotSigned** (tidak ditandatangani), tanpa enkripsi.

## 2. Isi paket (4 file, semuanya di `app/`)

| File | Ukuran | Keterangan |
|---|---|---|
| `MantraAddin.dll` | 34.304 B | **Inti add-in** — .NET Framework (mscorlib 4.0.0.0), **AnyCPU (ILONLY, tanpa 32BITREQUIRED)**, CLR 2.5, dibangun **2026-08-12**, FileVersion/AssemblyVersion **0.0.0.0**, PDB path rilis umum, **tanpa ofusasi** |
| `Microsoft.Web.WebView2.Core.dll` | 603.712 B | Lib resmi Microsoft (timestamp 2024-11-10) |
| `Microsoft.Web.WebView2.WinForms.dll` | 38.488 B | Lib resmi Microsoft |
| `WebView2Loader.dll` | 116.288 B | Loader native resmi Microsoft (import KERNEL32) |

Referensi assembly: `office`/`Microsoft.Office.Interop.Word` **v15.0** (Office 2013+ PIA),
`Extensibility` (IDTExtensibility2), `System.Web.Extensions` (JavaScriptSerializer),
WebView2 SDK **1.0.2903.40**. Tidak ada file .exe/.config lain di dalam installer.

## 3. Arsitektur

```
Word (proses hosting)
├─ MantraAddin.dll — COM add-in .NET klasik
│   ├─ MantraRiset.Connect       : IDTExtensibility2 + IRibbonExtensibility
│   │                              + ICustomTaskPaneConsumer
│   │   GUID {D4E8A1F3-6B72-4C95-8E10-3A7F5C29B048}, ProgId MantraRiset.WordAddin
│   ├─ MantraRiset.PanelControl  : UserControl WinForms berisi WebView2
│   │   GUID {B2C4E6A8-1D3F-4057-9E82-6A4B8C0D2E19}
│   └─ mesin Word-automation lokal (format, sisip, front matter, dafpus, nomor halaman)
├─ Registrasi: HKCU\Software\Microsoft\Office\Word\Addins\MantraRiset.WordAddin
│   (Description, FriendlyName, LoadBehavior, CommandLineSafe) via ComRegisterFunction
│   → instalasi tanpa admin
└─ Custom Task Pane "Panel Mantra" → WebView2 menavigasi https://mantrariset.com/word-addin
    (halaman Next.js App Router — SELURUH UI, AI, dan autentikasi tinggal di web)
```

- **Jembatan pesan JSON** dua arah: web→Word via `WebMessageReceived`/`TanganiPesanWeb`,
  Word→web via `PostWebMessageAsString`/`KirimKeWeb`, diserialkan `JavaScriptSerializer`
  (`set_MaxJsonLength` dinaikkan). Balasan berformat `ok|…`, `error|…`, `info|versi|3`.
- **Ribbon** (XML `customUI` 2009): tab Home → grup **"Mantra Riset"**:
  tombol **"Buka Panel"** (`OnBukaPanel`, imageMso `TableInsertDialogWord`,
  supertip *“Generate sub-bab yang masih kosong langsung di dokumen.”*) dan
  tombol **"Uji Sisip"** (`OnUjiSisip`).
- Panel punya lapisan gagal-muat: label error + tombol **"Memuat ulang panel"**,
  timer retry otomatis (`Mencoba lagi otomatis`, `Koneksi gagal (…`,
  `Server membalas kode …`), pesan `Pastikan Microsoft Edge WebView2 Runtime terpasang.`
- DevTools & context menu WebView2 **dinonaktifkan** (`AreDevToolsEnabled=false`).
- Log lokal: `%APPDATA%…\addin.log` (timestamp `yyyy-MM-dd HH:mm:ss`, `pid=`),
  jejak `OnConnection mode=`, `OnDisconnection mode=`.

## 4. Protokol perintah web → Word (dari string IL)

`genMulai`, `genSelesai`, `judul(bab, teks)`, `para`, `kata(tebal, miring)`,
`gaya(g, tengah, indent, nomor)`, `dafpus`, `bangunFront`,
`nomorHalaman(mulai|semua)`, `format`, `versi`, `resetKeDraf`, `awal`, `akhir`,
`tabel(baris, caption)`, `gambar(base64)`, `romawi`, `jenis/jurusan/fakultas/kampus/tahun`.

Gambar/logo dikirim **base64** → ditulis ke `%TEMP%\{guid}` (`FromBase64String` +
`WriteAllBytes`) → `InlineShapes.AddPicture`.

## 5. Alur pairing & API (dari chunk JS publik `/_next/static/chunks/app/word-addin/page-*.js`)

1. `POST /api/v1/pair` body `{"perangkat":"Plugin Word"}` →
   `{ok, userCode, deviceCode, verifyUrl}`.
2. `verifyUrl` dibuka di browser default (`window.open`).
3. Polling `GET /api/v1/pair?deviceCode=…` **tiap 3 detik**, kedaluwarsa **15 menit**
   (`9e5` ms). Saat `status=claimed` dan ada `apiKey` → disimpan ke **localStorage**.
4. Semua call API selanjutnya membawa `Authorization: Bearer <apiKey>`;
   respons **401** → localStorage dibersihkan, pesan *“Sesi perangkat berakhir. Hubungkan ulang.”*
5. Endpoint lain yang terlihat:
   - `GET/POST /api/v1/projects` — daftar/buat proyek (judul ≥5 karakter, `jumlahPopulasi`,
     `sitasiTahunMin`, `logo`)
   - `POST /api/v1/projects/{id}/generate` body `{subBab, label, bab}` — generasi isi sub-bab.
6. Hasil generate di-stream ke panel, lalu diterjemahkan menjadi rangkaian perintah
   mengetik (`kata`/`para`/`gaya`) dengan jeda ±28 ms tiap 2 kata — efek
   “mengetik langsung di dokumen”.
7. Halaman panel juga memuat **pixel iklan Meta & TikTok**.

> Catatan: add-in itu sendiri **tidak memanggil REST API apa pun** — semua urusan server
> (generate, kredit, proyek) dilakukan halaman web di dalam WebView2; DLL murni
> jembatan perintah + mesin format lokal.

## 6. Kemampuan lokal add-in (verifikasi nama metode/strings IL)

- **Generasi sub-bab**: `MulaiGenerasi`, `HapusDraf`, `BabSudahAda`, `TulisJudul`.
- **Daftar pustaka otomatis**: `TulisUlangDafpus` (+ regex caption
  `^(?:tabel|table)\s*\d+(?:\.\d+)?\s*[.:]\s*`, label `DAFTAR PUSTAKA`/`REFERENSI`/`REFERENCES`).
- **Front matter otomatis** (`BangunFront`): cover terparameter (SKRIPSI, jurusan, fakultas,
  kampus, tahun, NIM, judul — “Diajukan untuk memenuhi salah satu syarat…”),
  Lembar Persetujuan / Pengesahan / Pernyataan Keaslian (flag `lembar_persetujuan` dll.),
  Kata Pengantar, **DAFTAR ISI** (field `\o "1-3" \h \z \u`), **DAFTAR TABEL**
  (field `\h \z \c "Tabel"`), logo di tengah (`LogoTengah`, `mantra_logo_*`).
- **Format**: `AturFormat` (Times New Roman), `SeragamkanFont`, `TerapkanSpasi`,
  `AturGaya`, `Heading`/`HeadingRuns`, `TulisTengah`, `Ketik`, `AkhiriParagraf`, `Bloк`.
- **Nomor halaman**: `PastikanNomor`/`NomorHalaman` — romawi di bagian awal, arab di isi,
  restart per section (`RestartNumberingAtSection`), footer terpisah (`LinkToPrevious`).
- **Sisip**: `SisipTabel` (border, header-row repeat `HeadingFormat`, `AutoFitBehavior`,
  caption otomatis `Tabel N.M`), `SisipGambar` (base64→temp→`AddPicture`), `CaptionTabel`.
- Diagnostik: tombol **“Uji Sisip”** menulis paragraf uji + MessageBox konfirmasi.
- **Sisip terjadi di posisi kursor** (sel `Selection`/`_kursor` dipakai luas).

## 7. Kelemahan / risiko yang terlihat

1. **Windows-only** + butuh .NET Framework 4.x + WebView2 Runtime (mereka sendiri
   menampilkan pesan ketergantungan ini); Mac dijanjikan “menyusul via AppSource”.
2. Installer **tidak ditandatangani** → SmartScreen/AV akan memperingatkan.
3. Versi file/assembly **0.0.0.0** — tanpa disiplin versioning.
4. **API key disimpan di localStorage** profil WebView2 (bukan vault OS); tanpa TLS pinning.
5. Pixel iklan di halaman yang memegang token sesi.
6. Tanpa ofusasi — analisis menjadi mudah (hal ini terbukti).
7. Paket mengikat Inno 6.7.0 terbaru sehingga tool ekstrak publik resmi belum bisa membukanya.

## 8. Perbandingan vs plugin kita (Skripsi Palembang)

| Aspek | Mantra Riset | Kita (Office.js) | Catatan |
|---|---|---|---|
| Platform | Windows + .NET Fw + WebView2 Runtime | **Lintas platform** (Win/Mac/Web via Office.js) | **Kita unggul** |
| Instalasi | Installer .exe (unsigned, tanpa admin) | Sideload manifest dari URL/hosted | Setara, kita lebih ringan |
| Sisip konten | **Di posisi kursor** (Selection/Range) | Append di akhir body | **Gap kita** |
| Deteksi sub-bab kosong | Dibaca dari struktur dokumen (klaim halaman) | Belum | **Gap kita** |
| Auto Daftar Pustaka | **Ya** (`TulisUlangDafpus`) | Belum di add-in | **Gap kita** |
| Front matter otomatis | Ya (`BangunFront`, parameter kampus) | Perlu verifikasi | Cek add-in kita |
| Nomor halaman romawi/arab per-bagian | Ya | Perlu verifikasi | Cek add-in kita |
| Daftar tabel/isi otomatis (field Word) | Ya | Perlu verifikasi | — |
| Pairing kode + buka browser | Ya (kode, poll 3 dtk, kedaluwarsa 15 mnt) | Serupa (`skp_`/device-code) | Setara |
| Alur AI | Streaming dari `POST /api/v1/projects/{id}/generate` → efek mengetik | Backend generate kita | Setara konsep |
| Panel UI | Halaman web penuh di WebView2 (Next.js) | Taskpane HTML lokal | Setara konsep |
| Keamanan distribusi | Unsigned, versi 0.0.0.0, key di localStorage | Manifest hosted (tergantung hosting) | Mereka lebih lemah di signing |
| Telemetri/iklan | Pixel Meta+TikTok di panel | Tidak ada | **Kita lebih bersih** |

### Gap prioritas untuk kejar paritas
1. **Sisip di posisi kursor** (bukan append akhir) — paling terasa oleh user.
2. **Deteksi sub-bab kosong** dari struktur dokumen untuk dipilih di panel.
3. **Auto-rewrite Daftar Pustaka** dari kumpulan sitasi (mereka sudah punya).
4. (Opsional) pembangun front-matter + nomor halaman per-bagian bila belum ada di kita.

---

## 9. TES LANGSUNG (2026-10-11) — plugin dijalankan & dikendalikan otomatis

> Metode: **UI Automation (UIA)** mengklik ribbon & tombol panel dari luar — biner
> TIDAK dimodifikasi; kredit akun pemilik (izin tertulis). Produk tes:
> proyek **tesis Nurmayanti** (NIM 255541046) dibuat via `POST /api/v1/projects`.

### 9.1 Protokol jembatan (dari chunk JS publik + observasi)

- Web→native: `window.chrome.webview.postMessage(JSON.stringify({cmd, ...}))` — **string JSON**.
- Native→web: balasan **string** `ok|<cmd>` atau `error|<pesan>` (cocok berdasar nama cmd,
  tanpa id; timeout 30 dtk, `bangunFront` 90 dtk). Kegagalan: *“Add-in Word tidak
  merespons — mungkin versinya lama…”*.
- Perintah yang diamati aktif: `format`, `kata`, `gaya`, `para`, `blok`, `bangunFront`,
  `nomorHalaman`, `dafpus`, `genMulai`, `judul`, `resetKeDraf`, `genSelesai`, `log`.

### 9.2 Ribbon sesungguhnya (hasil `GetCustomUI` langsung, 804 char)

`<customUI xmlns='…/2009/07/customui'>` → **TANPA tab kustom**: `<tab idMso='TabHome'>`
dengan grup `label='Mantra Riset'`, dua tombol large:
`btnPanel` label **“Buka Panel”** (`onAction='OnBukaPanel'`, imageMso `TableInsertDialogWord`)
dan `btnUji` label **“Uji Sisip”** (`OnUjiSisip`, `PasteTextOnly`).
(Tombol kita “Buka Panel”/“Uji Sisip” berlabel sama persis — hanya berbeda letak.)

### 9.3 Alur “Bangun Cover + Daftar Isi + Daftar Tabel” (diuji, BERHASIL)

1. `GET /api/v1/projects/{id}/cover` → **0,1 dtk** (kata pengantar AI sudah tersedia):
   `judul, jenis (TESIS), nama, nim, kampus…, tahun, logo, lembar_persetujuan,
   lembar_pengesahan, lembar_pernyataan_keaslian, kata_pengantar`.
   Placeholder kosong diisi literal `(Program Studi)`, `(Nama Kampus)`, `(Kota)`.
2. `format` dikirim (font/size/line dari `structure.format` = **Times New Roman 12, line 1,5**).
3. `bangunFront` (semua data dikirim ke native) → dokumen jadi **82 paragraf, 7 halaman**:

| Bagian | Detail format hasil (ground truth) |
|---|---|
| Sampul | Judul **TNR 14 bold center** (rata tengah), `TESIS` 12 bold, “Diajukan untuk memenuhi…” 2×baris 12pt, `Oleh:` / **NURMAYANTI** (bold) / `NIM. 255541046` / `2026` (bold) → **page break** |
| Lembar Persetujuan / Pengesahan / Pernyataan Keaslian / Kata Pengantar | Judul = gaya **“Judul 1” (Heading 1) TNR 20 bold center** → isi **Normal, rata kanan-kiri (justify)**, page break antar lembar |
| Daftar Isi | Judul Judul-1 + field `TOC \o "1-3" \h \z \u` **sudah ter-update** (entry memuat lembar depan; cache angka **romawi ii–vi**) + hyperlink `_Toc*` + `PAGEREF` |
| Daftar Tabel | Judul Judul-1 + field Table of Figures `TOC \h \z \c "Tabel"` (kosong → “Tidak ditemukan entri…”) |
| Setup | A4, margin 1″ semua sisi, `w:titlePg` (hal.1 tanpa nomor), footer field `PAGE`, `w:pgNumType w:start="1"` (arabik) — **1 section saja** |
| Keanehan | Hasil cache TOC romawi vs penomoran arabik — inkonsistensi kecil; F9 akan menimpanya |

### 9.4 Alur “Generate” sub-bab 1.1 Latar Belakang (diuji, BERHASIL ±80 dtk)

- Fase 1 **draf pendek**: `draft-stream` (SSE) → mengetik 28 ms/2 kata → ±5 dtk sudah tampil,
  pesan *“Draf singkat sudah tampil (memang 3–6 paragraf)…”* + timer berjalan.
- Fase 2 **versi lengkap**: `POST /generate` → `resetKeDraf` (draf dibersihkan) → replay
  blok (`h`/`p`/`li`/`tabel`/`gambar`) → **total ±80 dtk** (3.422 → 25.244 karakter).
- Fase 3 `genSelesai` → `GET /references` → **Daftar Pustaka ditulis ulang otomatis**
  (11 referensi, alfabetis, gaya APA — sesuai setelan proyek), struktur di-refresh (flag ✓).
- Format hasil: `BAB I PENDAHULUAN` = **Judul 1, 20pt center**; `1.1 Latar Belakang` =
  **Judul 2, 16pt**; isi = Normal **TNR 11 justify**; **sitasi naratif** dalam teks
  (“Hidayatullah dan Tiarapuspa (2023)”, “Cahyani dan Febrian (2025)”, …) konsisten
  dengan dapus. Penomoran sub-bab otomatis `1.1`.
- **Posisi sisip = kursor** (di tes ini kursor di awal dokumen → Bab I masuk sebelum cover).

### 9.5 Struktur tesis mereka (`structure`, jenis=tesis)

6 bab: Bab I Pendahuluan (8 sub: Latar Belakang…Sistematika Penulisan), Bab II Tinjauan
Pustaka (6: Landasan Teori, Kerangka Teori, Hubungan Antar Variabel, Penelitian Terdahulu,
Kerangka Berpikir, Hipotesis), Bab III Metodologi (7), Bab IV Hasil & Pembahasan (6),
Bab V Penutup (3), Lampiran (2) — total **32 sub-bab**; `format={font:'Times New Roman',size:12,line:1.5}`.

### 9.6 Tata letak panel (screenshot: `%TEMP%\opencode\mantra-panel-screenshot2.png`)

Header “Mantra Riset” → baris **Proyek** (+ tautan “+ Proyek baru”) → select judul →
per bab: judul bab + tombol **“▶ Judul bab”**, tiap sub: `1.1 Label` (abu bernomor,
✓ bila terisi) + ikon ✎ ganti nama + 🗑 hapus + tombol **Generate/Ulangi/Menulis…** →
“+ Tambah sub-bab” → bagian “Sub-bab lain” (input bebas) → pemisah → tombol **“Bangun
Cover + Daftar Isi + Daftar Tabel”** → “Bangun nomor halaman” (Angka 1,2,3 | Romawi i,ii,iii)
→ pesan status (✓ hijau / error merah) → “Putuskan perangkat ini”.
Grup ribbon di Beranda: **Add-in | Mantra Riset (Buka Panel, Uji Sisip)**.

### 9.7 API v1 yang divalidasi langsung

`GET/POST /api/v1/projects` (buatan = `[0]` di daftar → terpilih otomatis),
`GET /structure`, `GET /cover` (0,1 dtk), Bearer `mtr_*` (dari localStorage; ditemukan di
leveldb profil WebView2), 401 → logout. Halaman panel = Next.js di `https://mantrariset.com/word-addin`.

---

## 10. STRUKTUR BAB LENGKAP — semua jenis & metode (tes langsung 2026-10-11)

> Diambil via `GET /api/v1/projects/{id}/structure` untuk proyek uji tiap kombinasi
> `jenis × metode`. **Metode memengaruhi isi bab** (kualitatif ≠ kuantitatif).
> Skema respons: `ok`, `project {id,judul,jenis}`, `ringkasan {totalSub,terisi,kosong}`,
> `format {font,size,line}` (selalu **Times New Roman / 12 / 1,5**), `bab [{bab,nama,sub}]`;
> sub = `{key,label,terisi,kata,tipis}` (kata = jumlah kata terisi, tipis = penanda draf tipis).

### 10.1 Skripsi — Kuantitatif (6 bab, 27 sub)
- **Bab I Pendahuluan**: Latar Belakang (`latar_belakang`), Identifikasi Masalah, Rumusan Masalah, Tujuan Penelitian, Manfaat Penelitian, Batasan Masalah, Sistematika Penulisan
- **Bab II Tinjauan Pustaka**: Landasan Teori, Kerangka Teori, Hubungan Antar Variabel, Penelitian Terdahulu, Kerangka Berpikir, Hipotesis
- **Bab III Metodologi**: Jenis & Desain Penelitian, Populasi & Sampel, Definisi Operasional, Teknik Pengumpulan Data, Teknik Analisis Data (`analisis_spss`), Jadwal Penelitian
- **Bab IV Hasil Penelitian dan Pembahasan**: Gambaran Umum Objek Penelitian, Hasil Penelitian, Pembahasan, Implikasi
- **Bab V Penutup**: Simpulan, Saran
- **Lampiran**: Kisi-Kisi Penelitian, Pernyataan Kuisioner

### 10.2 Skripsi — Kualitatif (6 bab, 28 sub — BEDA dari kuantitatif)
- **Bab I Pendahuluan**: Latar Belakang (**key `latar_belakang_umum_khusus`**), Identifikasi, Rumusan, Tujuan, Manfaat, Batasan, Sistematika
- **Bab II Kajian Pustaka** *(nama beda!)*: Landasan Teori, Kerangka Teori, Penelitian Terdahulu, Kerangka Berpikir *(tanpa hipotesis/hubungan variabel)*
- **Bab III Metodologi**: Jenis & Pendekatan, **Subjek & Informan**, Teknik Pengumpulan Data, Teknik Analisis Data, **Uji Keabsahan Data** (`keabsahan_data`), Jadwal
- **Bab IV**: Gambaran Umum **Lokasi** Penelitian, **Deskripsi Informan**, **Penyajian Data**, **Triangulasi dan Keabsahan Temuan**, Temuan Penelitian, Pembahasan, Implikasi
- **Bab V Penutup**: Simpulan, Saran
- **Lampiran**: Kisi-Kisi, **Pedoman Wawancara**

### 10.3 Tesis — Kuantitatif (6 bab, 32 sub) — vs skripsi kiat: +5 sub
- **Bab I**: … + **Kebaruan Penelitian** (`kebaruan_penelitian`)
- **Bab II**: sama seperti skripsi kiat (6 sub)
- **Bab III**: skripsi kiat + **Etika Penelitian**
- **Bab IV**: skripsi kiat + **Temuan Penelitian** + **Implikasi Teoretis** (6 sub)
- **Bab V**: + **Agenda Penelitian Lanjutan**
- **Lampiran**: Kisi-Kisi, Kuisioner

### 10.4 Disertasi — Kuantitatif (6 bab, 38 sub — terdalam)
- **Bab I**: tesis + **State of the Art** + **Research Gap** (10 sub)
- **Bab II** (8): … + **Kerangka Teori Besar** + **Critical Review**
- **Bab III** (8): … + **Landasan Filosofis (Ontologi, Epistemologi, Aksiologi)**
- **Bab IV**: sama seperti tesis (6)
- **Bab V** (4): … + **Kontribusi terhadap Ilmu**
- **Lampiran**: Kisi-Kisi, Kuisioner

### 10.5 Artikel jurnal (6 bagian, 6 sub — tanpa awalan "Bab")
Pendahuluan · Tinjauan Pustaka · Metode · Hasil · Pembahasan · Simpulan — satu sub per bagian.

### 10.6 Template sampul per jenis (dari `/cover`)
- **SKRIPSI**: “Skripsi dengan judul: …” / kata pengantar “…menyelesaikan **skripsi** yang berjudul …”
- **TESIS**: “Tesis dengan judul: …” / “…**tesis** yang berjudul …” (isi lembar identik pola, hanya kata benda & label sampul berubah)
- Placeholder kosong diisi literal `(Program Studi)`, `(Nama Kampus)`, `(Kota)`.

### 10.7 Referensi (`GET /references`)
Mengembalikan **satu field `teks`** = seluruh daftar pustaka **termasuk judul “DAFTAR PUSTAKA”**
(Nurmayanti: 2.782 karakter, 23 baris, alfabetis APA-7, 11 entri). Native `dafpus`
mencari label `DAFTAR PUSTAKA/REFERENSI/REFERENCES` lalu menulis ulang di tempat.

### 10.8 Catatan akhir
- `DELETE /api/v1/projects/{id}` → **404** (tak didukung) — proyek uji analisis
  (`Uji Struktur …` ×5) tertinggal di akun dan bisa dihapus via dashboard web bila diinginkan;
  proyek **tesis Nurmayanti** sengaja dipertahankan.
- Perintah native yang dipakai panel (divalidasi live): `format`, `kata`, `gaya`, `para`,
  `blok`, `bangunFront`, `nomorHalaman`, `dafpus`, `genMulai`, `judul`, `resetKeDraf`,
  `genSelesai`, `log`.

---

## 11. TES BAB II (2026-10-11, lanjutan) — kegagalan "versi lengkap" & bug markdown

> Metode sama: UIA mengklik tombol **Generate 2.1 Landasan Teori**; kursor diset ke awal
> `LEMBAR PERSETUJUAN` (par. 45, posisi 19360) agar sisip masuk setelah Bab I.

### 11.1 Pemetaan tombol panel (recon UIA)

- Panel = daftar per bab → tiap sub-bab punya **tombol `Generate` sendiri** (32 tombol untuk
  32 sub-bab + tombol "Sub-bab lain"); sub yang sudah terisi berubah jadi **"Ulangi"**.
- Semua tombol berlabel sama persis `Generate` → identifikasi hanya bisa via **posisi Y**;
  setelah panel re-render/scroll posisi bergeser (Y -87 s/d 2451 pada koordinat virtual
  WebView2, layar 1360×768 → sebagian tombol "off-screen" tapi tetap bisa di-invoke).
- Baris sub-bab terpecah jadi banyak elemen Text (`2` `.` `1` label) — pemetaan butuh
  penggabungan teks per-Y.

### 11.2 Alur generate 2.1 — hasil: SETENGAH JADI (gagal)

| Fase | Hasil |
|---|---|
| Klik Generate | Draf singkat muncul ±12 dtk (`27.326` → `27.787` karakter), status *"Draf singkat sudah tampil… 0:07 berjalan, biasanya 1–3 menit. Jangan tutup Word."* |
| Versi lengkap | **GAGAL** — status menghilang, teks mandek 285+ dtk tanpa perubahan |
| Pesan error | Panel menampilkan **error mentah ke pengguna**: `Unexpected token '<', "<!DOCTYPE "... is not valid JSON` |
| Konten | Hanya draf **4 paragraf** (BAB II + 2.1 + 4 body) — vs Bab I yang 25.244 karakter |
| Daftar Pustaka | **TIDAK diperbarui** (tidak ada `dafpus`, `GET /references` tidak dipanggil) |
| Log native | **Hanya mencatat** `web: latar_belakang: instr=28 tabel=0 gambar=0 pipaDiIsi=false` — perintah `landasan_teori` **tidak pernah masuk log** |

**Diagnosis:** request "versi lengkap" (`POST …/generate`) menerima **HTML** (halaman error
server, bukan JSON) → `JSON.parse` meledak di sisi web → alur `resetKeDraf`/replay/g`enSelesai`
terputus di tengah. Tidak ada `try/catch` yang menampilkan status gagal, tidak ada retry,
tidak ada tanda bahwa dokumen kini berisi draf yatim.

### 11.2.1 Reproduksi "Generate ulang 2.1" (12 Okt 2026) — GAGAL SAMA PERSIS

Retry via panel sebagai user (tombol **Ulangi** 2.1; dokumen `mantra-cover-hasil.docx`,
kursor di akhir dokumen; sesi panel masih login — localStorage utuh):

| Fase | Hasil |
|---|---|
| Backend | API `GET /api/v1/projects` + `/structure` **hidup normal** (10 proyek; struktur tesis 6 sub Bab II + 7 sub Bab III) → bug diisolasi pada endpoint **generate long-form** `landasan_teori`, bukan "server mati total" |
| Pemetaan panel | 2.1 sudah berstatus **✓ hijau + "Ulangi"** (sisa draf kemarin) — Bab I lain kembali `Generate` (state 1.2–1.8 hilang pasca-kecelakaan Word) |
| Draf singkat | **SUKSES lagi** — 4 paragraf masuk ±4 dtk (3.422 → 6.599 karakter) |
| Versi lengkap | **GAGAL KEMBALI sama** di ±112 dtk: `Unexpected token '<', "<!DOCTYPE "...` → bug **sistematis, bukan insiden sesi 11 Okt** |
| Isi draf | 4 paragraf koheren (±3.130 karakter; sitasi Bandura 1977, Hackman & Oldham 1976, Blau 1964, Herzberg 1959, Locke 1976), **markdown bersih — 0 asterik/hash/pipe bocor** — tapi ditulis **Normal TNR 11** (bukan 12 sesuai format struktur) |
| Judul bab | Saat sisip di **akhir dokumen**, BAB II ditanam **tanpa paragraf pemisah** → menyatu dengan placeholder "Tidak ditemukan entri tabel gambar." dalam satu paragraf Judul 1 |
| Panel | 2.1 tetap **✓ hijau + Ulangi** setelah gagal — user melihat "berhasil" padahal hanya draf yatim tersimpan; penanda selesai **tidak memvalidasi hasil versi lengkap** |
| Simpan | `SaveCopyAs` Word **ERR 0x800A1704** berulang (2×) → fallback `SaveAs2` OK → `mantra-bab2-21.docx` (27.243 byte) |

**Kesimpulan paritas:** kelemahan inti Mantra (draf yatim tanpa penanda gagal — §11.4)
**masih utuh 1 hari kemudian** — panel tidak mendeteksi/memulihkan kegagalan versi lengkap
sama sekali. Artefak: skrip `mani-a-buka.ps1`, `mani-b-proyek.ps1`, `mani-b2-peta.ps1`,
`mani-c-generate.ps1`, `mani-d-hasil.ps1`; bukti layar `mantra-21-retry-error.png`.

### 11.2.2 Generate 2.2–2.6 berurutan (12 Okt, lanjutan) — posisi blok basi, penghapusan diam-diam

Lima sub Bab II tersisa diklik berurutan via UIA (tiap sub dipantau sampai selesai/gagal,
tanpa menyentuh panel di antaranya). Hasil:

| Sub | Sinyal panel | Waktu | Delta teks | Kenyataan di dokumen |
|---|---|---|---|---|
| 2.2 Kerangka Teori | **GAGAL** `<!DOCTYPE` (119 dtk) | draf 7 dtk | +3.149 | draf tersisa; **BAB II terbit ganda** (par 88 — par 82 sudah memuat BAB II gabungan) |
| 2.3 Hubungan Antar Variabel | ✓ selesai + "Daftar Pustaka diperbarui" | 89 dtk | +23.260 | **±9,7k tergerus replacement 2.4** — tersisa 13.547 kar + **7 judul "Judul 3" kosong** |
| 2.4 Penelitian Terdahulu | ✓ selesai | 62 dtk | +1.650 (memuncak +3.916 lalu menyusut) | judul + isi **HILANG TOTAL** |
| 2.5 Kerangka Berpikir | ✓ selesai | 27 dtk | +163 | judul + isi **HILANG TOTAL** |
| 2.6 Hipotesis | ✓ selesai | 9 dtk | **+0** (36.372 → 34.821 persis) | draf ditimpa **kosong**; judul tak pernah tersisa |

**Diagnosis:** `tulisLengkap` mereka menghapus "blok draf" lewat **posisi (`blokAwal`/`blokAkhir`)
yang dihitung saat draf ditulis**. Generate berurutan menggeser seluruh dokumen → posisi basi
menunjuk ke isi sub SEBELUMNYA → tiap penggantian menggerogoti sub terdahulu diam-diam
(efek berantai: 2.4 menggerogoti 2.3, 2.5 menggerogoti 2.4, 2.6 menghapus drafnya sendiri
lalu melaporkan sukses dengan net nol). Panel menampilkan **✓ hijau di semua sub**; tidak ada
satu pun pesan kesalahan untuk penghapusan ini. Varian dari temuan §11.3.4 (posisi blok rapuh)
— kini terbukti merusak **tanpa ganti dokumen**, cukup generate beruntun.

**Bukti akhir** (`mantra-bab2-21.docx`, 175 paragraf, 34.821 kar): par 82 "…gambar.BAB II
TINJAUAN PUSTAKA" (gabungan), par 88 BAB II ganda; 2.1 (3.177) + 2.2 draf (3.125) utuh;
2.3 tersisa 13.547 kar + 7 Judul 3 kosong; **2.4–2.6 tanpa judul**; DAFTAR PUSTAKA 48 entri
(dapus mereka tetap bekerja setelah sukses 2.3); markdown bersih 0 bocor; tabel 0 / gambar 0.

**Paritas:** kerentanan ini **tidak ada di plugin kita** — `SisipSub` native menghitung posisi
hidup (`CariJudul`/`Range` segar) tiap sisip, tanpa penyimpanan blok antar-generate. Pelajaran:
jangan percayai posisi rentang lintas-tahap, dan penanda "✓ selesai" harus memvalidasi hasil
akhir — bukan sekadar respons server diterima.

### 11.3 Bug lain yang terlihat

1. **Markdown tidak dibersihkan**: teks sisipan memuat asterisk harfiah
   `*self-efficacy*`, `*work environment*` (terlihat di layar & digarisbawahi Spell Check).
   Bab I (generate 1.1) bersih — jadi pembersihan markdown **tidak konsisten** antar konten.
2. **Posisi sisip benar** (positif): Bab II masuk persis di kursor — par. 45 tepat setelah
   blok Bab I (par. 1–44) dan sebelum Lembar Persetujuan; gaya konsisten
   (BAB II = Judul 1 center, 2.1 = Judul 2, body Normal justify).
3. **Panel re-render penuh** setelah error: semua tombol `Generate` sempat hilang dari UIA
   sesaat lalu muncul lagi; koordinat Y berubah total (header panel bahkan di Y negatif).
4. **Pemulihan**: Word ditutup tanpa save di tengah sesi → dokumen **pulih utuh** dari
   AutoRecover `%APPDATA%\Microsoft\Word\Penyimpanan Pemulihan Otomatis dari mantra-cover-hasil.asd`
   (131 paragraf, 27.787 karakter; terbuka Baca-Saja, disimpan ulang ke `mantra-kerja.docx`).

### 11.4 Implikasi paritas untuk plugin kita

**Tiru (kekuatan mereka):**
- Sisip di posisi kursor + urutan bab otomatis (BAB terbit sebelum sub-babnya).
- Alur **draf-lalu-lengkap** (umpan balik 5 dtk, versi final ±80–90 dtk) — pola UX terbukti.
- Tombol per sub-bab berubah `Generate` → `Ulangi` saat sudah terisi; centang status per sub.
- Daftar Pustaka ditulis ulang otomatis dari `/references` tiap generate selesai.

**Hindari (kelemahan mereka — jadi pembeda kita):**
- Jangan pernah tampilkan exception mentah ke user (kita sudah punya `errJs` + log native
  lengkap SEMUA tahap, termasuk `sisip diterima: posisi=… blok=N`).
- Gagal generate harus **terlihat jelas + bisa diulang**, bukan draf yatim tanpa penanda.
- Selalu bersihkan markdown (`*…*`, `**…**`, `#…`) sebelum menulis ke dokumen.
- Log setiap perintah bridge (mereka hanya mencatat sebagian).
- Identifikasi elemen/aksi jangan berbasis koordinat saja (dipakai saat uji otomatis juga).

### 11.5 Artefak tes Bab II

- Dokumen hasil: `%TEMP%\opencode\mantra-kerja.docx` (pemulihan), `mantra-bab2-21-draf-gagal.docx`
  (draf 2.1 gagal), `mantra-cover-hasil.docx` (cover-only, 82 paragraf).
- Skrip: `recon-generate.ps1`, `peta-panel.ps1`, `recon-label2.ps1`, `struktur-dok.ps1`,
  `gen-21.ps1`, `cek-status.ps1`, `pulihkan-kerja.ps1`; screenshot `mantra-panel-screenshot3.png`.

## 12. UJI REGENERATE MANUAL OWNER (2026-10-12, 01:25–02:47) + ARKEOLOGI JS PANEL

Owner mengoperasikan panel Mantra secara manual (tanpa intervensi); kita mengamati pasif:
snapshot Word COM + UIA (read-only) sebelum/sesudah, monitor 8-detik (`mani-h-monitor.log`),
`addin.log` native mereka, dan unduhan **hanya-baca** chunk JS publik
`/_next/static/chunks/app/word-addin/page-79f91e625aa7817d.js` (27,5 KB) + `1188-*.js`.

### 12.1 Timeline sesi manual (dari `addin.log` + monitor)

| Waktu | Sub (key native) | instr | tabel | Hasil |
|---|---|---|---|---|
| 01:25 | hubungan_variabel (2.3) | 30 | 0 | round-1: pada 02:37 panel masih "Generate" (backend kosong) — TIDAK tersimpan |
| 01:27 | penelitian_terdahulu_naratif (2.4) | 11 | **1** | native `SisipTabel: baris=null` → tabel tak terbentuk; round-1 tidak tersimpan |
| 01:29 | kerangka_berpikir (2.5) | 5 | 0 | round-1 tidak tersimpan |
| 01:32 | hipotesis (2.6) | 4 | 0 | round-1 tidak tersimpan |
| 02:24 | jenis_desain_penelitian (3.1) | 8 | 0 | ✓ round-2 |
| 02:26 & 02:28 | latar_belakang (1.1) **dua kali** | 18 → 25 | 0 | ✓ (kali kedua beda instr — owner menambah arahan) |
| 02:29–02:31 | 1.2–1.8 (7 sub) | 4–11 | 0 | ✓ semua |
| 02:34 | landasan_teori (2.1) | **111** | 0 | ✓ (sub terpanjang) |
| 02:41 | hubungan_variabel (2.3) | 25 | 0 | ✓ "Hubungan Antar Variabel selesai — Daftar Pustaka diperbarui." |
| 02:42 | penelitian_terdahulu_naratif (2.4) | 12 | **1** | `SisipTabel: baris=null` **lagi**; status panel tetap ✓ |
| 02:45 | hipotesis (2.6) | 4 | 0 | ✓ |
| 02:46–02:47 | jenis_desain (3.1), populasi_sampel (3.2) | 8, 18 | 0 | ✓ |

Dokumen `mantra-bab2-21.docx`: 175 par/34.821 kar → **473 par/108.156 kar**, `Saved=False`
sepanjang sesi (tidak pernah disimpan). **Erosi blok (§11.2.2) TIDAK terulang** pada round-2
(jarak antar-regen ~1–2 menit; sub 1.1–3.2 hidup berdampingan dengan blok utuh) — pola
kegagalan mereka tidak deterministik; round-1 malam yang menguap semua. Status "Ulangi"
kembali muncul setelah round-2 sukses (flag `t.terisi` dari struktur backend).

### 12.2 Protokol bridge web → native (dari chunk JS publik, DEFINITIF)

`window.chrome.webview.postMessage(JSON.stringify({cmd, ...}))` (string JSON):

| cmd | parameter | arti |
|---|---|---|
| `format` | `{font,size,line}` | set font dasar dari `structure.format` (dikirim `el()` sebelum tiap aksi) |
| `genMulai` | — | buka sesi generate (native mencatat jangkar) |
| `judul` | `{bab, teks}` | sisip judul; **untuk sub** `teks="N.M Label"`; **untuk "▶ Judul bab" `teks` selalu `""`** |
| `gaya` | `{g:'p'|'li', tengah, indent, nomor}` | gaya paragraf/list |
| `kata` | `{t, b, i}` | **satu KATA per pesan, bold/italic per-run**, jeda 28 ms tiap 2 kata (efek mengetik) |
| `para` | — | akhir paragraf |
| `blok` | `{b}` | blok khusus (tabel/gambar) |
| `resetKeDraf` | — | native kembali ke jangkar draf sebelum versi lengkap ditulis (**akar bug posisi basi §11.2.2**) |
| `genSelesai` | — | tutup sesi |
| `log` | `{teks}` | native menulis `web: <teks>` ke `addin.log` (sumber baris `instr=N tabel=N gambar=N pipaDiIsi=…`) |
| `bangunFront` | `{judul,jenis,nama,nim,kampus,jurusan,fakultas,tahun,logo, lembar_*, kata_pengantar}` | front matter dari `GET /:id/cover` (timeout 90 dtk) |
| `nomorHalaman` | `{gaya:'arab'|'romawi', mulai, semua}` | penomoran halaman (timeout 6 dtk) |

Alur generate sub (handler `eh`): `POST /api/v1/projects/:id/generate` `{subBab,label,bab}`
(paralel) → `genMulai` → `judul` → stream teks → parser internal jadi blok
(`k:'p'|'li'|'h'|'tabel'|'gambar'`; **math LaTeX → run italic rata tengah**; heading level≥4
dinomori otomatis N.M.K) → `log instr` → `resetKeDraf` → tulis ulang kata-per-kata →
`genSelesai` → refresh dapus + struktur → status `✓ <label> selesai — Daftar Pustaka diperbarui.`
Progress bar = **pseudacara** `96·(1−e^(−t/40))` (cap 3–96%). Struktur:
`GET /:id/structure` → `{bab:[…], format:{…}}`, cache `localStorage.mantra_addin_struktur_<pid>`,
tombol "+ Tambah sub-bab" & "Pulihkan struktur asli". Label tombol = `t.terisi ? 'Ulangi' : 'Generate'`.

### 12.3 BUG (dilaporkan owner): "▶ Judul bab" Bab II & Bab III tidak mengeluarkan apa pun

Kode handler (`ep(nama)`): `el()` → `genMulai` → `judul{bab:nama, teks:""}` → `genSelesai` →
status `✓ <nama> disisipkan.` Fakta lapangan: **nol entri `addin.log`** untuk klik tersebut,
dokumen tidak berubah sama sekali. Tiga cacat struktural:

1. **`teks` tidak pernah diisi** — native wajib meracik judul HANYA dari `bab`
   ("Bab II Tinjauan Pustaka" → native harus uppercase-sendiri).
2. **Native tidak mencatat cmd `judul`** — kegagalan total pun tak meninggalkan jejak.
3. **✓ palsu tanpa verifikasi** — bridge fire-and-forget; "disisipkan" diklaim selalu,
   kelas bug sama dengan "✓ hijau padahal draf yatim" (§11.2.1) dan "✓ padahal tabel null" (§12.4).

Dugaan penyebab native no-op: isi **1.8 Sistematika Penulisan** (par 203–212 dokumen uji)
menyebut "BAB I PENDAHULUAN … BAB V PENUTUP" sebagai paragraf Normal 11pt; native mereka yang
mencari/mencocokkan judul bab di dokumen bisa menganggap "sudah ada" (atau jangkarnya tertutup
penyebutan itu) lalu batal menyisip. Kemarin (11 Okt) fitur ini bekerja (BAB II terbit, meski
dengan quirk menyatu placeholder §9.x) karena isi 1.8 belum ada saat itu.

Paritas: tombol **"▶ Judul bab" kita** (`SisipBab`) menyusun judul uppercase + Judul 1 +
pageBreak sendiri tanpa bergantung `teks` kosong atau pencarian judul lain — dan pada uji Bab I/II
selalu terverifikasi lewat pertumbuhan dokumen.

### 12.4 Temuan format/perilaku tambahan

- Judul sub: **Judul 2 / TNR 16 / bold / rata kiri / spaceAfter 6 / outline 2** — identik
  dengan spek kita (§9.4).
- Sub-sub gagal tulis menyisakan **paragraf kosong bergaya heading** — 4× Judul 4 (11pt) di
  dalam 2.1, 2× Judul 3 di dalam 2.3 — kosong tapi tetap masuk TOC sebagai entri hantu.
- `SisipTabel` dua kali (`tabel=1`) selalu `baris=null` → tabel markdown 2.4 tak pernah
  terbentuk meski status ✓.
- Dapus diperbarui otomatis tiap sub selesai (`eo(k)` → refresh entri ±12.850 kar).
- Dugaan penumpukan: blok 1.1 = 17.963 kar (±2.800 kata) setelah dua kali regen — diduga
  regen kedua MENAMBAH, bukan mengganti (`resetKeDraf` tak menemukan jangkar blok lama).

### 12.5 Implikasi paritas (tambahan)

- Kita unggul di: verifikasi sisip berbasis pertumbuhan dokumen, log bridge lengkap, judul
  bab mandiri, `bersihSub`+`bersihTeks` (asterisk fix `27c54cf`), anchor hidup per-sub.
- Layak ditiru (roadmap kita): **bold/italic per-run** (`kata {b,i}`) — sudah tercatat sebagai
  dukungan italic-nyata.
- Jangan ditiru: progress bar palsu, ✓ tanpa verifikasi, log sebagian, `teks` parameter mati.

---
*Artefak: ekstrak `hasil\app\*.dll`, `laporan-analisis.txt` (PE + metadata .NET),
`strings-semua.txt` (588 string MantraAddin), `halaman-panel.html`, `chunk-panel.js`,
`pr210.diff`, log build `cmake-log.txt`/`make-log.txt`; tes langsung 2026-10-11:
`%TEMP%\opencode\mantra-cover-hasil.docx`, `mantra-panel-screenshot2.png`,
`mtrstruktur-*.json` (5 struktur), `mtrcover.json`, skrip `mantra-*.ps1`/`uia-*.ps1`;
uji regenerate manual 2026-10-12: `mani-g-snap.ps1` (+`mani-g-snap-awal-*.txt|json`),
`mani-h-monitor.ps1`/`mani-h-monitor.log`, `mani-i-analisis.ps1`/`mani-i-analisis.log`,
`mani-j-js.js`/`mani-k-ep.js` + unduhan hanya-baca `mantra-page.js`/`mantra-1188.js`.*

# Analisis Studio Hasil Generate — Mantra Riset vs Studio Lokal

Sumber analisis: live DOM/computed style `https://mantrariset.com/dashboard/member/studio/09dbb143-751e-4d62-a514-618c1f349816`
(proyek "Pengaruh Motivasi Kerja dan Budaya Organisasi terhadap Kinerja Pegawai Dinas Pendidikan Kota Medan", 5/5 bab, 100%)
dibandingkan studio lokal `http://localhost:3000/dashboard/studio/57fa4d8f-7f22-4427-852c-f8f78635443a` (JARSYAH, 5/5 bab).

## 1. Temuan utama (paling menentukan)

1. **Referensi merender SATU DOKUMEN PENUH secara menerus** — cover, Kata Pengantar, Lembar Persetujuan,
   Lembar Pengesahan, Lembar Pernyataan Keaslian, Abstrak, Abstract, BAB I–V, Daftar Pustaka, Lampiran.
   Tinggi dokumen terukur ±61.141 px. Studio lokal **hanya merender bab aktif** (tinggi ±5.835 px, hanya BAB I).
2. **Semua bagian adalah `<section>` ber-anchor** dengan pola
   `group relative scroll-mt-20 border-t border-line/60 pt-8 first:border-t-0 first:pt-0`.
   Artinya rail navigasi & chip bab hanya melakukan scroll ke anchor, bukan mengganti isi.
3. **Halaman muka dirender sebagai lembar A4** (`aspect-[210/297]`), 5 elemen A4 terdeteksi.
   Lokal belum punya halaman muka sama sekali.
4. **Aksi per sub-bab tampil inline** di baris judul sub-bab (selalu terlihat):
   `1.1 Latar Belakang  [Perkaya] [Ringkas] [Penjelasan] (+ tombol ikon)`.
   Lokal hanya punya `[Perkaya]`.
5. **Penutup tiap bab** berisi teks + dua aksi:
   "Datanya salah atau hasilnya kurang tepat? Bab ini bisa ditulis ulang dari awal. [Generate Ulang Bab Ini] [Tambah Sub-bab]"
   (rata tengah). Lokal sudah punya "Generate Ulang Bab Ini", belum ada "Tambah Sub-bab".
6. **Banner penyelesaian**: H3 `mt-2 font-heading text-lg text-brand-dark` —
   "Selamat! Penelitian Anda sudah selesai 🎓✨" (muncul saat 5/5).
7. **Setelan naskah berbentuk `<select>`**, bukan deretan tombol:
   - Penomoran: `1.1 / 1.1.1`, `A. / 1. / a.`, `1.1 / 1.1.1 / a.`, `Tanpa nomor` (4 mode; lokal baru 2).
   - Studi terdahulu: 3, 5, 8, 10 (bawaan), 15, 20, 25, 30, 35, 40, 45, 50 — memengaruhi isi Bab II.

## 2. Perbandingan rinci

| Aspek | Mantra Riset (referensi) | Studio lokal | Selisih |
|---|---|---|---|
| Mode render | Dokumen penuh berurutan, semua bab sekaligus | Hanya bab aktif | **Besar** |
| Halaman muka | Cover A4 + Kata Pengantar + Persetujuan + Pengesahan + Pernyataan Keaslian + Abstrak + Abstract | Tidak ada | **Besar** |
| Semantik heading | H1 judul, H2 bab, H3 sub-bab | H3 bab, H4 sub-bab | Sedang |
| Kertas | `mx-auto max-w-3xl rounded-md bg-card p-4 font-serif shadow-soft sm:p-8 lg:p-14` (maks 768 px) | `bg-white border rounded-md p-4 sm:p-8`, tanpa `max-w`, tanpa A4 | Sedang |
| Pemisah bab | `border-t border-line/60 pt-8 first:border-t-0` | Tidak ada | Kecil |
| Tipografi | H1 20/700 center; H2 18/700 center; H3 14/600 kiri (`text-brand-dark`); isi serif line-height lega | Bab H3 16/700 center; sub H4 14/700; Times New Roman 14 | Sedang |
| Aksi sub-bab | Perkaya / Ringkas / Penjelasan (+ ikon) | Perkaya | **Besar** |
| Penutup bab | Teks + Generate Ulang Bab Ini + Tambah Sub-bab | Teks + Generate Ulang Bab Ini | Kecil |
| Banner selesai | Ada (H3 18 px) | Tidak ada | Kecil |
| Mode penomoran | 4 (select) | 2 | Sedang |
| Studi terdahulu | Select 3–50 (12 opsi) | Tidak ada | Sedang (backend sudah punya param `studi`) |
| Rail studio | 230 px, `lg:sticky lg:h-dvh`, judul + "SKRIPSI" + "5 dari 5 Bab / 100% selesai" + nav + Lampiran + Pustaka (62) + Lab Revisi + Tambah Sitasi | 224 px (`w-56`), isi serupa, Pustaka (14) | Kecil |
| Top bar mobile | Sticky 70 px: progress + chip bab | Sudah ada sticky 70 px | — |
| Chip bab | BAB 1–6 ✓, Pustaka (62), Revisi, Unggah Artikel, Tambah Sub-bab, Prediksi Soal, Tinjau, PPT, Cek Sitasi, Unduh Word, RIS, Cek Plagiasi, Sesuaikan Skripsi, Setelan Naskah | BAB 1–6 ✓, Pustaka (14), Lampiran, Abstrak ID+EN, subset aksi | Sedang |
| Disclaimer | Permendiknas No. 17/2010, bisa dibuka | (perlu dicek paritas) | Kecil |
| Panjang dokumen | ±61.141 px | ±5.835 px (1 bab) | **Besar** |

## 3. Detail teknis referensi

- Shell: sidebar global 260 px (`fixed ... lg:static`) + rail studio 230 px
  (`hidden w-[230px] shrink-0 ... lg:sticky lg:top-0 lg:h-dvh lg:self-start`).
  Di layar kecil rail diganti top bar sticky 70 px berisi progress + chip bab (scroll horizontal,
  `flex gap-1.5 overflow-x-auto px-3 py-2`).
- Kertas: `mx-auto max-w-3xl ... font-serif ... lg:p-14`; body teks serif, hierarki judul sans.
- Tiap bab: `<section class="group relative scroll-mt-20 border-t border-line/60 pt-8 first:border-t-0 first:pt-0">`.
- Baris sub-bab: `flex items-start gap-2` + judul `flex-1` + tombol aksi kecil.
- Footer bab: rata tengah, teks pemandu + CTA "Generate Ulang Bab Ini" + "Tambah Sub-bab".
- Kontrol naskah: dua `<select>` setinggi 36 px (`h-9 rounded-md border border-line-kuat`),
  penomoran & jumlah studi terdahulu.

## 4. Rekomendasi berprioritas

### P0 — dampak terbesar
1. **Render dokumen penuh** dalam satu kertas: komposisi `Cover → Front Matter → BAB I–V → Daftar Pustaka → Lampiran`.
   Setiap bab jadi `<section id="babN">` dengan `scroll-mt`; rail/chip melakukan `scrollIntoView`.
   Perubahan terpusat di `frontend/src/app/dashboard/studio/[id]/page.tsx` (`renderDoc` → `renderNaskahPenuh`).
   Catatan performa: Bab II ±68 rb karakter; render semua bab sekaligus masih wajar, tetapi bungkus per-bab
   dengan `useMemo` agar tidak dihitung ulang saat mengetik di modal.
2. **Aksi sub-bab lengkap** (Perkaya / Ringkas / Penjelasan). Backend baru punya `perkaya`;
   perlu endpoint `ringkas` & `penjelasan` + aturan kredit (usulan: Ringkas 1 kredit, Penjelasan gratis/baca-saja),
   lalu UI baris sub-bab mengikuti pola referensi (`flex items-start gap-2`).

### P1 — paritas cepat
3. **Banner "Selamat! Penelitian Anda sudah selesai 🎓✨"** saat 5/5 (H3 18 px, `text-brand-dark`).
4. **4 mode penomoran** + **select "Studi terdahulu: N"** (3–50). Backend `generate-bab-stream` sudah menerima
   parameter `studi`, jadi tinggal UI + kirim ulang Bab II.
5. **Judul & kertas**: `max-w-3xl`, `lg:p-14`, `rounded-md shadow-soft`, pemisah `border-t` antar bab,
   H1/H2/H3 semantik (bukan H3/H4).
6. **Footer bab** + "Tambah Sub-bab"; "Tambah Sub-bab" bisa memakai alur outline yang sudah ada.

### P2 — halaman muka & toolbar lanjutan
7. **Halaman muka**: butuh data identitas (NIM, prodi, fakultas, universitas, pembimbing, tahun).
   Tambah form "Setelan Naskah"; Kata Pengantar/Abstrak/Abstract bisa digenerate sekali lalu diedit,
   sedangkan Lembar Persetujuan/Pengesahan/Pernyataan lebih aman dari template + data identitas.
8. **Toolbar paritas**: Buat PPT, Buat Pertanyaan Sidang, Cek Sitasi, Unduh Word, RIS, Cek Plagiasi,
   Sesuaikan Skripsi, Setelan Naskah (beberapa sudah ada di menu lain — tinggal disatukan di studio).
9. **Rasio tipografi** disamakan dengan referensi (H2 18 px, H3 14/600) sambil mempertahankan Times New Roman
   untuk isi naskah.

## 5. Catatan risiko
- Merender semua bab menambah beban DOM; perlu `useMemo` per bab dan hindari re-render saat stream berjalan.
- Front matter butuh data yang belum ada di `identitas` (saat ini hanya `{ nama: "JARSYAH" }`).
- `Ringkas`/`Penjelasan` menambah permukaan biaya kredit; perlu keputusan aturan kredit sebelum implementasi.

### P3 — menutup seluruh gap paritas (9 Nov 2026)
10. **ABSTRAK & ABSTRACT dua halaman**: `POST /:id/generate-abstrak` kini menghasilkan dua bagian
    (penanda `===ABSTRACT===`) → disimpan di `content.abstrak` (ID) + `content.abstract` (EN); frontend
    merender dua `<h2>` terpisah (`#abstrak`, `#abstract`) dan ekspor DOCX memakainya. Data lama yang
    masih satu blok dipisah otomatis (`pisahAbstrak`).
11. **Select lampiran + foto dokumentasi**: panel "Foto Dokumentasi Lampiran" (select *Kisi-Kisi
    Penelitian / Pernyataan Kuisioner / Dokumentasi Penelitian* + tombol *Tambah foto*) di dalam bagian
    LAMPIRAN. Foto diperkecil di browser (canvas → JPEG, EXIF/GPS terbuang), disimpan sebagai data URL
    (`content.lampiranFoto`, maks 30/jenis), tampil sebagai thumbnail, dan dicetak di DOCX dengan
    keterangan `Gambar L6.n`. Endpoint: `POST`/`DELETE /:id/lampiran/foto`.
12. **Saran data / Tambah data awal** per bab (panel amber "Saran data (tidak masuk naskah)"):
    `PATCH /:id/data-awal` menyimpan `content.dataAwal[bab]` yang dipakai sebagai konteks pada
    `babPrompt` (tidak ditulis mentah ke naskah).
13. **Setelan Naskah (semantik benar)**: panel inline "Setelan naskah" — *Jumlah rumusan masalah*
    (Otomatis/1–5 butir) + *Jumlah referensi* (Sedikit/Sedang/Banyak); `PATCH /:id/setelan-naskah`
    menyimpan ke `identitas` dan `babPrompt` otomatis memakainya. Form data identitas (NIM/prodi/
    fakultas/kampus/pembimbing) di-*rename* menjadi **Data Identitas** agar tidak tumpang tindih.
14. **Label minor**: "RIS" → "RIS (Mendeley)"; ditambah "Unduh RIS (Mendeley/Zotero)" di bagian
    DAFTAR PUSTAKA.
15. **Tipografi**: bayangan kertas disamakan dengan referensi (layered `0 1px 2px` + `0 2px 8px`);
    H2 18 px bold center + Times New Roman sudah setara.

Sisa beda yang bersifat *jalur UX* (bukan fungsi): di referensi PPT/Simulasi Sidang/Cek Plagiasi
dibuka sebagai halaman menu, di studio lokal sebagian berupa tombol/modal inline — fungsinya setara.
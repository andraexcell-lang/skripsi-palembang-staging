import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { requireAuthOrKey } from '../middleware/apiKey';
import { supabaseAdmin, supabaseAnon } from '../config/supabase';
import { consumeCredits, getBalance, addCredits, FEATURE_COSTS } from '../services/credits.service';
import { generateContent, generateContentStream } from '../services/ai.service';
import { arahanPrompt, arahanSubUntukBab, KATEGORI_PROMPT } from '../services/prompt.service';
import { siapkanPoolReferensi, blokReferensiPrompt, entriPustakaPool, ringkasPool, PoolReferensi } from '../services/referensiJurnal';
import { dimensiDariBab2, sinkronDimensiKonten, sinkronKisiKisiBab3, pernyataanKuesioner } from '../services/sinkronDimensi';
import { sinkronTabelPenelitian } from '../services/tabelPenelitian';
import { terapkanRevisiNaskah, initialsApa, keluargaDariPenulis } from '../services/revisiNaskah';
import { petaVariabelProyek, titleCaseNama, awalanKode, type PetaVariabel } from '../services/variabelProyek';
import { segmentItalic } from '../services/istilahInggris';
import { analisisSPSS, parseTabelPenuh } from '../services/olahdata.service';
import { analisisSmartPLS } from '../services/smartpls.service';
import { analisisEViews } from '../services/eviews.service';
import { analisisSPSSLanjutan } from '../services/spsslanjutan.service';
import { antreJob, ambilJob, ambilJobAsync, batalkanJob, daftarJobAsync, statistikJob, KonteksJob } from '../services/jobqueue.service';
import { tandaiBatalRedis } from '../services/jobstore.service';
import { buatDocxOlah, buatXlsxOlah, slugUnduhan } from '../utils/olahunduh';
import { LOGO_TRIDINANTI_BASE64 } from '../assets/logo-tridinanti';

const router = Router();
const db = () => supabaseAdmin || supabaseAnon;
// Font TTF bagan (backend/fonts) — container Linux Railway tidak punya font sistem,
// teks bagan tidak tergambar (PNG 144px tanpa label). Daftarkan sekali per proses.
let fontBaganOke = false;

const BAB_LIST = ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'lampiran'];
// Biaya generate per bab: tesis 8 kredit/bab (paritas referensi), lainnya 10
// Biaya per bab: tesis 8 kredit (paritas referensi), lainnya 10. Lampiran GRATIS
// (referensi men-auto-generate Lampiran setelah Bab III tanpa memotong kredit).
export const biayaBab = (p: any, bab?: string) =>
  bab === 'lampiran' ? 0 : (p?.jenis === 'tesis' || p?.jenis === 'tesis_tridinanti') ? 8 : FEATURE_COSTS.bab;

/* ===== Struktur bab baku per metode (paritas mantrariset) =====
   Data varian diekstrak dari chunk 5702-d00db968a5b82f86.js (kamus `d` +
   overlay `f`/`y`/`_`) — lihat hasil-analisis-mantrariset/varian-struktur-mantrariset.json */
type SubDef = { key: string; label: string };
type BabDef = { judul: string; subs: SubDef[] };
type Varian = Record<string, BabDef>;
type OverlayDef = { bab: string; key: string; label: string; before?: string[]; after?: string[]; skipKualitatif?: boolean; onlyKualitatif?: boolean };
const S = (key: string, label: string): SubDef => ({ key, label });

const V_KUANTITATIF: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('batasan_masalah', 'Batasan Masalah'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Tinjauan Pustaka', subs: [S('landasan_teori', 'Landasan Teori'), S('kerangka_teori', 'Kerangka Teori'), S('hubungan_variabel', 'Hubungan Antar Variabel'), S('penelitian_terdahulu_naratif', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir'), S('hipotesis', 'Hipotesis')] },
  bab3: { judul: 'Bab III Metodologi', subs: [S('jenis_desain_penelitian', 'Jenis & Desain Penelitian'), S('populasi_sampel', 'Populasi & Sampel'), S('definisi_operasional', 'Definisi Operasional'), S('teknik_pengumpulan', 'Teknik Pengumpulan Data'), S('analisis_spss', 'Teknik Analisis Data'), S('jadwal_penelitian', 'Jadwal Penelitian')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('gambaran_umum', 'Gambaran Umum Objek Penelitian'), S('interpretasi_hasil', 'Hasil Penelitian'), S('pembahasan', 'Pembahasan'), S('implikasi_penelitian', 'Implikasi')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Simpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Penelitian'), S('kuisioner', 'Pernyataan Kuisioner')] },
};

const V_KUALITATIF: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang_umum_khusus', 'Latar Belakang'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('batasan_masalah', 'Batasan Masalah'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Kajian Pustaka', subs: [S('landasan_teori', 'Landasan Teori'), S('kerangka_teori', 'Kerangka Teori'), S('penelitian_terdahulu', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir')] },
  bab3: { judul: 'Bab III Metodologi', subs: [S('jenis_desain_penelitian', 'Jenis & Pendekatan'), S('subjek_informan', 'Subjek & Informan'), S('teknik_pengumpulan', 'Teknik Pengumpulan Data'), S('teknik_analisis', 'Teknik Analisis Data'), S('keabsahan_data', 'Uji Keabsahan Data'), S('jadwal_penelitian', 'Jadwal Penelitian')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('gambaran_umum', 'Gambaran Umum Lokasi Penelitian'), S('deskripsi_informan', 'Deskripsi Informan Penelitian'), S('penyajian_data', 'Penyajian Data Hasil Penelitian'), S('triangulasi_data', 'Triangulasi dan Keabsahan Temuan'), S('temuan_penelitian', 'Temuan Penelitian'), S('pembahasan', 'Pembahasan'), S('implikasi_penelitian', 'Implikasi')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Simpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Penelitian'), S('pedoman_wawancara', 'Pedoman Wawancara')] },
};

const V_PTK: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Kajian Pustaka', subs: [S('landasan_teori', 'Landasan Teori'), S('penelitian_terdahulu', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir'), S('hipotesis_tindakan', 'Hipotesis Tindakan')] },
  bab3: { judul: 'Bab III Metode Penelitian', subs: [S('jenis_desain_penelitian', 'Jenis & Desain Penelitian'), S('setting_subjek_penelitian', 'Setting & Subjek Penelitian'), S('prosedur_siklus', 'Prosedur Penelitian (Siklus)'), S('teknik_pengumpulan', 'Teknik Pengumpulan Data'), S('instrumen_penelitian', 'Instrumen Penelitian'), S('teknik_analisis', 'Teknik Analisis Data'), S('indikator_keberhasilan', 'Indikator Keberhasilan')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('deskripsi_prasiklus', 'Deskripsi Kondisi Awal (Pra-Siklus)'), S('deskripsi_siklus_1', 'Deskripsi Hasil Siklus I'), S('deskripsi_siklus_2', 'Deskripsi Hasil Siklus II'), S('perbandingan_siklus', 'Perbandingan Antar-Siklus'), S('pembahasan', 'Pembahasan')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Simpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Instrumen'), S('lembar_observasi', 'Lembar Observasi Aktivitas')] },
};

const V_PUSTAKA: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('batasan_masalah', 'Batasan Masalah / Penegasan Istilah'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Kajian Pustaka', subs: [S('landasan_teori', 'Landasan Teori'), S('penelitian_terdahulu', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir')] },
  bab3: { judul: 'Bab III Metode Penelitian', subs: [S('jenis_desain_penelitian', 'Jenis & Pendekatan Penelitian'), S('sumber_data_pustaka', 'Sumber Data (Primer & Sekunder)'), S('teknik_pengumpulan', 'Teknik Pengumpulan Data'), S('teknik_analisis', 'Teknik Analisis Data'), S('keabsahan_data', 'Uji Keabsahan Data')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('penyajian_data', 'Penyajian Data'), S('analisis_data_pustaka', 'Analisis Data'), S('pembahasan', 'Pembahasan')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Simpulan'), S('saran', 'Saran')] },
};

const V_RND: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('spesifikasi_produk_bab1', 'Spesifikasi Produk')] },
  bab2: { judul: 'Bab II Landasan Teori', subs: [S('landasan_teori', 'Landasan Teori'), S('penelitian_terdahulu_naratif', 'Penelitian Terdahulu')] },
  bab3: { judul: 'Bab III Metodologi', subs: [S('jenis_desain_penelitian', 'Jenis Penelitian R&D'), S('model_pengembangan', 'Model Pengembangan'), S('validasi_produk', 'Validasi Produk')] },
  bab4: { judul: 'Bab IV Hasil', subs: [S('pembahasan', 'Pembahasan')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Kesimpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Instrumen'), S('lembar_validasi', 'Lembar Validasi Ahli')] },
};

const V_MIXED: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('batasan_masalah', 'Batasan Masalah'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Tinjauan Pustaka', subs: [S('landasan_teori', 'Landasan Teori'), S('kerangka_teori', 'Kerangka Teori'), S('hubungan_variabel', 'Hubungan Antar Variabel'), S('penelitian_terdahulu_naratif', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir'), S('hipotesis', 'Hipotesis')] },
  bab3: { judul: 'Bab III Metodologi', subs: [S('jenis_desain_penelitian', 'Jenis & Desain Penelitian'), S('populasi_sampel', 'Populasi & Sampel'), S('definisi_operasional', 'Definisi Operasional'), S('teknik_pengumpulan', 'Teknik Pengumpulan Data'), S('analisis_spss', 'Teknik Analisis Data'), S('jadwal_penelitian', 'Jadwal Penelitian')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('gambaran_umum', 'Gambaran Umum Objek Penelitian'), S('interpretasi_hasil', 'Hasil Penelitian'), S('pembahasan', 'Pembahasan'), S('implikasi_penelitian', 'Implikasi')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Simpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Penelitian'), S('kuisioner', 'Pernyataan Kuisioner'), S('pedoman_wawancara', 'Pedoman Wawancara')] },
};

const V_HUKUM_NORMATIF: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang Masalah'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('batasan_masalah', 'Batasan Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('keaslian_penelitian', 'Keaslian Penelitian'), S('kerangka_konseptual', 'Kerangka Konseptual'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Tinjauan Pustaka dan Kerangka Teori', subs: [S('tinjauan_konsep_utama', 'Tinjauan Umum Konsep Utama'), S('tinjauan_konsep_kedua', 'Tinjauan Umum Konsep Kedua'), S('tinjauan_konsep_pendukung', 'Tinjauan Umum Konsep Pendukung'), S('landasan_teori', 'Landasan Teori'), S('asas_hukum', 'Asas-Asas Hukum yang Relevan'), S('kerangka_berpikir', 'Kerangka Berpikir')] },
  bab3: { judul: 'Bab III Metode Penelitian', subs: [S('jenis_penelitian_hukum', 'Jenis dan Sifat Penelitian'), S('pendekatan_penelitian_hukum', 'Pendekatan Penelitian'), S('bahan_hukum', 'Jenis dan Sumber Bahan Hukum'), S('teknik_pengumpulan_bahan_hukum', 'Teknik Pengumpulan Bahan Hukum'), S('teknik_analisis_bahan_hukum', 'Teknik Analisis Bahan Hukum'), S('teknik_penarikan_kesimpulan', 'Teknik Penarikan Kesimpulan')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('pengaturan_hukum', 'Pengaturan Hukum terhadap Masalah Penelitian'), S('analisis_hukum_pertama', 'Analisis Permasalahan Hukum Pertama'), S('analisis_hukum_kedua', 'Analisis Permasalahan Hukum Kedua'), S('kelemahan_pengaturan', 'Kelemahan Pengaturan Hukum'), S('konsep_pembaruan_hukum', 'Konsep Pembaruan Hukum')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Kesimpulan'), S('saran', 'Saran')] },
};

const V_HUKUM_EMPIRIS: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang Masalah'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('batasan_masalah', 'Batasan Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('keaslian_penelitian', 'Keaslian Penelitian'), S('definisi_konseptual_operasional', 'Definisi Konseptual dan Operasional'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Tinjauan Pustaka dan Kerangka Teori', subs: [S('tinjauan_peraturan', 'Tinjauan Umum Peraturan yang Diteliti'), S('tinjauan_objek_penelitian', 'Tinjauan Umum Objek Penelitian'), S('landasan_teori', 'Teori Utama'), S('teori_pendukung', 'Teori Pendukung'), S('penelitian_terdahulu', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir')] },
  bab3: { judul: 'Bab III Metode Penelitian', subs: [S('jenis_penelitian_hukum', 'Jenis dan Sifat Penelitian'), S('pendekatan_penelitian_hukum', 'Pendekatan Penelitian'), S('lokasi_waktu_penelitian', 'Lokasi dan Waktu Penelitian'), S('populasi_sampel_informan', 'Populasi, Sampel, dan Informan'), S('jenis_sumber_data', 'Jenis dan Sumber Data'), S('teknik_pengumpulan', 'Teknik Pengumpulan Data'), S('instrumen_penelitian', 'Instrumen Penelitian'), S('keabsahan_data', 'Teknik Keabsahan Data'), S('teknik_analisis', 'Teknik Pengolahan dan Analisis Data'), S('etika_penelitian', 'Etika Penelitian'), S('jadwal_penelitian', 'Jadwal Penelitian')] },
  bab4: { judul: 'Bab IV Hasil Penelitian dan Pembahasan', subs: [S('gambaran_umum', 'Gambaran Umum Lokasi Penelitian'), S('deskripsi_informan', 'Gambaran Subjek Penelitian'), S('pelaksanaan_hukum', 'Pelaksanaan Hukum di Lokasi Penelitian'), S('analisis_hukum_pertama', 'Analisis Rumusan Masalah Pertama'), S('faktor_penghambat', 'Faktor Pendukung dan Penghambat'), S('upaya_penyelesaian', 'Upaya Penyelesaian dan Strategi Perbaikan'), S('efektivitas_hukum', 'Pembahasan Efektivitas Hukum'), S('temuan_penelitian', 'Temuan Penelitian')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Kesimpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Penelitian'), S('pedoman_wawancara', 'Pedoman Wawancara')] },
};

const V_EKSAKTA: Varian = {
  bab1: { judul: 'Bab I Pendahuluan', subs: [S('latar_belakang', 'Latar Belakang'), S('identifikasi_masalah', 'Identifikasi Masalah'), S('rumusan_masalah', 'Rumusan Masalah'), S('tujuan_penelitian', 'Tujuan Penelitian'), S('manfaat_penelitian', 'Manfaat Penelitian'), S('batasan_masalah', 'Batasan Masalah'), S('sistematika_penulisan', 'Sistematika Penulisan')] },
  bab2: { judul: 'Bab II Tinjauan Pustaka', subs: [S('landasan_teori', 'Landasan Teori'), S('kerangka_teori', 'Teori & Konsep Pendukung'), S('penelitian_terdahulu_naratif', 'Penelitian Terdahulu'), S('kerangka_berpikir', 'Kerangka Berpikir')] },
  bab3: { judul: 'Bab III Metodologi Penelitian', subs: [S('jenis_desain_penelitian', 'Jenis & Tahapan Penelitian'), S('alat_bahan', 'Alat & Bahan / Spesifikasi Sistem'), S('sumber_data_eksakta', 'Sumber Data / Dataset'), S('perancangan_sistem', 'Perancangan Sistem / Prosedur Eksperimen'), S('teknik_analisis_eksakta', 'Metrik & Teknik Pengujian'), S('jadwal_penelitian', 'Jadwal Penelitian')] },
  bab4: { judul: 'Bab IV Hasil dan Pembahasan', subs: [S('gambaran_umum', 'Deskripsi Data & Objek Uji'), S('implementasi_sistem', 'Implementasi / Pelaksanaan Eksperimen'), S('interpretasi_hasil', 'Hasil Pengujian'), S('pembahasan', 'Pembahasan'), S('implikasi_penelitian', 'Implikasi & Keterbatasan')] },
  bab5: { judul: 'Bab V Penutup', subs: [S('simpulan', 'Simpulan'), S('saran', 'Saran')] },
  lampiran: { judul: 'Lampiran', subs: [S('kisi_kisi', 'Kisi-Kisi Instrumen'), S('lembar_pengamatan', 'Lembar Pengamatan & Prosedur Uji')] },
};

const V_TESIS_TRIDINANTI: Varian = {
  bab1: {
    judul: 'Bab I Pendahuluan',
    subs: [
      S('latar_belakang', 'Latar Belakang'),
      S('identifikasi_masalah', 'Identifikasi Masalah'),
      S('pembatasan_masalah', 'Pembatasan Masalah'),
      S('rumusan_masalah', 'Perumusan Masalah'),
      S('tujuan_penelitian', 'Tujuan Penelitian'),
      S('manfaat_penelitian', 'Kegunaan Penelitian'),
    ],
  },
  bab2: {
    judul: 'Bab II Kajian Teoritis dan Hipotesis Penelitian',
    subs: [
      S('landasan_teori', 'Kajian Teoritis'),
      S('penelitian_terdahulu_naratif', 'Hasil Penelitian Yang Relevan'),
      S('kerangka_berpikir', 'Kerangka Berpikir'),
      S('hipotesis', 'Hipotesis Penelitian'),
    ],
  },
  bab3: {
    judul: 'Bab III Metode Penelitian',
    subs: [
      S('lokasi_waktu_penelitian', 'Tempat dan Waktu Penelitian'),
      S('populasi_sampel', 'Populasi dan Sampel'),
      S('definisi_operasional', 'Variabel dan Definisi Operasional'),
      S('instrumen_penelitian', 'Instrumen Penelitian'),
      S('analisis_smartpls', 'Teknik Analisis Data'),
      S('pengujian_hipotesis', 'Pengujian Hipotesis'),
    ],
  },
  bab4: {
    judul: 'Bab IV Hasil Analisis dan Pembahasan',
    subs: [
      S('hasil_analisis', 'Hasil Analisis'),
      S('pembahasan_7_jalur', 'Pembahasan Hasil'),
    ],
  },
  bab5: {
    judul: 'Bab V Kesimpulan, Implikasi dan Saran',
    subs: [
      S('simpulan', 'Kesimpulan'),
      S('implikasi_penelitian', 'Implikasi Kebijakan'),
      S('saran', 'Saran'),
    ],
  },
  lampiran: {
    judul: 'Lampiran',
    subs: [
      S('kuisioner', 'Kuesioner'),
      S('hasil_deskriptif', 'Hasil Deskriptif Variabel'),
      S('output_smartpls', 'Output SmartPLS'),
      S('tabulasi_data', 'Tabulasi Data Responden'),
      S('turnitin', 'Laporan Hasil Turnitin'),
    ],
  },
};

const VARIAN: Record<string, Varian> = {
  kuantitatif: V_KUANTITATIF, kualitatif: V_KUALITATIF, ptk: V_PTK, pustaka: V_PUSTAKA,
  rnd: V_RND, mixed: V_MIXED, hukum_normatif: V_HUKUM_NORMATIF, hukum_empiris: V_HUKUM_EMPIRIS, eksakta: V_EKSAKTA,
  tesis_tridinanti: V_TESIS_TRIDINANTI,
};

// Overlay tesis (Kebaruan, Etika, Temuan, Implikasi Teoretis, Agenda) — paritas fungsi P referensi
const OVERLAY_TESIS: OverlayDef[] = [
  { bab: 'bab1', key: 'kebaruan_penelitian', label: 'Kebaruan Penelitian', before: ['sistematika_penulisan'] },
  { bab: 'bab3', key: 'etika_penelitian', label: 'Etika Penelitian', before: ['jadwal_penelitian'] },
  { bab: 'bab4', key: 'temuan_penelitian', label: 'Temuan Penelitian', before: ['pembahasan'] },
  { bab: 'bab4', key: 'implikasi_teoretis', label: 'Implikasi Teoretis', before: ['keterbatasan_penelitian'], after: ['pembahasan'] },
  { bab: 'bab5', key: 'agenda_penelitian', label: 'Agenda Penelitian Lanjutan', after: ['saran'] },
];

// Overlay disertasi (di atas overlay tesis)
const OVERLAY_DISERTASI: OverlayDef[] = [
  { bab: 'bab1', key: 'state_of_the_art', label: 'State of the Art', before: ['kebaruan_penelitian'] },
  { bab: 'bab1', key: 'research_gap', label: 'Research Gap', before: ['kebaruan_penelitian'], after: ['state_of_the_art'] },
  { bab: 'bab2', key: 'kerangka_teori_besar', label: 'Kerangka Teori Besar', after: ['landasan_teori'] },
  { bab: 'bab2', key: 'critical_review', label: 'Critical Review', after: ['penelitian_terdahulu_naratif', 'penelitian_terdahulu'] },
  { bab: 'bab2', key: 'proposisi_penelitian', label: 'Proposisi Penelitian', after: ['kerangka_berpikir'] },
  { bab: 'bab3', key: 'landasan_filosofis', label: 'Landasan Filosofis (Ontologi, Epistemologi, Aksiologi)', after: ['jenis_desain_penelitian'] },
  { bab: 'bab5', key: 'kontribusi_keilmuan', label: 'Kontribusi terhadap Ilmu', after: ['agenda_penelitian', 'saran'] },
];

/* Panduan isi per sub (paritas Mantra Riset) — dipakai generator bab penuh
   (struktur1 via nota1) maupun generate-subbab (stream & biasa). Kunci = key sub. */
const PANDUAN_SUB: Record<string, string> = {
  latar_belakang: 'alur UMUM → KHUSUS. WAJIB memakai MESIN REFERENSI JURNAL di atas: TEPAT 8 kutipan BUKU + 4 kutipan JURNAL, disajikan SATU PER SATU; buku berasal dari daftar referensi jurnal (boleh lebih lama dari 2022, maksimal 2018), jurnal 2022–2026. Urutan paragraf: (1) fenomena umum/kekinian dengan sitasi; (2) 1 paragraf variabel dependen (Y) yang fenomena/dimensinya diturunkan dari sumber DIMENSI & INDIKATOR Y; (3) 1 paragraf variabel mediasi (Z) dari dimensi Z; (4) 1 paragraf X1 dari dimensi X1; (5) 1 paragraf X2 dari dimensi X2; (6) profil objek penelitian; (7) TABEL FENOMENA (markdown) tentang variabel dependen berisi angka nyata bersumber. WAJIB diawali Judul Tabel di atas ("Tabel 1.1 [Nama Judul]") dan WAJIB mencantumkan Sumber data tepat di baris bawah tabel ("Sumber: [Nama Instansi/Lembaga/Peneliti, Tahun]") (contoh: "Sumber: BPS / Bagian Kepegawaian, 2024") + 1 paragraf pembahasnya; DILARANG menghilangkan baris Sumber; (8) 2 paragraf fenomena variabel mediasi (bila ada); (9) 2 paragraf fenomena variabel X1; (10) 2 paragraf fenomena variabel X2; (11) urgensi penelitian; (12) research gap — disusun dari SELURUH jurnal pada daftar mesin referensi (bukan hanya 1–2 jurnal), tunjukkan perbedaan/pertentangan hasil; (13) kalimat penutup; tiap paragraf punya bodynote bila memakai angka/temuan. Setiap kutipan disajikan SATU PER SATU (dilarang menumpuk sitasi dalam satu kurung). DILARANG KERAS menyitasi buku teks metodologi penelitian (seperti Sugiyono, Arikunto, Creswell, Sekaran, Ghozali, Moleong, Nazir, dsb.) di dalam Latar Belakang — sitasi di Latar Belakang HANYA buku teori/variabel dari daftar referensi jurnal dan artikel jurnal 2022–2026 pada daftar mesin referensi, atau data/regulasi resmi. DILARANG memakai jurnal di luar daftar mesin referensi.',
  latar_belakang_umum_khusus: 'alur umum lalu khusus seperti latar_belakang; 15–25 paragraf dengan bodynote bila memakai angka/temuan. DILARANG KERAS menyitasi buku metodologi penelitian (Sugiyono dkk.) di Latar Belakang — sitasi hanya artikel jurnal empiris dan data resmi',
  identifikasi_masalah: 'Langsung ke inti tanpa narasi panjang/pengantar bertele-tele dan DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI. WAJIB langsung diawali 1 kalimat pengantar singkat: "Berdasarkan latar belakang di atas, masalah dalam penelitian ini dapat diidentifikasi sebagai berikut:" lalu langsung daftar butir masalah bernomor 1., 2., dst. yang ringkas, tegas, dan spesifik terkait variabel dan fenomena objek',
  rumusan_masalah: 'Langsung ke inti tanpa narasi bertele-tele dan DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI. WAJIB langsung diawali 1 kalimat pembuka singkat: "Berdasarkan latar belakang dan identifikasi masalah, rumusan masalah dalam penelitian ini adalah sebagai berikut:" lalu daftar pertanyaan penelitian bernomor 1., 2., dst. yang padat, jelas, dan terarah',
  tujuan_penelitian: 'Langsung ke inti tanpa narasi bertele-tele dan DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI. WAJIB langsung diawali 1 kalimat pembuka singkat: "Sesuai dengan rumusan masalah di atas, tujuan yang ingin dicapai dalam penelitian ini adalah sebagai berikut:" lalu daftar butir tujuan penelitian bernomor 1., 2., dst. yang selaras satu per satu dengan rumusan masalah',
  manfaat_penelitian: 'Dua bagian bernomor: "1. Manfaat Teoretis" (pengembangan literatur, rujukan penelitian lanjutan) dan "2. Manfaat Praktis" (bagi objek penelitian/manajemen, bagi pihak relevan lain) — tiap bagian diuraikan 2–4 kalimat padat. DILARANG menggunakan kutipan/sitasi',
  batasan_masalah: 'Daftar bernomor batasan: variabel (X1, X2, Y), objek penelitian, periode data, karakteristik responden. Padat dan TANPA kutipan/sitasi',
  sistematika_penulisan: 'Daftar per bab (Bab I s.d. Bab V + Lampiran) — tiap butir satu kalimat ringkas. TANPA kutipan/sitasi',
  kebaruan_penelitian: 'jelaskan gap/kebaruan dibanding penelitian terdahulu — teks + boleh tabel ringkas',
  pembatasan_masalah: 'Daftar batasan bernomor 1., 2., 3.: (1) Ruang lingkup variabel dibatasi pada variabel bebas (X1, X2), variabel mediasi/intervening (M), dan variabel terikat (Y); (2) Ruang lingkup subjek dan objek dibatasi pada pegawai/karyawan instansi yang diteliti; (3) Ruang lingkup periode penelitian. Dibuat padat dan DILARANG MENGGUNAKAN SITASI/KUTIPAN',
  analisis_smartpls: 'Jelaskan metode PLS-SEM berbantuan SmartPLS: (1) Evaluasi Measurement Model (Outer Model): Convergent Validity (Outer Loading >= 0.70 & AVE >= 0.50), Discriminant Validity (Cross Loading, Fornell-Larcker, HTMT < 0.90), Construct Reliability (Composite Reliability >= 0.70 & Cronbach Alpha >= 0.70); (2) Evaluasi Structural Model (Inner Model): R-Square, F-Square, Q-Square, dan Uji Hipotesis via Bootstrapping 5.000 subsamples (t > 1.96, p < 0.05) untuk pengaruh langsung (H1-H5) serta Specific Indirect Effects untuk mediasi (H6 & H7)',
  karakteristik_responden: 'Sajikan profil demografi responden dengan TABEL markdown (Distribusi Frekuensi dan Persentase) berdasarkan: Jenis Kelamin, Usia, Tingkat Pendidikan Terakhir, dan Masa Kerja. Setiap tabel wajib ada Judul Tabel di atas ("Tabel 4.x [Nama]") dan baris Sumber di bawah ("Sumber: Data Primer Diolah, [Tahun]") diikuti 1 paragraf narasi deskriptif',
  deskripsi_variabel: 'Sajikan tabel deskriptif capaian skor rata-rata (mean), kategori capaian (Sangat Baik / Baik / Cukup / Kurang), dan interpretasi untuk setiap variabel penelitian (X1, X2, M, Y) berdasarkan tanggapan responden skala Likert 1-5',
  evaluasi_smartpls: 'Sajikan hasil estimasi SmartPLS format tabel akademik terbuka (open-border, tanpa garis vertikal, Judul Tabel di atas dan Sumber di bawah): (1) Tabel Loading Factor Outer Model Running 1 & 2; (2) Tabel Nilai AVE (> 0.50); (3) Tabel Reliabilitas Konstruk (Cronbach Alpha & Composite Reliability >= 0.70); (4) Tabel Discriminant Validity HTMT (< 0.90); (5) Tabel R-Square; (6) Tabel Path Coefficients Pengaruh Langsung H1-H5 (Original Sample, T-Statistics, P-Values, Status); (7) Tabel Specific Indirect Effects Pengaruh Mediasi H6-H7',
  pembahasan_7_jalur: 'Pembahasan komprehensif untuk SELURUH 7 HIPOTESIS (H1 sampai H7). WAJIB MENGGUNAKAN FORMULA 4 PILAR PADA SETIAP HIPOTESIS: (Pilar 1) Fakta Hasil Statistik: sebutkan nilai path coefficient beta, t-stat > 1.96, p-value < 0.05, status diterima; (Pilar 2) Konfirmasi Grand Theory: jelaskan keselarasan temuan dengan teori utama; (Pilar 3) Dukungan Riset Terdahulu: kutip minimal 2-3 jurnal empiris terdahulu yang relevan dan sejalan; (Pilar 4) Analisis Fenomena Faktual Lapangan: jelaskan kondisi nyata operasional di objek penelitian yang menjelaskan mengapa pengaruh tersebut terjadi',
  implikasi_penelitian: 'Dua bagian bernomor: "1. Implikasi Teoritis" (sumbangan bagi pengembangan ilmu manajemen sumber daya manusia/organisasi) dan "2. Implikasi Manajerial" (rekomendasi kebijakan strategis bagi instansi objek penelitian)',
  tabulasi_data: 'Sajikan ringkasan format tabulasi data mentah responden (Skala Likert 1-5) untuk setiap butir indikator X1, X2, M, dan Y, serta rekapitulasi output report SmartPLS',
  kuisioner: 'Susun LEMBAR KUESIONER berupa TABEL persis 7 kolom "NO | PERNYATAAN | SS | S | KS | TS | STS" (SS = Sangat Setuju, S = Setuju, KS = Kurang Setuju, TS = Tidak Setuju, STS = Sangat Tidak Setuju). Pernyataan bernomor urut per variabel (X1, X2, M, Y) diturunkan dari indikator/kisi-kisi Bab III; kolom SS–STS dikosongkan sebagai ruang isian responden; beri paragraf petunjuk pengisian singkat sebelum tabel',
  kisi_kisi: 'Sajikan TABEL KISI-KISI INSTRUMEN PENELITIAN dengan TEPAT 4 kolom "No | Dimensi | Indikator | No. Butir Pernyataan" untuk SETIAP variabel; jumlah butir dan kode butir WAJIB persis sama dengan kisi-kisi pada sub Definisi Operasional Bab III (instrumen nyata, bukan contoh singkat)',
  hasil_deskriptif: 'Sajikan TABEL statistik deskriptif per variabel dan per indikator: mean, standar deviasi, nilai minimum, nilai maksimum, serta kategori capaian. Diawali 1 paragraf pengantar dan diakhiri paragraf interpretasi ringkas',
  output_smartpls: 'Sajikan ringkasan laporan output SmartPLS dalam bentuk tabel markdown rapi: (a) Model Path (ringkas), (b) Outer Loadings, (c) Construct Reliability & Validity (Alpha, CR, AVE), (d) Fornell-Larcker Matrix, (e) HTMT, (f) Path Coefficients, (g) Bootstrapping Results. Cantumkan catatan kecil bahwa angka bersifat contoh format dan WAJIB diganti dengan angka riil milik penulis setelah mengunggah data asli',
  turnitin: 'Susun LAPORAN HASIL TURNITIN: tabel ringkas berisi Judul Dokumen, Nama Penulis, Institusi, Tanggal Submit, Similarity Index (%), dan Grand Total; diawali 1 paragraf penjelasan tentang pentingnya orisinalitas dan batas similarity yang umumnya ditetapkan program pascasarjana (<= 20-25%). Cantumkan catatan bahwa persentase contoh harus diganti dengan hasil Turnitin riil milik penulis',
};

// Sub-bab yang wajib bebas sitasi / tanpa kutipan dan bernarasi padat langsung ke inti
const SUB_BEBAS_SITASI = new Set([
  'identifikasi_masalah',
  'pembatasan_masalah',
  'rumusan_masalah',
  'tujuan_penelitian',
  'manfaat_penelitian',
  'batasan_masalah',
  'sistematika_penulisan',
]);

function isSubBebasSitasi(sub: string, key?: string): boolean {
  if (key && SUB_BEBAS_SITASI.has(key)) return true;
  const l = String(sub).toLowerCase().replace(/^\d+(\.\d+)*\s*/, '').trim();
  return (
    l.includes('identifikasi masalah') ||
    l.includes('pembatasan masalah') ||
    l.includes('rumusan masalah') ||
    l.includes('perumusan masalah') ||
    l.includes('tujuan penelitian') ||
    l.includes('manfaat penelitian') ||
    l.includes('kegunaan penelitian') ||
    l.includes('batasan masalah') ||
    l.includes('sistematika penulisan')
  );
}

// Panduan isi per-sub untuk endpoint generate sub-bab: label "1.1 Latar Belakang"
// (nomor dibuang) dicocokkan dengan key sub varian proyek → sertakan PANDUAN_SUB
// dan target kata. Sub yang labelnya dimodifikasi pengguna → tanpa panduan (netral).
function subPanduan(p: any, bab: string, sub: string): { panduan: string; kata: string; bebasSitasi: boolean; key?: string } {
  const label = String(sub).replace(/^\d+\.\d+\s*/, '').trim().toLowerCase();
  const v = varianFor(p);
  const d = v[bab] && v[bab].subs.find((s) => s.label.trim().toLowerCase() === label || s.key.toLowerCase() === label.replace(/\s+/g, '_'));
  const key = d ? d.key : '';
  const bebas = isSubBebasSitasi(sub, key);

  let kata = '300-600';
  if (key === 'latar_belakang' || key === 'latar_belakang_umum_khusus') {
    kata = '600-1000';
  } else if (key === 'identifikasi_masalah' || label.includes('identifikasi masalah')) {
    kata = '80-150';
  } else if (key === 'pembatasan_masalah' || label.includes('pembatasan masalah')) {
    kata = '80-150';
  } else if (key === 'rumusan_masalah' || label.includes('rumusan masalah') || label.includes('perumusan masalah')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '120-220' : '50-100';
  } else if (key === 'tujuan_penelitian' || label.includes('tujuan penelitian')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '120-220' : '50-100';
  } else if (key === 'hipotesis' || label.includes('hipotesis')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '400-700' : '150-300';
  } else if (key === 'landasan_teori' || label.includes('kajian pustaka') || label.includes('kajian teoritis')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '3000-5000' : '600-1200';
  } else if (key === 'penelitian_terdahulu_naratif' || label.includes('hasil penelitian yang relevan')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '400-800' : '300-600';
  } else if (key === 'kerangka_berpikir' || label.includes('kerangka berpikir')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '500-1000' : '300-600';
  } else if (key === 'manfaat_penelitian' || label.includes('manfaat penelitian') || label.includes('kegunaan penelitian')) {
    kata = '120-200';
  } else if (key === 'batasan_masalah' || label.includes('batasan masalah')) {
    kata = '80-150';
  } else if (key === 'sistematika_penulisan' || label.includes('sistematika penulisan')) {
    kata = '120-200';
  } else if (key === 'hasil_analisis' || label.includes('hasil analisis')) {
    kata = '1600-2600';
  } else if (key === 'pembahasan_7_jalur' || label.includes('pembahasan')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '2000-3200' : '500-1000';
  } else if (key === 'evaluasi_smartpls') {
    kata = '600-1200';
  } else if (key === 'pengujian_hipotesis' || label.includes('pengujian hipotesis')) {
    kata = '400-800';
  } else if (key === 'simpulan' || label.includes('simpulan') || label.includes('kesimpulan')) {
    kata = p?.jenis === 'tesis_tridinanti' ? '200-350' : '100-250';
  }

  let panduan = '';
  if (p?.jenis === 'tesis_tridinanti') {
    if (key === 'rumusan_masalah' || label.includes('rumusan masalah') || label.includes('perumusan masalah')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): LANGSUNG 1 kalimat pembuka singkat: "Berdasarkan latar belakang, identifikasi, dan batasan masalah di atas, maka perumusan masalah dalam penelitian ini adalah sebagai berikut:" lalu TEPAT 7 PERTANYAAN PENELITIAN MEDIASI SIMETRIS bernomor 1 s.d 7:
1. Apakah [X1] berpengaruh terhadap [Y] pada [Objek Penelitian]?
2. Apakah [X2] berpengaruh terhadap [Y] pada [Objek Penelitian]?
3. Apakah [X1] berpengaruh terhadap [M] pada [Objek Penelitian]?
4. Apakah [X2] berpengaruh terhadap [M] pada [Objek Penelitian]?
5. Apakah [M] berpengaruh terhadap [Y] pada [Objek Penelitian]?
6. Apakah [X1] berpengaruh terhadap [Y] melalui [M] sebagai variabel intervening pada [Objek Penelitian]?
7. Apakah [X2] berpengaruh terhadap [Y] melalui [M] sebagai variabel intervening pada [Objek Penelitian]?
(Sesuaikan nama variabel [X1], [X2], [M], [Y] dan [Objek] dengan judul tesis). DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI.`;
    } else if (key === 'tujuan_penelitian' || label.includes('tujuan penelitian')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): LANGSUNG 1 kalimat pembuka singkat: "Sesuai dengan perumusan masalah di atas, maka tujuan penelitian ini adalah sebagai berikut:" lalu TEPAT 7 BUTIR TUJUAN PENELITIAN MEDIASI SIMETRIS bernomor 1 s.d 7 yang selaras persis dengan rumusan masalah:
1. Untuk mengetahui dan menganalisis pengaruh [X1] terhadap [Y] pada [Objek Penelitian].
2. Untuk mengetahui dan menganalisis pengaruh [X2] terhadap [Y] pada [Objek Penelitian].
3. Untuk mengetahui dan menganalisis pengaruh [X1] terhadap [M] pada [Objek Penelitian].
4. Untuk mengetahui dan menganalisis pengaruh [X2] terhadap [M] pada [Objek Penelitian].
5. Untuk mengetahui dan menganalisis pengaruh [M] terhadap [Y] pada [Objek Penelitian].
6. Untuk mengetahui dan menganalisis pengaruh [X1] terhadap [Y] melalui [M] sebagai variabel intervening pada [Objek Penelitian].
7. Untuk mengetahui dan menganalisis pengaruh [X2] terhadap [Y] melalui [M] sebagai variabel intervening pada [Objek Penelitian].
(Sesuaikan nama variabel [X1], [X2], [M], [Y] dan [Objek] dengan judul tesis). DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI.`;
    } else if (key === 'landasan_teori' || label.includes('kajian pustaka') || label.includes('kajian teoritis')) {
      panduan = `\nPANDUAN ISI (wajib diikuti — FORMAT PERSIS contoh Tesis Andre Juliansya/Tridinanti): 2.1 KAJIAN TEORITIS terdiri dari TEPAT 4 sub-sub variabel bernomor 2.1.1 s.d 2.1.4 dengan urutan WAJIB: 2.1.1 [Variabel Y/Terikat], 2.1.2 [Variabel M/Intervening], 2.1.3 [Variabel X1/Bebas 1], 2.1.4 [Variabel X2/Bebas 2] — langsung mulai dari 2.1.1 TANPA paragraf pembuka umum. TIAP sub-sub dibuka judul sub-sub ("2.1.1 [Nama Variabel]") lalu TEPAT 3 bagian berhuruf a, b, c:
a) "Pengertian [Variabel]": (1) 1 paragraf pengantar umum peran variabel ini dalam organisasi TANPA sitasi; (2) TEPAT 5 paragraf definisi dari 5 JURNAL BERBEDA (2022–2026) + TEPAT 5 paragraf definisi dari 5 BUKU BERBEDA yang tercantum pada daftar referensi jurnal di MESIN REFERENSI (total 10 paragraf definisi, kutipan naratif SATU PER SATU gaya "Nama (Tahun) menjelaskan/mendefinisikan bahwa ..."); (3) 1 paragraf penutup sintesis diawali "Berdasarkan beberapa definisi di atas, dapat disimpulkan bahwa [variabel] adalah ...".
b) "Faktor-Faktor yang Mempengaruhi [Variabel]": 1 paragraf pengantar bersitasi ("Nama (Tahun) menyatakan bahwa faktor yang memengaruhi [variabel] antara lain:") lalu daftar faktor bernomor 1., 2., ... yang diambil dari 2–3 SUMBER (jurnal/buku) tahun 2022–2026 — sebutkan nama tiap sumber; tiap butir bernomor diikuti 1 paragraf penjelasan; WAJIB menyertakan variabel-variabel lain yang diteliti dalam penelitian ini sebagai salah satu faktor.
c) "Dimensi dan Indikator [Variabel]": 1 paragraf pengantar bersitasi ("Nama (Tahun) menjelaskan bahwa dimensi dan indikator [variabel] dapat diukur sebagai berikut:") yang merujuk TEPAT SATU sumber (jurnal/buku tahun 2022–2026) pada MESIN REFERENSI; daftar 2–6 DIMENSI bernomor 1., 2., ... — tiap dimensi: deskripsi singkat + kalimat "Dimensi ini diukur dengan [jumlah] indikator, yaitu:" lalu 2–4 indikator berhuruf a., b., c., d. Ditutup 1 paragraf sintesis operasional: "Berdasarkan beberapa penjelasan di atas, dapat disimpulkan bahwa ... Secara operasional, [variabel] dalam penelitian ini diukur melalui dimensi [daftar dimensi]."
Seluruh bagian memakai sitasi penulis+tahun inline; dilarang mengulang definisi/faktor/indikator yang sama antar variabel; nama variabel di setiap sub-sub WAJIB disesuaikan dengan variabel pada judul tesis; DILARANG memakai sumber di luar daftar mesin referensi.`;
    } else if (key === 'penelitian_terdahulu_naratif' || label.includes('hasil penelitian yang relevan')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): 1 paragraf pengantar singkat lalu TABEL 2.1 HASIL PENELITIAN YANG RELEVAN berisi SELURUH jurnal pada daftar MESIN REFERENSI (3 jurnal unik per hipotesis; total 3 × jumlah hipotesis — 21 jurnal) dan TEPAT 5 kolom: "No | Peneliti, Tahun, Judul | Persamaan | Perbedaan | Hasil" — kolom Persamaan memuat kesamaan variabel/metode dengan penelitian ini, kolom Perbedaan memuat perbedaan objek/periode/model/hasil. WAJIB ditutup 1-2 paragraf NARASI NOVELTY: menjelaskan posisi dan orisinalitas penelitian saat ini dibanding SELURUH riset terdahulu tersebut (research gap yang menjustifikasi model mediasi ini).`;
    } else if (key === 'populasi_sampel' || label.includes('populasi dan sampel')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Uraikan dengan SUB-SUB "3.2.1 Populasi" (pengertian populasi + besar populasi seluruh pegawai di objek penelitian) dan "3.2.2 Sampel" (pengertian sampel + teknik sampling). Bila populasi <= 100 gunakan Sampling Jenuh (sensus, tanpa rumus); bila > 100 gunakan rumus Slovin dengan e = 5% — tuliskan rumus dan hasil perhitungannya.`;
    } else if (key === 'definisi_operasional' || label.includes('variabel dan definisi operasional')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Uraikan 4 variabel penelitian (Y, M, X1, X2) satu per satu; tiap variabel memuat "Definisi Konseptual" dan "Definisi Operasional"; sertakan TABEL KISI-KISI INSTRUMEN per variabel dengan TEPAT 4 kolom "No | Dimensi | Indikator | No. Butir Pernyataan". Dimensi & indikator WAJIB sama dengan Bab II dan sumber DIMENSI & INDIKATOR pada MESIN REFERENSI (2–6 dimensi; 2–4 indikator per dimensi).`;
    } else if (key === 'instrumen_penelitian' || label.includes('instrumen penelitian')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Jelaskan sumber data (Data Primer kuesioner skala Likert 5 poin; Data Sekunder profil instansi & laporan), teknik pengumpulan data (kuesioner, observasi, wawancara, dokumentasi), serta skala Likert (Sangat Setuju=5, Setuju=4, Kurang Setuju=3, Tidak Setuju=2, Sangat Tidak Setuju=1) beserta TABEL SKORING.`;
    } else if (key === 'analisis_smartpls' || label.includes('teknik analisis data')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): ${PANDUAN_SUB.analisis_smartpls}.`;
    } else if (key === 'pengujian_hipotesis' || label.includes('pengujian hipotesis')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Jelaskan teknik pengujian hipotesis dengan Bootstrapping (5.000 subsamples) yang menghasilkan Original Sample, T-Statistics, dan P-Values; sajikan TABEL KRITERIA KEPUTUSAN UJI STATISTIK dengan kolom "No | Uji | Nilai T-Hitung | Nilai P-Values | Keputusan" (T-Hitung > 1.96 dan P-Values < 0.05 artinya H0 ditolak/H diterima).`;
    } else if (key === 'hasil_analisis' || label.includes('hasil analisis')) {
      panduan = `\nPANDUAN ISI (wajib diikuti — FORMAT PERSIS contoh Tesis Andre Juliansya): 4.1 HASIL ANALISIS memuat seluruh hasil olah data SmartPLS dengan JUDUL BAGIAN TEBAS (bold) per bagian (bukan sub-bab bernomor): "Deskriptif Data Demografis Responden" (Tabel Distribusi Responden berdasarkan Jenis Kelamin, Usia, Pendidikan Terakhir — kolom Frekuensi & Persentase + narasi tiap tabel); "Analisis Statistik Deskriptif" (Tabel Kategori Jawaban Responden & mean/kategori per variabel X1, X2, M, Y); "Analisis Statistik Inferensial" memuat (a) Analisis Outer Model — Convergent Validity (Tabel Outer Loading & AVE > 0.50), Discriminant Validity (Tabel Akar Kuadrat AVE/Fornell-Larcker & HTMT < 0.90), Uji Reliabilitas (Tabel Cronbach Alpha & Composite Reliability >= 0.70); (b) Analisis Inner Model — R-Square (Tabel R2 + interpretasi), F-Square (Tabel f2), Path Coefficients; (c) Uji Hipotesis — Tabel Pengaruh Langsung (Original Sample, T-Statistics, P-Values, Status H1-H5), Tabel Pengaruh Tidak Langsung/Indirect Effect (mediasi H6-H7), dan persamaan struktural. SELURUH TABEL format akademik terbuka (open-border tanpa garis vertikal, Judul Tabel di atas dan Sumber di bawah); setiap tabel diiringi narasi interpretasi.`;
    } else if (key === 'implikasi_penelitian' || label.includes('implikasi kebijakan')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Uraikan implikasi kebijakan strategis bagi manajemen instansi objek. Sajikan TEPAT 4 KEBIJAKAN BERNOMOR; tiap kebijakan diawali JUDUL KEBIJAKAN tegas lalu diikuti 2 butir penjelasan bernomor a., b. (langkah operasional + dampak yang diharapkan). DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI.`;
    } else if (key === 'saran' || label.includes('saran')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Uraikan dua judul tebal: "Saran Praktis" (Bagi Instansi Objek Penelitian + Bagi Pegawai) dan "Saran Akademis" (Bagi Peneliti Selanjutnya — eksplorasi variabel/model baru, perluasan objek, pendekatan mixed-method). DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI.`;
    } else if (key === 'kerangka_berpikir' || label.includes('kerangka berpikir')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Uraikan 7 alur keterkaitan logis model mediasi SATU PER SATU bernomor 1-7 dengan argumentasi teoretis tiap alur: (1) X1 -> M, (2) X2 -> M, (3) X1 -> Y, (4) X2 -> Y, (5) M -> Y, (6) mediasi M pada pengaruh X1 -> Y, (7) mediasi M pada pengaruh X2 -> Y. Akhiri dengan kalimat "Kerangka berpikir tersebut disajikan pada Gambar berikut." lalu BAGAN TEKS kerangka berpikir model mediasi (X1, X2 -> M -> Y) terstruktur kotak dan panah ->.`;
    } else if (key === 'hipotesis' || label.includes('hipotesis')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Rumuskan TEPAT 7 HIPOTESIS KERJA TERARAH (H1 sampai H7) model mediasi:
H1: [X1] berpengaruh positif dan signifikan terhadap [Y].
H2: [X2] berpengaruh positif dan signifikan terhadap [Y].
H3: [X1] berpengaruh positif dan signifikan terhadap [M].
H4: [X2] berpengaruh positif dan signifikan terhadap [M].
H5: [M] berpengaruh positif dan signifikan terhadap [Y].
H6: [X1] berpengaruh terhadap [Y] melalui [M] sebagai variabel intervening.
H7: [X2] berpengaruh terhadap [Y] melalui [M] sebagai variabel intervening.
Sertakan narasi justifikasi teoritis dan bukti empiris ringkas sebelum merumuskan masing-masing hipotesis.`;
    } else if (key === 'simpulan' || label.includes('simpulan') || label.includes('kesimpulan')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): LANGSUNG TEPAT 7 BUTIR KESIMPULAN BERNOMOR 1 S.D 7 yang menjawab 7 rumusan masalah dan hipotesis penelitian secara empiris berdasar hasil analisis SmartPLS. Nyatakan status hipotesis (diterima/ditolak) dan arah pengaruh (positif/negatif) secara padat, tegas, dan ilmiah — TANPA mewajibkan/mengarang angka koefisien bila data belum tersedia. DILARANG MENGGUNAKAN KUTIPAN/SITASI.`;
    }
  }
  if (!panduan) {
    if (d && PANDUAN_SUB[d.key]) {
      panduan = `\nPANDUAN ISI (wajib diikuti): ${PANDUAN_SUB[d.key]}.`;
    } else if (label.includes('identifikasi masalah')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Langsung ke inti tanpa narasi bertele-tele dan DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI. Cukup 1 kalimat pembuka singkat: "Berdasarkan latar belakang di atas, masalah dalam penelitian ini dapat diidentifikasi sebagai berikut:" lalu langsung butir bernomor 1., 2., dst. yang ringkas dan tegas.`;
    } else if (label.includes('pembatasan masalah')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Langsung ke inti batasan ruang lingkup variabel (X1, X2, M, Y), objek penelitian, dan periode waktu. DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI.`;
    } else if (label.includes('rumusan masalah') || label.includes('perumusan masalah')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Langsung ke inti tanpa narasi bertele-tele dan DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI. Cukup 1 kalimat pembuka singkat: "Berdasarkan latar belakang dan identifikasi masalah, rumusan masalah dalam penelitian ini adalah sebagai berikut:" lalu daftar pertanyaan penelitian bernomor 1., 2., dst. yang padat dan terarah.`;
    } else if (label.includes('tujuan penelitian')) {
      panduan = `\nPANDUAN ISI (wajib diikuti): Langsung ke inti tanpa narasi bertele-tele dan DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI. Cukup 1 kalimat pembuka singkat: "Sesuai dengan rumusan masalah di atas, tujuan yang ingin dicapai dalam penelitian ini adalah sebagai berikut:" lalu daftar butir tujuan penelitian bernomor 1., 2., dst. yang selaras satu per satu dengan rumusan masalah.`;
    }
  }

  // Arahan tambahan dari Dashboard Admin (tab Mesin) untuk sub-bab ini.
  if (key) panduan += arahanPrompt('sub:' + key);

  return {
    panduan,
    kata,
    bebasSitasi: bebas,
    key,
  };
}

// Varian yang menerima overlay tesis/disertasi (array `_` referensi)
const METODE_OVERLAY = new Set(['kuantitatif', 'kualitatif', 'ptk', 'pustaka', 'mixed', 'hukum_normatif', 'hukum_empiris']);

const NOMOR_BAB: Record<string, number> = { bab1: 1, bab2: 2, bab3: 3, bab4: 4, bab5: 5, lampiran: 6 };

// Nilai kolom metode form kita -> kunci varian
const PETA_METODE: Record<string, string> = {
  'Kualitatif': 'kualitatif',
  'Kuantitatif': 'kuantitatif',
  'Kuantitatif — Data Sekunder': 'kuantitatif',
  'Studi Pustaka': 'pustaka',
  'PTK': 'ptk',
  'R&D': 'rnd',
  'Mixed Method': 'mixed',
  'Hukum Normatif': 'hukum_normatif',
  'Hukum Empiris': 'hukum_empiris',
  'Eksperimen / Rekayasa': 'eksakta',
};

function varianMetode(metode?: string): string {
  const m = String(metode || '').trim();
  if (PETA_METODE[m]) return PETA_METODE[m];
  const l = m.toLowerCase();
  if (l.includes('kualitatif')) return 'kualitatif';
  if (l.includes('normatif')) return 'hukum_normatif';
  if (l.includes('hukum')) return 'hukum_empiris';
  if (l.includes('tindakan kelas') || /\bptk\b/.test(l)) return 'ptk';
  if (l.includes('pustaka') || l.includes('library')) return 'pustaka';
  if (l.includes('mixed') || l.includes('campuran') || l.includes('kombinasi')) return 'mixed';
  if (l.includes('r&d') || l.includes('pengembangan') || l.includes('development')) return 'rnd';
  if (l.includes('eksperimen') || l.includes('rekayasa') || l.includes('eksakta')) return 'eksakta';
  return 'kuantitatif';
}

function terapkanOverlay(v: Varian, overlays: OverlayDef[]): Varian {
  const hasil: Varian = {};
  for (const [id, b] of Object.entries(v)) hasil[id] = { judul: b.judul, subs: [...b.subs] };
  for (const o of overlays) {
    const b = hasil[o.bab];
    if (!b || b.subs.some((s) => s.key === o.key)) continue;
    let pos = b.subs.length;
    if (o.before) { const n = b.subs.findIndex((s) => o.before!.includes(s.key)); if (n >= 0) pos = n; }
    if (o.after) { let n = -1; for (let i = 0; i < b.subs.length; i++) if (o.after!.includes(b.subs[i].key)) n = i; if (n >= 0) pos = n + 1; }
    b.subs.splice(pos, 0, { key: o.key, label: o.label });
  }
  return hasil;
}

// Varian final proyek: metode -> varian, lalu overlay tesis/disertasi (jenis)
export function varianFor(p?: { metode?: string; jenis?: string } | null): Varian {
  const jenis = p?.jenis;
  if (jenis === 'tesis_tridinanti') {
    return V_TESIS_TRIDINANTI;
  }
  const key = varianMetode(p?.metode);
  // Tesis/disertasi termasuk kuantitatif memakai base + overlay — paritas struktur
  // Mantra Riset (tesis kuantitatif 32 sub; Bab I 8 sub dengan Kebaruan Penelitian).
  const base = VARIAN[key] || V_KUANTITATIF;
  if ((jenis === 'tesis' || jenis === 'disertasi') && METODE_OVERLAY.has(key)) {
    return terapkanOverlay(base, jenis === 'disertasi' ? [...OVERLAY_TESIS, ...OVERLAY_DISERTASI] : OVERLAY_TESIS);
  }
  return base;
}

// Sub-bab per KATEGORI TUGAS (Skripsi S1 Kuantitatif/Kualitatif/Hukum/…, Tesis S2,
// Tesis MM, Disertasi S3). Id diselaraskan dengan KATEGORI_PROMPT di prompt.service.
const PROBE_KATEGORI: Record<string, Array<{ metode?: string; jenis?: string }>> = {
  'skripsi-kuantitatif': [{ metode: 'Kuantitatif' }],
  'skripsi-kualitatif': [{ metode: 'Kualitatif' }],
  'skripsi-hukum': [{ metode: 'Hukum Normatif' }, { metode: 'Hukum Empiris' }],
  'skripsi-ptk': [{ metode: 'PTK' }],
  'skripsi-lain': [
    { metode: 'Studi Pustaka' }, { metode: 'R&D' }, { metode: 'Mixed Method' }, { metode: 'Eksperimen / Rekayasa' },
  ],
  'tesis-kuantitatif': [{ metode: 'Kuantitatif', jenis: 'tesis' }],
  'tesis-kualitatif': [{ metode: 'Kualitatif', jenis: 'tesis' }],
  'tesis-lain': [
    { metode: 'Hukum Normatif', jenis: 'tesis' }, { metode: 'Hukum Empiris', jenis: 'tesis' },
    { metode: 'PTK', jenis: 'tesis' }, { metode: 'Studi Pustaka', jenis: 'tesis' },
    { metode: 'Mixed Method', jenis: 'tesis' }, { metode: 'R&D', jenis: 'tesis' },
    { metode: 'Eksperimen / Rekayasa', jenis: 'tesis' },
  ],
  'tesis-mm': [{ jenis: 'tesis_tridinanti' }],
  disertasi: [
    { metode: 'Kuantitatif', jenis: 'disertasi' }, { metode: 'Kualitatif', jenis: 'disertasi' },
    { metode: 'Hukum Normatif', jenis: 'disertasi' }, { metode: 'Hukum Empiris', jenis: 'disertasi' },
    { metode: 'PTK', jenis: 'disertasi' }, { metode: 'Studi Pustaka', jenis: 'disertasi' },
    { metode: 'Mixed Method', jenis: 'disertasi' },
  ],
};

// Union semua sub-bab per kategori tugas — dipakai katalog prompt Dashboard Admin
// (tab Mesin) agar tiap sub-bab bisa diberi arahan sesuai jenis karyanya. Satu key
// hanya tampil sekali; `kategori` berisi semua kategori tempat key itu dipakai.
export function semuaSubPrompt(): { key: string; label: string; grup: string; kategori: string[] }[] {
  const namaBab: Record<string, string> = { bab1: 'Bab I', bab2: 'Bab II', bab3: 'Bab III', bab4: 'Bab IV', bab5: 'Bab V', lampiran: 'Lampiran' };
  const urut = ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'lampiran'];
  const map = new Map<string, { key: string; label: string; grup: string; kategori: Set<string> }>();
  for (const kat of KATEGORI_PROMPT) {
    const probes = PROBE_KATEGORI[kat.id];
    if (!probes) continue;
    for (const probe of probes) {
      const v = varianFor(probe);
      for (const bab of urut) {
        for (const s of (v[bab]?.subs || [])) {
          let e = map.get(s.key);
          if (!e) {
            e = { key: s.key, label: `${NOMOR_BAB[bab]}.x ${s.label}`, grup: `Sub-Bab · ${namaBab[bab]}`, kategori: new Set() };
            map.set(s.key, e);
          }
          e.kategori.add(kat.id);
        }
      }
    }
  }
  return Array.from(map.values()).map((e) => ({ key: e.key, label: e.label, grup: e.grup, kategori: Array.from(e.kategori) }));
}

// Bentuk lama { bab: { bab, subs: ['1.1 Label', ...] } } — konsumen /meta/outline, studio, taskpane
export function outlineFor(p?: { metode?: string; jenis?: string } | null): Record<string, { bab: string; subs: string[] }> {
  const v = varianFor(p);
  const out: Record<string, { bab: string; subs: string[] }> = {};
  for (const [id, b] of Object.entries(v)) {
    const n = NOMOR_BAB[id] || 6;
    out[id] = { bab: b.judul, subs: b.subs.map((s, i) => `${n}.${i + 1} ${s.label}`) };
  }
  return out;
}

// Kompatibilitas: outline baku kuantitatif tanpa overlay (konsumen lama tanpa konteks proyek)
export const OUTLINE = outlineFor(null);

// OpenAlex gratis (tanpa key): abstrak + bahasa + venue. Dipakai /referensi.
export async function openalexTop(query: string, rows = 10, since?: number | null, lang?: string | null, page = 1): Promise<{ items: { doi: string; title: string; authors: string; year: string; url: string; venue: string; abstract: string }[]; total: number }> {
  try {
    const q = encodeURIComponent(String(query).slice(0, 200));
    let filter = '';
    const tahunMaks = new Date().getFullYear();
    if (since) filter += `,from_publication_date:${since}-01-01`;
    filter += `,to_publication_date:${tahunMaks}-12-31`;
    if (lang === 'id' || lang === 'en') filter += `,language:${lang}`;
    const res = await fetch(`https://api.openalex.org/works?search=${q}&per-page=${rows}${filter ? `&filter=${filter.slice(1)}` : ''}&page=${page}&select=id,doi,title,publication_year,authorships,primary_location,abstract_inverted_index,language&mailto=admin@skripsiplg.my.id`);
    if (!res.ok) return { items: [], total: 0 };
    const j: any = await res.json();
    const items = (j.results || []).map((it: any) => {
      const inv = it.abstract_inverted_index || {};
      const words: [string, number][] = [];
      for (const [w, pos] of Object.entries(inv)) for (const p of (pos as number[])) words.push([w, p]);
      words.sort((a, b) => a[1] - b[1]);
      return {
        doi: String(it.doi || '').replace('https://doi.org/', ''),
        title: it.title || '',
        authors: (it.authorships || []).map((a: any) => a.author?.display_name || '').filter(Boolean).join('; ').slice(0, 200),
        year: String(it.publication_year || ''),
        url: it.doi || it.id || '',
        venue: it.primary_location?.source?.display_name || '',
        abstract: words.map((w) => w[0]).join(' ').slice(0, 1200),
      };
    }).filter((r: any) => r.title);
    return { items, total: j.meta?.count || 0 };
  } catch { return { items: [], total: 0 }; }
}

// Pencarian referensi nyata ber-DOI via Crossref (gratis, tanpa key): referensi nyata ber-DOI untuk sitasi.
export async function crossrefTop(query: string, rows = 6, minYear?: number | null): Promise<{ doi: string; title: string; authors: string; year: string; url: string }[]> {
  try {
    const q = encodeURIComponent(String(query).slice(0, 200));
    const tahunMaks = new Date().getFullYear();
    const filt = minYear
      ? `&filter=from-pub-date:${minYear}-01-01,until-pub-date:${tahunMaks}-12-31`
      : `&filter=until-pub-date:${tahunMaks}-12-31`;
    const res = await fetch(`https://api.crossref.org/works?query.bibliographic=${q}&rows=${rows}${filt}&select=DOI,title,author,published,URL&mailto=admin@skripsiplg.my.id`);
    if (!res.ok) return [];
    const j: any = await res.json();
    return (j.message?.items || []).map((it: any) => ({
      doi: it.DOI || '',
      title: (it.title || [''])[0],
      authors: (it.author || []).map((a: any) => `${a.family || ''}${a.given ? ', ' + a.given : ''}`).join('; ').slice(0, 200),
      year: String(it.published?.['date-parts']?.[0]?.[0] || ''),
      url: it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : ''),
    })).filter((r: any) => r.title && r.doi);
  } catch { return []; }
}

// Kata kunci dari judul: buang kata kerja akademik generik. Query judul-penuh ke
// Crossref/OpenAlex sering meleset (preprint sampah, mis. OSF) — topik lebih presisi.
const STOP = new Set(['pengaruh', 'terhadap', 'melalui', 'antara', 'hubungan', 'peranan', 'peran', 'model', 'kajian', 'analisis', 'studi', 'kasus', 'dan', 'di', 'dalam', 'pada', 'untuk', 'dengan', 'serta', 'the', 'of', 'on', 'in', 'using', 'toward', 'towards', 'effect', 'relationship', 'between', 'through', 'and', 'to', 'for', 'a', 'an']);
export function kataKunci(judul: string): string {
  return String(judul).replace(/\([^)]*\)/g, ' ').split(/\s+/)
    .filter((w) => w && !STOP.has(w.toLowerCase().replace(/[^a-z]/g, '')))
    .join(' ')
    .slice(0, 180);
}

// Referensi prompt: Crossref (DOI) + OpenAlex (venue + abstrak → ulasan pustaka
// lebih berbobot karena model tahu isi artikelnya), digabung + dedupe, maks 12.
// Default tahun minimum 2022 (rentang 2022-2026 relevan)
export async function refsUntuk(p: any, n = 10): Promise<{ doi: string; title: string; authors: string; year: string; url: string; venue?: string; abstract?: string }[]> {
  const q = kataKunci(p.judul);
  const lang = p.ref_origin === 'id' || p.ref_origin === 'en' ? p.ref_origin : null;
  const minThn = p.min_year ?? 2022;
  const [cr, oa] = await Promise.all([
    crossrefTop(q, n, minThn),
    openalexTop(q, Math.max(4, Math.ceil(n / 2)), minThn, lang),
  ]);
  const seen = new Set<string>();
  const out: any[] = [];
  for (const r of [...cr, ...oa.items]) {
    const k = String(r.doi || r.title || '').toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(r);
    if (out.length >= 12) break;
  }
  return out;
}

// Rentang tahun efektif proyek: min_year (bila diisi) s.d. tahun berjalan.
// Dipakai untuk menyelaraskan seluruh teks prompt & penyaringan Daftar Pustaka.
function rentangProyek(p: any): { min: number; max: number; dipilih: boolean } {
  const max = new Date().getFullYear();
  const n = Number(p?.min_year);
  if (Number.isFinite(n) && n >= 1900 && n <= max) {
    return { min: Math.floor(n), max, dipilih: true };
  }
  return { min: 2022, max, dipilih: false };
}

// Selaraskan teks prompt yang masih memuat rentang bawaan 2022–2026 / 2018–2021
// dengan rentang pilihan pengguna. Default (min_year kosong) tidak diubah agar
// perilaku lama tetap sama.
function terapkanRentangTahun(teks: string, p: any): string {
  const r = rentangProyek(p);
  if (!r.dipilih) return teks;
  let t = teks;
  t = t.replace(/boleh lebih lama dari 2022, maksimal 2018/gi, `wajib ${r.min}–${r.max}`);
  t = t.replace(/boleh 2018[–-]2021 bila tercantum di daftar/gi, `wajib ${r.min}–${r.max} bila tercantum di daftar`);
  t = t.replace(/2022\s*(?:s\.?d\.?|sampai|hingga)\s*2026/gi, `${r.min}–${r.max}`);
  t = t.replace(/2018\s*[–-]\s*2026/g, `${r.min}–${r.max}`);
  t = t.replace(/2022\s*[–-]\s*2026/g, `${r.min}–${r.max}`);
  t = t.replace(/2018\s*[–-]\s*2021/g, `${r.min}–${r.max}`);
  t = t.replace(/di bawah 2022/gi, `di bawah ${r.min}`);
  t = t.replace(/sejak 2022/gi, `sejak ${r.min}`);
  t = t.replace(/minimal 2022/gi, `minimal ${r.min}`);
  t = t.replace(/tahun\s*(?:≥|>=)\s*2022/gi, `tahun ≥ ${r.min}`);
  t = t.replace(/(tahun|terbit|terbitan)(\s*)(?:≥|>=)\s*2022/gi, `$1$2≥ ${r.min}`);
  t = t.replace(/tahun jurnal 2022/gi, `tahun jurnal ${r.min}`);
  return t;
}

// Buku teks NYATA (metodologi & teori umum) — wajib tahun ≥ 2022
const BUKU_TEKS = `
BUKU TEKS METODOLOGI & TEORI (HANYA UNTUK BAB III & BAB II):
1. Sugiyono (2023). Metode Penelitian Kuantitatif, Kualitatif, dan R&D. Alfabeta.
2. Ghozali, I. (2023). Aplikasi Analisis Multivariate dengan Program IBM SPSS. Universitas Diponegoro.
3. Hair, J. F., Black, W. C., Babin, B. J., & Anderson, R. E. (2023). Multivariate Data Analysis. Cengage.
4. Rahmat, J. (2023). Psikologi Komunikasi. Remaja Rosdakarya.
5. Sekaran, U., & Bougie, R. (2023). Research Methods for Business. Wiley.
6. Creswell, J. W., & Creswell, J. D. (2023). Research Design: Qualitative, Quantitative, and Mixed Methods Approaches. SAGE.
7. Miles, M. B., & Huberman, A. M. (2023). Qualitative Data Analysis: A Methods Sourcebook. SAGE.
8. Moleong, L. J. (2023). Metodologi Penelitian Kualitatif. Remaja Rosdakarya.
ATURAN KERAS TENTANG BUKU METODOLOGI:
- DILARANG KERAS menyitasi buku metodologi penelitian (seperti Sugiyono, Arikunto, Creswell, Sekaran, Ghozali, Moleong, Nazir, Hair, dll.) di dalam BAB I / Latar Belakang Masalah! Buku metodologi HANYA boleh dikutip di Bab III.
- RENTANG TAHUN RUJUKAN: Semua artikel dan buku yang dikutip WAJIB bertahun 2022 sampai 2026 yang relevan. DILARANG KERAS menyitasi tahun di bawah 2022 (misalnya 1959, 1977, 1986, 1997, 2016, 2018, 2019, 2020, 2021 DILARANG). Teori klasik/ahli pionir HANYA boleh disebut namanya tanpa tahun kutipan di dalam kurung dan tanpa masuk Daftar Pustaka (misal: "Menurut Herzberg, kepuasan kerja ...", BUKAN "(Herzberg, 1959)").
- KUTIPAN TUNGGAL (SATU PER SATU): DILARANG menumpuk sitasi ganda dalam satu tanda kurung seperti "(A, 2019; B, 2020)". Setiap kutipan wajib disajikan SATU PER SATU mengiringi kalimatnya masing-masing.
- SUB-BAB 1.2, 1.3, DAN 1.4: DILARANG MENGGUNAKAN KUTIPAN SAMA SEKALI.`;

/* ============================================================
   MESIN DAFTAR PUSTAKA TERPUSAT + VERIFIKASI DOI
   Model TIDAK lagi menulis daftar pustaka per bab; seluruh karya yang disitasi
   dihimpun di sini: unggahan penulis + artikel nyata (Crossref/OpenAlex) + buku
   teks metodologi yang benar-benar disitasi. Setiap DOI DIVERIFIKASI ke Crossref
   sehingga entri karangan/tidak valid tidak masuk Daftar Pustaka.
   ============================================================ */
export type EntriPustaka = {
  doi: string; title: string; authors: string; year: string; url: string;
  venue?: string; jurnal?: string; sumber?: string; terverifikasi?: boolean;
  volume?: string; issue?: string; pages?: string;
};

// Cache hasil susun (per proyek) agar tab Pustaka/cek-sitasi/ekspor memakai daftar
// yang SAMA dan tak memanggil Crossref berulang. Kunci = id proyek + tanda tangan
// konten, sehingga edit naskah/judul otomatis membatalkan cache lama.
const pustakaCache = new Map<string, { at: number; sig: string; val: any }>();
export const hapusCachePustaka = (id: string) => pustakaCache.delete(id);

// Tanda tangan ringkas konten proyek (judul + panjang tiap bab + jumlah ref unggahan).
function sigPustaka(p: any): string {
  const c = p?.content || {};
  // 'pustaka' dikecualikan: hasil susun disimpan ke content.pustaka, kalau ikut
  // dihitung justru membatalkan cache setiap kali disimpan.
  const isi = Object.keys(c).filter((k) => k !== 'pustaka').sort().map((k) => {
    const v = c[k];
    if (typeof v === 'string') return `${k}:${v.length}`;
    // Objek (mis. referensiPool) juga ikut menandatangani cache agar perubahan
    // metadata penulis/DOI membatalkan Daftar Pustaka lama.
    if (v && typeof v === 'object') return `${k}:${JSON.stringify(v).length}`;
    return `${k}:0`;
  }).join(',');
  return [p?.id || '', p?.judul || '', p?.min_year || '', p?.ref_origin || '',
    JSON.stringify(p?.identitas?.refs || []).length, isi].join('|');
}

// Nama keluarga penulis pertama, sadar-format ("Family, Given" / "Family Initials"
// / "Initials (Full) Family" / "Given Family"; "A; B" → keluarga penulis pertama).
export const namaKeluarga = (authors: string): string =>
  keluargaDariPenulis(String(authors || '').split(';')[0] || '');

// Verifikasi satu DOI ke Crossref. Tri-state: ok (metadata kanonik), notfound
// (404 — DOI memang tidak ada → entri dibuang), atau transient (error jaringan/429
// → JANGAN buang, tahan entri sebagai belum-terverifikasi agar hasil stabil).
export async function doiValid(doi: string): Promise<
  | { ok: true; title: string; authors: string; year: string; jurnal: string; url: string; volume?: string; issue?: string; pages?: string }
  | { ok: false; transient: boolean }
> {
  const d = String(doi || '').trim().replace(/^https?:\/\/doi\.org\//i, '');
  if (!/^10\.\d{4,9}\//.test(d)) return { ok: false, transient: false };
  try {
    const r = await fetch(`https://api.crossref.org/works/${encodeURIComponent(d)}?mailto=admin@skripsiplg.my.id`,
      { signal: (AbortSignal as any).timeout ? (AbortSignal as any).timeout(9000) : undefined });
    if (r.status === 404) return { ok: false, transient: false };
    if (!r.ok) return { ok: false, transient: true };
    const it: any = (await r.json()).message || {};
    const bersih = (x: any) => String(x ?? '').trim();
    return {
      ok: true,
      title: (it.title || [''])[0] || '',
      authors: (it.author || []).map((a: any) => `${a.family || ''}${a.given ? ', ' + a.given : ''}`).join('; ').slice(0, 300),
      year: String(it.published?.['date-parts']?.[0]?.[0] || it['published-print']?.['date-parts']?.[0]?.[0] || ''),
      jurnal: (it['container-title'] || [''])[0] || '',
      url: it.URL || `https://doi.org/${d}`,
      // volume(issue) + halaman (APA 7). Sebagian entri (buku) tidak punya.
      volume: bersih(it.volume) || undefined,
      issue: bersih(it.issue) || undefined,
      pages: bersih(it.page) || bersih(it['article-number']) || undefined,
    };
  } catch { return { ok: false, transient: true }; }
}

// Peta async dengan batas konkurensi — Crossref membatasi permintaan paralel
// terlalu banyak (429) sehingga validasi/volume banyak yang gagal.
async function mapTerbatas<T, R>(arr: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(arr.length);
  let next = 0;
  const worker = async () => {
    while (next < arr.length) { const k = next++; out[k] = await fn(arr[k], k); }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, arr.length)) }, worker));
  return out;
}

// Buku teks metodologi (BUKU_TEKS) → entri pustaka nyata.
function bukuTeksEntri(): EntriPustaka[] {
  const out: EntriPustaka[] = [];
  for (const l of BUKU_TEKS.split('\n')) {
    const m = l.match(/^\s*\d+\.\s+(.+?)\s*\((\d{4})\)\.\s+(.+?)\.\s+([^.]+)\.\s*$/);
    if (m) out.push({ authors: m[1].trim(), year: m[2], title: m[3].trim(), jurnal: '', doi: '', url: '', sumber: 'buku' });
  }
  return out;
}

// Ekstrak sitasi (Penulis, Tahun) unik dari naskah (kurung maupun naratif) untuk
// melacak karya yang disitasi namun belum ada di kandidat → dicari ulang ke Crossref.
function ekstrakSitasi(teks: string, minThn = 2022, maxThn = 2026): { penulis: string; tahun: string }[] {
  const out: { penulis: string; tahun: string }[] = [];
  const seen = new Set<string>();
  const push = (penulis: string, tahun: string) => {
    const p = String(penulis || '').replace(/[&]/g, ',').split(',').map((s) => s.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const jml = p.split(/\s+/).filter(Boolean).length;
    if (p.replace(/[^\p{L}]/gu, '').length < 3 || jml > 6) return;
    if (!/^(?:19|20)\d{2}$/.test(tahun) || +tahun < minThn || +tahun > maxThn) return;
    const k = `${p.toLowerCase()}|${tahun}`;
    if (seen.has(k)) return;
    seen.add(k); out.push({ penulis: p, tahun });
  };
  // Kurung: (Penulis, 2023), (Penulis et al., 2023), (A, 2023; B, 2022)
  for (const g of teks.match(/\([^()]{1,200}\)/g) || []) {
    for (const bagian of g.slice(1, -1).split(';')) {
      const m = bagian.trim().match(/^(.{2,90}?),?\s*((?:19|20)\d{2})[a-z]?$/);
      if (m) push(m[1].replace(/\s*,?\s*(?:et al\.?|dkk\.?)\s*$/i, ''), m[2]);
    }
  }
  // Naratif: ambil deret kata berhuruf kapital sebelum "(tahun)" (mis. "Menurut
  // Ghozali (2023)" → "Ghozali"; "Fadhli, Candana, dan Pratiwi (2026)" → ketiganya).
  // Token TIDAK boleh memuat titik sehingga deret berhenti di akhir kalimat
  // ("Fayol. Penelitian Salju (2026)" → hanya "Salju"); kata umum di depan dibuang.
  const BUKAN_NAMA = new Set(['penelitian', 'peneliti', 'menurut', 'hasil', 'adapun', 'sedangkan', 'namun', 'teori', 'data', 'nilai', 'sumber', 'tabel', 'gambar', 'misalnya', 'contohnya', 'adaptasi', 'dari', 'para', 'sebuah', 'suatu', 'temuan', 'uji', 'analisis', 'berdasarkan', 'sejalan', 'sementara', 'jadi', 'maka', 'ini', 'tersebut', 'studi', 'kajian', 'pada', 'oleh', 'dalam', 'dengan', 'yang', 'dan', 'serta', 'domain', 'dimensi', 'indikator', 'butir', 'kolom', 'hal', 'bahwa', 'sebagai', 'terhadap', 'untuk', 'persen', 'poin', 'ketiga', 'keempat', 'kelima', 'bab', 'nomor', 'tahun', 'vol', 'jilid', 'hlm', 'kota', 'dinas', 'kabupaten', 'kecamatan', 'provinsi']);
  const TOKEN = `[\\p{Lu}][\\p{L}'’\\-]*`;
  const CONN = `(?:\\s*[,&]\\s*|\\s+(?:dan|serta)\\s+|\\s+)`;
  const narRe = new RegExp(`(?<![\\p{L}'’\\-])(${TOKEN}(?:${CONN}${TOKEN}){0,4})(?:\\s+(?:dkk|et al)\\.?)?\\s*\\(((?:19|20)\\d{2})[a-z]?\\)`, 'gu');
  for (const m of teks.matchAll(narRe)) {
    const tok = m[1].split(/\s+/).filter(Boolean);
    while (tok.length && BUKAN_NAMA.has(tok[0].toLowerCase().replace(/[^\p{L}]/gu, ''))) tok.shift();
    if (tok.length) push(tok.join(' '), m[2]);
  }
  return out;
}

// Susun Daftar Pustaka terpusat: kumpulkan → dedupe → (utamakan yang disitasi) →
// verifikasi DOI → urut alfabetis APA. Kembalikan entri, teks siap simpan/ekspor,
// serta ringkasan verifikasi.
export async function susunDaftarPustaka(p: any, force = false): Promise<{ entri: EntriPustaka[]; teks: string; terverifikasi: number; takTerverifikasi: string[] }> {
  const idCache = String(p?.id || '');
  const sig = sigPustaka(p);
  const hit = idCache ? pustakaCache.get(idCache) : undefined;
  if (!force && hit && hit.sig === sig && Date.now() - hit.at < 30 * 60 * 1000) return hit.val;
  const custom: EntriPustaka[] = (Array.isArray(p?.identitas?.refs) ? p.identitas.refs : [])
    .map((r: any) => ({ ...r, sumber: 'unggahan' }));
  let artikel: EntriPustaka[] = [];
  try { artikel = (await refsUntuk(p, 24)).map((r) => ({ ...r, sumber: 'artikel' })); } catch { artikel = []; }
  // Entri dari MESIN JOURNAL-FIRST: seluruh jurnal (3 per hipotesis) + buku
  // dari daftar referensi jurnal + buku cadangan. Dibaca dari content proyek
  // (tanpa panggilan jaringan saat ekspor) agar Daftar Pustaka selalu lengkap.
  const poolSimpan = p?.content?.referensiPool as PoolReferensi | undefined;
  const poolEntri: EntriPustaka[] = poolSimpan
    ? entriPustakaPool(poolSimpan).map((r) => ({ ...r, sumber: r.sumber || 'pool' }))
    : [];
  const kandidat: EntriPustaka[] = [...custom, ...artikel, ...poolEntri, ...bukuTeksEntri()];

  const seen = new Set<string>();
  const unik: EntriPustaka[] = [];
  for (const r of kandidat) {
    if (!String(r.title || '').trim() && !r.doi) continue;
    const k = r.doi ? 'doi:' + String(r.doi).toLowerCase()
      : 'jd:' + String(r.title || '').toLowerCase().replace(/\W+/g, '').slice(0, 70);
    if (seen.has(k)) continue;
    seen.add(k); unik.push(r);
  }

  const rp = rentangProyek(p);
  const thnOk = (r: EntriPustaka) => {
    const y = parseInt(String(r.year), 10);
    if (!y) return true;
    // Unggahan penulis & buku metodologi (alat analisis Bab III) tidak dibatasi
    // rentang penelitian; seluruh sumber literatur (jurnal + buku pool/cadangan)
    // WAJIB berada dalam rentang tahun proyek.
    if (r.sumber === 'unggahan' || r.sumber === 'buku') return true;
    if (r.sumber === 'jurnal-pool' || r.sumber === 'buku-pool' || r.sumber === 'buku-cadangan'
      || r.sumber === 'artikel' || r.sumber === 'resolved' || r.sumber === 'jurnal') {
      if (rp.dipilih) return y >= rp.min && y <= rp.max;
      // Default: jurnal 2022+, buku pool boleh teori lebih lama (>=1900),
      // buku cadangan 2018+.
      if (r.sumber === 'buku-pool') return y >= 1900 && y <= rp.max;
      if (r.sumber === 'buku-cadangan') return y >= 2018 && y <= rp.max;
      return y >= 2022 && y <= rp.max;
    }
    return y >= rp.min && y <= rp.max;
  };
  let pilih = unik.filter((r) => r.sumber === 'unggahan' || thnOk(r));

  // Bila naskah sudah cukup panjang, prioritaskan entri yang benar-benar disitasi
  // (nama keluarga penulis + tahun muncul di teks). Bila bukti sitasi terlalu sedikit,
  // pakai seluruh kandidat agar Daftar Pustaka tidak kosong.
  // Sertakan lampiran/abstrak/artikel: sitasi di bagian itu juga wajib punya entri
  // Daftar Pustaka (mis. kisi-kisi/kuesioner sering mengutip teori indikator).
  const teksBab = ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'lampiran', 'abstrak', 'artikel', 'karil']
    .map((k) => String(p?.content?.[k] || '')).join('\n');
  if (teksBab.trim().length > 3000) {
    const disitasi = (r: EntriPustaka) => {
      const fam = namaKeluarga(r.authors);
      const th = String(r.year || '');
      if (fam.length < 3 || !th) return false;
      return new RegExp('\\b' + fam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b[^\\n]{0,140}?' + th, 'i').test(teksBab);
    };
    // Sinkron 100% dua arah: HANYA entri yang benar-benar disitasi di naskah yang
    // masuk Daftar Pustaka. Entri pool yang tak pernah dirujuk dibuang agar tak ada
    // "TAK DIKUTIP"; sitasi yang belum punya entri ditambal resolver Crossref di
    // bawah. (Buku teori tetap dipertahankan bila namanya muncul di teks.)
    const sit = pilih.filter((r) => disitasi(r));
    if (sit.length >= 8) pilih = sit;
  }

  // ------------------------------------------------------------------
  // RESOLVER SITASI: karya yang benar-benar disitasi di naskah tetapi belum ada di
  // kandidat (hasil pencarian kata kunci luput) dicari ulang ke Crossref. Diterima
  // HANYA bila tahun sama + nama keluarga penulis cocok + judul relevan topik —
  // mencegah entri acak (mis. hasil pencarian yang melenceng) masuk Daftar Pustaka.
  // ------------------------------------------------------------------
  const kk = kataKunci(p.judul).toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  const norm = (s: string) => String(s || '').toLowerCase().replace(/[^\p{L}]/gu, '');
  const sudahAda = (penulis: string, tahun: string) => {
    const fam = norm(penulis.split(/\s+/)[0] || '');
    return fam.length >= 3 && pilih.some((r) => String(r.year || '') === tahun && norm(namaKeluarga(r.authors)).includes(fam));
  };
  const kurang = ekstrakSitasi(teksBab, rp.min, rp.max)
    .filter((c) => !sudahAda(c.penulis, c.tahun))
    .slice(0, 40);
  if (kurang.length) {
    const tambahan = (await Promise.all(kurang.map(async (c) => {
      const fam = norm(c.penulis.split(/\s+/)[0] || '');
      if (fam.length < 3) return null;
      const cari = await crossrefTop(`${c.penulis} ${c.tahun}`, 5, rp.min).catch(() => []);
      const cocokTopik = (title: string) => { const t = String(title || '').toLowerCase(); return kk.filter((w) => t.includes(w)).length >= 2; };
      const ok = cari.find((r) => String(r.year) === c.tahun
        && norm(namaKeluarga(r.authors)).includes(fam)
        && String(r.title || '').length > 15
        && cocokTopik(r.title));
      return ok ? ({ ...ok, sumber: 'resolved' } as EntriPustaka) : null;
    }))).filter(Boolean) as EntriPustaka[];
    for (const t of tambahan) {
      if (!thnOk(t)) continue;
      if (!pilih.some((r) => r.doi && t.doi && String(r.doi).toLowerCase() === String(t.doi).toLowerCase())) pilih.push(t);
    }
  }
  pilih = pilih.slice(0, 180);

  const takTerverifikasi: string[] = [];
  // Batasi konkurensi + ulangi bila transien (429/jaringan) agar metadata kanonik
  // (termasuk volume/issue/halaman) benar-benar terisi.
  const hasil = await mapTerbatas(pilih, 5, async (r) => {
    if (!r.doi) return { ...r, terverifikasi: false } as EntriPustaka;
    let v = await doiValid(r.doi);
    for (let ulang = 0; ulang < 3 && !v.ok && v.transient; ulang++) {
      await new Promise((res) => setTimeout(res, 350 * (ulang + 1)));
      v = await doiValid(r.doi);
    }
    if (v.ok) {
      return {
        ...r,
        title: r.title || v.title, authors: v.authors || r.authors,
        year: v.year || r.year, jurnal: r.jurnal || r.venue || v.jurnal,
        url: v.url, terverifikasi: true,
        volume: v.volume, issue: v.issue, pages: v.pages,
      } as EntriPustaka;
    }
    if (v.transient) return { ...r, terverifikasi: false } as EntriPustaka; // error sementara → tahan
    // DOI 404 (metadata kanonik tak ditemukan) → JANGAN dibuang: entri tetap
    // dipertahankan agar setiap kutipan punya padanan di Daftar Pustaka (sinkron
    // 100%). Ditandai tak terverifikasi untuk verifikasi manual penulis.
    takTerverifikasi.push(`${namaKeluarga(r.authors)} (${r.year}) ${String(r.title || '').slice(0, 80)}`);
    return { ...r, terverifikasi: false } as EntriPustaka;
  });
  let entri = (hasil.filter(Boolean) as EntriPustaka[])
    .sort((a, b) => `${namaKeluarga(a.authors)} ${a.year}`.localeCompare(`${namaKeluarga(b.authors)} ${b.year}`));

  const teks = entri.map((r, i) => {
    const kepala = `${r.authors || ''} (${r.year || 't.t.'}). ${r.title || ''}.`;
    // APA 7: Nama Jurnal, volume(issue), halaman. Bila volume tidak tersedia
    // (mis. buku/eBook), cukup nama terbitan.
    const terbit = r.jurnal
      ? (r.volume
        ? ` ${r.jurnal}, ${r.volume}${r.issue ? `(${r.issue})` : ''}${r.pages ? `, ${r.pages}` : ''}.`
        : ` ${r.jurnal}.`)
      : '';
    const url = r.doi ? ` https://doi.org/${r.doi}` : (r.url ? ` ${r.url}` : '');
    return `${i + 1}. ${kepala}${terbit}${url}`.replace(/\s+/g, ' ').trim();
  }).join('\n');

  const hasilAkhir = { entri, teks, terverifikasi: entri.filter((e) => e.terverifikasi).length, takTerverifikasi };
  if (idCache) pustakaCache.set(idCache, { at: Date.now(), sig, val: hasilAkhir });
  return hasilAkhir;
}

function refBlock(refs: { doi: string; title: string; authors: string; year: string; url: string; venue?: string; abstract?: string }[], bab?: string) {
  const tahunMaks = new Date().getFullYear();
  const refsValid = refs.filter((r) => {
    const y = parseInt(r.year, 10);
    return !y || (y >= 2022 && y <= tahunMaks);
  });
  const bukuTeksBagian = bab === 'bab1' ? `\n(PERHATIAN UNTUK BAB I: DILARANG KERAS menyitasi buku metodologi penelitian apa pun seperti Sugiyono, Ghozali, Sekaran, Creswell, dsb. Hanya gunakan artikel jurnal ilmiah tahun 2022-2026 di atas atau regulasi/data instansi resmi).` : `\n${BUKU_TEKS}`;
  if (!refsValid.length) return `\n (tidak ada referensi eksternal tersedia — gunakan artikel jurnal terbitan 2022-2026 yang benar-benar ada).${bukuTeksBagian}`;
  return '\nDAFTAR REFERENSI JURNAL WAJIB (rentang tahun 2022-2026, format APA 7th, URL bisa diklik):\n' +
    refsValid.map((r, i) => `${i + 1}. ${r.authors} (${r.year}). ${r.title}.${r.venue ? ` ${r.venue}.` : ''} https://doi.org/${r.doi}${r.abstract ? `\n   Abstrak: ${r.abstract}` : ''}`).join('\n') +
    bukuTeksBagian;
}

const SITASI = `Aturan format: teks bersih — TANPA **bold**, tanpa ---, tanpa preamble seperti "Berikut adalah...". Markdown yang boleh hanya: (1) judul sub-bab bernomor pola "N.M Judul" (mis. "2.4 Penelitian Terdahulu") — boleh bertingkat "N.M.K" dan "N.M.K.L" (maksimal 4 tingkat, mis. "2.1.1.1 Prestasi Kerja"), tanpa ** dan tanpa #; penomoran tiap tingkat WAJIB berurutan 1,2,3… tanpa melompat, tiap judul induk wajib punya minimal 2 anak, dan tiap anak wajib punya induk (dilarang nomor duplikat, lompat, atau yatim); (2) TABEL markdown format standar — WAJIB pipe di awal dan di akhir SETIAP baris, termasuk baris pemisah, contoh:
| No | Nama (Tahun) | Judul | Hasil | Gap |
|---|---|---|---|---|
| 1 | ... | ... | ... | ... |
(3) daftar bernomor BERTINGKAT — hierarki wajib: tingkat 1 pakai "1." "2." "3."; tingkat 2 (di bawah tingkat 1) pakai "a." "b." "c."; tingkat 3 pakai "1)." "2)."; tingkat 4 pakai "a)." "b).". Tiap butir satu baris, indentasi 4 spasi per tingkat, penomoran tiap tingkat berurutan tanpa melompat; DILARANG memakai bullet "-", "*", atau "•" untuk daftar (semua daftar tetap bernomor); dalam SEL tabel gunakan pemisah " • " pada SATU baris (bukan baris baru); JANGAN menulis "<br>", "<br/>", atau tag HTML apa pun. SEBELUM tiap tabel WAJIB tulis baris "Judul Tabel: <deskripsi isi tabel>", dan SETELAH tiap tabel WAJIB tulis baris "Sumber: <sumber data/rujukan>" tepat di baris berikutnya tanpa jarak kosong; sebelum tiap bagan/gambar WAJIB tulis baris "Judul Gambar: <deskripsi>" — tanpa nomor di depannya; judul harus mencerminkan ISI objeknya (apa yang dibahas + siapa/periode/ukurannya) dan DILARANG sama persis dengan judul sub-babnya. JANGAN tulis caption "Tabel x.y" atau "Gambar x.y" langsung — penomoran tabel & gambar (termasuk Daftar Tabel/Gambar) dibuat otomatis oleh sistem. Rumus ditulis karakter biasa/Unicode (mis. "n = N/(1 + N·e²)", "Y = β₀ + β₁X + e", "r = Σ(x−x̄)(y−ȳ)/√…") — JANGAN format LaTeX ($…$, \\frac, \\sqrt, \\( … \\)); sisa LaTeX akan dibuang sistem sehingga angka/rumusnya jadi rusak. Tulis isi teks dengan huruf normal — JANGAN semua huruf kapital; judul artikel referensi ditulis dengan huruf normal (bukan HURUF BESAR semua). Bagan: satu kotak per baris, panah "↓" atau "→" di baris tersendiri. Langsung mulai dari judul bab. Jangan tulis kata "Ilustratif": tabel fenomena hanya boleh berisi data nyata bersumber, bila tidak ada maka hapus tabelnya.`;

// Bagian sitasi/kutip — Bab V dikecualikan (permintaan owner: tanpa kutipan di Bab 5)
// MESIN: referensi kini TERPUSAT. Model tidak lagi diminta menulis "Daftar Pustaka
// Bab Ini" (dulu memicu daftar berulang tiap bab); cukup bodynote — Daftar Pustaka
// tunggal disusun sistem (susunDaftarPustaka) dengan DOI terverifikasi.
const SITASI_KUTIP = `Wajib: (1) tulis dalam bahasa yang diminta, (2) bodynote sesuai gaya sitasi yang diminta di setiap sub-bab yang memakai teori/temuan (rentang tahun 2022-2026; kutipan wajib SATU PER SATU, dilarang menumpuk sitasi ganda dalam satu tanda kurung; sub-bab 1.2 Identifikasi Masalah, 1.3 Rumusan Masalah, dan 1.4 Tujuan Penelitian DILARANG memakai sitasi), (3) DILARANG KERAS menulis sub-bagian/heading "Daftar Pustaka", "Daftar Pustaka Bab Ini", "Referensi", "Rujukan", atau "Bibliografi" di akhir bab maupun di bagian mana pun bab ini — seluruh karya yang disitasi dihimpun TERPUSAT satu kali pada Daftar Pustaka akhir naskah oleh sistem, jadi cukup bodynote di dalam teks. Untuk ARTIKEL JURNAL: bodynote hanya merujuk artikel di daftar referensi di atas (jangan mengarang DOI/judul di luar daftar); untuk BUKU TEKS: hanya dari daftar buku teks tahun ≥ 2022 di atas (teori klasik disebut nama ahli tanpa tahun sitasi).`;
const SITASI_BAB5 = `BAB V TANPA KUTIPAN: JANGAN menulis bodynote/sitasi/tautan DOI apa pun, dan JANGAN menyertakan sub-bab "Daftar Pustaka Bab Ini" — kesimpulan, implikasi, dan saran murni diturunkan dari isi Bab I–IV. Wajib: (1) tulis dalam bahasa yang diminta, (2) ringkas dan tegas.`;

// Aturan format khusus generate PER SUB-BAB (endpoint generate-subbab/-stream) —
// ringkas, tanpa bagian bab-penuh (caption/judul bab/SITASI_KUTIP) yang tak relevan
// untuk satu sub; melarang judul/pembuka/---/daftar pustaka bawaan model (terbukti
// bocor pada uji Bab I 11 Okt).
const SITASI_SUB = `Aturan output: teks polos siap tempel — TANPA **bold**, TANPA pemisah "---", TANPA judul sub-bab bernomor (judulnya sudah dibuat sistem), TANPA kalimat pembuka/pembungkus seperti "Berikut adalah sub-bab...", dan TANPA bagian "Daftar Pustaka"/referensi di akhir (daftar pustaka disusun terpisah oleh panel). ATURAN SITASI: rentang tahun rujukan wajib 2022-2026 yang relevan; kutipan bodynote wajib disajikan SATU PER SATU per kalimat, DILARANG menumpuk kutipan jamak dalam satu tanda kurung. Bila menyajikan tabel markdown: WAJIB diawali baris judul di atasnya ("Tabel X.Y Judul") dan baris keterangan sumber tepat di bawahnya ("Sumber: Nama Instansi/Peneliti, Tahun"). DILARANG tag HTML (<br> dll) dan LaTeX ($…$).`;

const BEBAS_SITASI_SUB = `Aturan output: teks polos siap tempel — TANPA **bold**, TANPA pemisah "---", TANPA judul sub-bab bernomor (judulnya sudah dibuat sistem), TANPA kalimat pembuka/pembungkus seperti "Berikut adalah...", dan TANPA bagian "Daftar Pustaka"/referensi di akhir.
ATURAN KHUSUS (MUTLAK):
1. DILARANG KERAS MENGGUNAKAN KUTIPAN/SITASI/BODYNOTE/TAHUN KURUNG/NAMA TEORI APA PUN. Isi sub-bab murni perumusan logis yang diturunkan dari judul dan variabel penelitian.
2. DILARANG narasi bertele-tele atau pengantar teoritis. Langsung ke inti sesuai panduan kalimat pembuka dan butir nomor 1., 2., dst.
3. DILARANG tag HTML (<br> dll) dan LaTeX ($…$).`;

// Pilihan interaktif studio (paritas referensi): bagan Bab II + input metodologi Bab III
type Ekstra = { bagan?: 'kirim' | 'ai'; baganTeks?: string; populasi?: string; takDiketahui?: boolean; desain?: string; software?: string; rumusan?: number | string; refMode?: string };

// Buang penanda tebal/italic markdown — SITASI melarang **bold**, tapi model kadang
// tetap menulisnya (emphases nama dimensi/indikator); *italic* tunggal pun sempat
// bocor ke dokumen (uji Bab II 12 Okt: 72 asterisk). Dibersihkan deterministik di
// semua jalur simpan/stream supaya TOC, taskpane, DOCX, dan audit selalu bersih.
// Sekaligus membuang sisa format LaTeX (item 5: rumus wajib karakter biasa).
const LATEX_HURUF: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ',
  mu: 'μ', rho: 'ρ', sigma: 'σ', tau: 'τ', chi: 'χ', omega: 'ω', times: '×', cdot: '·',
  pm: '±', leq: '≤', geq: '≥', neq: '≠', approx: '≈', sum: '∑', int: '∫', partial: '∂',
};
export const bersihTeks = (t: string): string =>
  String(t)
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1').replace(/\*\*/g, '')
    .replace(/\*([^*\n]+)\*/g, '$1').replace(/\*/g, '')
    .replace(/\$\$?([^$\n]+?)\$\$?/g, (_m, a: string) => a)
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, a: string, b: string) => /[+\-×·*]/.test(b) ? `${a}/(${b})` : `${a}/${b}`)
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√$1')
    .replace(/\\(?:left|right)\b\s*/g, '')
    .replace(/\\[()[\]]/g, '')
    .replace(/\\([a-zA-Z]+)/g, (_m, w: string) => LATEX_HURUF[w] || ` ${w} `);

// Rapikan penomoran judul sub-bab (item 1): tiap tingkat berurutan 1,2,3… di bawah
// induknya — memperbaiki nomor lompat, duplikat, dan anak yatim hasil tulis AI.
// Idempoten; hanya menyentuh baris yang memang terbaca sebagai judul bernomor oleh
// parser DOCX (pola & batas karakter sama persis dengan regex heading ekspor).
export const rapikanPenomoran = (t: string): string => {
  const lines = String(t).split('\n');
  const sudah = new Set<string>();                 // nomor heading yang sudah sah
  const anak = new Map<string, number>();          // induk → jumlah anak terpakai
  const terakhir: Record<number, string> = {};     // tingkat → nomor terakhir (untuk re-parent)
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const dt = raw.trim().replace(/\*\*/g, '');
    if (!/^\d/.test(dt) || dt.includes('|')) continue;   // baris tabel/konten bukan judul
    const m = dt.match(/^(\d+(?:\.\d+)+)\.?\s+(\S.*)$/);
    if (!m || dt.length >= 130) continue;
    const seg = m[1].split('.');
    if (seg.length < 2 || seg.length > 4) continue;
    if (seg.some((s) => +s > 60)) continue;        // bukan nomor sub-bab (mis. tanggal 1.1.2024)
    const lvl = seg.length;
    let induk = seg.slice(0, -1).join('.');
    if (lvl > 2 && !sudah.has(induk)) {
      // induk tak dikenal (yatim/loncat) → tempel ke heading terakhir terdalam yang sah,
      // otomatis menurunkan tingkat bila induk antaranya juga belum ada
      let ayah = terakhir[lvl - 1];
      if (!ayah) { for (let l = lvl - 1; l >= 2 && !ayah; l--) ayah = terakhir[l]; }
      if (!ayah) continue;                       // sama sekali tak ada induk — biarkan apa adanya
      induk = ayah;
    }
    const n = (anak.get(induk) || 0) + 1;
    anak.set(induk, n);
    const baru = `${induk}.${n}`;
    sudah.add(baru);
    terakhir[lvl] = baru;
    for (let l = lvl + 1; l <= 4; l++) delete terakhir[l];
    if (baru !== m[1]) lines[i] = raw.replace(m[1], baru);
  }
  return lines.join('\n');
};

// Normalisasi penuh untuk konten bab UTUH (bukan potongan sub-bab!)
// Item 7: "<br>" di baris non-tabel (di luar baris markdown berekor "|") dipecah jadi
// baris baru; baris tabel mempertahankan "<br>" agar sel markdown tetap satu baris dan
// ekspor mengubahnya jadi line break di dalam sel.
// MESIN: buang blok daftar pustaka/rujukan PER BAB (referensi kini TERPUSAT di panel
// "Daftar Pustaka"). Model sudah diminta tidak menulisnya; ini jaring pengaman agar
// konten tersimpan — di studio, ekspor, dan audit — selalu bebas daftar berulang.
export const buangDaftarPustakaBab = (t: string): string => {
  const baris = String(t || '').split('\n');
  const idx = baris.findIndex((l) =>
    /^(?:daftar\s+pustaka(?:\s+bab\s+ini)?|referensi(?:\s+bab\s+ini)?|rujukan(?:\s+bab\s+ini)?|bibliografi)\s*:?\s*$/i
      .test(l.replace(/[#*_`]/g, '').trim()));
  return (idx >= 0 ? baris.slice(0, idx) : baris).join('\n');
};

export const normalisasiBab = (t: string): string => rapikanPenomoran(buangDaftarPustakaBab(bersihTeks(
  String(t || '').split('\n').map((b) => (b.includes('|') ? b : b.replace(/<br\s*\/?>/gi, '\n'))).join('\n'),
)));

// Bab II = sumber kanonik dimensi/indikator. Kisi-kisi Bab III dan kuesioner
// Lampiran disalin ulang dari Bab II agar tidak menyimpang.
export const sinkronBab = (bab: string, p: any, t: string): string => {
  let out = sinkronDimensiKonten(bab, String(p?.content?.bab2 || ''), p?.content?.referensiPool?.model, t);
  // Bab II memuat tabel penelitian terdahulu yang wajib memuat seluruh jurnal
  // pool tepat satu kali → rapikan deterministik dari metadata pool.
  if (bab === 'bab2' && p?.content?.referensiPool?.jurnal?.length) {
    out = sinkronTabelPenelitian(out, p.content.referensiPool);
  }
  return out;
};

/** Setelah Bab II berubah, kisi-kisi Bab III & kuesioner Lampiran ikut disegarkan. */
export const sinkronTurunanBab2 = (c: any): any => {
  if (!c?.bab2) return c;
  const model = c.referensiPool?.model;
  const out = { ...c };
  if (c.bab3) out.bab3 = sinkronDimensiKonten('bab3', c.bab2, model, c.bab3);
  if (c.lampiran) out.lampiran = sinkronDimensiKonten('lampiran', c.bab2, model, c.lampiran);
  return out;
};

// Lampiran Tridinanti WAJIB hanya 6.1 Lembar Kuesioner. Model kadang tetap
// menambah 6.2–6.5 (hasil SmartPLS/Turnitin fiktif) meski prompt melarang →
// pangkas deterministik di server agar naskah tidak pernah memuat data palsu.
// Sekaligus selaraskan kode mediator ke skema tesis: Z (bukan M).
export const rapikanLampiranTridinanti = (bab: string, p: any, t: string): string => {
  if (bab !== 'lampiran' || p?.jenis !== 'tesis_tridinanti') return t;
  let s = String(t || '');
  const m = s.match(/^[ \t>*#]*6\.2[\s.)]/m);
  if (m && m.index !== undefined) s = s.slice(0, m.index);
  s = s.replace(/^[ \t>*#]*TAMAT\s+LAMPIRAN\b.*$/gim, '');
  s = s.replace(/\bM\.(\d{1,2})\b/g, 'Z.$1')
    .replace(/\(M\)/g, '(Z)')
    .replace(/VARIABEL\s+M\s*:/gi, 'VARIABEL Z:')
    .replace(/\buntuk M\b/g, 'untuk Z');
  return s.trim();
};

// Pisahkan abstrak gabungan (Indonesia + Inggris) menjadi dua bagian — paritas
// referensi yang menampilkan ABSTRAK dan ABSTRACT sebagai dua halaman terpisah.
// Mendukung data lama yang masih menyimpan satu blok gabungan di content.abstrak.
const bersihJudulAbstrak = (t: string): string =>
  String(t || '')
    .replace(/^\s*=+\s*(?:ABSTRAK|ABSTRACT)\s*=+\s*$/gim, '')
    .replace(/^\s*#{0,3}\s*(?:ABSTRAK|ABSTRACT)\b\s*:?\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const pisahAbstrak = (t: string): { abstrak: string; abstract: string } => {
  const s = String(t || '').replace(/\r\n/g, '\n').trim();
  if (!s) return { abstrak: '', abstract: '' };
  const pola = [
    /(?:^|\n)[ \t]*=+[ \t]*ABSTRACT[ \t]*=+[ \t]*\n/i,
    /(?:^|\n)[ \t]*#{0,3}[ \t]*ABSTRACT\b[ \t]*:?[ \t]*\n/i,
  ];
  for (const re of pola) {
    const m = s.match(re);
    if (m && m.index !== undefined) {
      const potong = m.index + (m[0].startsWith('\n') ? 1 : 0);
      return {
        abstrak: bersihJudulAbstrak(s.slice(0, potong)),
        abstract: bersihJudulAbstrak(s.slice(m.index + m[0].length)),
      };
    }
  }
  return { abstrak: bersihJudulAbstrak(s), abstract: '' };
};

/** Ambil blok "c. Dimensi dan Indikator" tiap variabel dari Bab II. */
function blokDimensiBab2(bab2: string): string {
  const t = String(bab2 || '');
  if (!t) return '';
  const out: string[] = [];
  const starts = [...t.matchAll(/^2\.1\.\d[^\n]*$/gm)].map((m) => m.index || 0);
  for (let i = 0; i < starts.length; i++) {
    const seg = t.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : t.length);
    const c = seg.search(/^c\.\s*Dimensi dan Indikator[^\n]*$/m);
    if (c < 0) continue;
    let body = seg.slice(c);
    const stop = body.search(/^2\.(?!1\.)/m);
    if (stop > 0) body = body.slice(0, stop);
    out.push(body.trim());
  }
  return out.join('\n\n');
}

/** Ambil tabel kisi-kisi (kolom Dimensi/Indikator) dari Bab III. */
function blokKisiKisiBab3(bab3: string): string {
  const out: string[] = [];
  let cur: string[] = [];
  const flush = () => {
    if (!cur.length) return;
    const txt = cur.join('\n');
    if (/\bdimensi\b/i.test(txt) && /\bindikator\b/i.test(txt)) out.push(txt);
    cur = [];
  };
  for (const l of String(bab3 || '').split('\n')) {
    if (l.trim().startsWith('|')) cur.push(l); else flush();
  }
  flush();
  return out.join('\n\n');
}

export function babPrompt(bab: string, p: any, refs: { doi: string; title: string; authors: string; year: string; url: string }[], ekstra: Ekstra = {}, pool?: PoolReferensi | null) {
  const style = p.citation_style || 'APA 7th';
  const lang = p.language || 'Indonesia';
  // Setelan Naskah (paritas referensi): jumlah rumusan masalah & jatah referensi.
  // Disimpan di identitas agar otomatis berlaku untuk setiap bab yang ditulis ulang.
  const setRumusan = parseInt(String(ekstra.rumusan ?? p.identitas?.rumusan ?? ''), 10);
  const setRefMode = String(ekstra.refMode ?? p.identitas?.refMode ?? '');
  const setelanNote = [
    setRumusan >= 1 && setRumusan <= 5
      ? `Jumlah rumusan masalah/tujuan: TEPAT ${setRumusan} butir, selaras satu per satu dengan hipotesis & Bab III.\n`
      : '',
    setRefMode === 'sedikit' ? 'Jatah rujukan BARU per bab: SEDIKIT (±60% dari bawaan).\n'
      : setRefMode === 'banyak' ? 'Jatah rujukan BARU per bab: BANYAK (±140% dari bawaan).\n' : '',
  ].join('');
  // Data awal dari penulis per bab ("Tambah data awal") — konteks, tidak masuk naskah.
  const dataAwalBab = String((p.content?.dataAwal || {})[bab] || '').slice(0, 1500);
  const dataAwalNote = dataAwalBab ? `Data awal dari penulis (konteks; jangan ditulis mentah-mentah): ${dataAwalBab}\n` : '';
  const base = `Judul: ${p.judul}\nJenis: ${p.jenis}\nMetode: ${p.metode}\nBahasa penulisan: ${lang}\nGaya sitasi: ${style}\n${p.initial_data ? `Data awal penelitian: ${String(p.initial_data).slice(0, 1000)}\n` : ''}${setelanNote}${dataAwalNote}`;
  // Bila MESIN JOURNAL-FIRST aktif, daftar referensi Crossref generik tidak boleh
  // ikut masuk prompt Bab I–II (memicu sitasi di luar pool). Bab III/Lampiran
  // hanya diberi buku metodologi (BUKU_TEKS), bukan jurnal luar.
  const ref = pool
    ? (bab === 'bab3' || bab === 'lampiran' ? refBlock([], bab) : '')
    : refBlock(refs, bab);
  // MESIN JOURNAL-FIRST: 3 jurnal unik per hipotesis + buku dari daftar referensi
  // jurnal + sumber dimensi/indikator. Blok ini menjadi SUMBER WAJIB sitasi
  // Bab I–II (dan rujukan kisi-kisi Bab III / kuesioner Lampiran).
  const blokPool = pool ? blokReferensiPrompt(pool, bab) : '';
  // Konsistensi lintas bab: Bab III & Lampiran wajib memakai dimensi/indikator
  // yang sudah ditulis di Bab II (bukan mengarang ulang).
  const konteksDimensi = bab === 'bab3'
    ? blokDimensiBab2(String(p.content?.bab2 || ''))
    : bab === 'lampiran'
      ? [blokDimensiBab2(String(p.content?.bab2 || '')), blokKisiKisiBab3(String(p.content?.bab3 || ''))].filter(Boolean).join('\n\n')
      : '';
  const konteksDimensiNote = konteksDimensi
    ? `\nKONTEKS WAJIB — DIMENSI & INDIKATOR YANG SUDAH DITETAPKAN DI BAB II/BAB III (JANGAN MENGUBAH; salin PERSIS ke kisi-kisi/kuesioner):\n${konteksDimensi.slice(0, 9000)}\n`
    : '';
  const scopeNote = p.ref_scope && p.ref_scope !== 'umum' ? `Prioritaskan referensi ${p.ref_scope}.\n` : '';
  const outlineNote = p.custom_outline ? `Ikuti struktur bab kustom berikut (jangan pakai struktur standar):\n${String(p.custom_outline).slice(0, 2000)}\n` : '';
  const fenomena = p.fetch_fenomena && bab === 'bab1'
    ? `Sertakan tabel fenomena di latar belakang (angka/fakta + sumber + tahun). Bila topik sangat lokal tanpa data daring, tulis apa adanya tanpa mengarang.\n` : '';
  const wajib = Array.isArray(p.custom_sources) && p.custom_sources.length
    ? `SUMBER WAJIB (arahan pembimbing — harus disitasi bila relevan, masuk Daftar Pustaka):\n${p.custom_sources.map((s: any, i: number) => `${i + 1}. ${s.name}: ${String(s.text || '').slice(0, 800)}`).join('\n')}\n` : '';
  // --- Struktur baku per metode + overlay jenis (paritas mantrariset) ---
  const v = varianFor(p);
  const vk = varianMetode(p?.metode);
  const kuant = vk === 'kuantitatif' || vk === 'mixed'; // varian bergaya kuantitatif (mixed = kuant + pedoman)
  const tahun = new Date().getFullYear();
  const subsNum = (b: string) => (v[b] ? v[b].subs.map((s, i) => `${NOMOR_BAB[b] || 6}.${i + 1} ${s.label}`) : []);
  const nomorSub = (b: string, key: string) => {
    const i = v[b] ? v[b].subs.findIndex((s) => s.key === key) : -1;
    return i >= 0 ? `${NOMOR_BAB[b] || 6}.${i + 1}` : '';
  };

  // CATATAN per varian — arahan isi per sub (isinya PANDUAN_SUB, paritas Mantra)
  const nota1: Record<string, string> = {
    ...PANDUAN_SUB,
    spesifikasi_produk_bab1: 'ringkas spesifikasi/solusi produk yang dituju pengembangan',
    kerangka_konseptual: 'sajikan kerangka konseptual sebagai tabel/bagan konsep–indikator',
    definisi_konseptual_operasional: 'tabel definisi konseptual & operasional tiap istilah kunci',
  };
  const isTridinanti = p?.jenis === 'tesis_tridinanti';
  // Peta nama variabel proyek (generik) untuk prompt Tridinanti.
  const petaV = petaVariabelProyek(p);
  const nmY = petaV.nama.Y || 'Variabel Terikat';
  const nmZ = petaV.z || '';
  const daftarVar33 = [
    `Variabel ${nmY} (Y)`,
    ...(nmZ ? [`Variabel ${nmZ} (Z)`] : []),
    ...petaV.x.map((v) => `Variabel ${v.nama} (${v.kode})`),
  ].map((s, i) => `(${i + 1}) ${s}`).join(', ');
  const daftarVarLamp = [
    `${nmY} (Y)`,
    ...(nmZ ? [`${nmZ} (Z)`] : []),
    ...petaV.x.map((v) => `${v.nama} (${v.kode})`),
  ].join(', ');
  const s1 = v.bab1 ? v.bab1.subs : [];
  const struktur1Dasar = `Susun BAB I dengan TEPAT ${s1.length} sub-bagian berurutan: ${s1.map((s, i) => {
    const n = `1.${i + 1} ${s.label}`;
    return nota1[s.key] ? `${n} (${nota1[s.key]})` : n;
  }).join(', ')}.\n`;
  const struktur1Tridinanti = `Susun BAB I PENDAHULUAN untuk TESIS MAGISTER MANAJEMEN UNIVERSITAS TRIDINANTI dengan TEPAT 6 sub-bagian berurutan:\n` +
    `1.1 Latar Belakang Masalah: Alur umum ke khusus. WAJIB memakai MESIN REFERENSI JURNAL: TEPAT 8 kutipan BUKU + 4 kutipan JURNAL, disajikan satu per satu; buku dari daftar referensi jurnal (boleh 2018–2021 bila tercantum di daftar), jurnal 2022–2026. Jelaskan urgensi variabel dependen (Y), variabel mediasi (Z), dan variabel bebas (X1, X2); fenomena tiap variabel WAJIB diturunkan dari DIMENSI & INDIKATOR sumber variabel tersebut (bukan karangan), dan profil objek penelitian di Palembang/Sumsel. SATU TABEL FENOMENA (markdown) di latar belakang; tulis PERSIS satu baris "Judul Tabel: Data Fenomena ${nmY} <Objek pada JUDUL> Tahun ${tahun - 2}-${tahun}" TEPAT di atas tabel (JANGAN menulis "Tabel 1.1" di depan judul — nomor caption diisi otomatis), berisi 4-6 kolom yang relevan dengan fenomena variabel dependen (${nmY}) dan diturunkan dari dimensi & indikator variabel tersebut; Wajib ada baris Sumber di bawah tabel ("Sumber: Data <Objek pada JUDUL>, ${tahun}.") + 1 paragraf pembahasan tren, lalu research gap yang disusun dari SELURUH jurnal pada daftar mesin referensi. DILARANG KERAS menyitasi buku metodologi penelitian (Sugiyono dkk.) dan DILARANG memakai jurnal di luar daftar mesin referensi.\n` +
    `1.2 Identifikasi Masalah: LANGSUNG 1 kalimat pembuka singkat: "Berdasarkan latar belakang di atas, masalah dalam penelitian ini dapat diidentifikasi sebagai berikut:" lalu 5-7 butir masalah riil di objek penelitian bernomor 1., 2., dst. TANPA narasi bertele-tele dan DILARANG MENGGUNAKAN SITASI/KUTIPAN.\n` +
    `1.3 Pembatasan Masalah: LANGSUNG butir bernomor 1., 2., 3. batasan ruang lingkup variabel (X1, X2, Z, Y), batasan subjek/objek instansi, dan batasan periode penelitian. DILARANG MENGGUNAKAN SITASI/KUTIPAN.\n` +
    `1.4 Perumusan Masalah: LANGSUNG 1 kalimat pembuka singkat: "Berdasarkan latar belakang, identifikasi, dan batasan masalah di atas, maka perumusan masalah dalam penelitian ini adalah sebagai berikut:" lalu TEPAT 7 PERTANYAAN PENELITIAN MEDIASI SIMETRIS (1: X1->Y, 2: X2->Y, 3: X1->Z, 4: X2->Z, 5: Z->Y, 6: X1->Z->Y, 7: X2->Z->Y). DILARANG MENGGUNAKAN SITASI/KUTIPAN.\n` +
    `1.5 Tujuan Penelitian: LANGSUNG 1 kalimat pembuka singkat: "Sesuai dengan perumusan masalah di atas, maka tujuan penelitian ini adalah sebagai berikut:" lalu TEPAT 7 BUTIR TUJUAN PENELITIAN SIMETRIS yang selaras satu per satu dengan rumusan masalah (1 s.d 7). DILARANG MENGGUNAKAN SITASI/KUTIPAN.\n` +
    `1.6 Kegunaan Penelitian: Terbagi menjadi "1.6.1 Kegunaan Teoritis" dan "1.6.2 Kegunaan Praktis" (bagi instansi objek, pegawai, dan almamater Program Pascasarjana Magister Manajemen). DILARANG MENGGUNAKAN SITASI/KUTIPAN.\n`;

  const struktur1 = isTridinanti ? struktur1Tridinanti : (struktur1Dasar +
    `PETUNJUK KHUSUS SUB-BAB BAB I:\n` +
    `- Sub-bab 1.1 Latar Belakang: alur umum ke khusus, sitasi hanya artikel jurnal empiris 2022-2026 dan data resmi (DILARANG KERAS menyitasi buku metodologi seperti Sugiyono, Arikunto, Creswell, Sekaran, Ghozali, Moleong, Nazir, dsb.). WAJIB menyajikan Tabel Fenomena (markdown) dengan Judul Tabel di baris atas ("Tabel 1.1 [Nama Judul]") dan baris Sumber di bawah ("Sumber: [Nama Instansi/Peneliti, Tahun]").\n` +
    `- Sub-bab 1.2 Identifikasi Masalah: LANGSUNG 1 kalimat pengantar singkat ("Berdasarkan latar belakang di atas, masalah dalam penelitian ini dapat diidentifikasi sebagai berikut:") lalu langsung daftar butir masalah bernomor 1., 2., dst. TANPA narasi bertele-tele dan DILARANG KERAS menggunakan kutipan/sitasi.\n` +
    `- Sub-bab 1.3 Rumusan Masalah: LANGSUNG 1 kalimat pembuka singkat ("Berdasarkan latar belakang dan identifikasi masalah, rumusan masalah dalam penelitian ini adalah sebagai berikut:") lalu daftar pertanyaan penelitian bernomor 1., 2., dst. yang padat dan terarah. DILARANG KERAS menggunakan kutipan/sitasi.\n` +
    `- Sub-bab 1.4 Tujuan Penelitian: LANGSUNG 1 kalimat pembuka singkat ("Sesuai dengan rumusan masalah di atas, tujuan yang ingin dicapai dalam penelitian ini adalah sebagai berikut:") lalu daftar butir tujuan penelitian bernomor 1., 2., dst. yang selaras satu per satu dengan rumusan masalah. DILARANG KERAS menggunakan kutipan/sitasi.\n` +
    `- Sub-bab 1.5 Manfaat Penelitian, Batasan Masalah, dan Sistematika Penulisan: sajikan padat dan terstruktur TANPA kutipan.\n`);

  const catatan2: Record<string, string> = {
    kualitatif: `Uraikan teori utama tiap konsep kunci penelitian (sub-sub bertingkat bila perlu); TANPA hipotesis. WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 penelitian terdahulu nyata dari referensi yang relevan.\n`,
    ptk: `Landasan Teori memuat teori pembelajaran/manajemen kelas + teori tindakan; sub Hipotesis Tindakan berisi dugaan perbaikan setelah tindakan. WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 penelitian terdahulu nyata dari referensi yang relevan.\n`,
    pustaka: `Fokus teori & telaah literatur: jelaskan konsep utama, bandingkan hasil studi terdahulu. WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 literatur nyata dari referensi yang relevan.\n`,
    hukum_normatif: `Tinjauan umum konsep & asas hukum yang relevan; sertakan kutipan peraturan/peradilan seperlunya. WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 literatur nyata dari referensi.\n`,
    hukum_empiris: `Tinjauan umum peraturan & objek penelitian, teori utama + pendukung. WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 literatur nyata dari referensi.\n`,
    rnd: `Landasan teori pengembangan produk (kebutuhan, spesifikasi, teori pendukung domain). WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 literatur nyata dari referensi.\n`,
    eksakta: `Landasan teori sistem/rekayasa & konsep pendukung. WAJIB: sub Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi minimal 6 literatur nyata dari referensi.\n`,
  };
  const struktur2Tridinanti = `Susun BAB II KAJIAN TEORITIS DAN HIPOTESIS PENELITIAN untuk TESIS MAGISTER MANAJEMEN UNIVERSITAS TRIDINANTI dengan TEPAT 4 sub-bagian berurutan:\n` +
    `2.1 Kajian Teoritis: TEPAT 4 sub-sub bernomor 2.1.1 s.d 2.1.4 dengan urutan WAJIB dari variabel dependen: 2.1.1 [Variabel Y/Terikat], 2.1.2 [Variabel M/Intervening], 2.1.3 [Variabel X1/Bebas 1], 2.1.4 [Variabel X2/Bebas 2] — langsung mulai dari 2.1.1 TANPA paragraf pembuka umum. TIAP sub-sub memuat TEPAT 3 bagian berhuruf a, b, c: (a) "Pengertian [Variabel]" memuat 1 paragraf pengantar + TEPAT 5 paragraf definisi dari 5 JURNAL BERBEDA (2022–2026) + TEPAT 5 paragraf definisi dari 5 BUKU BERBEDA yang tercantum pada daftar referensi jurnal di MESIN REFERENSI (total 10 paragraf definisi, kutipan naratif SATU PER SATU gaya "Nama (Tahun) menjelaskan bahwa ...") + 1 paragraf penutup "Berdasarkan beberapa definisi di atas, dapat disimpulkan bahwa [variabel] adalah ..."; (b) "Faktor-Faktor yang Mempengaruhi [Variabel]" memuat 1 paragraf pengantar bersitasi + daftar faktor bernomor dari 2–3 SUMBER (jurnal/buku) tahun 2022–2026, sebutkan nama sumbernya, dan WAJIB menyertakan variabel-variabel penelitian ini sebagai salah satu faktor; (c) "Dimensi dan Indikator [Variabel]" memuat pengantar bersitasi + TEPAT SATU sumber (jurnal/buku tahun 2022–2026) yang memiliki 2–6 DIMENSI; daftar dimensi bernomor, tiap dimensi diukur dengan 2–4 INDIKATOR berhuruf a., b., c., d., lalu ditutup paragraf sintesis operasional "Secara operasional, [variabel] dalam penelitian ini diukur melalui dimensi ...". Nama variabel di setiap sub-sub disesuaikan dengan judul tesis. DILARANG memakai definisi/faktor/dimensi dari sumber di luar daftar mesin referensi.\n` +
    `2.2 Hasil Penelitian yang Relevan: Sajikan TABEL 2.1 Hasil Penelitian yang Relevan berisi SELURUH jurnal pada daftar MESIN REFERENSI (3 jurnal unik per hipotesis; total 3 × jumlah hipotesis — untuk model ini 21 jurnal) dengan TEPAT 5 kolom: "No | Peneliti, Tahun, Judul | Persamaan | Perbedaan | Hasil" — kolom Persamaan memuat kesamaan variabel/metode dengan penelitian ini, kolom Perbedaan memuat perbedaan (objek, periode, model, atau hasil); diawali 1 paragraf pengantar singkat; WAJIB ditutup 1-2 paragraf NARASI NOVELTY yang menyimpulkan posisi dan orisinalitas penelitian saat ini dibanding SELURUH riset terdahulu tersebut (research gap yang menjustifikasi model mediasi ini).\n` +
    `2.3 Kerangka Berpikir: Uraikan 7 alur keterkaitan logis model mediasi SATU PER SATU bernomor 1-7 dengan argumentasi teoretis tiap alur: (1) X1 terhadap M, (2) X2 terhadap M, (3) X1 terhadap Y, (4) X2 terhadap Y, (5) M terhadap Y, (6) peran mediasi M pada pengaruh X1 terhadap Y, (7) peran mediasi M pada pengaruh X2 terhadap Y. Akhiri dengan kalimat "Kerangka berpikir tersebut disajikan pada Gambar berikut." lalu BAGAN TEKS kerangka berpikir model mediasi (X1, X2 -> M -> Y) terstruktur kotak dan panah →.\n` +
    `2.4 Hipotesis Penelitian: 1 paragraf pembuka singkat, lalu Rumuskan TEPAT 7 HIPOTESIS KERJA TERARAH (H1 s.d H7), masing-masing DIDAHULUI 1 paragraf singkat SINTESIS TEORITIS (teori dari 2.1 + bukti empiris ringkas dari 2.2 yang mendukung arah pengaruh): H1 (X1->Y positif signifikan), H2 (X2->Y positif signifikan), H3 (X1->M positif signifikan), H4 (X2->M positif signifikan), H5 (M->Y positif signifikan), H6 (X1 berpengaruh terhadap Y melalui M sebagai variabel intervening), H7 (X2 berpengaruh terhadap Y melalui M sebagai variabel intervening).\n`;
  const struktur2 = isTridinanti ? struktur2Tridinanti : (kuant
    ? `Struktur wajib BAB II: 2.1 Landasan Teori — untuk SETIAP konstruk/variabel penelitian buat sub-sub BERTINGKAT 5 tingkat dengan pola: "2.1.1.1 Teori yang Mendasari <variabel>", "2.1.1.2 Pengertian <variabel>", "2.1.1.3 Dimensi <variabel>", "2.1.1.4 Indikator <variabel>", "2.1.1.5 Faktor-Faktor yang Memengaruhi <variabel>" (sub-sub berikutnya lanjut 2.1.2, 2.1.3, dst.); 2.2 Kerangka Teori; 2.3 Hubungan Antar Variabel (satu sub tiap pasangan hubungan termasuk mediasi); 2.4 Penelitian Terdahulu; 2.5 Kerangka Berpikir; 2.6 Hipotesis.\nWAJIB: sub 2.4 Penelitian Terdahulu berupa TABEL markdown persis kolom "No | Nama (Tahun) | Judul | Hasil | Gap" berisi 10 penelitian terdahulu nyata dari referensi yang relevan (1 paragraf penjelasan pendahulu tabel juga boleh).\n`
    : `Struktur wajib ${((v.bab2 && v.bab2.judul.toUpperCase()) || 'BAB II')}: ${subsNum('bab2').join(', ')}.\n${catatan2[vk] || ''}`);
  const nBagan = nomorSub('bab2', 'kerangka_berpikir');
  const baganNote = nBagan
    ? (ekstra.bagan === 'kirim' && ekstra.baganTeks
      ? `${nBagan} Kerangka Berpikir: ikuti DESKRIPSI bagan dari penulis berikut, jadikan urutan kotak/panahnya (sajikan sebagai blok teks terstruktur pakai karakter → dan baris per kotak):\n${String(ekstra.baganTeks).slice(0, 800)}\n`
      : `${nBagan} Kerangka Berpikir: akhiri sub-bagian ini dengan BAGAN TEKS terstruktur (baris per kotak, hubungkan dengan →, sebutkan X1, X2, Z, Y sesuai variabel judul) setelah paragraf penjelasan, lalu kalimat "Kerangka berpikir tersebut disajikan pada gambar berikut." sebelum blok bagan.\n`)
    : '';
  const populasiNote = (() => {
    if (!kuant) return ''; // rumus Slovin/Lemeshow khas survei kuantitatif
    if (ekstra.takDiketahui) return `Populasi: TOTAL populasi tidak diketahui — gunakan rumus Lemeshow untuk menentukan besar sampel.\n`;
    const angka = parseInt(String(ekstra.populasi ?? '').replace(/\D/g, ''), 10);
    // Sampel/populasi < 100 → sampling jenuh tanpa rumus (permintaan owner); ≥ 100 → Slovin
    if (angka && angka < 100) return `Populasi/sampel: ${angka} — KURANG DARI 100: gunakan SAMPLING JENUH (sensus/census) — seluruh anggota populasi menjadi sampel, TANPA rumus; JANGAN memakai rumus Slovin. Sebutkan alasannya: populasi kecil sehingga seluruh anggota dapat diambil.\n`;
    if (angka) return `Populasi: ${angka} (besaran sesuai satuan objek pada judul) — hitung besar sampel dengan rumus Slovin, tingkat kesalahan (e) 5%.\n`;
    return `Sampel: bila penulis menyebut jumlah populasi/sampel KURANG DARI 100 → gunakan SAMPLING JENUH (seluruh populasi jadi sampel, tanpa rumus); bila 100 atau lebih → hitung besar sampel dengan rumus Slovin, tingkat kesalahan (e) 5%.\n`;
  })();
  const desainNote = ekstra.desain ? `Jenis/desain penelitian: ${ekstra.desain} — sebutkan dan kembangkan alasannya di ${(v.bab3 && (nomorSub('bab3', 'jenis_desain_penelitian') || nomorSub('bab3', 'teknik_analisis'))) || '3.1'}.\n` : '';
  const softwareNote = ekstra.software ? `Software analisis: ${ekstra.software} — sebutkan pada ${(v.bab3 && nomorSub('bab3', 'analisis_spss')) || (v.bab3 && nomorSub('bab3', 'teknik_analisis')) || '3.5'} Teknik Analisis Data.\n` : '';

  const catatan3: Record<string, string> = {
    kualitatif: `Pada Subjek & Informan: teknik sampling (purposive/snowball) + besaran & karakteristik. Pada Teknik Pengumpulan Data: observasi, wawancara mendalam, dokumentasi. Pada Teknik Analisis Data: alur Miles & Huberman (reduksi data → penyajian data → penarikan kesimpulan). Pada Uji Keabsahan Data: credibility (triangulasi, member checking, audit trail), transferability, dependability, confirmability.\n`,
    ptk: `Uraikan model PTK (mis. Kemmis & McTaggart): siklus perencanaan → tindakan → observasi → refleksi, minimal 2 siklus; instrumen: lembar observasi & rubrik penilaian; analisis: kualitatif deskriptif + kuantitatif sederhana (rata-rata, persentase); sertakan indikator keberhasilan.\n`,
    pustaka: `Sumber data primer & sekunder; teknik pengumpulan: telaah dokumen/kepustakaan (katalog, indeks, basis data daring); analisis: klasifikasi, reduksi, penyajian, penarikan kesimpulan; keabsahan: kelengkapan, konsistensi, objektivitas.\n`,
    hukum_normatif: `Metode yuridis normatif deskriptif-analitis: bahan hukum primer (peraturan, putusan), sekunder (buku, jurnal), tersier (kamus, ensiklopedia); teknik: studi pustaka & penafsiran hukum; penarikan kesimpulan deduktif.\n`,
    hukum_empiris: `Metode yuridis empiris (sosiolegal): lokasi & waktu penelitian, populasi/sampel/informan, wawancara mendalam & observasi, keabsahan triangulasi + member checking, etika penelitian (persetujuan responden, kerahasiaan data).\n`,
    rnd: `Model pengembangan (4D/5D: define → design → develop → desploy/disseminate) dengan uraian tiap tahap; validasi ahli (face & content validity); uji coba skala kecil lalu luas; instrumen berupa lembar validasi ahli.\n`,
    eksakta: `Perancangan pengujian: alat & bahan/dataset, prosedur eksperimen, variabel & metrik evaluasi (akurasi, presisi, MSE, dll. sesuai topik), analisis data dengan tabel/grafik hasil uji.\n`,
  };
  const nDef = nomorSub('bab3', 'definisi_operasional');
  const nKumpul = nomorSub('bab3', 'teknik_pengumpulan');
  const nAna = nomorSub('bab3', 'analisis_spss') || nomorSub('bab3', 'teknik_analisis');
  const nJad = nomorSub('bab3', 'jadwal_penelitian');
  const ganttKal = nJad
    ? `sub ${nJad} Jadwal Penelitian berupa TABEL GANTT bulanan — kolom "No | Kegiatan | Januari ${tahun} | Februari ${tahun} | Maret ${tahun} | April ${tahun} | Mei ${tahun} | Juni ${tahun}" dengan tanda X pada bulan berjalan.`
    : '';
  const struktur3Tridinanti = `Susun BAB III METODE PENELITIAN untuk TESIS MAGISTER MANAJEMEN UNIVERSITAS TRIDINANTI dengan TEPAT 6 sub-bagian berurutan:\n` +
    `3.1 Tempat dan Waktu Penelitian: Lokasi objek riset (instansi di Palembang/Sumatera Selatan) dan TABEL 3.1 Jadwal Pelaksanaan Penelitian bulanan (Gantt Chart) — kolom "No | Kegiatan | [Nama Bulan] ..." dengan tanda X pada bulan berjalan.\n` +
    `3.2 Populasi dan Sampel: Uraikan dengan SUB-SUB "3.2.1 Populasi" (definisi populasi + besar populasi seluruh pegawai di objek penelitian) dan "3.2.2 Sampel" (definisi sampel + teknik sampling: Sampling Jenuh/sensus bila populasi ≤ 100 orang tanpa rumus, atau rumus Slovin bila > 100 orang dengan tingkat kesalahan e = 5% lengkap dengan rumus dan hasil perhitungannya).\n` +
    `3.3 Variabel dan Definisi Operasional: Uraikan ${1 + (nmZ ? 1 : 0) + petaV.x.length} variabel penelitian dengan URUTAN WAJIB: ${daftarVar33} — satu per satu; tiap variabel memuat bagian "Definisi Konseptual" dan "Definisi Operasional"; WAJIB disertai TABEL KISI-KISI INSTRUMEN per variabel dengan TEPAT 4 kolom "No | Dimensi | Indikator | No. Butir Pernyataan". DIMENSI & INDIKATOR WAJIB SAMA dengan yang ditulis di Bab II dan berasal dari sumber DIMENSI & INDIKATOR pada MESIN REFERENSI (2–6 dimensi per variabel; 2–4 indikator per dimensi); jumlah butir = jumlah indikator. DILARANG mengarang dimensi/indikator baru.\n` +
    `3.4 Instrumen Penelitian: Jelaskan sumber data (Data Primer berupa kuesioner skala Likert 5 poin; Data Sekunder berupa profil instansi dan laporan kinerja), teknik pengumpulan data (kuesioner, observasi, wawancara, dokumentasi), serta skala Likert dengan skoring (Sangat Setuju = 5, Setuju = 4, Kurang Setuju = 3, Tidak Setuju = 2, Sangat Tidak Setuju = 1) beserta TABEL SKORING (Tabel 3.x Skala Likert).\n` +
    `3.5 Teknik Analisis Data: Structural Equation Modeling berbasis Partial Least Squares (PLS-SEM) menggunakan Software SmartPLS. Uraikan 2 tahap pengujian: (1) Evaluasi Measurement Model (Outer Model): Convergent Validity (Outer Loading >= 0.70 & AVE >= 0.50), Discriminant Validity (Cross Loading, Fornell-Larcker, HTMT < 0.90), Construct Reliability (Composite Reliability >= 0.70 & Cronbach Alpha >= 0.70); (2) Evaluasi Structural Model (Inner Model): R-Square (R²), F-Square (f²), Q-Square (Q²), Bootstrapping 5.000 subsamples (t-hitung > 1.96, p < 0.05) untuk uji koefisien jalur H1-H5, serta Specific Indirect Effects untuk pengujian mediasi intervening H6 & H7.\n` +
    `3.6 Pengujian Hipotesis: Jelaskan teknik pengujian hipotesis dengan Bootstrapping (5.000 subsamples) yang menghasilkan nilai Original Sample, T-Statistics, dan P-Values; sajikan TABEL KRITERIA KEPUTUSAN UJI STATISTIK (Tabel 3.x) dengan kolom "No | Uji | Nilai T-Hitung | Nilai P-Values | Keputusan" (T-Hitung > 1.96 dan P-Values < 0.05 → H0 ditolak/H diterima, sebaliknya → H0 diterima/H ditolak).\n`;
  const struktur3 = isTridinanti ? struktur3Tridinanti : (kuant
    ? `Struktur wajib BAB III: ${(v.bab3 ? v.bab3.subs : []).map((s, i) => {
        const n = `3.${i + 1} ${s.label}`;
        if (s.key === 'teknik_pengumpulan') return `${n} (sub ${nKumpul}.1 Kuesioner dengan sub per variabel)`;
        if (s.key === 'analisis_spss') return `${n} (${nAna}.1 Uji Validitas, ${nAna}.2 Uji Reliabilitas, ${nAna}.3 Uji Asumsi Klasik — ${nAna}.3.1 Normalitas, ${nAna}.3.2 Multikolinearitas, ${nAna}.3.3 Heteroskedastisitas, ${nAna}.4 Analisis Regresi Linear Berganda — ${nAna}.4.1 Uji t, ${nAna}.4.2 Uji F, ${nAna}.4.3 Koefisien Determinasi R², ${nAna}.5 Uji Mediasi (Path Analysis))`;
        return n;
      }).join(', ')}.\nWAJIB TABEL: (a) sub ${nDef} Definisi Operasional berupa TABEL markdown persis 7 kolom "Variabel | Definisi Konseptual | Definisi Operasional | Dimensi | Indikator | Skala Pengukuran | Sumber" (satu baris per variabel);${ganttKal ? ` (b) ${ganttKal}` : ''}\n`
    : `Struktur wajib ${((v.bab3 && v.bab3.judul.toUpperCase()) || 'BAB III')}: ${subsNum('bab3').join(', ')}.\n${catatan3[vk] || ''}${ganttKal ? `WAJIB TABEL: ${ganttKal}\n` : ''}`);

  const catatan4: Record<string, string> = {
    kualitatif: `Sajikan data per tema hasil wawancara/observasi (boleh kutipan informan), Triangulasi & Keabsahan Temuan memuat triangulasi teknik/sumber/waktu + member checking, Pembahasan mengaitkan temuan dengan teori Bab II.`,
    ptk: `Deskripsi kondisi awal & hasil tiap siklus (nilai rata-rata, ketuntasan, indikator), Perbandingan Antar-Siklus, lalu Pembahasan mengapa tindakan berhasil/perlu diperbaiki.`,
    pustaka: `Penyajian data kajian per topik, Analisis Data berupa sintesis sistematis, Pembahasan mengaitkan dengan landasan teori Bab II.`,
    hukum_normatif: `Analisis per pasal & putusan: pengaturan hukum, permasalahan, kelemahan, lalu konsep pembaruan hukum yang diajukan.`,
    hukum_empiris: `Gambaran lokasi & subjek, pelaksanaan hukum di lapangan, analisis tiap rumusan masalah, faktor pendukung/penghambat, upaya penyelesaian, efektivitas hukum, temuan penelitian.`,
    rnd: `Pembahasan hasil pengembangan: produk/jurus pengembangan, hasil validasi ahli, hasil uji coba — kaitkan dengan kebutuhan & teori Bab II.`,
    eksakta: `Deskripsi data uji, implementasi/eksperimen, Hasil Pengujian dalam tabel/grafik, Pembahasan dibandingkan tolok ukur & literatur.`,
  };
  const adaAgenda = v.bab5 && v.bab5.subs.some((s) => s.key === 'agenda_penelitian');
  const struktur4Tridinanti = `Susun BAB IV HASIL ANALISIS DAN PEMBAHASAN untuk TESIS MAGISTER MANAJEMEN UNIVERSITAS TRIDINANTI dengan TEPAT 2 sub-bagian besar berurutan (4.1 dan 4.2). Sub-sub di dalamnya bukan sub-bab bernomor, melainkan JUDUL BAGIAN TEBAS (bold) berupa paragraf/heading dalam teks:\n` +
    `4.1 Hasil Analisis: sajikan seluruh hasil olah data SmartPLS berurutan dengan judul tebal per bagian: "Deskriptif Data Demografis Responden" (Tabel 4.1 Distribusi Responden berdasarkan Jenis Kelamin; Tabel 4.2 berdasarkan Usia; Tabel 4.3 berdasarkan Pendidikan Terakhir — kolom Frekuensi & Persentase, diiringi narasi pembahasan tiap tabel); "Analisis Statistik Deskriptif" (Tabel 4.4 Kategori Jawaban Responden & Tabel 4.5 mean/kategori per variabel X1, X2, M, Y); "Analisis Statistik Inferensial" yang memuat: (a) Analisis Outer Model — Convergent Validity (Tabel Outer Loading dan Tabel AVE > 0.50), Discriminant Validity (Tabel Akar Kuadrat AVE/Fornell-Larcker dan Tabel HTMT < 0.90), Uji Reliabilitas (Tabel Cronbach Alpha & Composite Reliability >= 0.70); (b) Analisis Inner Model — R-Square (Tabel R2 beserta interpretasi), F-Square (Tabel f2) dan Path Coefficients; (c) Uji Hipotesis — Bootstrapping 5.000 subsamples dengan Tabel Pengaruh Langsung (Original Sample, T-Statistics, P-Values, Status H1-H5), Tabel Pengaruh Tidak Langsung/Indirect Effect (mediasi H6-H7), serta persamaan struktural model. SELURUH TABEL format akademik terbuka (open-border tanpa garis vertikal, Judul Tabel di atas dan Sumber di bawah); setiap tabel diiringi narasi interpretasi.\n` +
    `4.2 Pembahasan Hasil: Bahas tuntas SELURUH 7 HIPOTESIS (H1 sampai H7) di bawah judul tebal masing-masing hipotesis, tiap hipotesis minimal 4 paragraf dengan WAJIB FORMULA 4 PILAR:\n` +
    `  - Pilar 1: Fakta Hasil Statistik Empiris (nilai beta, t-stat > 1.96, p-val < 0.05, status diterima).\n` +
    `  - Pilar 2: Besaran Pengaruh (effect size f2 dan kontribusi R2) serta konfirmasi Grand Theory yang mendasari hubungan variabel.\n` +
    `  - Pilar 3: Komparasi Dukungan Riset Terdahulu (sebutkan nama peneliti dan tahun jurnal sejalan; bila berbeda hasil, bahas sebagai Research Gap).\n` +
    `  - Pilar 4: Analisis Fenomena Faktual Lapangan (kondisi nyata operasional di instansi objek penelitian).\n`;
  const struktur4 = isTridinanti ? struktur4Tridinanti : (kuant
    ? `Susun BAB IV HASIL DAN PEMBAHASAN (deskripsi data, hasil analisis, pembahasan dikaitkan teori Bab II). Sub-bagian urut sesuai struktur: ${subsNum('bab4').join(', ')}.\n`
    : `Susun ${((v.bab4 && v.bab4.judul.toUpperCase()) || 'BAB IV')} dengan sub-bagian urut TEPAT: ${subsNum('bab4').join(', ')} — ${catatan4[vk] || 'sajikan hasil per sub-bagian lalu pembahasan dikaitkan teori Bab II.'}\n`);
  const struktur5Tridinanti = `Susun BAB V KESIMPULAN, IMPLIKASI DAN SARAN untuk TESIS MAGISTER MANAJEMEN UNIVERSITAS TRIDINANTI dengan TEPAT 3 sub-bagian berurutan:\n` +
    `5.1 Kesimpulan: TEPAT 7 BUTIR KESIMPULAN BERNOMOR 1 S.D 7 yang menjawab 7 rumusan masalah dan hipotesis penelitian secara padat dan tegas (menyebutkan status diterima/tidaknya hipotesis serta arah pengaruh — TANPA mewajibkan angka koefisien).\n` +
    `5.2 Implikasi Kebijakan: Uraikan implikasi kebijakan strategis bagi manajemen instansi objek penelitian (bukan implikasi teoritis terpisah). Sajikan TEPAT 4 KEBIJAKAN BERNOMOR, tiap kebijakan diawali JUDUL KEBIJAKAN yang tegas (mis. "Restrukturisasi Sistem Motivasi Kerja", "Transformasi Pendisiplinan Kerja", "Penguatan ${nmZ || 'Variabel Mediasi'}", "Optimalisasi ${nmY} Berbasis Target"), lalu diikuti 2 butir penjelasan bernomor a., b. berisi langkah operasional dan dampak yang diharapkan.\n` +
    `5.3 Saran: Uraikan dua judul tebal: "Saran Praktis" (dibagi "Bagi Instansi Objek Penelitian" dan "Bagi Pegawai") dan "Saran Akademis" (bagi peneliti selanjutnya: eksplorasi variabel/model baru, perluasan objek, pendekatan mixed-method).\n`;
  const struktur5 = isTridinanti ? struktur5Tridinanti : (kuant
    ? `Susun BAB V PENUTUP (kesimpulan menjawab rumusan masalah + saran praktis/metodologis). Sub-bagian urut: ${subsNum('bab5').join(', ')}${adaAgenda ? ' — Agenda Penelitian Lanjutan berisi arah penelitian berikutnya berbasis keterbatasan penelitian' : ''}.\n`
    : `Susun ${((v.bab5 && v.bab5.judul.toUpperCase()) || 'BAB V')} dengan sub-bagian urut: ${subsNum('bab5').join(', ')} — Simpulan menjawab rumusan masalah satu per satu; Saran praktis/teknis/akademis${adaAgenda ? '; Agenda Penelitian Lanjutan berisi arah penelitian berikutnya berbasis keterbatasan penelitian' : ''}.\n`);
  const s6 = subsNum('lampiran');
  const strukturLTridinanti = `Susun LAMPIRAN TESIS MAGISTER MANAJEMEN dengan SATU sub-bagian saja: 6.1 Lembar Kuesioner Penelitian (TABEL markdown persis 7 kolom "NO | PERNYATAAN | SS | S | KS | TS | STS" — SS Sangat Setuju, S Setuju, KS Kurang Setuju, TS Tidak Setuju, STS Sangat Tidak Setuju; sertakan petunjuk pengisian + skoring SS=5, S=4, KS=3, TS=2, STS=1; pernyataan dikelompokkan PER VARIABEL — ${daftarVarLamp} — diturunkan dari dimensi & indikator yang SAMA dengan kisi-kisi Bab II/III (sumber DIMENSI & INDIKATOR pada MESIN REFERENSI); jumlah butir = jumlah indikator; kolom SS–STS DIKOSONGKAN sebagai ruang isian responden). DILARANG menambah sub-bagian lain: tanpa hasil SmartPLS/SPSS, tanpa tabulasi jawaban, tanpa laporan Turnitin, dan tanpa data/angka fiktif apa pun.\n`;
  const strukturLKuant = kuant
    ? `Sub-bagian urut TEPAT: ${s6.join(' dan ')} — (a) sub Kisi-Kisi Penelitian memuat TABEL markdown TEPAT 4 kolom "No | Dimensi | Indikator | No. Butir Pernyataan" untuk SETIAP variabel (X1, X2, dan Y); jumlah butir & kode butir WAJIB persis sama dengan kisi-kisi pada sub 3.3 Bab III; (b) sub Pernyataan Kuisioner memuat petunjuk pengisian + skoring (Sangat Setuju = 5, Setuju = 4, Kurang Setuju = 3, Tidak Setuju = 2, Sangat Tidak Setuju = 1) lalu TABEL markdown TEPAT 7 kolom "NO | PERNYATAAN | SS | S | KS | TS | STS" dengan pernyataan bernomor urut per variabel (X1, X2, dan Y) dan kolom SS–STS DIKOSONGKAN sebagai ruang isian responden.\n`
    : '';
  const strukturL = isTridinanti ? strukturLTridinanti : (kuant
    ? strukturLKuant
    : (s6.length
      ? `Sub-bagian urut: ${s6.join(', ')} — tiap sub diisi instrumen penelitian NYATA sesuai labelnya (kisi-kisi, pedoman/lembar observasi-keahlian, pernyataan responden, lembar validasi) yang diturunkan dari kajian pustaka dan metode artikelmu, gunakan tabel Markdown bila membantu.\n`
      : ''));

  // TARGET KEDALAMAN — patokan panjang dari hasil terukur referensi mantrariset
  // (Bab I 33rb, Bab II 56rb, Bab III 41rb karakter; uji 6 Okt 2026). Tanpa target
  // eksplisit model menulis "cukup" dangkal (Bab III kita cuma 12rb / 29% paritas).
  const target1 = `TARGET KEDALAMAN (wajib — jangan berhenti sebelum tercapai): total BAB I minimal 25.000 karakter; sub pertama (latar belakang/pendahuluan) sendiri minimal 12.000 karakter dengan alur umum → khusus → fokus penelitian, tiap paragraf ada sitasi bila memakai angka/temuan; sub lain ditulis mendalam, bukan ringkasan. LARANGAN KERAS BAB I: DILARANG menyitasi buku metodologi penelitian (seperti Sugiyono, Arikunto, Creswell, Sekaran, Ghozali, Moleong, Nazir, dll.) di Bab I / Latar Belakang — buku metodologi HANYA untuk Bab III; sitasi di Bab I wajib murni artikel jurnal ilmiah terkait topik penelitian dan data/regulasi resmi.\n`;
  const target2 = isTridinanti
    ? `TARGET KEDALAMAN (wajib — jangan berhenti sebelum tercapai): total BAB II minimal 45.000 karakter (15-25 halaman); sub 2.1 Kajian Teoritis minimal 30.000 karakter — tiap sub-sub variabel (2.1.1 Y, 2.1.2 Z, 2.1.3 X1, 2.1.4 X2) memuat TEPAT 5 definisi dari jurnal + TEPAT 5 definisi dari buku (buku wajib dari daftar referensi jurnal mesin referensi) + sintesis, sub Faktor-Faktor memakai 2–3 sumber (jurnal/buku) tahun 2022–2026, dan sub Dimensi dan Indikator memakai 1 sumber dengan 2–6 dimensi + 2–4 indikator per dimensi + paragraf sintesis operasional; sub 2.2 memuat SELURUH jurnal daftar mesin referensi (21 jurnal) pada tabel + narasi novelty penutup; sub 2.3 uraikan 7 alur logis satu per satu + bagan; sub 2.4 tiap hipotesis didahului paragraf sintesis teoritis.\n`
    : kuant
    ? `TARGET KEDALAMAN (wajib): total BAB II minimal 40.000 karakter; tiap konstruk/variabel pada 2.1 dibuka 5 tingkat, tiap tingkat 300–500 kata dengan penjelasan BERBEDA (dilarang mengulang kalimat sama); tabel 2.4 minimal 10 studi; tiap hipotesis bernomor H1, H2, … + 1 paragraf justifikasi teoretis.\n`
    : `TARGET KEDALAMAN (wajib): total BAB II minimal 35.000 karakter; tiap teori utama diuraikan rinci (definisi, dimensi, penerapan pada topik penelitianmu) — bukan ringkasan; tabel penelitian terdahulu tetap minimal 6 studi.\n`;
  const target3 = isTridinanti
    ? `TARGET KEDALAMAN (wajib): total BAB III minimal 30.000 karakter; sub 3.1 Tempat dan Waktu memuat lokasi + Tabel 3.1 Jadwal (Gantt); sub 3.2 Populasi dan Sampel bertingkat 3.2.1 Populasi dan 3.2.2 Sampel dengan rumus Slovin lengkap; sub 3.3 Variabel dan Definisi Operasional memuat definisi konseptual dan operasional tiap variabel dengan urutan (Y, Z, X1, X2) dan tabel kisi-kisi instrumen per variabel (No | Dimensi | Indikator | No. Butir); sub 3.4 Instrumen memuat sumber data, skala Likert, dan Tabel Skoring; sub 3.5 Teknik Analisis Data memuat tahap Outer Model dan Inner Model lengkap rumus; sub 3.6 Pengujian Hipotesis memuat Tabel Kriteria Keputusan Uji.\n`
    : kuant
    ? `TARGET KEDALAMAN (wajib): total BAB III minimal 30.000 karakter; sub Kuesioner bertingkat PER VARIABEL (3.4.1 X1, 3.4.2 X2, …): tiap variabel memuat definisi operasional, 4–6 indikator, dan contoh butir pernyataan skala Likert 1–5 (≥5 butir nyata per variabel); sub Teknik Analisis bertingkat per tahap (validitas → reliabilitas → asumsi klasik → regresi → uji t/F → R² → mediasi) dengan langkah + rumus lengkap (termasuk Slovin/Lemeshow bila ada populasi).\n`
    : `TARGET KEDALAMAN (wajib): total BAB III minimal 25.000 karakter; tiap sub diuraikan rinci sesuai catatan varian (instrumen, prosedur pengumpulan, analisis, keabsahan) — bukan ringkasan.\n`;
  const target4 = isTridinanti
    ? `TARGET KEDALAMAN (wajib): total BAB IV minimal 30.000 karakter; sub 4.1 Hasil Analisis minimal 16.000 karakter (seluruh tabel demografi, deskriptif, outer model, inner model, uji hipotesis + narasi tiap tabel); sub 4.2 Pembahasan Hasil minimal 14.000 karakter (7 hipotesis, tiap hipotesis minimal 4 paragraf formula 4 pilar).\n`
    : `TARGET KEDALAMAN: 15.000–30.000 karakter — sajikan tiap sub mendalam (data/temuan + analisis), bukan ringkasan.\n`;
  const target5 = `TARGET KEDALAMAN: minimal 7.000 karakter — simpulan menjawab rumusan satu per satu, saran terperinci.\n`;
  const targetL = isTridinanti
    ? `TARGET KEDALAMAN: minimal 9.000 karakter — HANYA 6.1 Lembar Kuesioner; seluruh butir pernyataan X1, X2, Z, dan Y harus nyata/lengkap, bukan contoh singkat. JANGAN menulis 6.2 atau sub-bagian lain.\n`
    : `TARGET KEDALAMAN: minimal 9.000 karakter — isi tiap sub LEMBAR LENGKAP (kuesioner/tabulasi berisi seluruh butir nyata, bukan contoh singkat), bukan sekadar judul sub-bab kosong.\n`;
  // Konteks kisi-kisi Bab 3.3 → jamin kecocokan butir kuesioner = jumlah indikator (item 8)
  const kisiKonteks = (() => {
    if (bab !== 'lampiran') return '';
    const b3 = String(p?.content?.bab3 || '');
    const mul = b3.search(/^3\.3\s+\S/m);
    if (mul < 0) return '';
    const sisa = b3.slice(mul);
    const akhir = sisa.search(/^3\.4\s+\S/m);
    // Cap 9000 lama MEMOTONG kisi-kisi: bagian 3.3 bisa ±16.000 kar (Budaya Kerja
    // Digital & Work Overload ada di luar window) → kode item terpotong, lampiran
    // mengarang kode sendiri (KD01 alih-alih BKD01). Cap dinaikkan agar seluruh
    // 3.3 muat; tetap dibatasi 24.000 kar sebagai pengaman bila 3.3 raksasa.
    return (akhir > 0 ? sisa.slice(0, akhir) : sisa).slice(0, 24000);
  })();

  // GUARDRAIL Bab IV (gap #5): sumber angka = olahData (prioritas) → tabulasi → tempelan.
  // Catatan selalu terpasang bila data ada; generate sendiri DIBLOKIR di endpoint bila kosong.
  const tabulasiNote = bab === 'bab4' ? dataBab4Note(p) : '';

  const map: Record<string, string> = {
    bab1: `${struktur1}${target1}${blokPool}Judul: karya berikut.\n${base}${ref}\n${wajib}${fenomena}Tulis akademik formal Indonesia, siap tempel ke Word.\n${scopeNote}${outlineNote}${SITASI}${SITASI_KUTIP}`,
    bab2: `${struktur2}${target2}${baganNote}${blokPool}Judul: karya berikut.\n${base}${ref}\n${scopeNote}${outlineNote}${SITASI}${SITASI_KUTIP}`,
    bab3: `${struktur3}${target3}${populasiNote}${desainNote}${softwareNote}${blokPool}${konteksDimensiNote}Judul: karya berikut.\n${base}${ref}\nIkuti kaidah metodologi standar Indonesia.\n${scopeNote}${outlineNote}${SITASI}${SITASI_KUTIP}`,
    bab4: `${struktur4}${target4}${tabulasiNote}${base}${ref}\nGunakan tabel Markdown bila perlu.\n${scopeNote}${outlineNote}${SITASI}${SITASI_KUTIP}`,
    bab5: `${struktur5}${target5}${base}${ref}\n${scopeNote}${outlineNote}${SITASI}${SITASI_BAB5}`,
    lampiran: `Susun LAMPIRAN ${p.jenis === 'disertasi' ? 'disertasi' : (p.jenis === 'tesis' || p.jenis === 'tesis_tridinanti') ? 'tesis' : 'skripsi'} (bab penunjang setelah Bab V).\n${targetL}${blokPool}${konteksDimensiNote}${base}${ref}\n${strukturL}${kisiKonteks ? `KONTEKS WAJIB — KISI-KISI DARI BAB 3.3 (jumlah butir & kode item di Lampiran 6.1 WAJIB persis mengikuti indikator di sini):\n${kisiKonteks}\n` : ''}${strukturL ? '' : `Isinya diturunkan dari kajian pustaka dan metode artikelmu: ${p.metode === 'Kualitatif'
      ? 'kisi-kisi wawancara/pedoman wawancara, daftar informan, contoh transkrip, lembar observasi'
      : 'kisi-kisi kuisioner, daftar pernyataan per indikator skala Likert, contoh lembar jawaban responden'} serta Lembar Pernyataan/Afirasi. Susun per bagian bernomor 6.1, 6.2, dst. gunakan tabel Markdown bila membantu.\n`}${scopeNote}${outlineNote}${SITASI}${SITASI_KUTIP}`,
  };
  // Arahan dari Dashboard Admin (targeted per bab + per sub-bab) — aditif.
  const arahanAdmin = arahanSubUntukBab((v[bab] && v[bab].subs) || []) + arahanPrompt(bab);
  return terapkanRentangTahun((map[bab] || map.bab1) + arahanAdmin, p);
}

/* =====================================================================
 * SAMBUNGAN BAB (anti-duplikasi).
 * Bila output berhenti sebelum target panjang (finishReason MAX_TOKENS /
 * kuota), dulu disambung dengan mengirim ULANG `babPrompt` LENGKAP + penanda
 * "=== LANJUTAN ===". Karena babPrompt memuat seluruh spesifikasi struktur,
 * model justru MENULIS ULANG bab dari awal (cacat: 1.1–1.7 lalu 1.1–1.7 lagi).
 * Sekarang sambungan: (1) hanya dipicu bila sub-bab wajib BELUM lengkap, dan
 * (2) memakai prompt RINGKAS tanpa struktur penuh agar model benar-benar
 * melanjutkan, bukan mengulang.
 * ===================================================================== */
function subsAktifBab(bab: string, p: any) {
  const v = varianFor(p);
  const subs = (v[bab] && v[bab].subs) || [];
  // Lampiran Tridinanti hanya 6.1 — jangan biarkan logika sambung memaksa 6.2–6.5.
  if (bab === 'lampiran' && p?.jenis === 'tesis_tridinanti') return subs.slice(0, 1);
  return subs;
}

function subsLengkapBab(bab: string, p: any, full: string): boolean {
  const n = NOMOR_BAB[bab] || 6;
  const subs = subsAktifBab(bab, p);
  if (!subs.length) return false;
  const t = String(full || '');
  // Heading dianggap ada bila muncul di awal baris (toleransi markdown **/#/>).
  return subs.every((_s, i) => new RegExp('^[\\s>#*]*' + n + '\\.' + (i + 1) + '[\\s.]', 'm').test(t));
}

export function perluSambungBab(bab: string, p: any, full: string, targetChars: number): boolean {
  if (targetChars <= 0) return false;
  if (String(full || '').replace(/\s/g, '').length >= targetChars * 0.95) return false;
  return !subsLengkapBab(bab, p, full);
}

export function promptLanjutanBab(bab: string, p: any, full: string, targetChars: number): string {
  const v = varianFor(p);
  const n = NOMOR_BAB[bab] || 6;
  const subs = subsAktifBab(bab, p);
  const t = String(full || '');
  const ada: string[] = [];
  const belum: string[] = [];
  subs.forEach((s, i) => {
    const nomor = `${n}.${i + 1}`;
    const re = new RegExp('^[\\s>#*]*' + n + '\\.' + (i + 1) + '[\\s.]', 'm');
    (re.test(t) ? ada : belum).push(`${nomor} ${s.label}`);
  });
  const sisa = targetChars > 0 ? Math.max(1500, targetChars - t.replace(/\s/g, '').length) : 3000;
  const ekor = t.split(/\s+/).slice(-90).join(' ');
  return (
    `LANJUTKAN penulisan ${((v[bab] && v[bab].judul) || bab).toUpperCase()} berikut ini.\n` +
    `JANGAN menulis ulang dari awal dan JANGAN mengulang judul bab, sub-bab, tabel, atau paragraf yang SUDAH ada. Sambung mengalir tepat setelah potongan terakhir di bawah.\n` +
    (ada.length ? `Sub-bab yang SUDAH ditulis (jangan diulang): ${ada.join('; ')}.\n` : '') +
    (belum.length ? `Sub-bab yang MASIH perlu ditulis (lanjutkan berurutan, penomoran nyambung): ${belum.join('; ')}.\n` : '') +
    `Target tambahan minimal ${sisa} karakter. Jangan berhenti sebelum sub-bab terakhir tuntas.\n\n` +
    `POTONGAN TERAKHIR YANG SUDAH DITULIS (sambung tepat setelahnya, jangan diulang):\n...${ekor}\n`
  );
}

/* =====================================================================
 * GUARDRAIL BAB IV (gap #5) — "no data → no Bab IV".
 * Sumber angka (prioritas): content.olahData → content.tabulasi → content.dataBab4.
 * ===================================================================== */
const MIN_DATA_BAB4 = 40; // karakter minimal agar data dianggap ada

/** Cari sumber data Bab IV pada sebuah proyek. */
export function sumberDataBab4(p: any): { ada: boolean; jenis: 'olahData' | 'tabulasi' | 'dataBab4' | null; panjang: number; ringkas: string } {
  const c = p?.content || {};
  const olah: any = c.olahData;
  const teksOlah = String(
    (olah && (olah.markdown || olah.ringkas)) || (typeof olah === 'string' ? olah : '') || ''
  );
  const kandidat: Array<['olahData' | 'tabulasi' | 'dataBab4', string]> = [
    ['olahData', teksOlah],
    ['tabulasi', String(c.tabulasi || '')],
    ['dataBab4', String(c.dataBab4 || '')],
  ];
  for (const [jenis, teks] of kandidat) {
    if (teks.trim().length >= MIN_DATA_BAB4) {
      const ringkas = jenis === 'olahData' && olah?.ringkas
        ? String(olah.ringkas)
        : teks.trim().replace(/\s+/g, ' ').slice(0, 160);
      return { ada: true, jenis, panjang: teks.length, ringkas };
    }
  }
  return { ada: false, jenis: null, panjang: 0, ringkas: '' };
}

/** Apakah bab ini wajib punya data sebelum boleh digenerate. */
function babButuhData(p: any, bab: string): boolean {
  if (bab !== 'bab4') return false;
  if (String(p?.tahap || '').toLowerCase().startsWith('proposal')) return false; // IV–V terkunci di proposal
  return true;
}

/**
 * Golongan metode untuk framing guardrail Bab IV:
 * - kualitatif  → sumber = transkrip/observasi & analisis tema (dataBab4), bukan angka SPSS
 * - campuran    → butuh angka DAN transkrip
 * - kuantitatif → sumber = olah data/angka (SPSS, tabulasi)
 */
export function golonganMetodeBab4(p: any): 'kualitatif' | 'campuran' | 'kuantitatif' {
  const v = varianMetode(p?.metode);
  if (v === 'kuantitatif' || v === 'rnd' || v === 'eksakta') return 'kuantitatif';
  if (v === 'mixed' || v === 'ptk') return 'campuran';
  return 'kualitatif'; // kualitatif, pustaka, hukum_normatif, hukum_empiris
}

/** Blok data yang disuntik ke prompt Bab IV (semua sumber, dengan aturan keras per metode). */
export function dataBab4Note(p: any): string {
  const c = p?.content || {};
  const s = sumberDataBab4(p);
  if (!s.ada) return '';
  const g = golonganMetodeBab4(p);
  const bagian: string[] = [];
  if (c.olahData?.markdown) bagian.push(`[HASIL OLAH DATA/ANGKA (SPSS)]\n${String(c.olahData.markdown).slice(0, 12000)}`);
  if (c.tabulasi) bagian.push(`[DATA TABULASI]\n${String(c.tabulasi).slice(0, 12000)}`);
  if (c.dataBab4) bagian.push(`[${g === 'kualitatif' ? 'DATA PENELITIAN (TRANSKRIP/OBSERVASI & ANALISIS TEMUAN)' : 'DATA TEMPELAN PENULIS'}]\n${String(c.dataBab4).slice(0, 12000)}`);
  const aturan = g === 'kualitatif'
    ? 'DATA PENELITIAN (milik penulis — SATU-SATUNYA sumber temuan, kutipan, dan tafsir): seluruh temuan serta kutipan informan pada Bab IV WAJIB bersumber dari data di bawah; jangan mengarang kutipan, informan, atau tema yang tidak ada; bila data tidak mencukupi, sajikan apa adanya tanpa menambah temuan fiktif.'
    : 'DATA HASIL OLAH DATA (milik penulis — SATU-SATUNYA sumber angka): seluruh angka/tabel pada Bab IV WAJIB diambil PERSIS dari data di bawah; angka yang tidak ada DILARANG dikarang; bila data tidak mencukupi suatu analisis, sajikan tanpa mengarang angka.';
  return `${aturan}\n${bagian.join('\n\n')}\n`;
}

/** Badan galat standar bila Bab IV diminta tanpa data (wording per metode). */
function galatButuhData(id: string, p?: any) {
  const g = golonganMetodeBab4(p);
  const aksiAngka = {
    olahData: `/api/projects/${id}/olah-data/spss`,
    tabulasi: `/api/projects/${id}/tabulasi`,
    dataBab4: `/api/projects/${id}/data-bab4`,
  };
  const aksiKualitatif = {
    dataBab4: `/api/projects/${id}/data-bab4`,
    tabulasi: `/api/projects/${id}/tabulasi`,
    olahData: `/api/projects/${id}/olah-data/spss`,
  };
  if (g === 'kualitatif') {
    return {
      error: 'Bab IV penelitian kualitatif memerlukan data — tempel transkrip wawancara/observasi beserta hasil analisis temanya dulu. Bab IV tidak boleh dikarang tanpa data.',
      code: 'BAB4_BUTUH_DATA',
      metode: g,
      aksi: aksiKualitatif,
    };
  }
  if (g === 'campuran') {
    return {
      error: 'Bab IV penelitian campuran (mixed) memerlukan data — siapkan angka untuk bagian kuantitatif dan transkrip/analisis tema untuk bagian kualitatif. Bab IV tidak boleh dikarang tanpa data.',
      code: 'BAB4_BUTUH_DATA',
      metode: g,
      aksi: aksiKualitatif,
    };
  }
  return {
    error: 'Bab IV memerlukan hasil olah data. Unggah/pilih data dulu (Olah Data SPSS, tabulasi, atau tempel hasil) — Bab IV tidak boleh dikarang tanpa data.',
    code: 'BAB4_BUTUH_DATA',
    metode: g,
    aksi: aksiAngka,
  };
}

/** Bab V (Penutup) hanya boleh digenerate setelah Bab IV ada — simpulan bersumber dari temuan. */
function babButuhBab4(p: any, bab: string): boolean {
  if (bab !== 'bab5') return false;
  if (String(p?.tahap || '').toLowerCase().startsWith('proposal')) return false; // IV–V terkunci di proposal
  return true;
}

/** Badan galat standar bila Bab V diminta tanpa Bab IV (422 / event error SSE). */
function galatButuhBab5(id: string, p?: any) {
  return {
    error: 'Bab V (Penutup) memerlukan Bab IV yang sudah digenerate — simpulan dan saran harus bersumber dari temuan Bab IV, bukan dikarang. Generate Bab IV lebih dulu.',
    code: 'BAB5_BUTUH_BAB4',
    bab: 'bab5',
    aksi: { bab4: `/api/projects/${id}/generate-bab-stream` },
  };
}

/**
 * Cek apakah permintaan berhak melewati guardrail lewat `?paksa=1` (atau body `paksa:true`).
 * Default MATI: hanya akun dengan `profiles.plan = 'admin'` yang boleh. Non-admin yang
 * mengirim `paksa=1` tetap kena guardrail (tidak ada eskalasi hak).
 */
async function izinPaksa(req: AuthRequest): Promise<boolean> {
  const q = req.query?.paksa;
  const b = (req.body || {}).paksa;
  const minta = q === '1' || q === 'true' || b === true || b === '1' || b === 'true';
  if (!minta || !req.userId) return false;
  try {
    const { data, error } = await db().from('profiles').select('plan').eq('id', req.userId).single();
    return !error && data?.plan === 'admin';
  } catch { return false; }
}

/**
 * Guardrail terpadu sebelum generate bab: kembalikan badan galat (dikirim sebagai
 * 422 pada REST atau event `error` pada SSE) bila belum lolos, atau null bila boleh lanjut.
 * - Bab IV butuh data (Olah Data/tabulasi/tempelan), sesuai golongan metode.
 * - Bab V butuh Bab IV sudah ada.
 * `paksa=true` (khusus admin) melewati kedua aturan — default mati.
 */
export function galatSebelumGenerate(id: string, p: any, bab: string, paksa = false): any | null {
  if (paksa) return null;
  if (babButuhData(p, bab) && !sumberDataBab4(p).ada) return galatButuhData(id, p);
  if (babButuhBab4(p, bab) && !String((p?.content || {}).bab4 || '').trim()) return galatButuhBab5(id, p);
  return null;
}

router.get('/', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const { data, error } = await db().from('projects').select('*').eq('user_id', req.userId!).order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    res.json({ items: data });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const { judul, jenis = 'skripsi', metode = 'Kualitatif', tahap = 'full', identitas = {},
      citation_style = 'APA 7th', language = 'Indonesia', min_year = null,
      ref_origin = 'semua', ref_scope = 'umum', initial_data = '',
      custom_outline = '', fetch_fenomena = true, custom_sources = [], logo = '' } = req.body || {};
    if (!judul || String(judul).trim().length < 10) return res.status(400).json({ error: 'Judul minimal 10 karakter' });
    const ident = { ...(identitas || {}) };
    if (logo) ident.logo = String(logo).slice(0, 500000);
    const { data, error } = await db().from('projects').insert({ user_id: req.userId!, judul, jenis, metode, tahap, identitas: ident,
      citation_style, language, min_year, ref_origin, ref_scope, initial_data, custom_outline, fetch_fenomena,
      custom_sources: Array.isArray(custom_sources) ? custom_sources.slice(0, 10) : [] }).select().single();
    if (error) throw new Error(error.message);
    res.json({ item: data });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const { data, error } = await db().from('projects').select('*').eq('id', String(req.params.id)).eq('user_id', req.userId!).single();
    if (error) throw new Error('Proyek tidak ditemukan');
    res.json({ item: data });
  } catch (e: any) { res.status(404).json({ error: e.message }); }
});

router.post('/:id/generate-bab', requireAuthOrKey, async (req: AuthRequest, res) => {  try {
    const id = String(req.params.id);
    const { bab } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: `bab harus salah satu: ${BAB_LIST.join(', ')}` });
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    // GUARDRAIL: Bab IV tanpa data → tolak SEBELUM potong kredit.
    const gx = galatSebelumGenerate(id, p, bab, await izinPaksa(req));
    if (gx) return res.status(422).json(gx);
    const costDiminta = biayaBab(p, bab);
    // `cost` = biaya riil yang dipotong (0 untuk admin) → refund tidak melebihkan.
    let cost = 0;
    try {
      const bayar = await consumeCredits(req.userId!, 'bab', `proyek:${id}:${bab}`, costDiminta);
      cost = bayar.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }
    const refs = await refsUntuk(p);
    const pool = await siapkanPoolReferensi(p).catch(() => null);
    let text: string;
    try {
      text = sinkronBab(bab, p, normalisasiBab(rapikanLampiranTridinanti(bab, p, await generateContent(babPrompt(bab, p, refs, {}, pool)))));
    } catch (e: any) {
      const { addCredits } = await import('../services/credits.service');
      await addCredits(req.userId!, cost, `refund:${id}:${bab}-gagal`).catch(() => {});
      throw e;
    }
    const content = sinkronTurunanBab2({ ...(p.content || {}), [bab]: text, ...(pool ? { referensiPool: pool } : {}) });
    await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ bab, text, refs });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Streaming SSE per BAB penuh (untuk Studio web).
router.post('/:id/generate-bab-stream', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, studi, force, instruksi, bagan, baganTeks, populasi, takDiketahui, desain, software } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: `bab harus salah satu: ${BAB_LIST.join(', ')}` });
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const extraStudi = bab === 'bab2' && studi ? ` Bahas ${Math.min(Math.max(parseInt(studi, 10) || 10, 5), 50)} studi terdahulu, 1 paragraf per studi.` : '';
    // Arahan penulis untuk "Generate Ulang Bab Ini" (opsional, maks 1500 karakter)
    const extraArahan = instruksi ? ` Arahan penulis (ikuti sejauh tidak melanggar aturan penulisan — struktur, sitasi, panjang): ${String(instruksi).slice(0, 1500)}` : '';
    // Pilihan interaktif (paritas referensi): bagan Bab II + input metodologi Bab III
    const ekstra: Ekstra = {
      bagan: bagan === 'kirim' ? 'kirim' : bagan === 'ai' ? 'ai' : undefined,
      baganTeks: baganTeks ? String(baganTeks).slice(0, 800) : undefined,
      populasi: populasi ? String(populasi).slice(0, 40) : undefined,
      takDiketahui: !!takDiketahui,
      desain: desain ? String(desain).slice(0, 80) : undefined,
      software: software ? String(software).slice(0, 40) : undefined,
    };
    // Tulis-ulang (Generate Ulang Bab, ?ulang=1) = 1 kredit — paritas referensi
    // (keputusan owner #2). Kecuali bab yang memang gratis (Lampiran) tetap 0.
    const costDiminta = req.query.ulang === '1' ? (biayaBab(p, bab) === 0 ? 0 : 1) : biayaBab(p, bab);
    // `cost` = biaya riil yang dipotong (0 untuk admin) → refund & pelaporan konsisten.
    let cost = 0;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    // Buka aliran segera + denyut tiap 10 detik. Tanpa ini, proxy (Cloudflare
    // Tunnel) memutus koneksi pada 100 detik saat model masih menulis.
    res.flushHeaders?.();
    const denyut = setInterval(() => { try { res.write(': menunggu\n\n'); } catch { } }, 10000);
    res.on('close', () => clearInterval(denyut));
    res.on('finish', () => clearInterval(denyut));
    const send = (ev: string, data: any) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
    if ((p.content || {})[bab] && !force) {
      send('cached', true);
      for (const w of String(p.content[bab]).split(/(\s+)/)) send('chunk', { t: w });
      send('done', { cost: 0, cached: true });
      return res.end();
    }
    // GUARDRAIL: Bab IV tanpa data → tolak lewat SSE, SEBELUM potong kredit.
    const gx = galatSebelumGenerate(id, p, bab, await izinPaksa(req));
    if (gx) { send('error', gx); return res.end(); }
    try {
      const r = await consumeCredits(req.userId!, 'bab', `proyek:${id}:${bab}`, costDiminta);
      cost = r.cost;
      send('cost', { cost });
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') { send('error', { error: e.message }); return res.end(); }
      throw e;
    }
    const refs = await refsUntuk(p);
    const pool = await siapkanPoolReferensi(p).catch(() => null);
    let full = '';
    try {
      for await (const t of generateContentStream(babPrompt(bab, p, refs, ekstra, pool) + extraStudi + extraArahan)) {
        full += t;
        send('chunk', { t: bersihTeks(t) });
      }
    } catch (e: any) {
      const { addCredits } = await import('../services/credits.service');
      await addCredits(req.userId!, cost, `refund:${id}:${bab}-stream-gagal`).catch(() => {});
      send('error', { error: e.message || 'Gagal generate' });
      return res.end();
    }
    // BAB PANJANG: streaming bisa berhenti di tengah karena batas output model
    // (finishReason MAX_TOKENS atau kuota). Deteksi output KEKURANGAN dari target
    // prompt → minta model MELANJUTKAN dari kalimat terakhir dan sambungkan,
    // hingga target (±5%) tercapai atau model menyerah (maks 4 sambungan).
    const targetChars = Number((babPrompt(bab, p, refs, ekstra, pool).match(/minimal\s?([\d.,]+)\s?k[ae]rakter/)?.[1] || '').replace(/\D/g, '')) || 0;
    let lanjut = 0;
    // Sambung HANYA bila struktur sub-bab wajib belum lengkap (anti-duplikasi).
    while (lanjut < 4 && perluSambungBab(bab, p, full, targetChars)) {
      send('lanjut', { lanjut: lanjut + 1, targetChars: full.length });
      const promptLanjut = promptLanjutanBab(bab, p, full, targetChars);
      // Lewat jalur STREAM (bukan generateContent) supaya tidak kena batas 100
      // detik Cloudflare saat menyambung bab panjang.
      let sambung = '';
      try {
        for await (const t of generateContentStream(promptLanjut)) {
          sambung += t;
          send('chunk', { t: bersihTeks(t) });
        }
      } catch { sambung = ''; }
      if (!sambung || sambung.trim().length < 50) break;
      lanjut++;
      full += '\n\n' + sambung;
    }
    const content = sinkronTurunanBab2({ ...(p.content || {}), [bab]: sinkronBab(bab, p, normalisasiBab(rapikanLampiranTridinanti(bab, p, full))), ...(pool ? { referensiPool: pool } : {}) });
    await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    send('done', { cost });
    res.end();
  } catch (e: any) {
    try { res.write(`event: error\ndata: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); } catch { /* abaikan */ }
  }
});

// ===========================================================================
// ANTREAN TUGAS (job queue) — generate bab di latar belakang + polling status.
// Kontrak respons: { status: 'menunggu'|'berjalan'|'selesai'|'gagal', progress, label }.
// Resilien: tugas tetap jalan meski tab ditutup; klien re-attach lewat GET /jobs.
// ===========================================================================
router.post('/:id/jobs/bab', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, force, ulang, studi, instruksi, bagan, baganTeks, populasi, takDiketahui, desain, software } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: `bab harus salah satu: ${BAB_LIST.join(', ')}` });
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    // `force` (dari dialog "Generate Ulang") setara `ulang` (query stream): keduanya
    // menandakan tulis ulang → biaya hanya 1 kredit, bukan biaya penuh bab.
    const rewrite = !!(force || ulang);

    // Bila bab sudah ada & bukan generate ulang → tak perlu antre.
    if ((p.content || {})[bab] && !rewrite) {
      return res.json({ ok: true, cached: true, bab, status: 'selesai', progress: 100, label: 'Sudah tersedia' });
    }

    // GUARDRAIL sebelum potong kredit.
    const gx = galatSebelumGenerate(id, p, bab, await izinPaksa(req));
    if (gx) return res.status(422).json(gx);

    // Dedup: satu tugas aktif per proyek+bab.
    const tipe = `bab:${bab}`;
    const sudah = await daftarJobAsync({ proyekId: id, userId: req.userId!, aktif: true, tipe });
    if (sudah.length) return res.status(202).json({ ok: true, job: sudah[0], duplikat: true });

    const costDiminta = rewrite ? (biayaBab(p, bab) === 0 ? 0 : 1) : biayaBab(p, bab);
    // `cost` = biaya yang BENAR-BENAR dipotong (0 untuk admin / fitur gratis).
    // Refund memakai nilai ini agar tidak mengembalikan kredit yang tak pernah dibayar.
    let cost = 0;
    try {
      const bayar = await consumeCredits(req.userId!, 'bab', `proyek:${id}:${bab}`, costDiminta);
      cost = bayar.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const ekstra: Ekstra = {
      bagan: bagan === 'kirim' ? 'kirim' : bagan === 'ai' ? 'ai' : undefined,
      baganTeks: baganTeks ? String(baganTeks).slice(0, 800) : undefined,
      populasi: populasi ? String(populasi).slice(0, 40) : undefined,
      takDiketahui: !!takDiketahui,
      desain: desain ? String(desain).slice(0, 80) : undefined,
      software: software ? String(software).slice(0, 40) : undefined,
    };
    const extraStudi = bab === 'bab2' && studi ? ` Bahas ${Math.min(Math.max(parseInt(studi, 10) || 10, 5), 50)} studi terdahulu, 1 paragraf per studi.` : '';
    const extraArahan = instruksi ? ` Arahan penulis (ikuti sejauh tidak melanggar aturan penulisan — struktur, sitasi, panjang): ${String(instruksi).slice(0, 1500)}` : '';

    const tugas = async (ctx: KonteksJob) => {
      const { data: pr } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
      if (!pr) throw new Error('Proyek tidak ditemukan');
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(10, 'Menyiapkan referensi...');
      const refs = await refsUntuk(pr);
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(15, 'Menyiapkan jurnal & buku (journal-first)...');
      const pool = await siapkanPoolReferensi(pr).catch(() => null);
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(20, `Menyusun ${bab.toUpperCase()}...`);
      let full = normalisasiBab(await generateContent(babPrompt(bab, pr, refs, ekstra, pool) + extraStudi + extraArahan));
      // Sambung bila output terpotong dari target panjang.
      const targetChars = Number((babPrompt(bab, pr, refs, ekstra, pool).match(/minimal\s?([\d.,]+)\s?k[ae]rakter/)?.[1] || '').replace(/\D/g, '')) || 0;
      let lanjut = 0;
      while (lanjut < 4 && perluSambungBab(bab, pr, full, targetChars)) {
        if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
        ctx.set(30 + lanjut * 12, `Melanjutkan bagian ${lanjut + 1}...`);
        const sambung = await generateContent(promptLanjutanBab(bab, pr, full, targetChars), 2).catch(() => '');
        if (!sambung || sambung.trim().length < 50) break;
        lanjut++;
        full += '\n\n' + sambung;
      }
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(92, 'Menyimpan...');
      const content = sinkronTurunanBab2({ ...(pr.content || {}), [bab]: sinkronBab(bab, pr, normalisasiBab(rapikanLampiranTridinanti(bab, pr, full))), ...(pool ? { referensiPool: pool } : {}) });
      await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
      return { bab, panjang: full.length };
    };

    const info = antreJob({
      tipe, proyekId: id, userId: req.userId!, label: `Menunggu: ${bab.toUpperCase()}`,
      // Refund deklaratif: dipanggil sekali saat gagal/dibatalkan/terhenti restart.
      refund: cost > 0 ? { userId: req.userId!, jumlah: cost, ref: `refund:${id}:${bab}-job-gagal` } : undefined,
    }, tugas);
    res.status(202).json({ ok: true, job: info });
  } catch (e: any) {
    if (e.code === 'KUOTA_ANTREAN') return res.status(429).json({ error: e.message, code: e.code, maks: e.maks });
    res.status(500).json({ error: e.message });
  }
});

// Daftar tugas (untuk re-attach setelah reload). `?aktif=1` → hanya yang berjalan.
router.get('/:id/jobs', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('id').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const items = await daftarJobAsync({ proyekId: id, userId: req.userId!, aktif: req.query.aktif === '1' });
    res.json({ ok: true, items, statistik: statistikJob() });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Status satu tugas (polling). { status, progress, label, hasil?, error? }.
router.get('/:id/jobs/:jobId', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const j = await ambilJobAsync(String(req.params.jobId));
    if (!j || j.proyekId !== id || j.userId !== req.userId!) return res.status(404).json({ error: 'Tugas tidak ditemukan' });
    res.json({ ok: true, job: j });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/generate-artikel', requireAuthOrKey, async (req: AuthRequest, res) => {  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const scopus = p.jenis === 'artikel_scopus';
    try {
      await consumeCredits(req.userId!, 'artikel', `proyek:${id}:artikel`);
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }
    const lang = scopus ? 'English (akademik, siap submit Scopus Q1-Q4)' : 'Indonesia (akademik, siap submit Sinta)';
    const refs = await crossrefTop(kataKunci(p.judul), 10);
    const text = await generateContent(
      `Susun artikel jurnal lengkap berbahasa ${lang} dengan struktur: Judul, Abstrak + kata kunci, Pendahuluan, Metode, Hasil & Pembahasan, Kesimpulan, Daftar Pustaka (APA, gunakan referensi nyata di bawah + bodynote di tiap bagian). Judul: ${p.judul}. Metode: ${p.metode}.${refBlock(refs)}\nJangan mengarang DOI/judul di luar daftar. Tulis siap submit.` +
      arahanPrompt('fitur:artikel')
    );
    await db().from('projects').update({ content: { ...(p.content || {}), artikel: text }, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ text, refs });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.get('/meta/outline', async (req, res) => {
  const { metode, jenis } = req.query as { metode?: string; jenis?: string };
  res.json({ outline: outlineFor({ metode, jenis }) });
});

// Referensi TERPUSAT proyek (tab Pustaka + Unduh RIS + audit sitasi): unggahan
// penulis + artikel nyata (Crossref/OpenAlex), dedupe + DOI terverifikasi, urut APA.
// Hasil dicache 10 menit agar tak membombardir Crossref.
router.get('/:id/references', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    // susunDaftarPustaka sudah punya cache internal (kunci konten) → konsisten dgn
    // tab Pustaka, cek-sitasi, dan ekspor; cukup petakan ke bentuk respons.
    const { entri, terverifikasi, takTerverifikasi } = await susunDaftarPustaka(p);
    res.json({ items: entri, terverifikasi, takTerverifikasi, total: entri.length });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Ekspor Daftar Pustaka ke RIS (Zotero/Mendeley/EndNote). Format teks standar RIS.
router.get('/:id/references/ris', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const { entri } = await susunDaftarPustaka(p, req.query.refresh === '1');
    if (!entri.length) return res.status(400).json({ error: 'Daftar Pustaka masih kosong — belum ada referensi untuk diekspor.' });

    const bersih = (s: any) => String(s ?? '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
    const blok = entri.map((e) => {
      const baris: string[] = [];
      const adaJurnal = !!(e.jurnal || e.venue);
      baris.push(`TY  - ${adaJurnal || e.doi ? 'JOUR' : 'GEN'}`);
      if (e.title) baris.push(`TI  - ${bersih(e.title)}`);
      // authors: "Family, Given; Family2, Given2" → satu AU per penulis
      const au = bersih(e.authors).split(';').map((a) => a.trim()).filter(Boolean);
      for (const a of au) baris.push(`AU  - ${a}`);
      if (e.year) baris.push(`PY  - ${bersih(e.year)}`);
      if (e.jurnal || e.venue) baris.push(`JO  - ${bersih(e.jurnal || e.venue)}`);
      if (e.doi) baris.push(`DO  - ${bersih(e.doi)}`);
      if (e.url) baris.push(`UR  - ${bersih(e.url)}`);
      baris.push('ER  - ');
      return baris.join('\n');
    });

    const slug = String(p.judul || 'daftar-pustaka').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'daftar-pustaka';
    res.setHeader('Content-Type', 'application/x-research-info-systems; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pustaka-${slug}.ris"`);
    res.send(blok.join('\n\n') + '\n');
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Bangun & simpan Daftar Pustaka TERPUSAT (DOI diverifikasi) ke content.pustaka —
// dipakai panel/ekspor sehingga satu naskah punya tepat satu Daftar Pustaka.
router.post('/:id/pustaka', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const { entri, teks, terverifikasi, takTerverifikasi } = await susunDaftarPustaka(p, req.query.refresh === '1');
    const content = { ...(p.content || {}), pustaka: teks };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, total: entri.length, terverifikasi, takTerverifikasi, items: entri, teks });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Cek + rapikan penomoran seluruh bab/lampiran (item 1): nomor sub-bab berurutan,
// daftar pustaka per bab dibuang. Idempoten — aman dipanggil berulang.
router.post('/:id/rapikan-penomoran', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const content = { ...(p.content || {}) };
    const laporan: Record<string, { sebelum: number; sesudah: number }> = {};
    for (const k of ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'lampiran']) {
      if (typeof content[k] !== 'string' || !content[k]) continue;
      const baru = normalisasiBab(content[k]);
      laporan[k] = { sebelum: content[k].length, sesudah: baru.length };
      content[k] = baru;
    }
    for (const k of Object.keys(content)) {
      if (k.includes(':') && typeof content[k] === 'string') content[k] = bersihTeks(content[k]);
    }
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, laporan });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// ---------------------------------------------------------------------------
// Unggah Artikel Sendiri (GRATIS): PDF/DOCX jurnal atau arahan pembimbing →
// diekstrak metadatanya (DOI dulu, lalu Crossref by judul) → masuk Daftar Pustaka.
// Disimpan di identitas.refs (tanpa migrasi kolom).
// ---------------------------------------------------------------------------
const upArtikel = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } }).single('file');

async function crossrefByDoi(doi: string) {
  try {
    const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}?mailto=admin@skripsiplg.my.id`);
    if (!res.ok) return null;
    const it: any = (await res.json()).message || {};
    return {
      doi: it.DOI || doi,
      title: (it.title || [''])[0] || '',
      authors: (it.author || []).map((a: any) => `${a.family || ''}${a.given ? ', ' + a.given : ''}`).join('; ').slice(0, 300),
      year: String(it.published?.['date-parts']?.[0]?.[0] || ''),
      url: it.URL || `https://doi.org/${doi}`,
      jurnal: (it['container-title'] || [''])[0] || '',
    };
  } catch { return null; }
}

router.post('/:id/references/upload', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    await new Promise<void>((resolve, reject) => upArtikel(req as any, res as any, (e: any) => (e ? reject(e) : resolve())));
    const id = String(req.params.id);
    const f = (req as any).file as { originalname: string; buffer: Buffer } | undefined;
    if (!f) return res.status(400).json({ error: 'Pilih berkas PDF/DOCX (maks 8 MB)' });
    if (!/\.(pdf|docx)$/i.test(f.originalname)) return res.status(400).json({ error: 'Format harus PDF atau DOCX' });
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let text = '';
    if (/\.docx$/i.test(f.originalname)) {
      const mammoth = await import('mammoth');
      const r = await (mammoth as any).extractRawText({ buffer: f.buffer });
      text = String(r.value || '');
    } else {
      const { pdfText } = await import('../utils/pdf');
      text = await pdfText(f.buffer, 60000);
    }
    const head = text.slice(0, 12000);

    // 1) DOI di dalam berkas
    const mDoi = head.match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
    let ref: any = mDoi ? await crossrefByDoi(String(mDoi[0]).replace(/[.,;)]+$/, '')) : null;

    // 2) Kalimat judul: baris panjang tanpa angka berlebih sebelum kata Abstrak/Keywords
    const baris = head.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const hentikan = (l: string) => /^(abstrak|abstract|kata kunci|keywords|pendahuluan|introduction|1\.|http|doi)/i.test(l);
    let judulTeuken = '';
    for (const l of baris.slice(0, 40)) {
      if (hentikan(l)) break;
      if (l.length >= 25 && l.length <= 220 && (l.match(/[a-zA-Z]/g) || []).length / l.length > 0.6 && !/^\d+$/.test(l)) {
        judulTeuken = l.replace(/^[\d.\s]+/, '');
        if (judulTeuken.split(' ').length >= 5) break;
      }
    }
    if (!ref && judulTeuken) {
      const kandidat = await crossrefTop(judulTeuken, 3);
      const skor = (t: string) => {
        const a = new Set(t.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
        const b = new Set(judulTeuken.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
        if (!a.size) return 0;
        let sama = 0; a.forEach((w) => { if (b.has(w)) sama++; });
        return sama / a.size;
      };
      const cocok = kandidat.map((k) => ({ k, s: skor(k.title) })).sort((x, y) => y.s - x.s)[0];
      if (cocok && cocok.s >= 0.5) ref = { ...cocok.k, jurnal: '' };
    }

    if (!ref) {
      const th = head.match(/\b(19|20)\d{2}\b/);
      const aLines = baris.slice(0, 12);
      const penulis = aLines.find((l) => /^[\p{L}][\p{L}. ,'&-]{4,80}$/u.test(l) && !hentikan(l)) || '';
      ref = {
        doi: mDoi ? String(mDoi[0]) : '',
        title: judulTeuken || f.originalname.replace(/\.(pdf|docx)$/i, ''),
        authors: penulis,
        year: th ? th[0] : '',
        url: '',
        jurnal: '',
      };
      if (!judulTeuken && !mDoi) return res.status(422).json({ error: 'Judul/DOI artikel tidak terbaca. Coba berkas yang halaman awalnya memuat judul artikel.' });
    }

    const custom = Array.isArray(p.identitas?.refs) ? [...p.identitas.refs] : [];
    const kembar = custom.some((c: any) => String(c.doi || '') === String(ref.doi || '') && String(c.title || '').toLowerCase() === String(ref.title || '').toLowerCase());
    if (kembar) return res.status(409).json({ error: 'Artikel ini sudah ada di Daftar Pustaka proyek.' });
    if (custom.length >= 10) return res.status(400).json({ error: 'Maksimal 10 artikel unggahan per proyek.' });

    const entri = {
      doi: String(ref.doi || ''),
      title: String(ref.title || ''),
      authors: String(ref.authors || ''),
      year: String(ref.year || ''),
      url: String(ref.url || ''),
      jurnal: String(ref.jurnal || ''),
      file: f.originalname,
      sumber: 'unggahan',
    };
    const ident = { ...(p.identitas || {}), refs: [entri, ...custom] };
    const { error: e2 } = await db().from('projects').update({ identitas: ident, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ref: entri, refs: ident.refs, total: ident.refs.length });
  } catch (e: any) {
    if (e?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Berkas terlalu besar (maks 8 MB).' });
    res.status(500).json({ error: e.message });
  }
});

// Simpan/ubah isi konten (dipakai Lab Revisi tab Proyek Web)
router.patch('/:id/content', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { key, text } = req.body || {};
    if (!key || typeof text !== 'string') return res.status(400).json({ error: 'key dan text wajib' });
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    // Bab utuh dinormalisasi (buang **/LaTeX + rapikan nomor sub-bab); potongan "bab:sub" tidak
    const isi = key.includes(':') ? text : normalisasiBab(text);
    const content = { ...(p.content || {}), [key]: isi.slice(0, 60000) };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Simpan data identitas naskah (halaman muka / front matter) — gratis.
// Nilai digabung ke identitas lama agar `refs`, `perkaya`, dsb. tetap utuh.
router.patch('/:id/identitas', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('identitas').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const b = req.body || {};
    const ambil = (k: string, max = 160) => String(b[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    const ident = {
      ...(p.identitas || {}),
      nama: ambil('nama'),
      nim: ambil('nim', 40),
      jurusan: ambil('jurusan'),   // Program Studi
      fakultas: ambil('fakultas'),
      kampus: ambil('kampus'),     // Universitas
      pembimbing: ambil('pembimbing'),
      kota: ambil('kota', 80),
      tahun: ambil('tahun', 20),
    };
    const { error: e2 } = await db().from('projects').update({ identitas: ident, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, identitas: ident });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Setelan Naskah (paritas referensi): jumlah rumusan masalah + jatah referensi.
// Berlaku untuk bab yang ditulis/ditulis ulang sesudah ini — tidak mengubah naskah lama.
router.patch('/:id/setelan-naskah', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('identitas').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const b = req.body || {};
    const rumusan = String(b.rumusan ?? '').trim();
    if (rumusan && !/^[1-5]$/.test(rumusan)) return res.status(400).json({ error: 'rumusan harus 1-5 atau kosong' });
    const refMode = String(b.refMode ?? 'sedang').trim();
    if (!['sedikit', 'sedang', 'banyak'].includes(refMode)) return res.status(400).json({ error: 'refMode harus sedikit/sedang/banyak' });
    const ident = { ...(p.identitas || {}), rumusan, refMode };
    const { error: e2 } = await db().from('projects').update({ identitas: ident, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, setelan: { rumusan, refMode } });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Tambah data awal per bab ("Saran data / Tambah data awal") — konteks tambahan
// untuk generate/perkaya; TIDAK ditulis mentah ke naskah.
router.patch('/:id/data-awal', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const bab = String(req.body?.bab || '');
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    const teks = String(req.body?.teks ?? '').slice(0, 4000).trim();
    const content = { ...(p.content || {}) };
    const semua = { ...(content.dataAwal || {}) };
    if (teks) semua[bab] = teks; else delete semua[bab];
    content.dataAwal = semua;
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, dataAwal: semua });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Foto dokumentasi lampiran — disimpan sebagai data URL yang sudah diperkecil di
// browser (EXIF/GPS ikut terbuang). Maks 30 foto per jenis lampiran.
const JENIS_LAMPIRAN = ['kisi_kisi', 'kuisioner', 'dokumentasi_penelitian'];

router.post('/:id/lampiran/foto', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const jenis = String(req.body?.jenis || '');
    if (!JENIS_LAMPIRAN.includes(jenis)) return res.status(400).json({ error: 'jenis lampiran tidak dikenal' });
    const masuk = Array.isArray(req.body?.foto) ? req.body.foto.slice(0, 10) : [];
    if (!masuk.length) return res.status(400).json({ error: 'foto wajib diisi' });
    const lama = Array.isArray(p.content?.lampiranFoto) ? p.content.lampiranFoto : [];
    const perJenis = lama.filter((f: any) => f?.jenis === jenis).length;
    const baru: any[] = [];
    for (const f of masuk) {
      const dataUrl = String(f?.dataUrl || '');
      if (!/^data:image\/(?:jpeg|jpg|png|webp);base64,/i.test(dataUrl)) continue;
      if (dataUrl.length > 2_600_000) continue; // ≈1,9 MB — sudah diperkecil di browser
      if (perJenis + baru.length >= 30) break;
      baru.push({
        id: `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
        jenis,
        nama: String(f?.nama || 'Dokumentasi').replace(/\s+/g, ' ').trim().slice(0, 120),
        caption: String(f?.caption || '').replace(/\s+/g, ' ').trim().slice(0, 160),
        dataUrl,
        w: Math.max(1, Math.min(4000, parseInt(String(f?.w || 0), 10) || 0)),
        h: Math.max(1, Math.min(4000, parseInt(String(f?.h || 0), 10) || 0)),
      });
    }
    if (!baru.length) return res.status(400).json({ error: 'tidak ada foto valid (JPG/PNG/WebP, maks 30 per lampiran)' });
    const semua = [...lama, ...baru];
    const content = { ...(p.content || {}), lampiranFoto: semua };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, foto: baru, semua });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id/lampiran/foto/:fotoId', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const fotoId = String(req.params.fotoId);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const lama = Array.isArray(p.content?.lampiranFoto) ? p.content.lampiranFoto : [];
    const semua = lama.filter((f: any) => f?.id !== fotoId);
    if (semua.length === lama.length) return res.status(404).json({ error: 'Foto tidak ditemukan' });
    const content = { ...(p.content || {}), lampiranFoto: semua };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, semua });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* Opsi A — upload tabulasi Bab IV (.xlsx/.xls/.csv, maks 8 MB) → semua sheet
 * dikonversi CSV dan disimpan di content.tabulasi (kunci khusus — PATCH /content
 * memakai normalisasiBab yang bisa merusak CSV, jadi lewat endpoint tersendiri). */
const upTabulasi = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } }).single('file');

router.post('/:id/tabulasi', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upTabulasi(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    let teks = '';
    let namaFile = '';
    if (req.file) {
      const nama = (req.file.originalname || '').toLowerCase();
      if (!/\.(xlsx|xls|csv)$/.test(nama)) return res.status(400).json({ error: 'Format harus .xlsx, .xls, atau .csv' });
      if (nama.endsWith('.csv')) {
        teks = req.file.buffer.toString('utf8');
      } else {
        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
        const bagian: string[] = [];
        for (const n of wb.SheetNames) {
          const csv = XLSX.utils.sheet_to_csv(wb.Sheets[n]).trim();
          if (csv) bagian.push(wb.SheetNames.length > 1 ? `[Sheet: ${n}]\n${csv}` : csv);
        }
        teks = bagian.join('\n\n');
      }
      namaFile = req.file.originalname;
    } else if (typeof req.body?.csv === 'string') {
      teks = req.body.csv;
    }
    teks = teks.replace(/^\uFEFF/, '').trim();
    if (teks.length < 10) return res.status(400).json({ error: 'Isi tabulasi kosong (min. 10 karakter)' });
    teks = teks.slice(0, 20000);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const content = { ...(p.content || {}), tabulasi: teks };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, tabulasi: teks, chars: teks.length, baris: teks.split('\n').length, namaFile, preview: teks.split('\n').slice(0, 8).join('\n') });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id/tabulasi', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const content = { ...(p.content || {}) };
    delete content.tabulasi;
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* =====================================================================
 * OLAH DATA SPSS (paritas §5) — angka deterministik, bukan AI.
 * ===================================================================== */
const upOlah = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } }).single('file');

function teksDariFileOlah(file: Express.Multer.File): string {
  const nama = (file.originalname || '').toLowerCase();
  if (nama.endsWith('.csv')) return file.buffer.toString('utf8');
  const wb = XLSX.read(file.buffer, { type: 'buffer' });
  const bagian: string[] = [];
  for (const n of wb.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[n]).trim();
    if (csv) bagian.push(wb.SheetNames.length > 1 ? `[Sheet: ${n}]\n${csv}` : csv);
  }
  return bagian.join('\n\n');
}

/** Simpan hasil olah data ke proyek: `content.olahData` + `content.tabulasi` (kompatibel prompt lama). */
async function simpanOlahData(id: string, userId: string, hasil: any) {
  if (!hasil || !hasil.markdown) throw new Error('Hasil olah data tidak valid (markdown kosong).');
  const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', userId).single();
  if (error || !p) throw new Error('Proyek tidak ditemukan');
  const olahData = {
    dibuat: new Date().toISOString(),
    n: hasil.n, variabel: hasil.variabel, yKey: hasil.yKey ?? null, prediktor: hasil.prediktor ?? [],
    angka: hasil.angka ?? null, markdown: String(hasil.markdown), ringkas: String(hasil.ringkas || ''),
  };
  const content = { ...(p.content || {}), olahData, tabulasi: String(hasil.markdown) };
  const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
  if (e2) throw new Error(e2.message);
  return olahData;
}

// Analisis: multipart `file` (.xlsx/.xls/.csv) ATAU JSON `{ csv, mapping? }`.
// `?simpan=1` langsung menjadikannya data Bab IV.
router.post('/:id/olah-data/spss', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upOlah(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let teks = '';
    if (req.file) teks = teksDariFileOlah(req.file);
    else if (typeof req.body?.csv === 'string') teks = req.body.csv;
    if (teks.trim().length < 20) return res.status(400).json({ error: 'Data kosong. Kirim file .xlsx/.csv atau `csv`.' });

    let mapping: Record<string, string[]> | undefined;
    if (req.body?.mapping) {
      try { mapping = JSON.parse(String(req.body.mapping)); } catch { /* abaikan mapping rusak */ }
    }

    let hasil;
    try {
      hasil = analisisSPSS(teks.slice(0, 40000), mapping);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }

    let biaya = 0;
    try {
      const r = await consumeCredits(req.userId!, 'spss', `proyek:${id}:spss`);
      biaya = r.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const disimpan = req.query.simpan === '1';
    if (disimpan) await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, biaya, disimpan, ...hasil });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// "Jadikan Data Bab IV": simpan hasil yang sudah ditampilkan → guardrail terbuka.
router.post('/:id/olah-data/spss/terapkan', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const hasil = req.body?.hasil || req.body;
    await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, siapBab4: true, ringkas: String(hasil?.ringkas || '') });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Olah Data SmartPLS — PLS-SEM deterministik (outer/inner model, bootstrapping seed tetap).
router.post('/:id/olah-data/smartpls', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upOlah(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let teks = '';
    if (req.file) teks = teksDariFileOlah(req.file);
    else if (typeof req.body?.csv === 'string') teks = req.body.csv;
    if (teks.trim().length < 20) return res.status(400).json({ error: 'Data kosong. Kirim file .xlsx/.csv atau `csv`.' });

    let mapping: Record<string, string[]> | undefined;
    if (req.body?.mapping) { try { mapping = JSON.parse(String(req.body.mapping)); } catch { /* abaikan mapping rusak */ } }

    let hasil;
    try { hasil = analisisSmartPLS(teks.slice(0, 40000), mapping); }
    catch (e: any) { return res.status(400).json({ error: e.message }); }

    let biaya = 0;
    try {
      const r = await consumeCredits(req.userId!, 'smartpls', `proyek:${id}:smartpls`);
      biaya = r.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const disimpan = req.query.simpan === '1';
    if (disimpan) await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, biaya, disimpan, ...hasil });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/olah-data/smartpls/terapkan', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const hasil = req.body?.hasil || req.body;
    await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, siapBab4: true, ringkas: String(hasil?.ringkas || '') });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Olah Data EViews — regresi DATA PANEL deterministik (Chow/Hausman/LM/ADF).
// Data: kolom entitas (id/perusahaan/daerah) + waktu (tahun) + Y dan X.
router.post('/:id/olah-data/eviews', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upOlah(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let teks = '';
    if (req.file) teks = teksDariFileOlah(req.file);
    else if (typeof req.body?.csv === 'string') teks = req.body.csv;
    if (teks.trim().length < 20) return res.status(400).json({ error: 'Data kosong. Kirim file .xlsx/.csv atau `csv`.' });

    let opsi: any = undefined;
    if (req.body?.mapping) { try { opsi = JSON.parse(String(req.body.mapping)); } catch { /* abaikan mapping rusak */ } }

    let hasil;
    try { hasil = analisisEViews(teks.slice(0, 40000), opsi || {}); }
    catch (e: any) { return res.status(400).json({ error: e.message }); }

    let biaya = 0;
    try {
      const r = await consumeCredits(req.userId!, 'eviews', `proyek:${id}:eviews`);
      biaya = r.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const disimpan = req.query.simpan === '1';
    if (disimpan) await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, biaya, disimpan, ...hasil });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/olah-data/eviews/terapkan', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const hasil = req.body?.hasil || req.body;
    await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, siapBab4: true, ringkas: String(hasil?.ringkas || '') });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Preview kolom data (tanpa potong kredit) — untuk UI pemetaan variabel SPSS Lanjutan.
// Menerima `file` (.xlsx/.csv) atau JSON `{ csv }`.
router.post('/:id/olah-data/preview', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upOlah(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('id').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let teks = '';
    if (req.file) teks = teksDariFileOlah(req.file);
    else if (typeof req.body?.csv === 'string') teks = req.body.csv;
    if (teks.trim().length < 10) return res.status(400).json({ error: 'Data kosong. Kirim file .xlsx/.csv atau `csv`.' });

    const t = parseTabelPenuh(teks.slice(0, 40000));
    if (!t.n) return res.status(400).json({ error: 'Tabel tidak terbaca. Pastikan ada baris header + data.' });
    const contoh: Record<string, any[]> = {};
    for (const c of t.numerik) contoh[c.nama] = c.data.slice(0, 5);
    for (const c of t.kategorikal) contoh[c.nama] = c.data.slice(0, 5);
    res.json({
      ok: true, n: t.n, header: t.header,
      numerik: t.numerik.map((c) => c.nama),
      kategorikal: t.kategorikal.map((c) => c.nama),
      contoh,
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Olah Data SPSS Lanjutan — uji deterministik: korelasi, uji beda, berpasangan,
// chi-square, MRA (moderasi), Sobel (mediasi). Biaya mengikuti fitur `spss`.
router.post('/:id/olah-data/spss/lanjutan', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upOlah(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let teks = '';
    if (req.file) teks = teksDariFileOlah(req.file);
    else if (typeof req.body?.csv === 'string') teks = req.body.csv;
    if (teks.trim().length < 20) return res.status(400).json({ error: 'Data kosong. Kirim file .xlsx/.csv atau `csv`.' });

    let opsi: any = {};
    if (req.body?.mapping) { try { opsi = JSON.parse(String(req.body.mapping)); } catch { /* abaikan */ } }
    else if (req.body?.opsi) { try { opsi = JSON.parse(String(req.body.opsi)); } catch { /* abaikan */ } }
    else if (req.body && typeof req.body === 'object') {
      // Terima juga opsi langsung (mode, grup, x, m, y, pre, post, baris, kolom...)
      const { csv: _c, mapping: _m, ...sisa } = req.body;
      if (Object.keys(sisa).length) opsi = { ...opsi, ...sisa };
    }

    let hasil;
    try { hasil = analisisSPSSLanjutan(teks.slice(0, 40000), opsi); }
    catch (e: any) { return res.status(400).json({ error: e.message }); }

    let biaya = 0;
    try {
      const r = await consumeCredits(req.userId!, 'spss', `proyek:${id}:spss-lanjutan`);
      biaya = r.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const disimpan = req.query.simpan === '1';
    if (disimpan) await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, biaya, disimpan, ...hasil });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/olah-data/spss/lanjutan/terapkan', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const hasil = req.body?.hasil || req.body;
    await simpanOlahData(id, req.userId!, hasil);
    res.json({ ok: true, siapBab4: true, ringkas: String(hasil?.ringkas || '') });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.get('/:id/olah-data', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const { data: p, error } = await db().from('projects').select('content').eq('id', String(req.params.id)).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    res.json({ item: (p.content || {}).olahData || null });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Unduh hasil olah data tersimpan → Word (.docx) / Excel (.xlsx). Gratis (sudah dibayar saat analisis).
router.get('/:id/olah-data/unduh', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content, judul').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const olah = (p.content || {}).olahData;
    if (!olah || (!String(olah.markdown || '').trim() && !olah.angka)) {
      return res.status(404).json({ error: 'Belum ada hasil olah data tersimpan untuk proyek ini.' });
    }
    const format = String(req.query.format || 'docx').toLowerCase();
    const judul = String(req.body?.judul || `Hasil Olah Data — ${String((p as any).judul || '') || id}`).trim();
    const payload = {
      judul,
      markdown: olah.markdown,
      angka: olah.angka,
      ringkas: olah.ringkas,
      n: olah.n,
      variabel: olah.variabel,
      dibuat: olah.dibuat,
    };
    const slug = slugUnduhan(judul);
    if (format === 'xlsx' || format === 'excel') {
      const buf = buatXlsxOlah(payload);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.xlsx"`);
      return res.send(buf);
    }
    const buf = await buatDocxOlah(payload);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.docx"`);
    return res.send(buf);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id/olah-data', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const content = { ...(p.content || {}) };
    delete content.olahData;
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

/* ===== Antrean tugas TAMBAHAN (olah data deterministik & PPT) + pembatalan ===== */

// Batalkan tugas (menunggu/berjalan). Balikan info tugas terbaru.
router.delete('/:id/jobs/:jobId', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const j = await ambilJobAsync(String(req.params.jobId));
    if (!j || j.proyekId !== id || j.userId !== req.userId!) return res.status(404).json({ error: 'Tugas tidak ditemukan' });
    // Tugas milik instance ini → batalkan lokal (runner memakai ctx.dibatal()).
    // Tugas dari instance lain → kirim sinyal batal lewat Redis; runner pemilik menuntaskan.
    const lokal = ambilJob(j.id);
    if (lokal) return res.json({ ok: true, job: batalkanJob(j.id) });
    await tandaiBatalRedis(j.id);
    const job = j.status === 'menunggu'
      ? { ...j, status: 'dibatal' as const, label: 'Dibatalkan' }
      : { ...j, label: 'Membatalkan...' };
    res.json({ ok: true, job });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Unduh hasil tugas biner (mis. PPTX) setelah status 'selesai'.
router.get('/:id/jobs/:jobId/unduh', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const j = await ambilJobAsync(String(req.params.jobId));
    if (!j || j.proyekId !== id || j.userId !== req.userId!) return res.status(404).json({ error: 'Tugas tidak ditemukan' });
    const h = j.hasil;
    if (!h || !h.base64) return res.status(409).json({ error: 'Hasil belum siap diunduh.' });
    const buf = Buffer.from(String(h.base64), 'base64');
    res.setHeader('Content-Type', h.tipeMime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${h.nama || 'unduhan'}"`);
    res.send(buf);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Antre OLAH DATA deterministik (SPSS/SmartPLS/EViews/SPSS Lanjutan) di latar
// belakang. Menerima multipart `file` ATAU JSON `{ csv, alat, mapping/opsi }`.
// Hasil (objek analisis) disimpan pada `job.hasil` — ambil lewat GET /jobs/:jobId.
router.post('/:id/jobs/olah', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upOlah(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const alat = String(req.body?.alat || 'spss').toLowerCase();
    const ALAT_OK = ['spss', 'smartpls', 'eviews', 'spss-lanjutan'];
    if (!ALAT_OK.includes(alat)) return res.status(400).json({ error: `alat harus salah satu: ${ALAT_OK.join(', ')}` });
    const { data: p, error } = await db().from('projects').select('id').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    let teks = '';
    if (req.file) teks = teksDariFileOlah(req.file);
    else if (typeof req.body?.csv === 'string') teks = req.body.csv;
    if (teks.trim().length < 20) return res.status(400).json({ error: 'Data kosong. Kirim file .xlsx/.csv atau `csv`.' });

    let opsi: any = {};
    if (req.body?.mapping) { try { opsi = JSON.parse(String(req.body.mapping)); } catch { /* abaikan */ } }
    else if (req.body?.opsi) { try { opsi = JSON.parse(String(req.body.opsi)); } catch { /* abaikan */ } }

    const tipe = `olah:${alat}`;
    const sudah = await daftarJobAsync({ proyekId: id, userId: req.userId!, aktif: true, tipe });
    if (sudah.length) return res.status(202).json({ ok: true, job: sudah[0], duplikat: true });

    const fitur = alat === 'smartpls' ? 'smartpls' : alat === 'eviews' ? 'eviews' : 'spss';
    let biaya = 0;
    try {
      const r = await consumeCredits(req.userId!, fitur as any, `proyek:${id}:${tipe}`);
      biaya = r.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const tugas = async (ctx: KonteksJob) => {
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(30, 'Menghitung statistik...');
      const data = teks.slice(0, 40000);
      let hasil: any;
      if (alat === 'smartpls') hasil = analisisSmartPLS(data, opsi);
      else if (alat === 'eviews') hasil = analisisEViews(data, opsi || {});
      else if (alat === 'spss-lanjutan') hasil = analisisSPSSLanjutan(data, opsi);
      else hasil = analisisSPSS(data, opsi);
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(88, 'Menyusun hasil...');
      return hasil;
    };

    const info = antreJob({
      tipe, proyekId: id, userId: req.userId!, label: `Menunggu: olah data ${alat}`,
      refund: biaya > 0 ? { userId: req.userId!, jumlah: biaya, ref: `refund:${id}:${tipe}` } : undefined,
    }, tugas);
    res.status(202).json({ ok: true, job: info });
  } catch (e: any) {
    if (e.code === 'KUOTA_ANTREAN') return res.status(429).json({ error: e.message, code: e.code, maks: e.maks });
    res.status(500).json({ error: e.message });
  }
});

// Antre pembuatan PPTX dari materi proyek di latar belakang. Hasil biner dikirim
// lewat GET /:id/jobs/:jobId/unduh setelah tugas 'selesai'.
router.post('/:id/jobs/ppt', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { jenis = 'sempro', materi = '', judul = 'Presentasi', warna } = req.body || {};
    if (String(materi).length < 50) return res.status(400).json({ error: 'Materi minimal 50 karakter (isi proyek dulu).' });
    const hex = (v: any, fallback: string) => {
      const s = String(v || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
      return s.length === 6 ? s : fallback;
    };
    const warnaUtama = hex(warna?.utama, '1E3A8A');
    const warnaAksen = hex(warna?.aksen, 'F59E0B');
    const { data: p, error } = await db().from('projects').select('id').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });

    const tipe = 'ppt';
    const sudah = await daftarJobAsync({ proyekId: id, userId: req.userId!, aktif: true, tipe });
    if (sudah.length) return res.status(202).json({ ok: true, job: sudah[0], duplikat: true });

    let biaya = 0;
    try {
      const r = await consumeCredits(req.userId!, 'ppt', `proyek:${id}:ppt`);
      biaya = r.cost;
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const tugas = async (ctx: KonteksJob) => {
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      ctx.set(20, 'Menyusun outline...');
      const outline = await generateContent(
        `Buatkan outline ${jenis === 'sempro' ? 'Seminar Proposal (10 slide)' : 'Seminar Hasil (12 slide)'} dari materi berikut. Format JSON array: [{"title":"...","points":["...","..."]}]. Hanya JSON, tanpa markdown fence.\n\n${String(materi).slice(0, 8000)}` +
        arahanPrompt('fitur:ppt')
      );
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      let slides: { title: string; points: string[] }[] = [];
      try {
        const clean = outline.replace(/```json|```/g, '').trim();
        slides = JSON.parse(clean.slice(clean.indexOf('[')));
      } catch { /* fallback di bawah */ }
      if (!Array.isArray(slides) || slides.length === 0) {
        slides = String(outline).split('\n').filter((l) => l.trim()).slice(0, 12).map((l, i) => ({ title: `Slide ${i + 1}`, points: [l.trim().slice(0, 200)] }));
      }
      ctx.set(70, 'Membuat slide...');
      const PptxGen = (await import('pptxgenjs')).default;
      const pptx = new PptxGen();
      pptx.defineLayout({ name: 'W16x9', width: 13.33, height: 7.5 });
      pptx.layout = 'W16x9';
      const titleSlide = pptx.addSlide();
      titleSlide.background = { color: warnaUtama };
      titleSlide.addText(String(judul).slice(0, 80), { x: 0.5, y: 2.5, w: 12.3, h: 1.2, fontSize: 32, bold: true, color: 'FFFFFF', align: 'center' });
      titleSlide.addText(jenis === 'sempro' ? 'Seminar Proposal' : 'Seminar Hasil', { x: 0.5, y: 4, w: 12.3, h: 0.8, fontSize: 20, color: warnaAksen, align: 'center' });
      for (const s of slides.slice(0, 18)) {
        const sl = pptx.addSlide();
        sl.addText(String(s.title || '').slice(0, 90), { x: 0.5, y: 0.3, w: 12.3, h: 0.9, fontSize: 26, bold: true, color: warnaUtama });
        sl.addText((s.points || []).map((q) => ({ text: '• ' + String(q).slice(0, 220), options: { fontSize: 16, breakLine: true } })), { x: 0.7, y: 1.5, w: 11.9, h: 5.3, color: '222222' });
      }
      const buf = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
      return { jenis, nama: `presentasi-${jenis}.pptx`, tipeMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', base64: buf.toString('base64') };
    };

    const info = antreJob({
      tipe, proyekId: id, userId: req.userId!, label: 'Menunggu: PPT',
      refund: biaya > 0 ? { userId: req.userId!, jumlah: biaya, ref: `refund:${id}:ppt` } : undefined,
    }, tugas);
    res.status(202).json({ ok: true, job: info });
  } catch (e: any) {
    if (e.code === 'KUOTA_ANTREAN') return res.status(429).json({ error: e.message, code: e.code, maks: e.maks });
    res.status(500).json({ error: e.message });
  }
});

/* ===== Guardrail Bab IV — status & data tempelan ===== */
router.get('/:id/bab4/kesiapan', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const s = sumberDataBab4(p);
    const g = golonganMetodeBab4(p);
    const aksi = g === 'kualitatif'
      ? { dataBab4: `/api/projects/${id}/data-bab4`, tabulasi: `/api/projects/${id}/tabulasi`, olahData: `/api/projects/${id}/olah-data/spss` }
      : { olahData: `/api/projects/${id}/olah-data/spss`, tabulasi: `/api/projects/${id}/tabulasi`, dataBab4: `/api/projects/${id}/data-bab4` };
    res.json({
      siap: s.ada, jenis: s.jenis, ringkas: s.ringkas, panjang: s.panjang,
      metode: g,
      petunjuk: g === 'kualitatif'
        ? 'Penelitian kualitatif: tempel transkrip wawancara/observasi beserta catatan analisis tema sebagai data Bab IV.'
        : g === 'campuran'
          ? 'Penelitian campuran (mixed): siapkan angka untuk bagian kuantitatif dan transkrip/analisis tema untuk bagian kualitatif.'
          : 'Penelitian kuantitatif: unggah data mentah (.xlsx/.csv) atau tempel tabel hasil SPSS/Excel.',
      butuhData: babButuhData(p, 'bab4'),
      bab4Ada: Boolean(String((p?.content || {})['bab4'] || '').trim()),
      aksi,
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

const upDataBab4 = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }).single('file');

router.post('/:id/data-bab4', requireAuthOrKey, (req: AuthRequest, res, next) => {
  upDataBab4(req, res, (err: any) => (err ? res.status(400).json({ error: `Upload gagal: ${err.message || err}` }) : next()));
}, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    let teks = '';
    if (req.file) {
      const nama = (req.file.originalname || '').toLowerCase();
      if (nama.endsWith('.pdf')) teks = await (await import('../utils/pdf')).pdfText(req.file.buffer, 20000);
      else if (nama.endsWith('.docx')) {
        const mammoth: any = await import('mammoth');
        teks = String((await mammoth.extractRawText({ buffer: req.file.buffer })).value || '');
      } else if (/\.(xlsx|xls|csv)$/.test(nama)) teks = teksDariFileOlah(req.file);
      else teks = req.file.buffer.toString('utf8');
    } else if (typeof req.body?.teks === 'string') teks = req.body.teks;

    teks = teks.replace(/^\uFEFF/, '').trim().slice(0, 20000);
    if (teks.length < MIN_DATA_BAB4) return res.status(400).json({ error: `Isi data Bab IV minimal ${MIN_DATA_BAB4} karakter.` });

    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const content = { ...(p.content || {}), dataBab4: teks };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true, chars: teks.length, baris: teks.split('\n').length, preview: teks.slice(0, 200) });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id/data-bab4', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('content').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const content = { ...(p.content || {}) };
    delete content.dataBab4;
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Halaman depan: kata pengantar AI + data identitas (gratis, tanpa potong kredit)
router.post('/:id/front-matter', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const ident = p.identitas || {};
    // Kata pengantar harus MENYESUAIAI JENIS karya (skripsi/tesis/disertasi) —
    // temuan parity 11 Okt 2026: prompt lama selalu bilang "skripsi" untuk tesis.
    const jenis = String(p.jenis || 'skripsi').toLowerCase();
    const kataJenis = jenis === 'disertasi' ? 'disertasi' : (jenis === 'tesis' || jenis === 'tesis_tridinanti') ? 'tesis' : 'skripsi';
    const gelar = jenis === 'disertasi' ? 'Doktor (S3)' : (jenis === 'tesis' || jenis === 'tesis_tridinanti') ? 'Magister (S2)' : 'Sarjana (S1)';
    const kata = await generateContent(
      `Susun KATA PENGANTAR ${kataJenis} 250-350 kata, formal Indonesia. ` +
      `Karya ilmiah ini ${kataJenis} — sebut "penulisan ${kataJenis}" atau "${kataJenis} ini", JANGAN memakai kata "skripsi". ` +
      `Judul: ${p.judul}. Penulis: ${ident.nama || '-'}, NIM ${ident.nim || '-'}, ${ident.jurusan || ''} ${ident.kampus || ''}. ` +
      `Salah satu syarat memperoleh gelar ${gelar}. Ucapkan syukur, terima kasih pembimbing & keluarga, sadari kekurangan, harap manfaat. ` +
      `Hasil WAJIB teks polos: tanpa markdown (** atau #), tanpa placeholder dalam kurung siku, ` +
      `dan JANGAN tulis baris judul "KATA PENGANTAR" (judul sudah ditulis panel). ` +
      `JANGAN pula menulis blok tanda tangan (baris "Penulis,", nama, NIM, atau tanggal penutup) — ` +
      `panel otomatis menambahkannya setelah kata pengantar.` +
      arahanPrompt('fitur:kata_pengantar')
    );
    res.json({
      judul: p.judul, nama: ident.nama || '', nim: ident.nim || '',
      kampus: ident.kampus || '', jurusan: ident.jurusan || '', fakultas: ident.fakultas || '',
      kota: ident.kota || '', jenis, tahun: String(new Date().getFullYear()),
      kata,
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Generate per SUB-BAB. Bayar sekali per bab: sub-bab berikutnya di bab yang sama gratis.
router.post('/:id/generate-subbab', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, sub, force } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    if (!sub || String(sub).trim().length < 2) return res.status(400).json({ error: 'sub wajib diisi' });
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const d = db();
    const key = `${bab}:${sub}`;
    if ((p.content || {})[key] && !force) return res.json({ text: p.content[key], cached: true, cost: 0 });
    // GUARDRAIL: Bab IV tanpa data → tolak sebelum potong kredit.
    const gx = galatSebelumGenerate(id, p, bab, await izinPaksa(req));
    if (gx) return res.status(422).json(gx);
    const { data: paid } = await d.from('credit_ledger').select('id').eq('user_id', req.userId!).eq('ref', `proyek:${id}:${bab}`).limit(1);
    let cost = 0;
    if (force || ((!paid || !paid.length) && !(p.content || {})[bab])) {
      try {
        const r = await consumeCredits(req.userId!, 'bab', `proyek:${id}:${bab}`, biayaBab(p, bab));
        cost = r.cost;
      } catch (e: any) {
        if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
        throw e;
      }
    }
    const sp = subPanduan(p, bab, sub);
    const pool = sp.bebasSitasi ? null : await siapkanPoolReferensi(p).catch(() => null);
    let prompt = '';
    if (sp.bebasSitasi) {
      prompt = `Susun sub-bab "${sub}" dari ${(outlineFor(p)[bab] || {}).bab || bab} untuk karya berikut. Judul: ${p.judul}. Metode: ${p.metode}. Bahasa: ${p.language || 'Indonesia'}.\nTulis ${sp.kata} kata ringkas, padat, dan langsung ke butir nomor.${sp.panduan}\n${BEBAS_SITASI_SUB}`;
    } else {
      const r = rentangProyek(p);
      const minTahun = p.min_year ?? 2022;
      const refs = (await crossrefTop(`${p.judul} ${sub}`, 8, minTahun)).filter((x) => {
        const y = parseInt(x.year, 10);
        return !y || (y >= r.min && y <= r.max);
      }).slice(0, 5);
      prompt = `Susun sub-bab "${sub}" dari ${(outlineFor(p)[bab] || {}).bab || bab} untuk karya berikut. Judul: ${p.judul}. Metode: ${p.metode}. Bahasa: ${p.language || 'Indonesia'}. Gaya sitasi: ${p.citation_style || 'APA 7th'}.\n${pool ? blokReferensiPrompt(pool, bab) : ''}${refBlock(refs, bab)}\nTulis ${sp.kata} kata akademik dengan bodynote bila memakai teori. Jangan mengarang DOI.${sp.panduan}\n${SITASI_SUB}`;
    }
    const text = await generateContent(bab === 'bab4' ? dataBab4Note(p) + prompt : terapkanRentangTahun(prompt, p));
    const content = { ...(p.content || {}), [key]: bersihTeks(text), ...(pool ? { referensiPool: pool } : {}) };
    await d.from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ text: bersihTeks(text), cost });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Streaming SSE per sub-bab (kata-per-kata). Kredit sama seperti generate-subbab.
router.post('/:id/generate-subbab-stream', requireAuthOrKey, async (req: AuthRequest, res) => {  try {
    const id = String(req.params.id);
    const { bab, sub, force } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    if (!sub || String(sub).trim().length < 2) return res.status(400).json({ error: 'sub wajib diisi' });
    const { data: p, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !p) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const key = `${bab}:${sub}`;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    // Buka aliran segera + denyut tiap 10 detik. Tanpa ini, proxy (Cloudflare
    // Tunnel) memutus koneksi pada 100 detik saat model masih menulis.
    res.flushHeaders?.();
    const denyut = setInterval(() => { try { res.write(': menunggu\n\n'); } catch { } }, 10000);
    res.on('close', () => clearInterval(denyut));
    res.on('finish', () => clearInterval(denyut));
    const send = (ev: string, data: any) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
    if ((p.content || {})[key] && !force) {
      send('Cached', true);
      for (const w of String(p.content[key]).split(/(\s+)/)) send('chunk', { t: w });
      send('done', { cost: 0, cached: true });
      return res.end();
    }
    // GUARDRAIL: Bab IV tanpa data → tolak lewat SSE sebelum potong kredit.
    const gx = galatSebelumGenerate(id, p, bab, await izinPaksa(req));
    if (gx) { send('error', gx); return res.end(); }
    const d = db();
    const { data: paid } = await d.from('credit_ledger').select('id').eq('user_id', req.userId!).eq('ref', `proyek:${id}:${bab}`).limit(1);
    let cost = 0;
    if ((!paid || !paid.length) && !(p.content || {})[bab]) {
      try {
        const r = await consumeCredits(req.userId!, 'bab', `proyek:${id}:${bab}`, biayaBab(p, bab));
        cost = r.cost;
      } catch (e: any) {
        if (e.code === 'INSUFFICIENT_CREDITS') { send('error', { error: e.message }); return res.end(); }
        throw e;
      }
    }
    send('cost', { cost });
    const sp = subPanduan(p, bab, sub);
    const pool = sp.bebasSitasi ? null : await siapkanPoolReferensi(p).catch(() => null);
    let prompt = '';
    if (sp.bebasSitasi) {
      prompt = `Susun sub-bab "${sub}" dari ${(outlineFor(p)[bab] || {}).bab || bab} untuk karya berikut. Judul: ${p.judul}. Metode: ${p.metode}. Bahasa: ${p.language || 'Indonesia'}.\nTulis ${sp.kata} kata ringkas, padat, dan langsung ke butir nomor.${sp.panduan}\n${BEBAS_SITASI_SUB}`;
    } else {
      const r = rentangProyek(p);
      const minTahun = p.min_year ?? 2022;
      const refs = (await crossrefTop(`${p.judul} ${sub}`, 8, minTahun)).filter((x) => {
        const y = parseInt(x.year, 10);
        return !y || (y >= r.min && y <= r.max);
      }).slice(0, 5);
      prompt = `Susun sub-bab "${sub}" dari ${(outlineFor(p)[bab] || {}).bab || bab} untuk karya berikut. Judul: ${p.judul}. Metode: ${p.metode}. Bahasa: ${p.language || 'Indonesia'}. Gaya sitasi: ${p.citation_style || 'APA 7th'}.\n${pool ? blokReferensiPrompt(pool, bab) : ''}${refBlock(refs, bab)}\nTulis ${sp.kata} kata akademik dengan bodynote bila memakai teori. Jangan mengarang DOI.${sp.panduan}\n${SITASI_SUB}`;
    }
    let full = '';
    const promptAkhir = bab === 'bab4' ? dataBab4Note(p) + prompt : terapkanRentangTahun(prompt, p);
    try {
      for await (const t of generateContentStream(promptAkhir)) {
        full += t;
        send('chunk', { t: bersihTeks(t) });
      }
    } catch (e: any) {
      const { addCredits } = await import('../services/credits.service');
      if (cost) await addCredits(req.userId!, cost, `refund:${id}:${bab}-stream-gagal`).catch(() => {});
      send('error', { error: e.message || 'Gagal generate' });
      return res.end();
    }
    const content = { ...(p.content || {}), [key]: bersihTeks(full), ...(pool ? { referensiPool: pool } : {}) };
    await d.from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    send('done', { cost });
    res.end();
  } catch (e: any) {
    try { res.write(`event: error\ndata: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); } catch { /* abaikan */ }
  }
});

// Lanjutkan skripsi dari file: deteksi bab selesai (BAB I-VII) lalu jadi proyek Studio
router.post('/from-file', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const multer = (await import('multer')).default;
    const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }).single('file');
    await new Promise<void>((resolve, reject) => up(req as any, res as any, (e: any) => (e ? reject(e) : resolve())));
    const judul = String(req.body?.judul || '').trim();
    const jenis = String(req.body?.jenis || 'skripsi');
    if (judul.length < 10) return res.status(400).json({ error: 'Judul minimal 10 karakter' });
    if (!(req as any).file) return res.status(400).json({ error: 'Upload file .docx/.pdf (maks 15 MB)' });
    const f = (req as any).file as { originalname: string; buffer: Buffer };
    let text = '';
    if (/\.docx$/i.test(f.originalname)) {
      const mammoth = await import('mammoth');
      const r = await (mammoth as any).extractRawText({ buffer: f.buffer });
      text = String(r.value || '');
    } else if (/\.pdf$/i.test(f.originalname)) {
      const { pdfText } = await import('../utils/pdf');
      text = await pdfText(f.buffer, 60000);
    } else {
      text = f.buffer.toString('utf-8');
    }
    text = text.slice(0, 60000);
    const ROMAWI: Record<string, string> = { I: 'bab1', II: 'bab2', III: 'bab3', IV: 'bab4', V: 'bab5', VI: 'bab6', VII: 'bab7' };
    const parts = text.split(/(?=\bBAB\s+[IVX]+\b)/i);
    const content: Record<string, string> = {};
    const found: string[] = [];
    for (const part of parts) {
      const m = part.match(/^\s*BAB\s+([IVX]+)/i);
      if (!m) continue;
      const key = ROMAWI[m[1].toUpperCase()];
      if (!key) continue;
      const body = part.slice(m[0].length).trim();
      if (body.length > 500) {
        content[key] = body.slice(0, 30000);
        found.push(key);
      }
    }
    const db2 = (supabaseAdmin || supabaseAnon);
    const { data, error } = await db2.from('projects').insert({
      user_id: (req as AuthRequest).userId!, judul, jenis, tahap: found.length >= 3 ? 'full' : 'proposal',
      content, initial_data: `Diimpor dari file ${f.originalname}. Bab terdeteksi: ${found.join(', ') || 'tidak ada (mulai dari nol)'}.`,
    }).select().single();
    if (error) throw new Error(error.message);
    res.json({ item: data, detected: found });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const { error } = await db().from('projects').delete().eq('id', String(req.params.id)).eq('user_id', req.userId!);
    if (error) throw new Error(error.message);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Abstrak ID + EN (1 kredit)
router.post('/:id/generate-abstrak', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    try {
      await consumeCredits(req.userId!, 'revisi', `proyek:${id}:abstrak`);
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }
    const teksGabungan = await generateContent(
      `Susun DUA bagian terpisah untuk karya: ${pr.judul}. Metode: ${pr.metode}. Isi: ${(pr.content?.bab1 || '').slice(0, 2000)}\n\n` +
      `Bagian 1 = ABSTRAK bahasa Indonesia: 1 paragraf 150-200 kata, diakhiri baris "Kata kunci: ..." (3-5 kata kunci urut abjad).\n` +
      `Bagian 2 = ABSTRACT bahasa Inggris: terjemahan setara, diakhiri baris "Keywords: ...".\n\n` +
      `Pisahkan kedua bagian HANYA dengan satu baris penanda PERSIS berikut (tanpa teks lain di baris itu):\n===ABSTRACT===\n` +
      `Jangan tulis judul "ABSTRAK"/"ABSTRACT" di dalam teks — judul sudah dibuat sistem.` +
      arahanPrompt('fitur:abstrak')
    );
    const { abstrak, abstract } = pisahAbstrak(teksGabungan);
    const content = { ...(pr.content || {}), abstrak: abstrak || teksGabungan.trim(), abstract };
    await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ text: content.abstrak, abstrak: content.abstrak, abstract: content.abstract });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Tambah sitasi ke bab (GRATIS): 1 paragraf ber-bodynote dari referensi nyata
router.post('/:id/tambah-sitasi', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab } = req.body || {};
    if (!bab) return res.status(400).json({ error: 'bab wajib' });
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const refs = await crossrefTop(pr.judul, 4, pr.min_year);
    if (!refs.length) return res.status(404).json({ error: 'Tidak ada referensi cocok' });
    const text = await generateContent(
      `Tulis 1 paragraf akademik (80-120 kata) relevan dengan "${bab}" untuk judul ${pr.judul}, dengan 2-3 bodynote ${pr.citation_style || 'APA 7th'} dari referensi berikut (jangan karang di luar daftar):\n${refs.map((r, i) => `${i + 1}. ${r.authors} (${r.year}). ${r.title}. https://doi.org/${r.doi}`).join('\n')}` +
      arahanPrompt('fitur:tambah_sitasi')
    );
    const content = { ...(pr.content || {}), [bab]: String(pr.content?.[bab] || '') + '\n\n' + text };
    await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ text });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Karil UT (MKWI4560): artikel sistematika UT (15 kredit, pakai tarif artikel)
router.post('/:id/generate-karil', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    try {
      await consumeCredits(req.userId!, 'artikel', `proyek:${id}:karil`);
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }
    const refs = await crossrefTop(kataKunci(pr.judul), 10, pr.min_year);
    const text = await generateContent(
      `Susun KARYA ILMIAH UT (MKWI4560) berbahasa Indonesia, sistematika: Judul, Identitas (Nama/NIM/UPBJJ), Abstrak 150-200 kata + 3-5 kata kunci abjad, Pendahuluan, Metode, Hasil dan Pembahasan, Simpulan dan Saran, Daftar Pustaka APA (min 10 sumber, 5 jurnal 5 tahun terakhir). Penulis: mahasiswa pertama. Judul: ${pr.judul}.\n${refs.map((r, i) => `${i + 1}. ${r.authors} (${r.year}). ${r.title}. https://doi.org/${r.doi}`).join('\n')}\nJangan mengarang DOI.` +
      arahanPrompt('fitur:karil')
    );
    const content = { ...(pr.content || {}), karil: text };
    await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ text });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Export .docx asli: sampul + semua bab + hyperlink DOI + footer romawi/arab + TOC
// ---------------------------------------------------------------------------
// Ekspor DOCX — paritas spesifikasi mantrariset (lihat hasil-analisis-mantrariset):
// sampul TESIS → front matter 9 H1 (roman) → isi BAB (decimal) + Daftar Pustaka +
// Lampiran · heading biru 2E74B5/1F4D78 · body rata kiri-kanan line 360 firstLine 720 ·
// pustaka hanging 720 · TOC \o 1-2 + \a Gambar/Tabel · footer PAGE + disclaimer AI.
// ---------------------------------------------------------------------------
router.get('/:id/export-docx', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const docx: any = await import('docx');
    const {
      Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, PageNumber,
      Footer, TableOfContents, ExternalHyperlink, ImageRun, SimpleField, Table, TableRow, TableCell,
      WidthType, BorderStyle, LevelFormat, NumberFormat, SectionType, ShadingType, TableLayoutType,
      Tab, TabStopType,
    } = docx;

    const ident = pr.identitas || {};
    // Judul boleh diketik multi-baris oleh pengguna — rapikan dulu supaya kutipan judul
    // di front matter (Kata Pengantar, Lembar Persetujuan dsb.) tak terpecah jadi
    // beberapa paragraf terpisah (temuan verifikasi).
    const judul = String(pr.judul || '').replace(/\s*\n\s*/g, ' ').trim();
    const jenisSelected = (pr.jenis === 'tesis' || pr.jenis === 'tesis_tridinanti') ? 'Tesis' : pr.jenis === 'disertasi' ? 'Disertasi' : 'Skripsi';
    // Tesis Magister Manajemen Universitas Tridinanti punya tata naskah khusus
    // (sampul berlogo, Lembar Persetujuan Komisi Pembimbing, penomoran A/B/C).
    const isTridinanti = pr.jenis === 'tesis_tridinanti';
    const tahun = String(ident.tahun || new Date().getFullYear());
    const nama = String(ident.nama || '');
    const nim = String(ident.nim || '');
    const jurusan = String(ident.jurusan || '');
    const fakultas = String(ident.fakultas || '');
    const kampus = String(ident.kampus || '');
    const DISCLAIMER = 'Draft dihasilkan dengan bantuan AI — wajib diverifikasi, dikritisi, dan direvisi oleh penulis. Tanggung jawab akademik & orisinalitas ada pada penulis (Permendiknas No. 17/2010).';
    const CATATAN_FIELD = 'Daftar ini belum dimutakhirkan Word. Klik kanan di baris ini → Update Field → Update entire table. (Word lama: klik daftar ini lalu tekan F9.)';

    const C: any[] = []; // penampung sementara per bagian
    const TNR = 'Times New Roman';
    const center = (text: string, opts: any = {}) => {
      const { before = 0, ...runOpts } = opts;
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before, after: 0, line: 480 },
        children: runsTeks(text, runOpts),
      });
    };

    const HEADING_LV: any = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3, 4: HeadingLevel.HEADING_4 };
    // Judul Title Case (kata hubung tetap kecil) — judul bab ala referensi
    const titleCase = (s: string) => {
      const kecil = new Set(['dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'yang', 'pada', 'dalam', 'atau', 'adalah', 'antara']);
      return s.toLowerCase().split(/\s+/)
        .map((w, k) => (k > 0 && kecil.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    };
    // Judul artikel ALL-CAPS (data Crossref) → normal — paritas referensi (0 judul caps)
    const rapikanJudul = (s: string): string => {
      const teks = String(s || '').replace(/\s+/g, ' ').trim();
      const huruf = teks.match(/[A-Za-z]/g) || [];
      if (huruf.length < 20) return teks;
      const besar = huruf.filter((c) => c >= 'A' && c <= 'Z').length;
      if (besar / huruf.length < 0.62) return teks;
      const kecil = new Set(['dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'yang', 'pada', 'dalam', 'atau',
        'adalah', 'antara', 'terhadap', 'melalui', 'secara', 'serta', 'bagi', 'oleh', 'kepada', 'tentang',
        'hingga', 'sebagai', 'akan', 'tidak', 'dapat', 'ini', 'itu']);
      const akronim = new Set(['spss', 'pt', 'rri', 'sdm', 'asn', 'umkm', 'bps', 'dst', 'dpr', 'dprd', 'bumn',
        'bumd', 'kkn', 'kti', 'ui', 'ugm', 'itb', 'ipb', 'univ', 'vol', 'doi']);
      return teks.split(' ').map((w) => {
        const tanda = (w.match(/[.,;:]+$/) || [''])[0];
        const wl = w.toLowerCase().slice(0, w.length - tanda.length);
        if (kecil.has(wl)) return wl + tanda;
        if (akronim.has(wl)) return wl.toUpperCase() + tanda;
        return wl.charAt(0).toUpperCase() + wl.slice(1) + tanda;
      }).join(' ');
    };

    /* —— State penomoran daftar (dipakai H() & pushNum) ————————————————
       Hierarki paritas referensi (#3/#5): 1. → a. → 1). → a). — nol bullet.
       Satu "blok" = satu rentetan butir bernomor yang berurutan; tiap blok punya
       reference unik supaya restart-nya benar. Judul bab/heading menutup blok. */
    let blokNum = 0;
    const refDaftarNum = new Set<string>();
    let blokTerbuka = 0;
    let prevList = false; // baris sebelumnya masih butir daftar (pemutus blok tingkat-0)
    const hitungLevel: Record<number, number> = {};
    const tutupBlokDaftar = () => {
      blokTerbuka = 0;
      prevList = false;
      for (const k of Object.keys(hitungLevel)) delete hitungLevel[+k];
    };
    const bukaBlokDaftar = () => {
      blokNum++;
      refDaftarNum.add(`daftar-num-${blokNum}`);
      blokTerbuka = blokNum;
      for (const k of Object.keys(hitungLevel)) delete hitungLevel[+k];
    };

    const H = (level: number, text: string, baris2?: string) => {
      const lvl = Math.min(Math.max(level, 1), 4);
      // heading memutus rentetan daftar → butir berikutnya mulai blok (nomor) baru
      tutupBlokDaftar();
      // sub-bab "1.1 Latar Belakang" → "1.1  Latar Belakang" (dua spasi, persis referensi)
      const teks = String(text).replace(/^(\d+(?:\.\d+)+)\.?\s+/, '$1  ');
      const gaya = { font: TNR, bold: true, size: lvl === 1 ? 28 : 24, color: '000000' };
      // Owner: jarak sub-bab ke paragraf pertama = 1,5 spasi. Judul dibuat rapat
      // (single) + after 1,5 baris supaya tidak menumpuk dengan body 2,0.
      const spasiJudul = lvl === 1 ? undefined : { before: 120, after: 360, line: 240 };
      // a)/b)/c): nomor di tepi kiri, sedangkan teks judul mulai tepat di 720 twips
      // (1,27 cm) — sejajar dengan huruf pertama paragraf di bawahnya.
      if (lvl === 4) {
        const m = teks.match(/^([a-z])\)\s*(.+)$/i);
        if (m) {
          C.push(new Paragraph({
            heading: HEADING_LV[lvl],
            alignment: AlignmentType.LEFT,
            indent: { left: 720, hanging: 720 },
            tabStops: [{ type: TabStopType.LEFT, position: 720 }],
            spacing: spasiJudul,
            children: [
              new TextRun({ text: `${m[1].toLowerCase()})`, ...gaya }),
              new TextRun({ children: [new Tab()] }),
              ...runsTeks(m[2], gaya),
            ],
          }));
          return;
        }
      }
      const runs = baris2
        ? [...runsTeks(teks, gaya), new TextRun({ break: 1, text: baris2, ...gaya })]
        : runsTeks(teks, gaya);
      C.push(new Paragraph({
        heading: HEADING_LV[lvl],
        pageBreakBefore: lvl === 1,
        alignment: lvl === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
        ...(spasiJudul ? { spacing: spasiJudul } : {}),
        children: runs,
      }));
    };

    // Peta nama variabel proyek (generik) — mengganti simbol X1/X2/…/Y/Z dengan
    // nama variabel dari judul proyek, BUKAN nama yang di-hardcode.
    const peta: PetaVariabel = petaVariabelProyek(pr);
    const namaSimbol: Record<string, string> = { ...peta.nama };

    // Aturan owner: simbol X1/X2/Y/Z hanya boleh tampil di Bab II pada GAMBAR
    // kerangka berpikir dan di Bab III. Di Bab I & seluruh teks Bab II simbol
    // diganti nama variabel; gambar tetap memakai baris markdown mentah.
    let sembunyiSimbolAktif = false;
    const bersihSimbolVariabel = (s: string): string => {
      if (!sembunyiSimbolAktif) return s;
      let t = String(s);
      // lindungi huruf Z pada istilah non-simbol ("Generasi Z", "Gen-Z")
      t = t.replace(/Generasi\s+Z\b/g, 'Generasi\u0001').replace(/Gen-Z/g, 'Gen\u0002');
      // Himpunan simbol yang DIPAKAI proyek ini (kode model + M). Hanya simbol
      // inilah yang dianggap notasi variabel; notasi asing dari kutipan jurnal
      // (mis. "(X3)" pada penelitian lain) TIDAK ikut dibuang.
      const kodeSimbol = [...new Set([...Object.keys(namaSimbol), 'M'])]
        .filter(Boolean)
        .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .sort((a, b) => b.length - a.length)
        .join('|');
      if (kodeSimbol) {
        // buang notasi dalam kurung: (X1) (X2) (Y) (Z) (M)
        t = t.replace(new RegExp(`\\s*\\((?:${kodeSimbol})\\)`, 'g'), '');
        // "X1 = Kompensasi Non Finansial" → cukup namanya (hindari "Nama = Nama")
        // pada daftar cakupan variabel 1.3 dan sejenisnya.
        t = t.replace(new RegExp(`\\b(?:${kodeSimbol})\\s*=\\s*(?=[A-Z])`, 'g'), '');
      }
      // ganti simbol lepas dengan nama variabel. Simbol di akhir kalimat
      // ("... terhadap Y.") juga wajib diganti, jadi TANPA pengecualian titik.
      // Urut kode terpanjang dulu agar X10 tidak dipotong jadi X1 + "0".
      for (const kode of Object.keys(namaSimbol).sort((a, b) => b.length - a.length)) {
        t = t.replace(new RegExp(`\\b${kode}\\b`, 'g'), namaSimbol[kode]);
      }
      // M sebagai simbol mediator → pakai nama variabel mediasi (Z) proyek.
      if (peta.z) t = t.replace(/\bM\b/g, peta.z);
      return t.replace(/Generasi\u0001/g, 'Generasi Z').replace(/Gen\u0002/g, 'Gen-Z');
    };

    // Teks markdown → runs: "**teks**" jadi teks biasa, "*teks*"/"_teks_" jadi italic
    // sungguhan. Tambahan hasil penyesuaian batch tesis:
    //  • "<br>" → line break (item 7) — kode "• <br>•" tak lagi tampil sebagai teks
    //    literal di DOCX, tapi jadi baris baru dalam paragraf/sel yang sama;
    //  • penanda variabel "X1"/"Y2"/"Z3" → run superskrip (item 13);
    //  • penanda hipotesis "H0"/"H1"… → run subskrip (item 10, paritas contoh H₁).
    const runsTeks = (teksAsli: string, opts: any = {}): any[] => {
      const teks = bersihSimbolVariabel(teksAsli);
      const out: any[] = [];
      const baris = String(teks).replace(/\*\*/g, '').split(/<br\s*\/?>/gi);
      baris.forEach((pot, bi) => {
        if (bi > 0) out.push(new TextRun({ text: '', font: TNR, size: 24, break: 1, ...opts }));
        const segs = pot.split(/(\*[^*\n]{1,160}\*|_[^_\n]{1,160}_)/g);
        for (const s of segs) {
          if (!s) continue;
          const dalam = (s.length > 2 && s[0] === '*' && s[s.length - 1] === '*') ? s.slice(1, -1)
            : (s.length > 2 && s[0] === '_' && s[s.length - 1] === '_') ? s.slice(1, -1) : '';
          // Notasi variabel (X1/X2/Z/Y) dan hipotesis (H1..H7) ditulis apa adanya
          // seperti pada naskah acuan Tridinanti — BUKAN superscript/subscript.
          if (dalam) {
            out.push(new TextRun({ text: dalam, font: TNR, size: 24, ...opts, italics: true }));
            continue;
          }
          // Pokok 2: SEMUA istilah/istilah Inggris dicetak miring otomatis
          // (narasi, isi tabel, caption). Segmen eksplisit *…* di atas menang.
          for (const seg of segmentItalic(s)) {
            if (!seg.s) continue;
            out.push(new TextRun({ text: seg.s, font: TNR, size: 24, ...opts, italics: seg.it ? true : (opts?.italics ?? false) }));
          }
        }
      });
      return out;
    };

    // Paragraf biasa (rata kanan-kiri, spasi 2,0, indent 1,27 cm) + hyperlink URL/DOI.
    // Baris "Sumber :" tabel/gambar mengikuti acuan Tridinanti: miring 10 pt, spasi 1.
    // Baris "Keterangan:" + penjelasannya juga 10 pt.
    const P = (text: string, opts: any = {}) => {
      const sumber = /^\s*(Sumber|Judul (Tabel|Gambar))\s*:/i.test(String(text));
      const kecil = sumber || !!opts.kecil;
      // Spasi diatur terpisah dari ukuran font: Daftar Pustaka tetap TNR 12 pt
      // (permintaan owner) namun memakai spasi tunggal (240).
      const spasi1 = kecil || !!opts.satuSpasi;
      // Baris identitas responden & skala Likert lampiran: rata kiri, tanpa indent.
      const kiri = sumber
        || /^(Usia Responden|Jenis Kelamin|Pendidikan|Jabatan|Masa Kerja)\s*:/i.test(String(text))
        || /^\d\s*=\s*[A-Z]/.test(String(text));
      const gayaKecil: any = { size: kecil ? 20 : 24 };
      // Baris "Sumber:" pada naskah acuan penulis TIDAK dicetak miring; istilah
      // Inggris di dalamnya tetap dimiringkan otomatis oleh segmentItalic.
      const parts = String(text).split(/(https?:\/\/[^\s)<]+|(?:https?:\/\/)?doi\.org\/[^\s)<]+)/g);
      const runs: any[] = [];
      for (const seg of parts) {
        if (!seg) continue;
        if (/^(https?:\/\/|doi\.org\/)/.test(seg)) {
          const link = /^https?:\/\//.test(seg) ? seg : `https://${seg}`;
          runs.push(new ExternalHyperlink({ children: [new TextRun({ text: seg, style: 'Hyperlink', font: TNR, ...gayaKecil })], link }));
        } else {
          runs.push(...runsTeks(seg, gayaKecil));
        }
      }
      C.push(new Paragraph({
        alignment: kiri ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
        spacing: { line: spasi1 ? 240 : 480 },
        indent: kiri ? undefined : (opts.hang ? { left: 720, hanging: 720 } : { firstLine: 720 }),
        children: runs,
      }));
    };

    // Sel tabel: header hijau C5E0B3 (acuan Tridinanti), teks 12 pt, spasi tunggal.
    // Owner: SELURUH isi tabel rata kanan-kiri (justify); kepala tabel rata tengah.
    const cell = (text: string, header = false, warna?: string, size = 24, lineSpasi = 240) => {
      const isi = String(text || '');
      const align = header ? AlignmentType.CENTER : AlignmentType.JUSTIFIED;
      return new TableCell({
        margins: { top: 40, bottom: 40, left: 80, right: 80 },
        ...(header && warna ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: warna } } : {}),
        children: [new Paragraph({
          alignment: align,
          spacing: { line: lineSpasi },
          children: runsTeks(isi, { size, bold: header }),
        })],
      });
    };
    const tblBorders = {
      top: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      left: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      right: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    };

    // Blok daftar bernomor → reference unik per blok, supaya nomor RESTART antar-bagian
    // (paritas referensi: identifikasi 1-5, manfaat 1-2, batasan 1-4 — tidak nyambung)
    // — state-nya kini dideklarasikan di atas H() (sekalian dipakai H() untuk menutup blok)

    // Registrasi font TTF untuk semua gambar bagan (sekali per proses).
    const pastikanFontBagan = async (): Promise<void> => {
      if (fontBaganOke) return;
      fontBaganOke = true;
      try {
        const { GlobalFonts } = await import('@napi-rs/canvas');
        const fsp = await import('node:fs');
        const pathp = await import('node:path');
        const nama = 'diagram-serif.ttf';
        const kandidat = [
          pathp.join(process.cwd(), 'fonts', nama),
          pathp.join(__dirname, '..', '..', 'fonts', nama),
        ];
        const fp = kandidat.find((p: string) => fsp.existsSync(p));
        if (fp) {
          for (const alias of ['Times New Roman', 'Liberation Serif', 'Nimbus Roman', 'serif']) {
            GlobalFonts.registerFromPath(fp, alias);
          }
        } else {
          console.warn('font bagan tidak ditemukan:', kandidat.join(' | '));
        }
      } catch (e) {
        console.warn('gagal mendaftarkan font bagan:', e);
      }
    };

    // Kerangka berpikir profesional (model mediasi) — renderer DETERMINISTIK.
    // Label kotak & kode hipotesis diambil dari PROYEK (peta nama variabel +
    // pemetaan hipotesis mesin referensi) sehingga generik untuk judul apa pun:
    // X1/X2 (kiri) → Z (tengah) → Y (kanan). Panah solid = pengaruh langsung,
    // panah putus-putus = pengaruh mediasi (indirect effect).
    const gambarKerangkaMediasi = async (): Promise<{ buf: Uint8Array; w: number; h: number } | null> => {
      try {
        const { createCanvas } = await import('@napi-rs/canvas');
        await pastikanFontBagan();
        const xs = (peta.x.length ? peta.x : [{ kode: 'X1', nama: 'X1' }, { kode: 'X2', nama: 'X2' }]).slice(0, 4);
        const adaZ = !!peta.z;
        const nmZ = peta.z || '';
        const nmY = peta.y || 'Y';
        const nX = xs.length;

        const sk = 2;
        const fNode = 'bold 15px "Times New Roman","Liberation Serif",serif';
        const fLab = '12px "Times New Roman","Liberation Serif",serif';
        const probe = createCanvas(8, 8).getContext('2d') as any;
        const bungkus = (t: string, maks: number): string[] => {
          probe.font = fNode;
          if (probe.measureText(t).width <= maks) return [t];
          const baris: string[] = [];
          let kini = '';
          for (const k of String(t).split(' ')) {
            const uji = kini ? `${kini} ${k}` : k;
            if (probe.measureText(uji).width <= maks) kini = uji;
            else { if (kini) baris.push(kini); kini = k; }
          }
          if (kini) baris.push(kini);
          return baris;
        };
        const MAKS = 190;
        const labelX = xs.map((v) => bungkus(v.nama, MAKS).concat(`(${v.kode})`));
        const labelZ = adaZ ? bungkus(nmZ, MAKS).concat('(Z)') : [];
        const labelY = bungkus(nmY, MAKS).concat('(Y)');
        probe.font = fNode;
        const lebarTeks = [...labelX, labelZ, labelY].flat().map((b) => probe.measureText(b).width);
        const nodeW = Math.min(270, Math.ceil(Math.max(150, ...lebarTeks)) + 28);
        const tinggi = (brs: string[]) => brs.length * 20 + 24;

        const pad = 26;
        const gapX = 118;
        const gapY = 34;
        const tinggiX = xs.map((_, i) => tinggi(labelX[i]));
        const totalX = tinggiX.reduce((a, b) => a + b, 0) + gapY * (xs.length - 1);
        const tinggiZ = tinggi(labelZ);
        const tinggiY = tinggi(labelY);
        const isiH = Math.max(totalX, tinggiZ + 60, tinggiY + 60, 150);

        const kolomZ = pad + nodeW + gapX;
        const kolomY = adaZ ? kolomZ + nodeW + gapX : pad + nodeW + gapX;
        const W = kolomY + nodeW + pad;
        const H = isiH + pad * 2;

        const cv = createCanvas(Math.ceil(W * sk), Math.ceil(H * sk));
        const g = cv.getContext('2d') as any;
        g.scale(sk, sk);
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
        g.textAlign = 'center'; g.textBaseline = 'middle';

        const box = (x: number, y: number, brs: string[]) => {
          const h = tinggi(brs);
          g.fillStyle = '#ffffff'; g.fillRect(x, y, nodeW, h);
          g.strokeStyle = '#000000'; g.lineWidth = 1.6;
          g.strokeRect(x + 0.8, y + 0.8, nodeW - 1.6, h - 1.6);
          g.fillStyle = '#000000'; g.font = fNode;
          const cy = y + h / 2 - ((brs.length - 1) * 20) / 2;
          brs.forEach((b, k) => g.fillText(b, x + nodeW / 2, cy + k * 20));
        };
        const ujung = (x2: number, y2: number, ang: number) => {
          const p = 8; g.beginPath(); g.moveTo(x2, y2);
          g.lineTo(x2 - p * Math.cos(ang - 0.42), y2 - p * Math.sin(ang - 0.42));
          g.lineTo(x2 - p * Math.cos(ang + 0.42), y2 - p * Math.sin(ang + 0.42));
          g.closePath(); g.fill();
        };
        const garis = (x1: number, y1: number, x2: number, y2: number, dashed?: boolean) => {
          g.strokeStyle = '#000000'; g.fillStyle = '#000000'; g.lineWidth = 1.2;
          g.setLineDash(dashed ? [6, 4] : []);
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
          g.setLineDash([]); ujung(x2, y2, Math.atan2(y2 - y1, x2 - x1));
        };
        const kurva = (x1: number, y1: number, cx: number, cy: number, x2: number, y2: number) => {
          g.strokeStyle = '#000000'; g.fillStyle = '#000000'; g.lineWidth = 1.2;
          g.setLineDash([6, 4]);
          g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke();
          g.setLineDash([]); ujung(x2, y2, Math.atan2(y2 - cy, x2 - cx));
        };
        const label = (x: number, y: number, t: string) => {
          if (!t) return;
          g.font = fLab;
          const w = g.measureText(t).width + 6;
          g.fillStyle = '#ffffff'; g.fillRect(x - w / 2, y - 9, w, 16);
          g.fillStyle = '#000000'; g.fillText(t, x, y);
        };

        const yAwalX = pad + (isiH - totalX) / 2;
        const yX: number[] = [];
        { let y = yAwalX; for (let i = 0; i < nX; i++) { yX.push(y); y += tinggiX[i] + gapY; } }
        const yZ = pad + (isiH - tinggiZ) / 2;
        const yY = pad + (isiH - tinggiY) / 2;

        // Kode hipotesis mengikuti pemetaan mesin referensi (fallback posisional).
        const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const hips: any[] = Array.isArray(pr.content?.referensiPool?.hipotesis)
          ? (pr.content!.referensiPool as PoolReferensi).hipotesis : [];
        const cariH = (dari: string, ke: string, via?: string | null): string => {
          const d = norm(dari), k = norm(ke), v = via ? norm(via) : '';
          const h = hips.find((x: any) =>
            norm(x.dari) === d && norm(x.ke) === k && (via ? norm(x.via) === v : !x.via));
          return h?.kode || '';
        };

        // Gambar kotak dulu (agar panah digambar di atasnya sesuai urutan).
        xs.forEach((v, i) => box(pad, yX[i], labelX[i]));
        if (adaZ) box(kolomZ, yZ, labelZ);
        box(kolomY, yY, labelY);

        xs.forEach((v, i) => {
          const yc = yX[i] + tinggiX[i] / 2;
          const atas = yc <= isiH / 2;
          // Xi → Y langsung (solid). Rute ke tepi atas/bawah kotak Y agar tidak
          // memotong kotak Z di tengah.
          const yTarget = nX === 1
            ? yY + tinggiY * (atas ? 0.2 : 0.8)
            : yY + tinggiY * (i / (nX - 1)) * 0.7 + tinggiY * 0.15;
          const yStart = nX === 1 ? yc : (atas ? yX[i] : yX[i] + tinggiX[i]);
          garis(pad + nodeW, yStart, kolomY - 2, yTarget);
          const hd = cariH(v.nama, nmY) || `H${i + 1}`;
          label((pad + nodeW + kolomY) / 2, (yStart + yTarget) / 2 - 10, hd);
          if (adaZ) {
            // Xi → Z langsung (solid) — ke sisi kiri Z sesuai posisi X.
            const yZtarget = yZ + tinggiZ * (atas ? 0.24 : 0.76);
            garis(pad + nodeW, yc, kolomZ - 2, yZtarget);
            const hz = cariH(v.nama, nmZ) || `H${nX + 1 + i}`;
            label((pad + nodeW + kolomZ) / 2, (yc + yZtarget) / 2 + 12, hz);
            // Mediasi Xi → Y via Z (putus-putus) — lengkung jauh dari Z (indirect effect).
            const cx = (pad + nodeW + kolomY) / 2;
            const ctrlY = atas ? pad + 2 : pad + isiH - 2;
            const yEnd = yY + tinggiY / 2;
            kurva(pad + nodeW, yc, cx, ctrlY, kolomY - 2, yEnd);
            const hm = cariH(v.nama, nmY, nmZ) || `H${2 * nX + 2 + i}`;
            label(cx, atas ? ctrlY + 16 : ctrlY - 16, hm);
          }
        });
        if (adaZ) {
          garis(kolomZ + nodeW, yZ + tinggiZ / 2, kolomY - 2, yY + tinggiY / 2);
          const hzy = cariH(nmZ, nmY) || `H${2 * nX + 1}`;
          label((kolomZ + nodeW + kolomY) / 2, yZ + tinggiZ / 2 - 12, hzy);
        }

        return { buf: cv.toBuffer('image/png'), w: 500, h: Math.round((500 * H) / W) };
      } catch (e) {
        console.warn('gagal membuat diagram kerangka:', e);
        return null;
      }
    };

    // Bagan (kerangka berpikir dll.) → PNG kotak + panah via canvas —
    // paritas referensi yang menyisipkan 54 PNG; teks diambil dari blok markdown berpanah
    const gambarDiagram = async (items: string[]): Promise<{ buf: Uint8Array; w: number; h: number } | null> => {
      try {
        const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
        if (!fontBaganOke) {
          fontBaganOke = true;
          try {
            const fsp = await import('node:fs');
            const pathp = await import('node:path');
            const nama = 'diagram-serif.ttf';
            const kandidat = [
              pathp.join(process.cwd(), 'fonts', nama),
              pathp.join(__dirname, '..', '..', 'fonts', nama),
            ];
            const fp = kandidat.find((p: string) => fsp.existsSync(p));
            if (fp) {
              for (const alias of ['Times New Roman', 'Liberation Serif', 'Nimbus Roman', 'serif']) {
                GlobalFonts.registerFromPath(fp, alias);
              }
            } else {
              console.warn('font bagan tidak ditemukan:', kandidat.join(' | '));
            }
          } catch (e) {
            console.warn('gagal mendaftarkan font bagan:', e);
          }
        }
        const isPanah = (t: string) => /^(↓|↑|→|←|⇒|➜|⟶|-->|->)$/.test(t.trim());
        const pecah = (teks: string): { k: 'n' | 'p'; t: string }[] => {
          const t = teks.trim();
          if (isPanah(t)) return [{ k: 'p', t }];
          const m = t.match(/^(.+?)\s*(↓|↑|→|←|⇒|➜|⟶|-->|->)\s*(.+)$/);
          if (!m) return [{ k: 'n', t }];
          return [...pecah(m[1]), { k: 'p', t: m[2] }, ...pecah(m[3])];
        };
        const seq: { k: 'n' | 'p'; t: string }[] = [];
        for (const raw of items) seq.push(...pecah(String(raw)));
        if (seq.filter((s) => s.k === 'n').length < 2 || !seq.some((s) => s.k === 'p')) return null;
        // rapikan: buang panah/node identik berurutan
        const rapi: { k: 'n' | 'p'; t: string }[] = [];
        for (const s of seq) {
          const akhir = rapi[rapi.length - 1];
          if (akhir && akhir.k === s.k && akhir.t === s.t) continue;
          if (s.k === 'p' && akhir && akhir.k === 'p') continue;
          rapi.push(s);
        }
        // ── Model mediasi (X1, X2 → Z → Y): gambar graf berlapis, bukan rantai linear ──
        {
          const gab = items.join(' ').toUpperCase();
          const adaX1 = /\bX1\b/.test(gab);
          const adaX2 = /\bX2\b/.test(gab);
          const adaY = /\bY\b/.test(gab);
          const adaZ = /\bZ\b/.test(gab) || /\bM\b/.test(gab) || /ENGAGEMENT/.test(gab);
          if (adaX1 && adaX2 && adaY && adaZ) {
            const buangPanah = (t: string) => t.replace(/(?:→|←|↑|↓|⇒|➜|⟶|-->|->)/g, ' ').replace(/\s+/g, ' ').trim();
            const petaLabel: Record<string, string> = {};
            for (const raw of items) {
              const t = buangPanah(raw).replace(/\.$/, '').trim();
              const m = t.match(/^(.+?)\s*\((X1|X2|Y|Z|M)\)$/i);
              if (m && !/\((?:X1|X2|Y|Z|M)\)/i.test(m[1]) && m[1].length < 60) {
                petaLabel[m[2].toUpperCase()] = m[1].trim();
              }
            }
            const NX1: string[] = [petaLabel.X1 || peta.nama.X1 || 'X1', '(X1)'];
            const NX2: string[] = [petaLabel.X2 || peta.nama.X2 || 'X2', '(X2)'];
            const NY: string[] = [petaLabel.Y || peta.nama.Y || 'Y', '(Y)'];
            const NZ: string[] = [petaLabel.Z || petaLabel.M || peta.nama.Z || 'Z', '(Z)'];

            const sk = 2, W = 600, H = 360, bw = 160, bh = 72;
            const pos = { X1: { x: 18, y: 26 }, X2: { x: 18, y: 262 }, Z: { x: 220, y: 144 }, Y: { x: 422, y: 144 } };
            const cv = createCanvas(W * sk, H * sk);
            const g = cv.getContext('2d');
            g.scale(sk, sk);
            g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
            g.textAlign = 'center'; g.textBaseline = 'middle';
            const fNode = '13px "Times New Roman","Liberation Serif",serif';
            const fLab = '12px "Times New Roman","Liberation Serif",serif';
            const bungkusNode = (brs: string[]) => {
              const out: string[] = [];
              g.font = fNode;
              for (const b of brs) {
                if (g.measureText(b).width <= bw - 16) { out.push(b); continue; }
                let kini = '';
                for (const k of b.split(' ')) {
                  const uji = kini ? `${kini} ${k}` : k;
                  if (g.measureText(uji).width <= bw - 16) kini = uji;
                  else { if (kini) out.push(kini); kini = k; }
                }
                if (kini) out.push(kini);
              }
              return out.slice(0, 4);
            };
            const kotak = (x: number, y: number, brs: string[]) => {
              g.fillStyle = '#ffffff'; g.fillRect(x, y, bw, bh);
              g.strokeStyle = '#000000'; g.lineWidth = 1.4;
              g.strokeRect(x + 0.7, y + 0.7, bw - 1.4, bh - 1.4);
              g.fillStyle = '#000000'; g.font = fNode;
              const lines = bungkusNode(brs);
              const cy = y + bh / 2 - ((lines.length - 1) * 18) / 2;
              lines.forEach((b, k) => g.fillText(b, x + bw / 2, cy + k * 18));
            };
            const panah = (x1: number, y1: number, x2: number, y2: number, label?: string, dashed?: boolean) => {
              g.strokeStyle = '#000000'; g.fillStyle = '#000000'; g.lineWidth = 1.2;
              g.setLineDash(dashed ? [5, 4] : []);
              g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
              g.setLineDash([]);
              const ang = Math.atan2(y2 - y1, x2 - x1), p = 7;
              g.beginPath(); g.moveTo(x2, y2);
              g.lineTo(x2 - p * Math.cos(ang - 0.42), y2 - p * Math.sin(ang - 0.42));
              g.lineTo(x2 - p * Math.cos(ang + 0.42), y2 - p * Math.sin(ang + 0.42));
              g.closePath(); g.fill();
              if (label) {
                g.font = fLab;
                const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
                const w = g.measureText(label).width + 4;
                g.fillStyle = '#ffffff'; g.fillRect(mx - w / 2, my - 8, w, 14);
                g.fillStyle = '#000000'; g.fillText(label, mx, my);
              }
            };
            kotak(pos.X1.x, pos.X1.y, NX1);
            kotak(pos.X2.x, pos.X2.y, NX2);
            kotak(pos.Z.x, pos.Z.y, NZ);
            kotak(pos.Y.x, pos.Y.y, NY);
            // jalur langsung (H1–H5) solid + jalur mediasi (H6–H7) PUTUS-PUTUS.
            // Pemetaan mengikuti hipotesis standar model mediasi:
            // H1=X1→Y, H2=X2→Y, H3=X1→Z, H4=X2→Z, H5=Z→Y,
            // H6=X1→Y melalui Z, H7=X2→Y melalui Z (indirect effect).
            // H6/H7 digambar dari Xi menuju Y melewati SISI LUAR kotak Z
            // (H6 di atas, H7 di bawah) agar tidak bertumpuk/menyilang dengan
            // jalur langsung H1–H5 maupun jalur Xi→Z (H3/H4).
            panah(pos.X1.x + bw, pos.X1.y + bh * 0.72, pos.Z.x, pos.Z.y + bh * 0.28, 'H3');
            panah(pos.X2.x + bw, pos.X2.y + bh * 0.28, pos.Z.x, pos.Z.y + bh * 0.72, 'H4');
            panah(pos.Z.x + bw, pos.Z.y + bh / 2, pos.Y.x, pos.Y.y + bh / 2, 'H5');
            panah(pos.X1.x + bw * 0.72, pos.X1.y, pos.Y.x + bw * 0.18, pos.Y.y, 'H1');
            panah(pos.X2.x + bw * 0.72, pos.X2.y + bh, pos.Y.x + bw * 0.18, pos.Y.y + bh, 'H2');
            panah(pos.X1.x + bw, pos.X1.y + bh * 0.62, pos.Y.x, pos.Y.y + bh * 0.04, 'H6', true);
            panah(pos.X2.x + bw, pos.X2.y + bh * 0.38, pos.Y.x, pos.Y.y + bh * 0.96, 'H7', true);
            return { buf: cv.toBuffer('image/png'), w: W, h: H };
          }
        }
        const skala = 2;
        const pxTeks = 15;
        const font = `${pxTeks}px "Times New Roman", "Liberation Serif", "Nimbus Roman", serif`;
        const probe = createCanvas(8, 8).getContext('2d');
        probe.font = font;
        const maksTeks = 400;
        const bungkus = (t: string): string[] => {
          if (probe.measureText(t).width <= maksTeks) return [t];
          const kata = t.split(' ');
          const baris: string[] = [];
          let kini = '';
          for (const k of kata) {
            const uji = kini ? `${kini} ${k}` : k;
            if (probe.measureText(uji).width <= maksTeks) kini = uji;
            else { if (kini) baris.push(kini); kini = k; }
          }
          if (kini) baris.push(kini);
          return baris.slice(0, 4);
        };
        const nodes = rapi.filter((s) => s.k === 'n').map((s) => ({ baris: bungkus(s.t) }));
        const lebarTeks = Math.max(...nodes.map((n) => Math.max(...n.baris.map((b) => probe.measureText(b).width))));
        const nodeW = Math.ceil(lebarTeks) + 36;
        const nBaris = Math.max(...nodes.map((n) => n.baris.length));
        const boxH = nBaris * 20 + 24;
        const panahLen = 34;
        const pad = 18;
        let vertikal = rapi.some((s) => s.k === 'p' && s.t !== '→' && s.t !== '←');
        let W: number, H: number;
        if (vertikal) {
          H = pad * 2;
          for (const s of rapi) H += s.k === 'n' ? boxH : panahLen + 12;
          W = nodeW + pad * 2;
        } else {
          H = boxH + pad * 2;
          W = pad * 2;
          for (const s of rapi) W += s.k === 'n' ? nodeW + 14 : 52;
          if (W > 540) { // terlalu lebar → tumpuk vertikal
            vertikal = true;
            H = pad * 2;
            for (const s of rapi) H += s.k === 'n' ? boxH : panahLen + 12;
            W = nodeW + pad * 2;
          }
        }
        const cv = createCanvas(Math.ceil(W * skala), Math.ceil(H * skala));
        const ctx = cv.getContext('2d');
        ctx.scale(skala, skala);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const gambarBox = (x: number, y: number, brs: string[]) => {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, y, nodeW, boxH);
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.75, y + 0.75, nodeW - 1.5, boxH - 1.5);
          ctx.fillStyle = '#000000';
          const cy = y + boxH / 2 - ((brs.length - 1) * 20) / 2;
          brs.forEach((b, k) => ctx.fillText(b, x + nodeW / 2, cy + k * 20));
        };
        const gambarPanah = (x1: number, y1: number, x2: number, y2: number) => {
          ctx.strokeStyle = '#000000';
          ctx.fillStyle = '#000000';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const p = 8;
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - p * Math.cos(ang - 0.42), y2 - p * Math.sin(ang - 0.42));
          ctx.lineTo(x2 - p * Math.cos(ang + 0.42), y2 - p * Math.sin(ang + 0.42));
          ctx.closePath();
          ctx.fill();
        };
        let ni = 0;
        if (vertikal) {
          let y = pad;
          const cx = W / 2;
          for (const s of rapi) {
            if (s.k === 'n') { gambarBox(pad, y, nodes[ni].baris); ni++; y += boxH; }
            else {
              const keBawah = s.t !== '↑';
              gambarPanah(cx, keBawah ? y + 6 : y + panahLen + 6, cx, keBawah ? y + panahLen + 6 : y + 6);
              y += panahLen + 12;
            }
          }
        } else {
          let x = pad;
          const cy = H / 2;
          for (const s of rapi) {
            if (s.k === 'n') { gambarBox(x, pad, nodes[ni].baris); ni++; x += nodeW + 14; }
            else {
              const keKanan = s.t !== '←';
              gambarPanah(keKanan ? x + 4 : x + 44, cy, keKanan ? x + 44 : x + 4, cy);
              x += 52;
            }
          }
        }
        return { buf: cv.toBuffer('image/png'), w: Math.round(W), h: Math.round(H) };
      } catch {
        return null;
      }
    };

    // Parser markdown: heading (BAB / 1.1 / 1.1.1 / #), tabel, daftar, paragraf
    const mdBody = async (md: string, kunci = '') => {
      const lampiran = kunci === 'lampiran';
      // Bab I & Bab II: simbol variabel diganti nama pada teks. Gambar Bab II
      // tetap memakai simbol karena dibuat dari baris markdown mentah (gambarDiagram).
      sembunyiSimbolAktif = isTridinanti && (kunci === 'bab1' || kunci === 'bab2');
      tutupBlokDaftar(); prevList = false; // bab baru → rentetan daftar ikut ditutup
      const pakaiCustom = !!String(pr.custom_outline || '').trim();
      // Sub-judul H1 ("BAB II" ⏎ "Tinjauan Pustaka") mengikuti varian struktur proyek
      // — kualitatif "Kajian Pustaka", hukum "Tinjauan Pustaka dan Kerangka Teori", dst.
      const petaH1: Record<string, string> = {};
      for (const [id, b] of Object.entries(outlineFor(pr))) {
        const n = NOMOR_BAB[id] || 6;
        if (n >= 1 && n <= 5) petaH1[['', 'I', 'II', 'III', 'IV', 'V'][n]] = b.bab.replace(/^Bab\s+[IVX]+\s+/i, '');
      }
      // sub-bab lampiran: "6.1 …" → "Lampiran 1 …"; "6.1.1 …" → "L1.1 …" (ala referensi)
      const subJudul = (t: string, no: string) => {
        if (!isTridinanti) return `${no}  ${t}`;
        // Samakan label sub-bab dengan acuan Tridinanti (tanpa "Masalah", kapital "Yang").
        const tt = String(t)
          .replace(/^Latar Belakang Masalah$/i, 'Latar Belakang')
          .replace(/^Hasil Penelitian yang Relevan$/i, 'Hasil Penelitian Yang Relevan');
        const p = no.split('.').map((x) => parseInt(x, 10));
        if (p[0] === 6) return `${no}  ${tt}`; // lampiran tidak ikut skema A/B/C
        if (p.length === 2 && p[1] >= 1 && p[1] <= 26) return `${String.fromCharCode(64 + p[1])}.\t${tt}`;
        if (p.length === 3) return `${p[2]}.\t${tt}`;
        if (p.length === 4 && p[3] >= 1 && p[3] <= 26) return `${String.fromCharCode(96 + p[3])})\t${tt}`;
        return `${no}  ${tt}`;
      };
      // Caption tabel/gambar per bab: "Tabel 2.1 <Judul Tabel: …>" — center, bold,
      // di ATAS objek + field SEQ (paritas referensi; menghidupkan Daftar Tabel/Gambar).
      // Teks judul diambil dari baris "Judul Tabel:/Gambar:" buatan AI (item 2) dengan
      // fallback judul sub-bab; lampiran memakai nomor "Tabel L<n>" (pola L1.x referensi).
      // noBab langsung dari kunci bab: judul bab kadang tak ditulis AI (proyek kedua
      // langsung "1.1 Latar Belakang" / "4 HASIL …") tetapi penomoran caption wajib
      // benar — dulu noBab 0 → seluruh caption bab itu hilang (#15).
      const NO_BAB: Record<string, number> = { bab1: 1, bab2: 2, bab3: 3, bab4: 4, bab5: 5, lampiran: 6 };
      let noBab = NO_BAB[kunci] || 0, nTabel = 0, nGambar = 0, judulAktif = '';
      let nLampiran = 0; // caption "Lampiran N" (Tridinanti) — menghidupkan Daftar Lampiran
      let sudahBab = false; // H1 "BAB …" sudah terbit → "BAB …" berikutnya = teks biasa
      let judulObjek = ''; // "Judul Tabel:/Gambar:" yang menunggu objeknya muncul
      const romawiKeAngka = (r: string) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'].indexOf(r) + 1;
      const angkaKeRomawi = (n: number) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][n - 1] || `N${n}`;
      const caption = (label: 'Tabel' | 'Gambar', n: number, judul?: string) => {
        // tanpa nomor bab (daftar pustaka) → tanpa caption; Bab I–V & Lampiran bernomor
        if (!noBab) return;
        // Acuan Tridinanti: baris 1 "Tabel 2. 1", baris 2 judul — keduanya tebal & tengah.
        const anak: any[] = [
          new TextRun({ text: `${label} ${noBab}.`, font: TNR, size: 24, bold: true }),
          new SimpleField(`SEQ ${label} \\s 1`, String(n)),
        ];
        if (judul) {
          anak.push(new TextRun({ text: '', font: TNR, size: 24, bold: true, break: 1 }));
          // Judul tabel/gambar: istilah Inggris ikut dimiringkan (semua halaman).
          anak.push(...runsTeks(judul, { bold: true }));
        }
        C.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 60, line: 240 }, // judul tabel = spasi 1
          keepNext: true, // caption jangan terpisah dari tabel/gambar
          children: anak,
        }));
      };
      // OPSI B (diputuskan owner): baris "Judul Tabel: …" tidak dicetak sama sekali —
      // hanya mengisi judulObjek untuk caption; flush cukup membuang judul yang
      // menunggu (tak ada paragraf yang pernah terbit).
      const flushJudul = () => { judulObjek = ''; };
      // Caption lampiran Tridinanti: "Lampiran <SEQ> <judul>" — dipakai Daftar Lampiran.
      const captionLampiran = (n: number, judul?: string) => {
        C.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          pageBreakBefore: true,
          spacing: { before: 240, after: 240, line: 480 },
          keepNext: true,
          children: [
            new TextRun({ text: 'Lampiran ', font: TNR, size: 24, bold: true }),
            new SimpleField('SEQ Lampiran \\s 1', String(n)),
            new TextRun({ text: judul ? ` ${judul}` : '', font: TNR, size: 24, bold: true }),
          ],
        }));
      };
      // Label tanpa nomor (paritas template): TEBAL hitam, tanpa nomor, tidak ikut TOC.
      // Flag i agar label lampiran gaya baru ("Kuesioner Variabel X", "IDENTITAS RESPONDEN 1-4")
      // ikut dikenali (#20).
      const LABEL_TEBAL = /^(?:Definisi Konseptual|Definisi Operasional|Kisi-?Kisi Instrumen|Kisi-?Kisi Penelitian|Variabel [A-Z]\w*(?: dan [A-Z]\w*)?|Kuesioner (?:Variabel )?[A-Z][A-Za-z ]{0,40}(?: \([A-Z0-9]{1,4}\))?|Pertanyaan Penyaring \(Screening Questions\)|Pertanyaan Penyaring|Identitas Responden(?:\s+\d+(?:-\d+)?)?|Kuesioner Utama|Deskriptif Data Demografis Responden|Analisis Statistik Deskriptif|Analisis Statistik Inferensial|Analisa Outer Model|Analisa Inner Model|Convergent Validity|Discriminant Validity|Cross Loading|Pengujian Hipotesis|Analisis Regresi Linear Berganda|Uji Reliabilitas|Uji Validitas|Uji Asumsi Klasik|Uji Hipotesis|Pengertian [A-Z]\w*(?: dan [A-Z]\w*)?|Dimensi dan Indikator [A-Z]\w*|Analisis Deskriptif|Tabulasi Data|Hasil Uji Asumsi Klasik|Uji Normalitas|Uji Multikolinearitas|Uji Heteroskedastisitas|KUESIONER UTAMA|Petunjuk Pengisian|Pilihan Jawaban|Variabel [A-Z][^.?!]{0,60}\))\s*:?\s*$/i;
      // Label lampiran yang dipakai TEBAL + DIGARIS BAWAHI (#20 contoh format kuesioner)
      const LABEL_GARIS = /^(?:Identitas Responden(?:\s+\d+(?:-\d+)?)?|Petunjuk Pengisian)\s*:?\s*$/i;
      const LABEL_HURUF = /^\([a-e]\)\s+[A-Z][^.?!]{2,90}$/;
      const LABEL_PENGARUH = /^Pengaruh\s.{3,90}(?:terhadap|Dengan)\s.{3,60}(?:Pada\s[^.]{2,40}\.|[^\s.][^.]{0,40})$/;
      // Sel tabel: pipe eksternal OPSIONAL ("a | b" atau "| a | b |") — sel kosong dipertahankan
      const selTabel = (s: string) => {
        const t = String(s || '').trim().replace(/^\|/, '').replace(/\|$/, '');
        return t.split('|').map((c) => c.trim());
      };
      const barisPemisah = (s: string) => {
        const p = selTabel(s);
        // AI kadang menulis ":--" (2 strip) — ikuti kelonggaran parser lama: minimal 1 strip
        return p.length >= 2 && p.every((c) => /^:?-+:?$/.test(c));
      };
      // Baris pendek kandidat blok bagan (untuk deteksi ↓/→) — baris judul objek &
      // baris "Sumber :" tidak boleh tertelan jadi kotak bagan
      const pendek = (idx: number) => {
        const l = (lines[idx] || '').trim();
        if (!l) return false;
        // Baris bagan boleh lebih panjang (model kadang menulis rantai
        // "X1 → Z → Y" dalam satu baris); paragraf biasa tetap dibatasi 72.
        const diagram = /(↓|↑|→|←|⇒|➜|⟶|-->|->)/.test(l)
          || /\((?:X1|X2|Y|Z|M)\)/i.test(l)
          || /^[│└┌┐┘├┤┬┴┼─━═║╔╗╚╝\s]+$/.test(l);
        return l.length <= (diagram ? 220 : 72)
          && !/^(#{1,6}\s|BAB\s+[IVX]|\d+\.\d+\s|DAFTAR |LAMPIRAN\b|\||Judul\s+(?:Tabel|Gambar)\s*:|Sumber\s*:)/i.test(l.replace(/\*\*/g, ''));
      };
      // Daftar bernomor → satu butir per paragraf. Blok/level dikelola bersama H()
      // (lihat deklarasi blokTerbuka di atas) supaya nomor tak restart di tengah rentetan.
      const pushNum = (teks: string, lvl: number, nomor?: number, opsi: any = {}) => {
        // Tingkat > 0 selalu menyambung blok aktif (Word me-restart sendiri tiap kali
        // tingkat di atasnya maju). Tingkat 0 hanya menyambung bila nomor AI lanjutan
        // (1,2,3… — angka lompat tetap ditoleransi) atau masih rentetan butir yang sama;
        // ini yang membuat "2. Kegunaan Praktis" tetap 2 walau terpisah paragraf penjelas.
        const lanjut = blokTerbuka > 0 && (lvl > 0
          ? true
          : nomor != null ? nomor >= (hitungLevel[0] || 0) + 1 : prevList);
        if (!lanjut) bukaBlokDaftar();
        hitungLevel[lvl] = (hitungLevel[lvl] || 0) + 1;
        let children: any[];
        if (opsi && opsi.boldJudul) {
          // Hanya JUDUL butir yang tebal — isi penjelasnya tetap normal. Judul =
          // sampai titik pertama yang mengikuti notasi variabel "(…)"; bila tak
          // ada, jatuh ke titik/koma pertama.
          const dasar = { ...opsi }; delete dasar.boldJudul;
          const s0 = String(teks);
          const mJudul = s0.match(/^([\s\S]{0,240}?\)\s*\.)(\s+[\s\S]+)$/)
            || s0.match(/^([\s\S]{0,240}?[.!?])(\s+[\s\S]+)$/);
          children = mJudul
            ? [...runsTeks(mJudul[1], { ...dasar, bold: true }),
              ...runsTeks(' ' + mJudul[2].replace(/^\s+/, ''), { ...dasar, bold: false })]
            : runsTeks(s0, { ...dasar, bold: true });
        } else {
          children = runsTeks(teks, opsi);
        }
        C.push(new Paragraph({
          numbering: { reference: `daftar-num-${blokTerbuka}`, level: lvl },
          alignment: AlignmentType.JUSTIFIED,
          spacing: { line: 480 },
          children,
        }));
        prevList = true;
      };
      const lines = String(md || '').split('\n');
      let i = 0;
      let modeKecil = false; // baris 10 pt setelah "Keterangan:" (paritas acuan)
      while (i < lines.length) {
        const raw = lines[i];
        const line = raw.trim();
        if (!line || /^-{3,}$/.test(line)) { modeKecil = false; i++; continue; }
        // deteksi pola tanpa ** — judul sub-bab yang AI tulis bold tetap jadi heading
        const dt = line.replace(/\*\*/g, '');

        // Baris judul objek buatan AI (item 2): "Judul Tabel: …" / "Judul Gambar: …"
        // → teks caption "Tabel n.n <judul>". Batas 400 kar (semula 160) supaya judul
        // panjang bab I (170 kar) ikut terkonsumsi — dulu regex lolos, barisnya nyasar
        // jadi paragraf polos dan caption jatuh ke fallback "Tabel 1.1 Latar Belakang".
        const mj = line.match(/^Judul\s+(Tabel|Gambar)\s*:\s*(.{2,400})$/i);
        if (mj) {
          judulObjek = mj[2].trim();
          // OPSI B (diputuskan owner): paragraf "Judul Tabel: …" TIDAK dicetak —
          // baris ini hanya jadi sumber teks caption "Tabel n.n <judul>".
          i++; prevList = false; continue;
        }
        // AI kadang menulis judul tabel sebagai baris "Tabel n.n <judul>" tepat di
        // atas tabel markdown (bukan format "Judul Tabel: …"). Konsumsi baris ini dan
        // jadikan caption agar tidak tercetak dua kali dan tidak jatuh ke fallback
        // "Tabel 1.1 <judul sub-bab>" (mis. "Latar Belakang Masalah").
        const mt = dt.match(/^Tabel\s+\d+\.\d+\s*[:.]?\s+(.{2,400})$/i);
        if (mt) {
          let jt = i + 1;
          while (jt < lines.length && !(lines[jt] || '').trim()) jt++;
          if (jt + 1 < lines.length && lines[jt].includes('|') && barisPemisah(lines[jt + 1])) {
            judulObjek = mt[1].trim();
            i++; prevList = false; continue;
          }
        }
        // Kerangka berpikir: blok ASCII art (X1/X2/Z/Y) di bawah "Judul Gambar: … Kerangka
        // Berpikir …" → satu GAMBAR profesional deterministik (gambarKerangkaMediasi).
        // Seluruh baris bagan dikonsumsi agar tak ada sisa "|"/"↓" yang tercetak.
        if (isTridinanti && judulObjek && /kerangka\s+berpikir/i.test(judulObjek)) {
          const bagan = (t: string) => {
            if (!t) return true;
            // Baris PROSA (mis. butir "1. Pengaruh Kompensasi (X1) … (Z). …")
            // tidak boleh dianggap bagian bagan walau memuat notasi "(Z)".
            if (t.length > 90) return false;
            if (/(↓|↑|→|←|⇒|➜|⟶|-->|->)/.test(t)) return true;
            if (/^[^\p{L}]*$/u.test(t)) return true;
            if (/\((?:X1|X2|Y|Z|M)\)/i.test(t)) return true;
            if (/^[\s|\\/\-–—_=]+$/.test(t)) return true;
            if (/^(?:\|\s*)?\(?[+\-−]?\)?\s*H[1-7]\b/.test(t)) return true;
            if (/^\(?Mediasi\s*H[1-7]/i.test(t)) return true;
            return false;
          };
          let j = i;
          let nKotak = 0;
          while (j < lines.length) {
            const t = (lines[j] || '').trim();
            if (t === '') {
              let k = j + 1;
              while (k < lines.length && !(lines[k] || '').trim()) k++;
              if (k < lines.length && bagan((lines[k] || '').trim())) { j++; continue; }
              break;
            }
            if (!bagan(t)) break;
            if (/\((?:X1|X2|Y|Z|M)\)/i.test(t)) nKotak++;
            j++;
          }
          if (nKotak >= 3) {
            const gbr = await gambarKerangkaMediasi();
            if (gbr) {
              nGambar++;
              judulObjek = '';
              C.push(new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 120, after: 60 },
                keepNext: true,
                children: [new ImageRun({ type: 'png', data: gbr.buf, transformation: { width: gbr.w, height: gbr.h } })],
              }));
              caption('Gambar', nGambar, 'Kerangka Berpikir');
              let ks = j;
              while (ks < lines.length && !(lines[ks] || '').trim()) ks++;
              if (!/^Sumber\s*:/i.test((lines[ks] || '').trim())) P(`Sumber : Diolah Penulis, (${tahun})`);
              i = j; prevList = false; continue;
            }
          }
        }

        // Judul tertunda tapi objek berikutnya bukan tabel/bagan → buang saja
        // (tak ada paragraf yang pernah dicetak — cukup reset judulObjek)
        if (judulObjek && !(dt.includes('|') && i + 1 < lines.length && barisPemisah(lines[i + 1]))
          && !(pendek(i) && pendek(i + 1))) flushJudul();

        // Bagan (kerangka berpikir): kumpulkan baris bagan (boleh diselingi satu baris
        // kosong) → satu PNG + caption di BAWAH gambar (kaidah Gambar Tridinanti).
        if (pendek(i) && pendek(i + 1)) {
          let j = i;
          const run: string[] = [];
          const diagramish = (t: string) => /(↓|↑|→|←|⇒|➜|⟶|-->|->)/.test(t) || /\((?:X1|X2|Y|Z|M)\)/i.test(t);
          while (j < lines.length && run.length < 24) {
            const t = (lines[j] || '').trim();
            if (pendek(j)) { run.push(t); j++; continue; }
            // lewati satu baris kosong bila baris sesudahnya masih bagian bagan
            if (t === '' && run.length && j + 1 < lines.length && pendek(j + 1) && diagramish(lines[j + 1])) { j++; continue; }
            break;
          }
          const kandidat = run.filter((t) => diagramish(t));
          while (kandidat.length > 1 && /[.!?]$/.test(kandidat[0])) kandidat.shift();
          while (kandidat.length > 1 && /[.!?]$/.test(kandidat[kandidat.length - 1])) kandidat.pop();
          const adaPanah = kandidat.some((t) => /(↓|↑|→|←|⇒|➜|⟶|-->|->)/.test(t));
          const kotak = kandidat.filter((t) => !/^(↓|↑|→|←|⇒|➜|⟶|-->|->)$/.test(t));
          if (adaPanah && kotak.length >= 2) {
            const gbr = await gambarDiagram(kandidat);
            if (gbr) {
              nGambar++;
              const judulGambar = (isTridinanti && /kerangka\s+berpikir/i.test(judulAktif))
                ? 'Kerangka Berpikir'
                : (judulObjek || judulAktif);
              judulObjek = '';
              C.push(new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 120, after: 60 },
                keepNext: true,
                children: [new ImageRun({ type: 'png', data: gbr.buf, transformation: { width: gbr.w, height: gbr.h } })],
              }));
              caption('Gambar', nGambar, judulGambar); // caption DI BAWAH gambar
              let ks = j;
              while (ks < lines.length && !lines[ks].trim()) ks++;
              if (isTridinanti && !/^Sumber\s*:/i.test((lines[ks] || '').trim())) {
                P(`Sumber : Diolah Penulis, (${tahun})`);
              }
              i = j; prevList = false; continue;
            }
          }
        }

        // Tabel markdown — pipe eksternal opsional: "No | Nama | …" + "---|---|…"
        if (dt.includes('|') && i + 1 < lines.length && barisPemisah(lines[i + 1])) {
          const cols = selTabel(dt);
          const rows: string[][] = [];
          i += 2;
          while (i < lines.length && lines[i].trim() && lines[i].includes('|')
            && !/^(#{1,6}\s|BAB\s+[IVX]|DAFTAR |LAMPIRAN\b)/i.test(lines[i].trim())) {
            rows.push(selTabel(lines[i].replace(/\*\*/g, '')));
            i++;
          }
          const jJudul = cols.findIndex((c) => /judul/i.test(c));
          nTabel++;
          // Lampiran kuesioner tidak memakai caption "Tabel 6.x" (paritas acuan).
          if (!lampiran) caption('Tabel', nTabel, judulObjek || judulAktif);
          judulObjek = '';
          // Lebar kolom proporsional isi (acuan Tridinanti: kolom "No"/kode sempit,
          // kolom uraian lebar) supaya tak ada kata terpotong seperti "N o".
          const bobotKolom = cols.map((c, k) => {
            const lens = [String(c || '').length, ...rows.map((r) => String(r[k] || '').length)];
            lens.sort((a, b) => a - b);
            const p75 = lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.75))] || 1;
            return Math.max(7, p75);
          });
          const totalBobot = bobotKolom.reduce((a, b) => a + b, 0) || 1;
          const LEBAR = 7850; // ~14 cm area teks (A4, margin L4/R3)
          const LEBAR_MIN = 820; // cukup untuk "Kode"/"TI01"/"STS (1)" tanpa terpotong
          let lebars = bobotKolom.map((b) => Math.max(LEBAR_MIN, Math.round((b / totalBobot) * LEBAR)));
          const jumlahL = lebars.reduce((a, b) => a + b, 0);
          if (jumlahL > LEBAR) {
            // Kembalikan kelebaran berlebih dari kolom yang masih di atas minimum.
            const bisa = lebars.map((x) => Math.max(0, x - LEBAR_MIN));
            const bisaSum = bisa.reduce((a, b) => a + b, 0) || 1;
            const lebih = jumlahL - LEBAR;
            lebars = lebars.map((x, i) => x - Math.round((lebih * bisa[i]) / bisaSum));
          }
          const columnWidths = lebars;
          // Tabel panjang (penelitian terdahulu) dipadatkan 10 pt seperti acuan.
          const studiTabel = isTridinanti && cols.some((c) => /peneliti/i.test(c));
          const szSel = studiTabel ? 20 : 24;
          const spSel = 240; // Pokok 9: semua tabel spasi tunggal (1,0)
          // Kisi-Kisi instrumen (permintaan owner): satu baris per DIMENSI, dimensi
          // bold, indikator bernomor & kode item per baris di dalam sel.
          const lowCols = cols.map((c) => String(c || '').toLowerCase());
          const iDimK = lowCols.findIndex((c) => c.includes('dimensi'));
          const iIndK = lowCols.findIndex((c) => c.includes('indikator'));
          const iKodeK = lowCols.findIndex((c) => /item|butir|pernyataan/.test(c));
          const iNoK = lowCols.findIndex((c) => (/^no\b|nomor/.test(c)) && !/butir|item|pernyataan/.test(c));
          const kisiKisi = isTridinanti && iDimK >= 0 && iIndK >= 0;
          const cellKisi = (text: string, opsi: any = {}) => new TableCell({
            margins: { top: 40, bottom: 40, left: 80, right: 80 },
            children: [new Paragraph({
              alignment: opsi.center ? AlignmentType.CENTER : AlignmentType.JUSTIFIED,
              spacing: { line: spSel },
              children: runsTeks(text, { size: szSel, bold: !!opsi.bold }),
            })],
          });
          let barisIsi: any[];
          if (kisiKisi) {
            // Kelompokkan baris berurutan menurut dimensi.
            const grup: string[][][] = [];
            for (const r of rows) {
              const last = grup[grup.length - 1];
              if (last && String(last[0][iDimK] || '').trim() === String(r[iDimK] || '').trim()) last.push(r);
              else grup.push([r]);
            }
            barisIsi = grup.map((g, gi) => new TableRow({
              cantSplit: true,
              children: cols.map((_, k) => {
                if (k === iDimK) return cellKisi(String(g[0][iDimK] || ''), { bold: true });
                if (k === iIndK) {
                  const isi = g.map((r, idx) => `${idx + 1}. ${String(r[iIndK] || '').trim()}`).join('<br>');
                  return cellKisi(isi);
                }
                if (k === iKodeK) {
                  const kode = g.map((r) => String(r[k] || '').trim()).filter(Boolean);
                  return cellKisi(kode.join('<br>'));
                }
                if (k === iNoK) return cellKisi(String(gi + 1));
                return cellKisi(String(g[0][k] || ''));
              }),
            }));
          } else {
            barisIsi = rows.map((r) => new TableRow({
              cantSplit: true,
              children: cols.map((_, k) => cell(jJudul >= 0 && r[k] ? rapikanJudul(r[k]) : (r[k] || ''), false, undefined, szSel, spSel)),
            }));
          }
          // Permintaan owner: terapkan AutoFit Window + AutoFit Contents sekaligus
          // lebar kolom tetap → layout AUTOFIT + lebar 100% + columnWidths tetap.
          C.push(new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.AUTOFIT,
            columnWidths,
            borders: tblBorders,
            rows: [
              // Header hijau khas tabel Tridinanti (C5E0B3); lampiran lain tetap biru.
              new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: cols.map((c) => cell(c, true, isTridinanti ? 'C5E0B3' : (lampiran ? 'DDEBF7' : undefined), szSel, 240)),
              }),
              ...barisIsi,
            ],
          }));
          // Item 12: baris "Sumber:" menempel mepet di bawah tabel (tanpa jarak), baru
          // satu baris kosong spasi 1 sebelum blok berikutnya.
          let js = i;
          while (js < lines.length && !lines[js].trim()) js++;
          const barisSumber = (lines[js] || '').replace(/\*\*/g, '').trim();
          if (/^Sumber\s*:/i.test(barisSumber)) { P(barisSumber); i = js + 1; }
          // Acuan Tridinanti: SETIAP tabel bab wajib punya baris Sumber di bawahnya.
          // Bila AI lupa, sistem menambahkan sumber baku (lampiran kuesioner tidak).
          else if (isTridinanti && !lampiran) { P(`Sumber : Diolah Penulis, (${tahun})`); }
          C.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
          prevList = false;
          continue;
        }

        // Judul bab dicek SEBELUM heading "#": "### BAB IV HASIL ANALISIS …" dulu tertangkap
        // `mh` (jadi H3) sehingga `mbab` tak jalan — noBab tetap 0 dan seluruh caption bab
        // hilang. Hapus tanda "#" saat H1 bab belum terbit (#15).
        const kandidatBab = sudahBab ? line : dt.replace(/^#{1,6}\s+/, '').replace(/\s+/g, ' ').trim();
        const mbab = kandidatBab.match(/^(BAB\s+[IVX]+)(?:\s+(.*))?$/i);
        // fallback judul bab yang AI tulis tanpa kata "BAB": "4 HASIL ANALISIS DAN PEMBAHASAN",
        // termasuk varian ber-titik "2. TINJAUAN PUSTAKA" (dulu lolos ke cabang daftar bernomor
        // sehingga heading bab-nya hilang dari dokumen & TOC)
        const mBabNum = !mbab && !sudahBab && kandidatBab.length < 100
          ? kandidatBab.match(/^([IVX]{1,4}|\d{1,2})\.?\s+([A-Z][A-Z0-9 ,\-&/]{3,70})$/) : null;
        if ((mbab && kandidatBab.length < 140) || mBabNum) {
          const romawi = mbab
            ? mbab[1].replace(/^BAB\s+/i, '').toUpperCase()
            : /\d/.test(mBabNum![1]) ? angkaKeRomawi(+mBabNum![1]) : mBabNum![1].toUpperCase();
          const nomor = `BAB ${romawi}`;
          let sisa = mbab ? (mbab[2] || '').replace(/\*\*/g, '').trim() : mBabNum![2].trim();
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          const berikut = (lines[j] || '').replace(/[#*`]/g, '').trim();
          const subAwal = pakaiCustom && sisa ? titleCase(sisa) : (petaH1[romawi] || (sisa ? titleCase(sisa) : ''));
          const kecuali = /^(BAB\s+[IVX]+\b|DAFTAR\s+PUSTAKA\b|LAMPIRAN\b|\d+(?:\.\d+)+\.?\s|\||#)/;
          const layak = !!berikut && berikut.length < 60 && !kecuali.test(berikut);
          const judulSama = layak && !!subAwal && berikut.toLowerCase() === subAwal.toLowerCase();
          const hurufBesar = layak && berikut === berikut.toUpperCase() && /[A-Z]/.test(berikut);
          if (judulSama || hurufBesar) {
            if (!sisa) sisa = berikut;
            i = j;
          }
          const sub = pakaiCustom && sisa ? titleCase(sisa) : (petaH1[romawi] || (sisa ? titleCase(sisa) : ''));
          H(1, nomor, sub || undefined);
          noBab = romawiKeAngka(romawi); nTabel = 0; nGambar = 0; judulAktif = '';
          sudahBab = true;
          i++; prevList = false; continue;
        }

        // Heading markdown "#" — level mengikuti jumlah "#" bila tak bernomor (diposisikan
        // SETELAH judul bab supaya "### BAB IV …" tak menangkap bagian ini duluan)
        const mh = dt.match(/^(#{1,6})\s+(.*)$/);
        if (mh) {
          const judul = mh[2].trim();
          const mno = judul.match(/^(\d+(?:\.\d+)+)\.?\s+(\S.*)$/);
          if (mno) {
            if (mno[1].split('.').length <= 2) judulAktif = mno[2].trim();
            H(Math.min(mno[1].split('.').length, 4), subJudul(mno[2], mno[1]));
          } else H(mh[1].length, judul);
          i++; prevList = false; continue;
        }

        // Judul Lampiran ("6 Lampiran" / "LAMPIRAN") → H1 "LAMPIRAN" + mulai penomoran
        // 6.x (dulu dikonversi ke "Lampiran N"). Cek SEBELUM sub-bab bernomor.
        if ((kunci === 'lampiran' && /^6\.?\s+Lampiran\s*$/i.test(dt)) || /^LAMPIRAN\s*$/i.test(dt)) {
          H(1, 'LAMPIRAN');
          noBab = 6; nTabel = 0; nGambar = 0; nLampiran = 0; judulAktif = '';
          sudahBab = true;
          i++; prevList = false; continue;
        }

        // Daftar pustaka global / lampiran — "6. LAMPIRAN" (titik di tengah) ikut dikenali
        // sebagai judul lampiran, bukan jadi butir daftar "1. LAMPIRAN"
        const mDL = /^(?:\d{1,2}\.\s+)?(DAFTAR PUSTAKA|LAMPIRAN)\s*:?\s*$/i.exec(dt);
        if (mDL && dt.length < 120) {
          H(1, mDL[1].toUpperCase());
          noBab = mDL[1].toUpperCase() === 'LAMPIRAN' ? 6 : 0; nTabel = 0; nGambar = 0; nLampiran = 0; judulAktif = '';
          sudahBab = true;
          i++; prevList = false; continue;
        }

        // Sub-bab bernomor: 1.1 → H2, 1.1.1 → H3, 1.1.1.1 → H4 (maks 4 tingkat) — ikut TOC 1-3
        // dt: nomor sub-bab yang dibold AI ("**6.1. Judul**") tetap terdeteksi — perbaikan penomoran
        const mn = dt.match(/^(\d+(?:\.\d+)+)\.?\s+(\S.*)$/);
        if (mn && dt.length < 130) {
          const level = Math.min(mn[1].split('.').length, 4);
          const bagian = mn[1].split('.').map((x) => parseInt(x, 10));
          // Lampiran Tridinanti: sub-bagian tingkat pertama (6.x) → caption "Lampiran N"
          // supaya Daftar Lampiran (field TOC \c "Lampiran") terisi.
          if (isTridinanti && lampiran && bagian[0] === 6 && level === 2) {
            nLampiran++;
            captionLampiran(nLampiran, mn[2].trim());
            i++; prevList = false; continue;
          }
          if (level <= 2) judulAktif = mn[2].trim();
          H(level, subJudul(mn[2], mn[1]));
          i++; prevList = false; continue;
        }

        // Sub-subbab berhuruf a./b./c. pada Bab II Tridinanti (Pengertian, Faktor,
        // Dimensi, Definisi Konseptual/Operasional) → Heading 4, bukan butir daftar.
        if (isTridinanti) {
          const mlab = dt.match(/^([a-d])[.)]\s+((?:Pengertian|Faktor[- ]Faktor|Dimensi dan Indikator|Kisi-?Kisi (?:Instrumen|Penelitian)|Definisi (?:Konseptual|Operasional))\b[^\n]*)$/i);
          if (mlab && dt.length < 140) {
            H(4, `${mlab[1].toLowerCase()})  ${mlab[2]}`);
            i++; prevList = false; continue;
          }
        }

        // Daftar → hierarki paritas referensi (#3/#5): 1. → a. → 1). → a).
        // Marker "-" "*" "•" (bullet) ikut dikonversi jadi daftar bernomor — owner minta
        // "nol bullet"; sel tabel memakai " • " sebagai pemisah dan TIDAK lewat cabang ini.
        // Tingkat ikut marker (a. = tingkat 2, 1) = tingkat 3, a) = tingkat 4); untuk bullet
        // tingkat diturunkan dari indentasi markdown 4 spasi per tingkat.
        // Lampiran: judul kelompok variabel kuesioner "1. Variabel Turnover Intention (Y)"
        // → paragraf TEBAL, BUKAN butir daftar bernomor (paritas acuan Tridinanti).
        if (/^\d{1,2}\.\s+Variabel\s+.+\([A-Z0-9]+\)\s*$/i.test(dt)) {
          C.push(new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { before: 120, after: 60, line: 360 },
            children: runsTeks(dt.replace(/^(\d{1,2})\.\s+/, '$1.  '), { bold: true }),
          }));
          i++; prevList = false; continue;
        }

        const mdaftar = line.match(/^(\d{1,2}\.|\d{1,2}\)|[a-z]\.|[a-z]\)|[-*•])\s+(.*)$/i);
        if (mdaftar) {
          const tanda = mdaftar[1];
          const isi = mdaftar[2];
          const ind = (raw.match(/^[ \t]*/) || [''])[0].length;
          let lvl: number;
          let nomor: number | undefined;
          if (tanda === '-' || tanda === '*' || tanda === '•') {
            lvl = ind >= 12 ? 3 : ind >= 8 ? 2 : ind >= 4 ? 1 : 0;
          } else if (/^\d/.test(tanda)) {
            nomor = +tanda.replace(/[.)]$/, '');
            lvl = tanda.endsWith(')') ? 2 : 0;
          } else {
            lvl = tanda.endsWith(')') ? 3 : 1;
          }
          // Butir kerangka berpikir Bab II (2.3) — "1. <Nama Variabel> (X1)
          // berpengaruh …" s.d. butir mediasi — ditebalkan & rata tepi kiri.
          // Nama variabel diambil dari proyek (generik).
          const isiBersih = isi.replace(/\*\*/g, '').trim();
          const kataVar = Object.values(peta.nama)
            .filter(Boolean)
            .map((n) => String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          const reVar = kataVar.length ? new RegExp(`^(?:${kataVar.join('|')})`, 'i') : /^$/;
          const butirKerangka = lvl === 0
            && /\((?:X\d{1,2}|Y|Z|M)\)/.test(isiBersih)
            && /(?:berpengaruh|memediasi|memengaruhi|mempengaruhi|terhadap)/i.test(isiBersih)
            || (lvl === 0 && reVar.test(isiBersih)
              && /(?:berpengaruh|memediasi|memengaruhi|mempengaruhi)/i.test(isiBersih))
            // Varian prosa tanpa notasi variabel: "Pengaruh X terhadap Y. <isi>"
            // / "Peran mediasi M pada … terhadap Y. <isi>" (judul butir → tebal).
            || (lvl === 0
              && /^(?:pengaruh|peran|hubungan|dampak|efek|kontribusi)\b/i.test(isiBersih)
              && /(?:terhadap|memediasi|memoderasi)/i.test(isiBersih)
              && isiBersih.length > 40);
          pushNum(isi, lvl, nomor,
            butirKerangka ? { boldJudul: true }
              : (LABEL_TEBAL.test(isiBersih) ? { bold: true } : {}));
          i++; continue;
        }

        // Rumus pendek → ditengahkan spasi 2 (semua tulisan spasi 2 kecuali elemen tabel/gambar).
        // Memakai segmentItalic (bukan runsTeks) agar istilah Inggris dimiringkan
        // TANPA menafsirkan "_…_" sebagai markdown — rumus statistik seperti
        // "R²_included" harus mempertahankan garis bawahnya.
        if (line.length < 70 && /^[A-Za-z][A-Za-z0-9²³]{0,3}\s*=\s*\S/.test(line)) {
          C.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 480 },
            children: segmentItalic(line.replace(/\*\*/g, '')).map((seg: any) =>
              new TextRun({ text: seg.s, font: TNR, size: 24, italics: seg.it ? true : undefined })),
          }));
          i++; prevList = false; continue;
        }

        // Caption buatan AI ("Tabel 2.1 …") dibuang — sistem membuat penomoran sendiri
        if (/^(Tabel|Gambar)\s+\d+(\.\d+)*\.?\s+[A-Z][^.?!]{2,90}$/.test(dt)) {
          i++; prevList = false; continue;
        }

        // Label lampiran khusus (#20): TEBAL ("IDENTITAS RESPONDEN", "PETUNJUK PENGISIAN")
        if (LABEL_GARIS.test(dt)) {
          C.push(new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { line: 360 },
            children: runsTeks(dt, { bold: true }),
          }));
          i++; prevList = false; continue;
        }

        // Label tanpa nomor → paragraf TEBAL (paritas template; tanpa TOC)
        if (LABEL_TEBAL.test(dt) || LABEL_HURUF.test(dt) || LABEL_PENGARUH.test(dt)) {
          C.push(new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { line: 480 },
            children: runsTeks(dt, { bold: true }),
          }));
          i++; prevList = false; continue;
        }

        // Rumusan masalah: paragraf pertanyaan → daftar bernomor (paritas referensi)
        if (/\b(?:rumusan|perumusan) masalah\b/i.test(judulAktif)
          && /^(Bagaimana|Apakah|Siapa|Kapan|Dimana|Di mana|Mengapa|Berapa|Seberapa)\b/.test(line)
          && /\?\s*$/.test(line) && line.length < 600) {
          pushNum(dt, 0);
          i++; continue;
        }

        // "Keterangan:" mengikuti acuan Tridinanti: 10 pt bersama baris penjelasnya.
        if (/^(Keterangan|Catatan)\s*:?\s*$/i.test(dt)) {
          modeKecil = true;
          P(dt, { kecil: true });
          i++; prevList = false; continue;
        }

        // D. Hipotesis Penelitian: hanya baris "H1: …" … "H7: …" (lihat gambar acuan
        // owner). Format: rata kanan-kiri dengan indentasi menggantung 1,27 cm sehingga
        // "Hn:" mulai di tepi kiri dan baris lanjutannya sejajar menjorok ke dalam.
        if (isTridinanti && /^H[1-7]\s*[:.]/.test(dt)) {
          C.push(new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { line: 480 },
            indent: { left: 720, hanging: 720 },
            children: runsTeks(dt),
          }));
          prevList = false;
          i++;
          continue;
        }

        P(line, modeKecil ? { kecil: true } : {});
        prevList = false;
        i++;
      }
    };

    const paras = (text: string) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => P(l));

    /* ---------------- 1. Sampul ---------------- */
    // Pembantu blok identitas tanpa garis (sampul & lembar persetujuan Tridinanti).
    const TANPA_BORDER = {
      top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
      left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
      insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE },
    };
    const selIdent = (isi: string, tebal = false) =>
      new TableCell({
        borders: TANPA_BORDER,
        children: [new Paragraph({ alignment: AlignmentType.LEFT, spacing: { line: 300 }, children: [new TextRun({ text: isi, bold: tebal, font: TNR, size: 24 })] })],
      });
    const tabelIdentitas = (rows: string[][], lebar = 82) =>
      new Table({
        alignment: AlignmentType.CENTER,
        width: { size: lebar, type: WidthType.PERCENTAGE },
        borders: TANPA_BORDER,
        rows: rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => selIdent(c, i === 0)) })),
      });
    // Kolom tanda tangan (Pembimbing I/II, Wakil Dekan/Kaprodi) — borderless, center.
    const selSign = (baris: string[]) =>
      new TableCell({
        borders: TANPA_BORDER,
        children: baris.map((t) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { line: 300 }, children: [new TextRun({ text: t, font: TNR, size: 24 })] })),
      });
    const tabelTandaTangan = (kiri: string[], kanan: string[]) =>
      new Table({
        alignment: AlignmentType.CENTER,
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TANPA_BORDER,
        rows: [new TableRow({ cantSplit: true, children: [selSign(kiri), selSign(kanan)] })],
      });
    const kota = String(ident.kota || '').trim() || 'Palembang';

    // Field "pembimbing" bisa berisi dua nama bergabung → pisah Pembimbing I & II.
    const pembimbingRaw = String(ident.pembimbing || '').trim();
    const pecahPembimbing = (() => {
      let p1 = String(ident.pembimbing1 || '').trim();
      let p2 = String(ident.pembimbing2 || '').trim();
      if (!p1 && !p2) {
        const semi = pembimbingRaw
          .split(';')
          .map((s) => s.replace(/\((?:Pembimbing|Dosen Pembimbing)\s*(?:I|II|1|2)\)/gi, '').trim())
          .filter(Boolean);
        if (semi.length >= 2) { p1 = semi[0]; p2 = semi[1]; }
        else {
          const m = pembimbingRaw.match(/^(.*?)\s*\(Pembimbing\s*I\)\s*(.*?)\(Pembimbing\s*II\)\s*$/i);
          if (m) { p1 = m[1].trim(); p2 = m[2].trim(); }
          else p1 = pembimbingRaw;
        }
      }
      return { p1, p2 };
    })();
    const nidnDefault = (namaP: string) => {
      if (/Edizal/i.test(namaP)) return '0203086401';
      if (/Yusro\s*Hakimah/i.test(namaP)) return '0212116401';
      return '';
    };
    const nidn1 = String(ident.nidn1 || nidnDefault(pecahPembimbing.p1) || '').trim();
    const nidn2 = String(ident.nidn2 || nidnDefault(pecahPembimbing.p2) || '').trim();
    const konsentrasi = String(ident.konsentrasi || '').trim() || 'Manajemen Sumber Daya Manusia';

    const cover: any[] = [];
    if (isTridinanti) {
      // Sampul tata naskah Tridinanti: judul → PROPOSAL TESIS → gelar → logo →
      // identitas penulis → program studi/fakultas/universitas → tahun.
      // Spasi 1 khusus sampul supaya seluruh blok pas dalam satu halaman.
      const cc = (text: string, opts: any = {}) => {
        const { before = 0, ...runOpts } = opts;
        return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before, after: 0, line: 240 }, children: runsTeks(text, runOpts) });
      };
      cover.push(cc(judul.toUpperCase(), { bold: true, size: 28, before: 360 }));
      cover.push(cc('PROPOSAL TESIS', { bold: true, size: 28, before: 360 }));
      cover.push(cc('Ditulis untuk memenuhi Sebagian Persyaratan dalam', { before: 360 }));
      cover.push(cc('menempuh Gelar Magister Manajemen'));
      try {
        cover.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 240, after: 240 },
          children: [new ImageRun({ type: 'png', data: Buffer.from(LOGO_TRIDINANTI_BASE64, 'base64'), transformation: { width: 150, height: 150 } })],
        }));
      } catch { /* logo rusak — lewati, jangan gagalkan ekspor */ }
      cover.push(cc('Disusun Oleh :', { bold: true, before: 120 }));
      cover.push(tabelIdentitas([
        ['Nama', ':', nama.toUpperCase()],
        ['NPM', ':', nim],
        ['Konsentrasi', ':', konsentrasi],
      ]));
      cover.push(cc('PROGRAM STUDI MAGISTER MANAJEMEN', { bold: true, before: 240 }));
      cover.push(cc('FAKULTAS EKONOMI DAN BISNIS', { bold: true }));
      cover.push(cc('UNIVERSITAS TRIDINANTI', { bold: true }));
      cover.push(cc(String(tahun), { bold: true }));
    } else {
      cover.push(
        center(jenisSelected.toUpperCase(), { bold: true, size: 28, before: 600 }),
        center(''),
        center(judul.toUpperCase(), { bold: true, size: 28, before: 240 }),
        center(''),
        center('Diajukan untuk memenuhi salah satu syarat memperoleh gelar akademik', { before: 240 }),
        center(''),
        center('Disusun oleh:', { before: 480 }),
        center(nama, { bold: true }),
        center(nim ? `NIM. ${nim}` : ''),
        center(''),
        center(jurusan.toUpperCase(), { bold: true, before: 480 }),
        center(fakultas.toUpperCase(), { bold: true }),
        center(kampus.toUpperCase(), { bold: true }),
        center(String(tahun), { bold: true }),
      );
    }

    /* ---------------- 2. Front matter (9 H1, penomoran romawi) ---------------- */
    const front: any[] = [];
    const pushFront = () => { front.push(...C.splice(0, C.length)); };

    const tocHint = () => C.push(new Paragraph({ children: [new TextRun({ text: CATATAN_FIELD, font: TNR, italics: true, color: '808080', size: 24 })] }));
    // Paragraf berlabel (mis. "Menyetujui,") — rata kiri, spasi 2 (front matter Tridinanti).
    const labelKiri = (teks: string, before = 0) =>
      C.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { before, line: 480 }, children: [new TextRun({ text: teks, font: TNR, size: 24 })] }));

    if (isTridinanti) {
      // ── LEMBAR PERSETUJUAN KOMISI PEMBIMBING (tata naskah Tridinanti) ──
      H(1, 'LEMBAR PERSETUJUAN KOMISI PEMBIMBING');
      C.push(center('Proposal Tesis ini Telah Disetujui Untuk Diujikan', { before: 120 }));
      C.push(center(judul.toUpperCase(), { bold: true, before: 240, after: 240 }));
      C.push(tabelIdentitas([
        ['Nama', ':', nama.toUpperCase()],
        ['NPM', ':', nim],
        ['Konsentrasi', ':', konsentrasi],
      ]));
      labelKiri('Menyetujui,', 360);
      C.push(tabelTandaTangan(
        ['Pembimbing I,', '', pecahPembimbing.p1 || '(........................)', nidn1 ? `NIDN ${nidn1}` : ''],
        ['Pembimbing II,', '', pecahPembimbing.p2 || '(........................)', nidn2 ? `NIDN ${nidn2}` : ''],
      ));
      labelKiri('Mengetahui,', 360);
      C.push(tabelTandaTangan(
        ['Wakil Dekan,', '', 'Dr. M. Ima Andriyani, SE., M.Si', 'NIDN 0201018001'],
        ['Ketua Program Studi Magister Manajemen,', '', 'Dr. Sari Sakarina, SE., MM., CHRM', 'NIDN 0214038501'],
      ));
      pushFront();

      H(1, 'DAFTAR ISI');
      C.push(new TableOfContents('Daftar Isi', { hyperlink: true, headingStyleRange: '1-3', beginDirty: true }));
      pushFront();

      H(1, 'DAFTAR TABEL');
      C.push(new TableOfContents('Daftar Tabel', { hyperlink: true, captionLabelIncludingNumbers: 'Tabel', beginDirty: true }));
      pushFront();

      H(1, 'DAFTAR GAMBAR');
      C.push(new TableOfContents('Daftar Gambar', { hyperlink: true, captionLabelIncludingNumbers: 'Gambar', beginDirty: true }));
      pushFront();

      H(1, 'DAFTAR LAMPIRAN');
      C.push(new TableOfContents('Daftar Lampiran', { hyperlink: true, captionLabelIncludingNumbers: 'Lampiran', beginDirty: true }));
      pushFront();
    } else {
      H(1, 'KATA PENGANTAR');
      paras(
        `Puji dan syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas berkat dan rahmat-Nya sehingga penulis dapat menyelesaikan ${jenisSelected.toLowerCase()} yang berjudul "${judul}".\n\n` +
        `${jenisSelected} ini disusun untuk memenuhi salah satu syarat memperoleh gelar pada ${jurusan || '-'} ${kampus}.\n\n` +
        'Penulis menyadari bahwa penyusunan karya ini tidak lepas dari bantuan berbagai pihak. Oleh karena itu, penulis mengucapkan terima kasih kepada semua pihak yang telah memberikan bimbingan, dukungan, dan doa.\n\n' +
        'Penulis menyadari masih terdapat kekurangan dalam karya ini. Kritik dan saran yang membangun sangat penulis harapkan demi perbaikan di masa mendatang. Semoga karya ini bermanfaat.\n\n' +
        `(${kota}), ${tahun}\nPenulis,\n${nama}`
      );
      pushFront();

      H(1, 'LEMBAR PERSETUJUAN');
      paras(
        `${jenisSelected} dengan judul:\n"${judul}"\n` +
        `yang disusun oleh ${nama}, NIM ${nim}, Program Studi ${jurusan}, telah diperiksa dan disetujui oleh dosen pembimbing untuk diujikan dalam sidang ${jenisSelected.toLowerCase()}.\n\n` +
        'Menyetujui,\nDosen Pembimbing\n(........................................)'
      );
      pushFront();

      H(1, 'LEMBAR PENGESAHAN');
      paras(
        `${jenisSelected} dengan judul:\n"${judul}"\n` +
        `yang disusun oleh ${nama}, NIM ${nim}, Program Studi ${jurusan}, telah dipertahankan di depan dewan penguji dan disahkan sebagai salah satu syarat memperoleh gelar pada ${jurusan} ${kampus}.\n\n` +
        'Mengesahkan,\nDosen Pembimbing\n(........................................)\n\n' +
        'Mengetahui,\n' +
        `Ketua ${jurusan}\n(........................................)`
      );
      pushFront();

      H(1, 'LEMBAR PERNYATAAN KEASLIAN');
      paras(
        'Yang bertanda tangan di bawah ini:\n' +
        `Nama : ${nama}\nNIM : ${nim}\nProgram Studi : ${jurusan}\n` +
        `Dengan ini menyatakan bahwa ${jenisSelected.toLowerCase()} yang berjudul "${judul}" adalah benar-benar hasil karya sendiri dan bukan merupakan plagiat dari karya orang lain. Apabila di kemudian hari terbukti sebaliknya, penulis bersedia menerima sanksi sesuai ketentuan yang berlaku.\n\n` +
        `(${kota}), ${tahun}\nYang menyatakan,\n${nama}\n${nim}`
      );
      pushFront();

      // Abstrak bisa berasal dari data lama (gabungan ID+EN) atau data baru (dua kolom).
      const absPisah = pisahAbstrak(pr.content?.abstrak || '');
      const abstrakId = String(absPisah.abstrak || '').trim();
      const abstractEn = String(pr.content?.abstract || absPisah.abstract || '').trim();

      H(1, 'ABSTRAK');
      if (abstrakId) paras(abstrakId);
      else paras('Abstrak dibuat setelah penelitian selesai. Lanjutkan ke Bab IV–V lebih dulu; abstrak lalu tergenerate otomatis. Bisa juga ditulis sendiri — klik teks ini untuk mengetik.');
      pushFront();

      H(1, 'ABSTRACT');
      if (abstractEn) paras(abstractEn);
      else paras('The abstract is written after the research is completed. Continue to Chapters IV-V first; the abstract will then be generated automatically. You can also write it yourself — click this text to type.');
      pushFront();

      H(1, 'DAFTAR ISI');
      C.push(new TableOfContents('Daftar Isi', { hyperlink: true, headingStyleRange: '1-3', beginDirty: true }));
      tocHint();
      pushFront();

      H(1, 'DAFTAR GAMBAR');
      C.push(new TableOfContents('Daftar Gambar', { hyperlink: true, captionLabel: 'Gambar', beginDirty: true }));
      tocHint();
      pushFront();

      H(1, 'DAFTAR TABEL');
      C.push(new TableOfContents('Daftar Tabel', { hyperlink: true, captionLabel: 'Tabel', beginDirty: true }));
      tocHint();
      pushFront();
    }

    /* ---------------- 3. Isi: BAB → Daftar Pustaka → Lampiran ---------------- */
    C.length = 0;
    // Notasi variabel mediasi pada naskah Tridinanti memakai (Z), bukan (M).
    const normalZ = (s: string) => isTridinanti
      ? s.replace(/\(M\)/g, '(Z)')
        .replace(/Variabel\s+M\b/g, 'Variabel Z')
        .replace(/\bM\.(?=\d{1,2}\b)/g, 'Z.')
        .replace(/\bM\b(?=\s*(?:terhadap|sebagai|memediasi|memoderasi|memengaruhi|mempengaruhi|berpengaruh|adalah|merupakan|pada|dalam|dan|serta|->|→))/g, 'Z')
      : s;
    // Lampiran kuesioner Tridinanti disusun ULANG oleh mesin (bukan mengandalkan
    // format AI): identitas responden + petunjuk + 4 tabel terpisah per variabel
    // (Y, Z, X1, X2) dengan header baku "Kode | Pernyataan | STS (1) ... | SS (5)"
    // dan kode TI01/EE01/KNF01/POS01 — paritas dokumen acuan.
    const bangunKuesionerTridinanti = (): string => {
      const bab3 = String(pr.content?.bab3 || '');
      const lamp = String(pr.content?.lampiran || '');
      type Butir = { kode: string; teks: string };
      const items: Record<'Y' | 'Z' | 'X1' | 'X2', Butir[]> = { Y: [], Z: [], X1: [], X2: [] };
      // Sumber kanonik: indikator Bab II. Bila tersedia, kuesioner disusun
      // langsung dari sana sehingga persis sama dengan kisi-kisi Bab III.
      const dims = dimensiDariBab2(String(pr.content?.bab2 || ''), pr.content?.referensiPool?.model);
      (['Y', 'Z', 'X1', 'X2'] as const).forEach((v) => {
        const d = dims[v];
        if (!d?.length) return;
        items[v] = d.flatMap((dim, di) =>
          dim.indikator.map((teks, ii) => ({ kode: v.length > 1 ? `${v}.${di + 1}.${ii + 1}` : `${v}${di + 1}.${ii + 1}`, teks: pernyataanKuesioner(teks) })));
      });
      const varDariKode = (k: string): 'Y' | 'Z' | 'X1' | 'X2' | '' => {
        const u = String(k || '').toUpperCase();
        if (/^X1[.\s-]?\d/.test(u)) return 'X1';
        if (/^X2[.\s-]?\d/.test(u)) return 'X2';
        if (/^(M|Z)[.\s-]?\d/.test(u)) return 'Z';
        if (/^Y[.\s-]?\d/.test(u)) return 'Y';
        return '';
      };
      // (1) Utamakan pernyataan kuesioner tersimpan (sudah kalimat orang pertama).
      for (const l of lamp.split('\n')) {
        const t = l.trim();
        if (!t.startsWith('|')) continue;
        const c = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim());
        if (c.length < 2) continue;
        const v = varDariKode(c[0]);
        if (v && c[1] && !dims[v]?.length && !/^:?-+:?$/.test(c[0])) items[v].push({ kode: c[0], teks: c[1] });
      }
      // (2) Lengkapi dari kisi-kisi Bab III bila ada variabel yang belum terisi.
      if ((['Y', 'Z', 'X1', 'X2'] as const).some((v) => items[v].length === 0)) {
        const b3 = bab3.split('\n');
        for (let i = 0; i < b3.length; i++) {
          const l = b3[i].trim();
          if (!l.includes('|') || i + 1 >= b3.length) continue;
          const head = l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim().toLowerCase());
          if (!head.some((h) => h.includes('dimensi')) || !head.some((h) => h.includes('indikator'))
            || !head.some((h) => h.includes('butir') || h.includes('item'))) continue;
          if (!/^\s*\|?[\s:|-]+\|?\s*$/.test(b3[i + 1])) continue;
          let r = i + 2;
          while (r < b3.length && b3[r].includes('|')) {
            const c = b3[r].replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim());
            const v = varDariKode(c[c.length - 1] || '');
            const ind = c.length >= 4 ? c[2] : '';
            if (v && ind && items[v].length === 0 && !/^:?-+:?$/.test(c[0])) items[v].push({ kode: c[c.length - 1], teks: ind });
            r++;
          }
          i = r - 1;
        }
      }
      if (!items.Y.length && !items.Z.length && !items.X1.length && !items.X2.length) return '';
      // Label & kode butir dari proyek (generik): "Turnover Intention" → "TI",
      // "Kompensasi Non Finansial" → "KNF", dst. Lampiran tanpa simbol variabel.
      const meta: Record<'Y' | 'Z' | 'X1' | 'X2', { label: string; pre: string }> = {
        Y: { label: peta.nama.Y || 'Y', pre: awalanKode(peta.nama.Y || '', 'Y') },
        Z: { label: peta.z || 'Z', pre: awalanKode(peta.z || '', 'Z') },
        X1: { label: peta.nama.X1 || 'X1', pre: awalanKode(peta.nama.X1 || '', 'X1') },
        X2: { label: peta.nama.X2 || 'X2', pre: awalanKode(peta.nama.X2 || '', 'X2') },
      };
      const objek = (String(pr.initial_data || '').match(/PT\.?\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*/) || [])[0]
        || (peta.model?.objek ? titleCaseNama(peta.model.objek) : '')
        || 'instansi penelitian';
      const b = '...............................................................';
      let out = '6.1 Kuesioner\n\n';
      out += 'IDENTITAS RESPONDEN\n';
      out += `Usia Responden\t: ${b}\nJenis Kelamin\t: ${b}\nPendidikan\t: ${b}\nJabatan\t: ${b}\nMasa Kerja\t: ${b}\n\n`;
      out += 'PETUNJUK PENGISIAN\n';
      out += `Berilah tanda centang (\u2713) pada kolom pilihan jawaban yang paling sesuai dengan kondisi yang Bapak/Ibu/Saudara rasakan di ${objek} dengan ketentuan skala berikut:\n`;
      out += '1 = Sangat Tidak Setuju (STS)\n2 = Tidak Setuju (TS)\n3 = Netral (N)\n4 = Setuju (S)\n5 = Sangat Setuju (SS)\n';
      const urut: ('Y' | 'Z' | 'X1' | 'X2')[] = ['Y', 'Z', 'X1', 'X2'];
      let no = 0;
      for (const v of urut) {
        if (!items[v].length) continue;
        no++;
        out += `\n${no}.  Variabel ${meta[v].label}\n`;
        out += '| Kode | Pernyataan | STS (1) | TS (2) | N (3) | S (4) | SS (5) |\n|---|---|---|---|---|---|---|\n';
        items[v].forEach((it, idx) => {
          let teks = String(it.teks || '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
          if (teks && !/[.!?]$/.test(teks)) teks += '.';
          out += `| ${meta[v].pre}${String(idx + 1).padStart(2, '0')} | ${teks} | | | | | |\n`;
        });
      }
      return out;
    };
    const isiBab = async (kunci: string) => {
      // Blok "Daftar Pustaka Bab Ini" + entri per-bab dibuang total (Daftar Pustaka
      // global sudah ada). Konten tersimpan pun sudah dibersihkan mesin saat disimpan.
      const utama = buangDaftarPustakaBab(pr.content?.[kunci] || '');
      const subs = Object.entries(pr.content || {})
        .filter(([k]) => k.startsWith(`${kunci}:`))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, v]) => buangDaftarPustakaBab(String(v)))
        .filter((v) => v && !utama.includes(v.slice(0, 120)));
      let gabung = normalZ([utama, ...subs].filter(Boolean).join('\n\n'));
      // Bab III: kisi-kisi wajib menyalin dimensi/indikator kanonik Bab II.
      if (kunci === 'bab3') {
        gabung = sinkronKisiKisiBab3(gabung, dimensiDariBab2(String(pr.content?.bab2 || ''), pr.content?.referensiPool?.model));
      }
      // Lampiran Tridinanti: susun ulang kuesioner secara deterministik.
      if (kunci === 'lampiran' && isTridinanti) {
        const kues = bangunKuesionerTridinanti();
        if (kues) gabung = kues;
      }
      // Pokok 1,3,4,5,6,7,8,10,11: revisi naskah deterministik saat EKSPOR
      // (konten tersimpan dibiarkan sebagai sumber kanonik).
      gabung = terapkanRevisiNaskah(kunci, pr, gabung);
      // Jamin heading "BAB II/III …" selalu ada walau isi bab tidak diawali kata BAB
      // (sumber nomor tabel SEQ yang benar & entri Daftar Isi).
      if (gabung.trim() && /^bab[1-5]$/.test(kunci)) {
        const tanpaPagar = gabung.replace(/^\s*#{0,6}\s*/, '');
        if (!/^BAB\s+[IVX]/i.test(tanpaPagar)) {
          const nm = NOMOR_BAB[kunci];
          const rom = ['', 'I', 'II', 'III', 'IV', 'V'][nm] || String(nm);
          const info: any = outlineFor(pr);
          const ttl = String(info?.[kunci]?.bab || '').replace(/^Bab\s+[IVX]+\s+/i, '');
          gabung = `BAB ${rom}${ttl ? ` ${ttl}` : ''}\n\n${gabung}`;
        }
      }
      if (gabung.trim()) await mdBody(gabung, kunci);
    };
    for (const b of ['bab1', 'bab2', 'bab3', 'bab4', 'bab5']) await isiBab(b);

    // Daftar Pustaka TERPUSAT (mesin): unggahan penulis + artikel nyata, DOI
    // diverifikasi, urut APA — sumber tunggal yang sama dengan tab Pustaka studio.
    let refs: any[] = [];
    try { refs = (await susunDaftarPustaka(pr)).entri; } catch { refs = Array.isArray(ident.refs) ? ident.refs : []; }
    if (refs.length) {
      H(1, 'DAFTAR PUSTAKA');
      for (const r of refs) {
        // APA 7 (permintaan owner): nama depan → inisial ("Dukhaykh, S.").
        const kepala = `${initialsApa(r.authors || '')} (${r.year || 't.t.'}). ${rapikanJudul(r.title || '')}.`.replace(/\s+/g, ' ').trim();
        // APA 7: Nama Jurnal, volume(issue), halaman. Tanpa volume (buku/eBook) →
        // cukup nama terbitan.
        const namaTerbit = r.jurnal || r.venue || '';
        const terbit = namaTerbit
          ? (r.volume
            ? `${namaTerbit}, ${r.volume}${r.issue ? `(${r.issue})` : ''}${r.pages ? `, ${r.pages}` : ''}`
            : namaTerbit)
          : '';
        const sisa = [terbit, r.doi ? '' : r.url].filter(Boolean).join('. ');
        // spasi 1 + hanging indent (item 18) — daftar pustaka rapi tanpa jarak berlebih
        P(`${kepala}${sisa ? ` ${sisa}.` : ''}`.trim(), { hang: true, satuSpasi: true });
        if (r.doi) P(`https://doi.org/${r.doi}`, { hang: true, satuSpasi: true });
      }
    }

    if (pr.content?.lampiran) await isiBab('lampiran');

    // Foto dokumentasi lampiran (paritas referensi) — dicetak setelah teks lampiran,
    // dikelompokkan per jenis, dengan keterangan bernomor "Gambar L6.n".
    const fotoLampiran = (Array.isArray(pr.content?.lampiranFoto) ? pr.content.lampiranFoto : [])
      .filter((f: any) => typeof f?.dataUrl === 'string' && f.dataUrl.startsWith('data:image/'));
    if (fotoLampiran.length) {
      const urutJenis = ['kisi_kisi', 'kuisioner', 'dokumentasi_penelitian'];
      const judulJenis: Record<string, string> = {
        kisi_kisi: 'Kisi-Kisi Penelitian',
        kuisioner: 'Pernyataan Kuisioner',
        dokumentasi_penelitian: 'Dokumentasi Penelitian',
      };
      let nFoto = 0;
      for (const jenis of urutJenis) {
        const grup = fotoLampiran.filter((f: any) => f.jenis === jenis);
        if (!grup.length) continue;
        H(2, judulJenis[jenis]);
        for (const f of grup) {
          nFoto++;
          try {
            const b64 = String(f.dataUrl).split(',')[1] || '';
            if (!b64) continue;
            const wAsli = parseInt(String(f.w || 0), 10) || 4;
            const hAsli = parseInt(String(f.h || 0), 10) || 3;
            const lebar = 400;
            const tinggi = Math.max(120, Math.round((lebar * hAsli) / Math.max(1, wAsli)));
            C.push(new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 120, after: 60, line: 240 },
              children: [new ImageRun({ data: Buffer.from(b64, 'base64'), transformation: { width: lebar, height: tinggi } })],
            }));
            C.push(new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 180, line: 240 },
              children: [new TextRun({ text: `Gambar L6.${nFoto} ${f.caption || f.nama || 'Dokumentasi penelitian'}`, font: TNR, size: 20, italics: true })],
            }));
          } catch { /* foto rusak — lewati, jangan gagalkan ekspor */ }
        }
      }
    }

    const isi: any[] = [...C.splice(0, C.length)];

    /* ---------------- Footer: PAGE + disclaimer AI (italik abu 6pt) ---------------- */
    // Tridinanti hanya nomor halaman (tanpa disclaimer AI) sesuai tata naskah acuan.
    const footerNomor = new Footer({
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: TNR, size: 24 })] }),
        ...(isTridinanti ? [] : [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: DISCLAIMER, font: TNR, italics: true, color: '999999', size: 12 })] })]),
      ],
    });
    const footerKosong = new Footer({ children: [new Paragraph({ children: [new TextRun({ text: '', font: TNR, size: 24 })] })] });
    const pageSize = { width: 11905, height: 16837 };
    // Margin tata naskah Tridinanti: kiri 3,5 cm · kanan/bawah 3,0 cm · atas 4,0 cm.
    const margin = { top: 2267, right: 1700, bottom: 1700, left: 1985, header: 708, footer: 708 };

    const doc = new Document({
      features: { updateFields: true },
      creator: 'Skripsi Palembang',
      title: judul,
      description: `${jenisSelected} — ${judul}`,
      styles: {
        default: {
          document: {
            run: { font: TNR, size: 24 },
            // docDefaults: spasi 2 untuk SEMUA tulisan (permintaan owner) — TOC & paragraf
            // tanpa spacing eksplisit ikut 2 spasi; elemen tabel/caption/Sumber = spasi 1
            paragraph: { spacing: { before: 0, after: 0, line: 480 } },
          },
        },
        paragraphStyles: [
          // Gaya heading ala referensi: hitam bold, H1 14pt center + caps, H2/3/4 12pt left,
          // semua line 2 spasi (kaidah "2 spasi untuk semua tulisan")
          { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: TNR, bold: true, size: 28, color: '000000', allCaps: true },
            paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240, line: 480 } } },
          { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: TNR, bold: true, size: 24, color: '000000' },
            paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 120, after: 60, line: 480 } } },
          { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: TNR, bold: true, size: 24, color: '000000' },
            paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 60, after: 60, line: 480 } } },
          { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: TNR, bold: true, size: 24, color: '000000' },
            paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 60, after: 60, line: 480 } } },
        ],
      },
      numbering: {
        config: [
          // Hierarki daftar paritas referensi (#3/#5): 1. → a. → 1). → a).
          // Satu reference per blok daftar bernomor → tiap blok mulai dari 1 (restart);
          // "daftar-bullet" dibuang — seluruh butir kini bernomor (owner: nol bullet).
          ...[...refDaftarNum].map((reference) => ({
            reference,
            levels: [
              // Owner: SEMUA penomoran mulai tepi kiri — "1." di x=0, sub-butir
              // "a." sejajar dengan huruf awal teks induk (left−hanging = 0/360/720/1080).
              { level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 360 } } } },
              { level: 1, format: LevelFormat.LOWER_LETTER, text: '%2.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
              { level: 2, format: LevelFormat.DECIMAL, text: '%3).', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 360 } } } },
              { level: 3, format: LevelFormat.LOWER_LETTER, text: '%4).', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
            ],
          })),
        ] as any,
      },
      sections: [
        // Sampul — tanpa nomor halaman
        { properties: { page: { size: pageSize, margin } }, footers: { default: footerKosong }, children: cover },
        // Front matter — romawi, mulai 1
        { properties: { type: SectionType.NEXT_PAGE, page: { size: pageSize, margin, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } } }, footers: { default: footerNomor }, children: front },
        // Isi — desimal, mulai 1
        { properties: { type: SectionType.NEXT_PAGE, page: { size: pageSize, margin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } }, footers: { default: footerNomor }, children: isi },
      ],
    });
    const buf = await Packer.toBuffer(doc);
    // Pratinjau studio "Hasil Word" (pendekatan A): DOCX yang SAMA dengan unduhan
    // dikonversi ke HTML via mammoth, sehingga studio menampilkan naskah final —
    // bukan render draf yang berbeda dari berkas Word.
    if (String(req.query.format || '').toLowerCase() === 'html') {
      const mammoth: any = await import('mammoth');
      const hasilHtml = await mammoth.convertToHtml({ buffer: Buffer.from(buf) });
      // Mammoth mengabaikan field `w:fldSimple` (SEQ/TOC) sehingga nomor caption
      // hilang. Untuk PRATINJAU saja, nomor dihitung ulang secara deterministik
      // (SEQ berjalan per bab) — DOCX unduhan tetap memakai field hidup Word.
      const nomorCaption = (html: string): string => String(html).split(/(?=<h1)/).map((bagian) => {
        let nT = 0, nG = 0, nL = 0;
        return bagian
          .replace(/(Tabel|Gambar) (\d+)\.<br \/>/g, (_m: string, lab: string, no: string) => {
            const n = lab === 'Tabel' ? ++nT : ++nG;
            return `${lab} ${no}.${n}<br />`;
          })
          .replace(/<strong>Lampiran\s{1,} /g, () => `<strong>Lampiran ${++nL} `);
      }).join('');
      return res.json({ html: nomorCaption(String(hasilHtml.value || '')) });
    }
    const slug = judul.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'naskah';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="proposal-${pr.jenis || 'skripsi'}-${slug}.docx"`);
    res.send(Buffer.from(buf));
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// ---------------------------------------------------------------------------
// Helpers: ambil / ganti satu sub-bab di dalam teks sebuah bab
// ---------------------------------------------------------------------------
const RE_SUB = /^\d+\.\d+(?:\.\d+)?\.?\s+\S/;

// Rapikan baris judul sebelum dites: buang bold/heading markdown ("**1.1. Judul**" -> "1.1. Judul")
const bersihBaris = (s: string) => s.replace(/[#*_`]/g, ' ').replace(/\s+/g, ' ').trim();

function batasBagian(lines: string[], start: number): number {
  for (let j = start + 1; j < lines.length; j++) {
    const t = bersihBaris(lines[j]);
    if (!t) continue;
    if (RE_SUB.test(t) || /^BAB\s+[IVX]+/i.test(t) || /^DAFTAR PUSTAKA/i.test(t)) return j;
  }
  return lines.length;
}

// Cari judul sub-babnya: baris pendek lebih dulu (mis. "2.6 Hipotesis"),
// biar paragraf biasa yang kebetulan menyebut kata kunci tidak dianggap judul.
function cariJudul(lines: string[], re: RegExp): number {
  const pendek = lines.findIndex((l) => { const t = bersihBaris(l); return t.length <= 110 && re.test(t); });
  if (pendek >= 0) return pendek;
  return lines.findIndex((l) => re.test(bersihBaris(l)));
}

function ambilBagian(text: string, re: RegExp): string {
  const lines = String(text || '').split('\n');
  const start = cariJudul(lines, re);
  if (start < 0) return '';
  return lines.slice(start + 1, batasBagian(lines, start)).join('\n').trim();
}

function gantiBagian(text: string, re: RegExp, body: string): string | null {
  const lines = String(text || '').split('\n');
  const start = cariJudul(lines, re);
  if (start < 0) return null;
  const end = batasBagian(lines, start);
  const isi = String(body || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!isi.length) return null;
  return [...lines.slice(0, start), lines[start], '', ...isi, '', ...lines.slice(end)]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

// Hapus satu sub-bab (judul + isinya) dari teks bab
function hapusBagian(text: string, re: RegExp): string | null {
  const lines = String(text || '').split('\n');
  const start = cariJudul(lines, re);
  if (start < 0) return null;
  const end = batasBagian(lines, start);
  return [...lines.slice(0, start), ...lines.slice(end)].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Regex persis untuk judul sub-bab yang dikirim frontend ("1.1 Latar Belakang")
function reJudulSub(judul: string): RegExp {
  const esc = String(judul || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\s*${esc}\\s*$`);
}

function parseJson<T>(s: string, fallback: T): T {
  const t = String(s || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return fallback;
  try { return JSON.parse(t.slice(a, b + 1)) as T; } catch { return fallback; }
}

function ambilTeks(content: any, keys: string[], perBab = 6000) {
  return keys.map((k) => (content?.[k] ? `\n=== ${k.toUpperCase()} ===\n${String(content[k]).slice(0, perBab)}` : '')).join('').slice(0, perBab * keys.length);
}

// Kembalikan kredit bila generate gagal / hasil tidak terbaca (sama seperti pola bab)
async function addCreditsRefund(userId: string, feature: string, ref: string) {
  try {
    const { addCredits, FEATURE_COSTS } = await import('../services/credits.service');
    await addCredits(userId, FEATURE_COSTS[feature] ?? 1, ref);
  } catch { /* abaikan */ }
}

// Tinjau Hasil (5 kredit): kelebihan, kekurangan & pertanyaan penguji dari draf sekarang
router.post('/:id/tinjau', requireAuthOrKey, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  try {
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    if (!pr.content || !Object.keys(pr.content).length) return res.status(400).json({ error: 'Belum ada bab yang bisa ditinjau. Generate minimal Bab I dulu.' });
    try {
      await consumeCredits(req.userId!, 'tinjau', `proyek:${id}:tinjau`);
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }
    const teks = ambilTeks(pr.content, ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'abstrak', 'lampiran'], 5000);
    let out = '';
    try {
      out = await generateContent(
        `Kamu dosen pembimbing dan penguji skripsi yang kritis. Analisis draf skripsi berikut (judul: ${pr.judul}; metode: ${pr.metode}).\n` +
        `${teks.slice(0, 30000)}\n\n` +
        `Balas HANYA JSON valid tanpa teks lain, tanpa markdown, dengan struktur (ketiga kunci wajib ada dan berisi butir):\n` +
        `{"kelebihan":["3-5 butir spesifik yang sudah baik"],"kekurangan":["4-6 butir paling rawan diperiksa penguji, konkret + lokasi sub-babnya"],"pertanyaan":["4-6 pertanyaan penguji yang paling mungkin diajukan beserta inti jawabannya"]}` +
        arahanPrompt('fitur:tinjau')
      );
    } catch (e: any) {
      await addCreditsRefund(req.userId!, 'tinjau', `refund:${id}:tinjau-gagal`);
      throw e;
    }
    const j: any = parseJson(out, {});
    const rapih = (arr: any[]) => (Array.isArray(arr) ? arr : [])
      .map((x) => (typeof x === 'string'
        ? x
        : x && typeof x === 'object'
          ? String(x.pertanyaan ?? x.q ?? x.isi ?? x.tes ?? x.jawaban ?? x.teks ?? '')
          : ''))
      .map((x) => x.replace(/\*\*/g, '').replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean).slice(0, 10);
    // Kunci JSON bisa berganti nama antar panggilan (model), jadi cari juga lewat token.
    const pick = (keys: string[], tokens: string[]) => {
      const low: Record<string, any> = {};
      for (const k of Object.keys(j || {})) low[String(k).toLowerCase().trim()] = j[k];
      for (const k of keys) {
        const v = j?.[k] ?? low[k.toLowerCase()];
        if (Array.isArray(v)) return v;
      }
      for (const [k, v] of Object.entries(low)) {
        if (Array.isArray(v) && tokens.some((t) => k.includes(t))) return v;
      }
      return [];
    };
    const hasil = {
      kelebihan: rapih(pick(['kelebihan', 'strengths'], ['kelebihan', 'strength'])),
      kekurangan: rapih(pick(['kekurangan', 'kelemahan', 'weaknesses'], ['kekurangan', 'kelemahan', 'weakness'])),
      pertanyaan: rapih(pick(['pertanyaan', 'pertanyaan_penguji', 'pertanyaan penelitian', 'questions'], ['pertanyaan', 'penguji', 'question'])),
    };
    // Bila bagian pertanyaan tidak ikut terkirim, minta ulang secara khusus (tanpa potong kredit).
    if (!hasil.pertanyaan.length) {
      try {
        const out2 = await generateContent(
          `Dari draf skripsi berikut (judul: ${pr.judul}; metode: ${pr.metode}), buatkan 4-6 pertanyaan penguji sidang yang paling mungkin diajukan beserta inti jawabannya.\n` +
          `${teks.slice(0, 8000)}\n\nBalas HANYA JSON valid: {"pertanyaan":["..."]}` +
          arahanPrompt('fitur:tinjau')
        );
        const j2: any = parseJson<any>(out2, {});
        const v = Array.isArray(j2.pertanyaan) ? j2.pertanyaan
          : Object.values(j2).find((x) => Array.isArray(x) && x.every((y: any) => typeof y === 'string' || typeof y === 'object')) || [];
        hasil.pertanyaan = rapih(v as any[]);
      } catch { /* biarkan kosong */ }
    }
    if (!hasil.kelebihan.length && !hasil.kekurangan.length) {
      await addCreditsRefund(req.userId!, 'tinjau', `refund:${id}:tinjau-gagal`);
      return res.status(502).json({ error: 'Hasil tinjauan tidak terbaca. Coba lagi.' });
    }
    res.json({ hasil });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Sesuaikan Skripsi (5 kredit): rapikan tujuan, hipotesis, kerangka konsep & Bab III
// agar selaras dengan rumusan masalah terbaru, lalu timpa bagiannya di naskah.
router.post('/:id/sesuaikan', requireAuthOrKey, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  try {
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const c = pr.content || {};
    const rumusan = ambilBagian(c.bab1 || '', /rumusan masalah/i);
    if (!rumusan) return res.status(400).json({ error: 'Rumusan Masalah belum ada di Bab I. Generate Bab I dulu, baru Sesuaikan Skripsi.' });
    if (!c.bab1 && !c.bab2 && !c.bab3) return res.status(400).json({ error: 'Belum ada Bab I–III untuk disesuaikan.' });
    try {
      await consumeCredits(req.userId!, 'sesuaikan', `proyek:${id}:sesuaikan`);
    } catch (e: any) {
      if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
      throw e;
    }

    const hipotesis = ambilBagian(c.bab2 || '', /hipotesis/i);
    const kerangka = ambilBagian(c.bab2 || '', /kerangka (berpikir|teori|konsep)/i);
    let out = '';
    try {
      out = await generateContent(
        `Tugas: menyesuaikan bagian-bagian skripsi berikut agar selaras RUMUSAN MASALAH.\nJudul: ${pr.judul}\nMetode: ${pr.metode}\n\n` +
        `--- RUMUSAN MASALAH (Bab I) ---\n${rumusan.slice(0, 4000)}\n\n` +
        `--- TUJUAN PENELITIAN saat ini ---\n${ambilBagian(c.bab1 || '', /tujuan penelitian/i).slice(0, 2000) || '(belum ada)'}\n\n` +
        `--- HIPOTESIS saat ini ---\n${hipotesis.slice(0, 2000) || '(belum ada)'}\n\n` +
        `--- KERANGKA BERPIKIR saat ini ---\n${kerangka.slice(0, 2000) || '(belum ada)'}\n\n` +
        `--- BAB III (metode) ---\n${String(c.bab3 || '').slice(0, 6000) || '(belum ada)'}\n\n` +
        `Balas HANYA JSON valid tanpa markdown, tanpa penjelasan:\n` +
        `{"tujuan":"isi paragraf tujuan penelitian baru (tanpa judul sub-bab), tiap butik rumusan masalah sejajar","hipotesis":"isi hipotesis baru tanpa judul sub-bab (kosong bila kualitatif/hipotesis tidak ada)","kerangka":"isi kerangka berpikir baru tanpa judul sub-bab","catatan_bab3":["3-5 butir penyesuaian Bab III yang perlu kamu lakukan manual"]}` +
        arahanPrompt('fitur:sesuaikan')
      );
    } catch (e: any) {
      await addCreditsRefund(req.userId!, 'sesuaikan', `refund:${id}:sesuaikan-gagal`);
      throw e;
    }
    const j: any = parseJson(out, {});

    const baru: Record<string, string> = {};
    const diterapkan: { key: string; judul: string }[] = [];
    const pasang = (key: string, re: RegExp, judul: string, body: any) => {
      const teks = Array.isArray(body) ? body.join('\n\n') : String(body || '').trim();
      if (!teks) return;
      const g = gantiBagian(String(baru[key] ?? c[key] ?? ''), re, teks);
      if (g) { baru[key] = g; diterapkan.push({ key, judul }); }
    };
    pasang('bab1', /tujuan penelitian/i, '1.x Tujuan Penelitian (Bab I)', j.tujuan);
    if (c.bab2) {
      pasang('bab2', /hipotesis/i, 'Hipotesis (Bab II)', j.hipotesis);
      pasang('bab2', /kerangka (berpikir|teori|konsep)/i, 'Kerangka Berpikir (Bab II)', j.kerangka);
    }

    if (!diterapkan.length) {
      await addCreditsRefund(req.userId!, 'sesuaikan', `refund:${id}:sesuaikan-tidak-diterapkan`);
      return res.status(422).json({
        error: 'Sub-bab Tujuan Penelitian/Hipotesis/Kerangka tidak ditemukan di naskah, jadi belum ada yang ditimpa. Kredit dikembalikan.',
        catatan: (j.catatan_bab3 || []).filter((x: any) => typeof x === 'string'),
      });
    }

    const content = { ...c, ...baru };
    const { error: e2 } = await db().from('projects').update({ content, updated_at: new Date().toISOString() }).eq('id', id);
    if (e2) throw new Error(e2.message);
    res.json({
      ok: true,
      diterapkan,
      catatan: (j.catatan_bab3 || []).filter((x: any) => typeof x === 'string').slice(0, 8),
      isi: { tujuan: String(j.tujuan || ''), hipotesis: String(j.hipotesis || ''), kerangka: String(j.kerangka || '') },
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Cek Sitasi (GRATIS): deteksi sitasi "yatim" (tidak ada di daftar referensi proyek)
router.post('/:id/cek-sitasi', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const c = pr.content || {};
    const teks = ambilTeks(c, ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'abstrak', 'lampiran', 'artikel', 'karil'], 40000);

    // 1) Kumpulkan sitasi (Penulis, Tahun). Memakai ekstraktor yang SAMA dengan mesin
    //    Daftar Pustaka → daftar penulis penuh "A, B, & C (2023)" tak lagi terpecah
    //    (menghilangkan temuan "yatim" palsu seperti "Konadi (2023)").
    const daftar = ekstrakSitasi(teks, 0, 9999).slice(0, 300).map((c) => ({ raw: `${c.penulis}, ${c.tahun}`, ...c }));
    if (!daftar.length) return res.json({ total: 0, nyata: 0, perluDitinjau: 0, semuaCocok: true, temuan: [], catatan: 'Belum ada sitasi (Penulis, Tahun) di naskah.' });

    // 2) Cocokkan dengan Daftar Pustaka TERPUSAT proyek (mesin susunDaftarPustaka:
    //    unggahan penulis + artikel nyata, DOI terverifikasi) — sumber tunggal yang
    //    sama dengan tab Pustaka & ekspor, sehingga status "nyata/yatim" konsisten.
    let refs: any[] = [];
    try { refs = (await susunDaftarPustaka(pr)).entri; }
    catch { refs = Array.isArray(pr.identitas?.refs) ? pr.identitas.refs : []; }
    const nurut = (s: string) => String(s || '').toLowerCase().replace(/[^\p{L}\s]/gu, '');
    const kata = (s: string) => nurut(s).split(/\s+/).filter(Boolean);
    const cocokRef = (penulis: string, tahun: string) => {
      const p = kata(penulis).filter((w) => !['et', 'al', 'dkk', 'dll', 'dan', 'serta', 'dengan', 'lain', 'the', 'of', 'menurut', 'penelitian', 'peneliti', 'hasil', 'ini', 'tersebut', 'pada', 'oleh', 'dalam', 'yang', 'para', 'sebuah', 'suatu', 'adaptasi', 'contohnya', 'misalnya'].includes(w));
      const nama = p[0] || '';
      if (!nama) return null;
      return refs.find((r: any) => String(r.year || '') === tahun && p.every((w) => nurut(r.authors).includes(w))) || null;
    };

    const temuan = daftar.map((d) => {
      const r = cocokRef(d.penulis, d.tahun);
      return {
        raw: d.raw, penulis: d.penulis, tahun: d.tahun,
        status: r ? 'nyata' : 'yatim',
        dukungan: r ? (r.doi || r.url ? 'kuat' : 'lemah') : null,
        rujukan: r ? { title: r.title, authors: r.authors, year: r.year, doi: r.doi || '', url: r.url || '', sumber: r.sumber || 'crossref' } : null,
        saran: null as any,
      };
    });

    // 3) Sitasi yatim diverifikasi ke Crossref (maks 8) — boleh nyata di luar, tapi belum ada di Daftar Pustakamu
    const yatim = temuan.filter((t) => t.status === 'yatim').slice(0, 8);
    await Promise.all(yatim.map(async (t) => {
      const cari = await crossrefTop(`${t.penulis} ${t.tahun}`, 5, Number(t.tahun) || null);
      const nama = kata(t.penulis).filter((w) => !['et', 'al', 'dkk', 'dll', 'dan'].includes(w))[0] || '';
      const ada = cari.find((r) => String(r.year) === t.tahun && nurut(r.authors).includes(nama) && (r.title || '').length > 10);
      if (ada) { t.dukungan = 'lemah'; t.saran = { title: ada.title, authors: ada.authors, year: ada.year, doi: ada.doi, url: ada.url }; }
    }));

    const nyata = temuan.filter((t) => t.status === 'nyata').length;
    const perluDitinjau = temuan.length - nyata;
    res.json({
      total: temuan.length, nyata, perluDitinjau, semuaCocok: perluDitinjau === 0,
      temuan: [...temuan.filter((t) => t.status === 'yatim'), ...temuan.filter((t) => t.status === 'nyata')],
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// ---------------------------------------------------------------------------
// Kontrol per-sub-bab (paritas MantraRiset): Perkaya & Hapus sub-bab
// ---------------------------------------------------------------------------
const NAMA_BAB: Record<string, string> = {
  bab1: 'Bab I', bab2: 'Bab II', bab3: 'Bab III', bab4: 'Bab IV', bab5: 'Bab V', lampiran: 'Lampiran',
};

// Cek biaya Perkaya: GRATIS sekali per bab, sesudahnya 1 kredit (sama seperti referensi)
router.post('/:id/perkaya/cek', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    const { data: pr, error } = await db().from('projects').select('identitas').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const ident: any = pr.identitas || {};
    const sudahDipakai = !!ident.perkaya?.[bab];
    const { credits, plan } = await getBalance(req.userId!);
    const biaya = FEATURE_COSTS.perkaya ?? 1;
    res.json({
      ok: true,
      gratis: !sudahDipakai || plan === 'admin',
      biaya: plan === 'admin' ? 0 : biaya,
      namaBab: NAMA_BAB[bab],
      sisaKredit: credits,
    });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Perdalam satu sub-bab: isi lama TIDAK diubah/dihapus — hanya paragraf tambahan baru
router.post('/:id/perkaya', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, judul } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    if (!judul || String(judul).length > 160) return res.status(400).json({ error: 'judul sub-bab tidak valid' });
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const teks = String((pr.content || {})[bab] || '');
    if (!teks) return res.status(400).json({ error: 'Bab ini belum digenerate.' });
    const re = reJudulSub(judul);
    const isiLama = ambilBagian(teks, re);
    if (!isiLama) return res.status(400).json({ error: `Sub-bab "${judul}" tidak ditemukan di naskah.` });

    // Jatah GRATIS sekali per bab (disimpan di identitas.perkaya), sesudahnya 1 kredit
    const ident: any = { ...(pr.identitas || {}) };
    const gratis = !ident.perkaya?.[bab];
    const { plan } = await getBalance(req.userId!);
    if (gratis) {
      ident.perkaya = { ...(ident.perkaya || {}), [bab]: true };
      await db().from('projects').update({ identitas: ident, updated_at: new Date().toISOString() }).eq('id', id);
    } else if (plan !== 'admin') {
      try {
        await consumeCredits(req.userId!, 'perkaya', `proyek:${id}:perkaya:${bab}`);
      } catch (e: any) {
        if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
        throw e;
      }
    }

    const refs = await crossrefTop(`${pr.judul} ${judul}`, 4, pr.min_year);
    let tambahan = '';
    try {
      tambahan = await generateContent(
        `Kamu memperdalam sub-bab "${judul}" (${NAMA_BAB[bab]}) dari skripsi berikut.\n` +
        `Judul: ${pr.judul}\nMetode: ${pr.metode}\nBahasa: ${pr.language || 'Indonesia'}\n\n` +
        `ISI SUB-BAB SEKARANG (yang sudah ada — jangan diulang kalimatnya):\n${isiLama}\n\n` +
        `Tulis HANYA paragraf TAMBAHAN baru (2-4 paragraf, 180-320 kata) yang memperdalam isi di atas: ` +
        `dimensi/indikator tambahan, pandangan ahli lain, contoh penerapan, serta data atau angka bila relevan. ` +
        `Jangan menyalin atau menyatakan ulang kalimat yang sudah ada, jangan membuat judul/penomoran baru. ` +
        `Gaya akademis Indonesia, paragraf rapi tanpa markdown.` +
        (refs.length ? `\nBoleh menarik referensi dari daftar ini dan sitasi dengan format (Penulis, Tahun):\n${refBlock(refs)}` : '') +
        arahanPrompt('fitur:perkaya')
      );
    } catch (e: any) {
      if (!gratis && plan !== 'admin') await addCreditsRefund(req.userId!, 'perkaya', `refund:${id}:perkaya-gagal`);
      return res.status(502).json({ error: e.message || 'Gagal memerdalam sub-bab. Kreditmu dikembalikan.' });
    }

    const isiBersih = String(tambahan || '').trim();
    if (!isiBersih) {
      if (!gratis && plan !== 'admin') await addCreditsRefund(req.userId!, 'perkaya', `refund:${id}:perkaya-kosong`);
      return res.status(502).json({ error: 'Hasil kosong. Kreditmu dikembalikan.' });
    }
    const baru = normalisasiBab(gantiBagian(teks, re, `${isiLama}\n\n${isiBersih}`) || '');
    if (!baru) {
      if (!gratis && plan !== 'admin') await addCreditsRefund(req.userId!, 'perkaya', `refund:${id}:perkaya-gagal`);
      return res.status(502).json({ error: 'Gagal menyisipkan tambahan. Kreditmu dikembalikan.' });
    }
    await db().from('projects').update({ content: { ...pr.content, [bab]: baru }, updated_at: new Date().toISOString() }).eq('id', id);
    const { credits } = await getBalance(req.userId!);
    res.json({ ok: true, gratis, tambahan: isiBersih, content: baru, sisaKredit: credits });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Ringkas satu sub-bab: isi lama DIGANTI versi lebih padat (1 kredit, admin gratis).
// Berbeda dari Perkaya yang hanya menambah paragraf baru.
router.post('/:id/ringkas', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, judul } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    if (!judul || String(judul).length > 160) return res.status(400).json({ error: 'judul sub-bab tidak valid' });
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const teks = String((pr.content || {})[bab] || '');
    if (!teks) return res.status(400).json({ error: 'Bab ini belum digenerate.' });
    const re = reJudulSub(judul);
    const isiLama = ambilBagian(teks, re);
    if (!isiLama) return res.status(400).json({ error: `Sub-bab "${judul}" tidak ditemukan di naskah.` });
    if (isiLama.length < 400) return res.status(400).json({ error: 'Sub-bab ini sudah cukup ringkas.' });

    const { plan } = await getBalance(req.userId!);
    if (plan !== 'admin') {
      try {
        await consumeCredits(req.userId!, 'ringkas', `proyek:${id}:ringkas:${bab}`);
      } catch (e: any) {
        if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
        throw e;
      }
    }

    const target = Math.max(600, Math.round(isiLama.length * 0.55));
    let hasil = '';
    try {
      hasil = await generateContent(
        `Kamu meringkas sub-bab "${judul}" (${NAMA_BAB[bab]}) dari skripsi berikut.\n` +
        `Judul: ${pr.judul}\nMetode: ${pr.metode}\nBahasa: ${pr.language || 'Indonesia'}\n\n` +
        `ISI SUB-BAB SEKARANG (${isiLama.length} karakter):\n${isiLama}\n\n` +
        `Tulis VERSI RINGKAS yang menggantikan isi di atas, target sekitar ${target} karakter (45–60% panjang aslinya). ` +
        `WAJIB dipertahankan: seluruh sitasi (Penulis, Tahun) yang ada, angka/temuan penting, dan alur argumen utama. ` +
        `Jangan menambah klaim, data, atau sitasi baru. Jangan menulis judul sub-bab atau penomoran. ` +
        `Gaya akademis Indonesia, paragraf rapi tanpa markdown.` +
        arahanPrompt('fitur:ringkas')
      );
    } catch (e: any) {
      if (plan !== 'admin') await addCreditsRefund(req.userId!, 'ringkas', `refund:${id}:ringkas-gagal`);
      return res.status(502).json({ error: e.message || 'Gagal meringkas sub-bab. Kreditmu dikembalikan.' });
    }

    const ringkasBersih = String(hasil || '').trim();
    if (!ringkasBersih) {
      if (plan !== 'admin') await addCreditsRefund(req.userId!, 'ringkas', `refund:${id}:ringkas-kosong`);
      return res.status(502).json({ error: 'Hasil kosong. Kreditmu dikembalikan.' });
    }
    if (ringkasBersih.length >= isiLama.length) {
      if (plan !== 'admin') await addCreditsRefund(req.userId!, 'ringkas', `refund:${id}:ringkas-takpendek`);
      return res.status(502).json({ error: 'Hasil tidak lebih pendek dari aslinya. Kreditmu dikembalikan — coba lagi.' });
    }
    const baru = normalisasiBab(gantiBagian(teks, re, ringkasBersih) || '');
    if (!baru) {
      if (plan !== 'admin') await addCreditsRefund(req.userId!, 'ringkas', `refund:${id}:ringkas-gagal`);
      return res.status(502).json({ error: 'Gagal menyisipkan ringkasan. Kreditmu dikembalikan.' });
    }
    await db().from('projects').update({ content: { ...pr.content, [bab]: baru }, updated_at: new Date().toISOString() }).eq('id', id);
    const { credits } = await getBalance(req.userId!);
    res.json({ ok: true, content: baru, sebelum: isiLama.length, sesudah: ringkasBersih.length, sisaKredit: credits });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Penjelasan sub-bab (baca-saja): apa isinya, kaitannya dengan alur skripsi,
// istilah kunci, dan kemungkinan pertanyaan penguji. TIDAK mengubah naskah & gratis.
router.post('/:id/penjelasan', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, judul } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    if (!judul || String(judul).length > 160) return res.status(400).json({ error: 'judul sub-bab tidak valid' });
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const teks = String((pr.content || {})[bab] || '');
    if (!teks) return res.status(400).json({ error: 'Bab ini belum digenerate.' });
    const isi = ambilBagian(teks, reJudulSub(judul));
    if (!isi) return res.status(400).json({ error: `Sub-bab "${judul}" tidak ditemukan di naskah.` });

    const hasil = await generateContent(
      `Kamu dosen pembimbing skripsi yang menjelaskan satu sub-bab kepada mahasiswa.\n` +
      `Judul skripsi: ${pr.judul}\nMetode: ${pr.metode}\nBagian: ${NAMA_BAB[bab]} — ${judul}\n\n` +
      `ISI SUB-BAB:\n${isi.slice(0, 9000)}\n\n` +
      `Tulis penjelasan dalam Bahasa Indonesia, teks biasa bernomor 1–5 (tanpa markdown tebal):\n` +
      `1. Inti isi sub-bab ini dalam 2–3 kalimat.\n` +
      `2. Perannya dalam alur skripsi (kaitannya dengan rumusan masalah/hipotesis/bab lain).\n` +
      `3. Istilah atau konsep kunci yang wajib dipahami (jelaskan singkat).\n` +
      `4. Dua atau tiga pertanyaan yang mungkin diajukan penguji tentang bagian ini, beserta jawaban singkatnya.\n` +
      `5. Satu atau dua saran perbaikan yang konkret.\n` +
      `Jangan mengubah atau menulis ulang naskah. Jangan mengarang angka atau sitasi baru.` +
      arahanPrompt('fitur:penjelasan')
    );

    res.json({ ok: true, penjelasan: String(hasil || '').trim() });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Hapus satu sub-bab dari naskah (gratis — persis seperti referensi)
// Tambah satu sub-bab baru di akhir sebuah bab (paritas referensi).
// Nomor sub-bab dibuat otomatis (lanjutan nomor level-1 terakhir). Isi boleh
// diketik sendiri (gratis) atau ditulis AI (1 kredit, refund bila gagal).
router.post('/:id/sub-bab/tambah', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, judul, isi, tulis, arahan } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    const judulBersih = String(judul || '').trim();
    if (!judulBersih || judulBersih.length > 120) return res.status(400).json({ error: 'judul sub-bab tidak valid' });
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const teks = String((pr.content || {})[bab] || '');
    if (!teks.trim()) return res.status(400).json({ error: 'Bab ini belum digenerate.' });

    // Nomor bab dari kunci konten, lalu nomor sub-bab level-1 berikutnya.
    const noBab = bab === 'lampiran' ? 6 : Number(String(bab).replace(/[^0-9]/g, '')) || 1;
    const reLvl1 = new RegExp(`^${noBab}\\.(\\d+)(?:\\.\\d+)*\\.?\\s+\\S`);
    let maxNo = 0;
    for (const l of teks.split('\n')) {
      const tt = String(l).replace(/[*#_`]/g, ' ').replace(/\s+/g, ' ').trim();
      const m = tt.match(reLvl1);
      if (m) maxNo = Math.max(maxNo, parseInt(m[1], 10));
    }
    const heading = `${noBab}.${maxNo + 1} ${judulBersih}`;

    let isiFinal = String(isi || '').trim();
    const mintaTulis = !!tulis && !isiFinal;
    if (mintaTulis) {
      const { plan } = await getBalance(req.userId!);
      if (plan !== 'admin') {
        try {
          await consumeCredits(req.userId!, 'tambah_sub', `proyek:${id}:tambah-sub:${bab}`);
        } catch (e: any) {
          if (e.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: e.message, remaining: e.remaining });
          throw e;
        }
      }
      try {
        isiFinal = String(await generateContent(
          `Kamu asisten penulisan skripsi. Tulis ISI sub-bab BARU berjudul "${judulBersih}" untuk ${NAMA_BAB[bab]}.\n` +
          `Judul skripsi: ${pr.judul}\nMetode: ${pr.metode}\nBahasa: ${pr.language || 'Indonesia'}\n\n` +
          `Konteks bab (ringkas):\n${teks.slice(0, 5000)}\n\n` +
          `Tulis 2-4 paragraf akademis yang runtut dan relevan dengan konteks bab. Bahasa Indonesia baku, teks polos tanpa markdown, ` +
          `tanpa judul/penomoran (judul dibuat sistem). ` +
          (arahan ? `Arahan tambahan: ${String(arahan).slice(0, 300)}. ` : '') +
          `Jangan mengarang angka hasil penelitian atau sitasi baru bila tidak ada dasarnya.` +
          arahanPrompt('fitur:tambah_sub')
        ) || '').trim();
      } catch (e: any) {
        if (plan !== 'admin') await addCreditsRefund(req.userId!, 'tambah_sub', `refund:${id}:tambah-sub-gagal`);
        return res.status(502).json({ error: e.message || 'Gagal menulis sub-bab. Kreditmu dikembalikan.' });
      }
      if (!isiFinal) {
        if (plan !== 'admin') await addCreditsRefund(req.userId!, 'tambah_sub', `refund:${id}:tambah-sub-kosong`);
        return res.status(502).json({ error: 'Hasil kosong. Kreditmu dikembalikan.' });
      }
    }

    const potongan = `\n\n${heading}${isiFinal ? `\n\n${isiFinal}` : ''}`;
    // PENTING: append TIDAK boleh mengubah/menghapus isi bab yang sudah ada.
    // Cukup rapikan nomor heading (rapikanPenomoran tidak menghapus teks), jangan
    // jalankan normalisasiBab penuh yang juga membuang blok daftar pustaka per bab.
    const baru = rapikanPenomoran(`${teks.replace(/\s+$/, '')}${potongan}`);
    await db().from('projects').update({ content: { ...pr.content, [bab]: baru }, updated_at: new Date().toISOString() }).eq('id', id);
    const { credits } = await getBalance(req.userId!);
    res.json({ ok: true, content: baru, judul: heading, ditulisAi: mintaTulis, sisaKredit: credits });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/sub-bab/hapus', requireAuthOrKey, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const { bab, judul } = req.body || {};
    if (!BAB_LIST.includes(bab)) return res.status(400).json({ error: 'bab tidak dikenal' });
    if (!judul || String(judul).length > 160) return res.status(400).json({ error: 'judul sub-bab tidak valid' });
    const { data: pr, error } = await db().from('projects').select('*').eq('id', id).eq('user_id', req.userId!).single();
    if (error || !pr) return res.status(404).json({ error: 'Proyek tidak ditemukan' });
    const teks = String((pr.content || {})[bab] || '');
    if (!teks) return res.status(400).json({ error: 'Bab ini belum digenerate.' });
    const baru0 = hapusBagian(teks, reJudulSub(judul));
    if (baru0 === null) return res.status(404).json({ error: `Sub-bab "${judul}" tidak ditemukan di naskah.` });
    if (!baru0.trim()) return res.status(400).json({ error: 'Tidak bisa menghapus sub-bab terakhir di bab ini. Hapus seluruh babnya lewat Generate Ulang.' });
    // Rapikan ulang nomor sub-bab — menghapus anak membuat nomor lompat (3.1, 3.3, …)
    const baru = normalisasiBab(baru0);
    await db().from('projects').update({ content: { ...pr.content, [bab]: baru }, updated_at: new Date().toISOString() }).eq('id', id);
    res.json({ ok: true, content: baru });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

export default router;

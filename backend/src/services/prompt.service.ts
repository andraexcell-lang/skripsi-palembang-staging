import { bacaSetting } from './settings.service';

/**
 * Mesin Prompt (Dashboard Admin → tab "Mesin").
 *
 * Menyimpan ARAHAN TAMBAHAN per unit prompt di tabel `app_settings`
 * (key = `prompts`, value = objek { "<key>": "teks arahan" }).
 *
 * Desain sengaja ADITIF: arahan admin DITAMBAHKAN ke prompt bawaan generator,
 * bukan menggantikan struktur/sitasi/panjang yang sudah teruji. Dengan begitu
 * admin bisa menyetel gaya & penekanan tiap bab/sub-bab/fitur tanpa merusak
 * guardrail penulisan.
 *
 * Baca ditahan di memori (seperti daftar model AI) supaya generator tetap
 * sinkron & cepat: dimuat saat start, tiap 60 dtk, dan setelah admin menyimpan.
 */

let PETA: Record<string, string> = {};

export async function muatPengaturanPrompt(): Promise<void> {
  try {
    const v = await bacaSetting('prompts');
    PETA = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    PETA = {};
  }
}

/** Teks arahan admin untuk satu unit ('' bila belum diisi). */
export function bacaArahan(key: string): string {
  const t = PETA[key];
  return typeof t === 'string' ? t.trim() : '';
}

/** Arahan siap tempel ke prompt: dibungkus penanda tegas, atau '' bila kosong. */
export function arahanPrompt(key: string): string {
  const t = bacaArahan(key);
  if (!t) return '';
  return `\n\nARAHAN KHUSUS DARI ADMIN (WAJIB DIIKUTI; jangan melanggar aturan struktur, sitasi, dan target panjang di atas):\n${t}\n`;
}

/**
 * Gabungan arahan untuk sub-bab milik satu bab (dipakai saat generate BAB PENUH,
 * agar setelan per sub-bab tetap berlaku walau bab ditulis sekaligus).
 */
export function arahanSubUntukBab(subs: { key: string; label: string }[]): string {
  if (!Array.isArray(subs) || !subs.length) return '';
  const baris = subs
    .map((s) => {
      const t = bacaArahan(`sub:${s.key}`);
      return t ? `- ${s.label}: ${t}` : '';
    })
    .filter(Boolean);
  if (!baris.length) return '';
  return `\n\nARAHAN KHUSUS PER SUB-BAB DARI ADMIN (WAJIB DIIKUTI):\n${baris.join('\n')}\n`;
}

export type JenisPrompt = 'bab' | 'sub' | 'fitur';
export type UnitPrompt = {
  key: string;
  label: string;
  grup: string;
  jenis: JenisPrompt;
  ket?: string;
  bawaan?: string;
  /** Id kategori tugas (lihat KATEGORI_PROMPT). Satu unit bisa masuk >1 kategori. */
  kategori?: string[];
};

/**
 * Kategori tugas/jenis karya untuk mengelompokkan tab Mesin.
 * `id` dipakai bersama oleh katalog sub-bab dinamis (lihat routes/projects).
 */
export const KATEGORI_PROMPT: { id: string; label: string }[] = [
  { id: 'skripsi-kuantitatif', label: 'Skripsi (S1) · Kuantitatif' },
  { id: 'skripsi-kualitatif', label: 'Skripsi (S1) · Kualitatif' },
  { id: 'skripsi-hukum', label: 'Skripsi (S1) · Hukum (Normatif/Empiris)' },
  { id: 'skripsi-ptk', label: 'Skripsi (S1) · PTK' },
  { id: 'skripsi-lain', label: 'Skripsi (S1) · Pustaka / R&D / Mixed / Eksakta' },
  { id: 'tesis-kuantitatif', label: 'Tesis (S2) · Kuantitatif' },
  { id: 'tesis-kualitatif', label: 'Tesis (S2) · Kualitatif' },
  { id: 'tesis-lain', label: 'Tesis (S2) · Hukum / PTK / Pustaka / Mixed / R&D' },
  { id: 'tesis-mm', label: 'Tesis MM (Tridinanti · PLS-SEM)' },
  { id: 'disertasi', label: 'Disertasi (S3)' },
  { id: 'artikel', label: 'Ubah Skripsi → Artikel' },
  { id: 'alat', label: 'Alat AI & Olah Data' },
  { id: 'umum', label: 'Umum / Lainnya' },
];

/** Kategori naskah (bab & sub-bab) — semua jenjang karya tulis. */
const KAT_TULIS = KATEGORI_PROMPT
  .map((k) => k.id)
  .filter((id) => !['artikel', 'alat', 'umum'].includes(id));

/**
 * Pemetaan fitur AI ke kategori. Fitur yang membantu penulisan naskah masuk ke
 * semua jenjang; alat mandiri (parafrase, olah data, dst.) masuk "Alat AI".
 */
const KAT_FITUR: Record<string, string[]> = {
  'fitur:artikel': ['artikel'],
  'fitur:karil': ['artikel'],
  'fitur:abstrak': ['artikel', ...KAT_TULIS],
  'fitur:kata_pengantar': ['artikel', ...KAT_TULIS],
  'fitur:tambah_sitasi': ['artikel', ...KAT_TULIS],
  'fitur:ppt': [...KAT_TULIS],
  'fitur:tinjau': [...KAT_TULIS],
  'fitur:sesuaikan': [...KAT_TULIS],
  'fitur:perkaya': [...KAT_TULIS],
  'fitur:ringkas': [...KAT_TULIS],
  'fitur:penjelasan': [...KAT_TULIS],
  'fitur:tambah_sub': [...KAT_TULIS],
  'fitur:parafrase': ['alat'],
  'fitur:plagiasi': ['alat'],
  'fitur:novelty': ['alat'],
  'fitur:kelayakan': ['alat'],
  'fitur:brainstorming': ['alat'],
  'fitur:chat': ['alat'],
  'fitur:revisi': ['alat'],
  'fitur:olahdata': ['alat'],
  'fitur:transkripsi': ['alat'],
  'fitur:kualitatif': ['alat'],
  'fitur:dokumen': ['alat'],
  'fitur:visual': ['alat'],
  'fitur:tuton_tugas': ['alat'],
  'fitur:tuton_diskusi': ['alat'],
  'fitur:sidang_15': ['alat'],
  'fitur:sidang_30': ['alat'],
};

/** Kategori efektif sebuah unit: eksplisit → aturan jenis → fallback "umum". */
function kategoriUnit(u: UnitPrompt): string[] {
  if (u.kategori && u.kategori.length) return u.kategori;
  if (u.jenis === 'bab') return [...KAT_TULIS];
  if (u.jenis === 'fitur') return KAT_FITUR[u.key] || ['alat'];
  return [];
}

/**
 * Katalog unit prompt yang bisa disetel admin. Ini juga menjadi acuan validasi
 * saat menyimpan. `bawaan` hanya keterangan baca-saja (perilaku bawaan sistem),
 * sedangkan yang diedit admin adalah "arahan tambahan".
 */
export const KATALOG_PROMPT: UnitPrompt[] = [
  // ————— Bab naskah (arahan tambahan untuk generate bab penuh) —————
  { key: 'bab1', label: 'Bab I — Pendahuluan', grup: 'Bab Naskah', jenis: 'bab', ket: 'Arahan tambahan saat menulis Bab I (latar belakang, rumusan, tujuan, dst.).', bawaan: 'Struktur & aturan sitasi Bab I sudah otomatis; arahan di sini menambah penekanan/gaya.' },
  { key: 'bab2', label: 'Bab II — Tinjauan Pustaka', grup: 'Bab Naskah', jenis: 'bab', ket: 'Arahan tambahan saat menulis Bab II (landasan teori, penelitian terdahulu, kerangka, hipotesis).', bawaan: 'Tabel penelitian terdahulu & struktur teori sudah otomatis.' },
  { key: 'bab3', label: 'Bab III — Metodologi', grup: 'Bab Naskah', jenis: 'bab', ket: 'Arahan tambahan saat menulis Bab III (desain, populasi/sampel, definisi operasional, analisis).', bawaan: 'Rumus Slovin/Lemeshow, Gantt, dan software analisis mengikuti isian proyek.' },
  { key: 'bab4', label: 'Bab IV — Hasil & Pembahasan', grup: 'Bab Naskah', jenis: 'bab', ket: 'Arahan tambahan saat menulis Bab IV (wajib bersumber data olah data/tabulasi/transkrip).', bawaan: 'Angka wajib dari data proyek; tidak boleh dikarang.' },
  { key: 'bab5', label: 'Bab V — Penutup', grup: 'Bab Naskah', jenis: 'bab', ket: 'Arahan tambahan saat menulis Bab V (simpulan, implikasi, saran).', bawaan: 'Simpulan menjawab rumusan masalah satu per satu.' },
  { key: 'lampiran', label: 'Lampiran', grup: 'Bab Naskah', jenis: 'bab', ket: 'Arahan tambahan untuk lampiran (kisi-kisi, kuesioner, tabulasi, output, Turnitin).', bawaan: 'Butir kuesioner mengikuti kisi-kisi Bab III.' },

  // ————— Per sub-bab (arahan tambahan yang dipakai saat generate sub-bab) —————
  { key: 'sub:latar_belakang', label: '1.x Latar Belakang', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Alur umum→khusus, tabel fenomena, research gap.' },
  { key: 'sub:latar_belakang_umum_khusus', label: '1.x Latar Belakang (kualitatif)', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Varian kualitatif — alur umum lalu khusus.' },
  { key: 'sub:identifikasi_masalah', label: '1.x Identifikasi Masalah', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Butir masalah langsung, tanpa sitasi.' },
  { key: 'sub:rumusan_masalah', label: '1.x Rumusan Masalah', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Pertanyaan penelitian bernomor, tanpa sitasi.' },
  { key: 'sub:tujuan_penelitian', label: '1.x Tujuan Penelitian', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Selaras satu per satu dengan rumusan masalah.' },
  { key: 'sub:manfaat_penelitian', label: '1.x Manfaat Penelitian', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Manfaat teoretis & praktis.' },
  { key: 'sub:batasan_masalah', label: '1.x Batasan Masalah', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Batasan variabel, objek, periode.' },
  { key: 'sub:pembatasan_masalah', label: '1.x Pembatasan Masalah', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Varian tesis — batasan bernomor.' },
  { key: 'sub:sistematika_penulisan', label: '1.x Sistematika Penulisan', grup: 'Sub-Bab · Bab I', jenis: 'sub', ket: 'Ringkasan isi tiap bab.' },

  { key: 'sub:landasan_teori', label: '2.x Landasan Teori', grup: 'Sub-Bab · Bab II', jenis: 'sub', ket: 'Uraian teori tiap variabel per dimensi/indikator.' },
  { key: 'sub:penelitian_terdahulu_naratif', label: '2.x Penelitian Terdahulu', grup: 'Sub-Bab · Bab II', jenis: 'sub', ket: 'Tabel studi terdahulu + narasi novelty.' },
  { key: 'sub:penelitian_terdahulu', label: '2.x Penelitian Terdahulu (kualitatif)', grup: 'Sub-Bab · Bab II', jenis: 'sub', ket: 'Varian kualitatif.' },
  { key: 'sub:kerangka_berpikir', label: '2.x Kerangka Berpikir', grup: 'Sub-Bab · Bab II', jenis: 'sub', ket: 'Alur logis + bagan teks.' },
  { key: 'sub:hipotesis', label: '2.x Hipotesis', grup: 'Sub-Bab · Bab II', jenis: 'sub', ket: 'H1..Hn + justifikasi teoretis.' },

  { key: 'sub:populasi_sampel', label: '3.x Populasi & Sampel', grup: 'Sub-Bab · Bab III', jenis: 'sub', ket: 'Slovin/Lemeshow/sampling jenuh.' },
  { key: 'sub:definisi_operasional', label: '3.x Definisi Operasional', grup: 'Sub-Bab · Bab III', jenis: 'sub', ket: 'Tabel kisi-kisi instrumen.' },
  { key: 'sub:instrumen_penelitian', label: '3.x Instrumen Penelitian', grup: 'Sub-Bab · Bab III', jenis: 'sub', ket: 'Skala Likert & tabel skoring.' },
  { key: 'sub:analisis_smartpls', label: '3.x Teknik Analisis (PLS-SEM)', grup: 'Sub-Bab · Bab III', jenis: 'sub', ket: 'Outer/inner model + bootstrapping.' },
  { key: 'sub:pengujian_hipotesis', label: '3.x Pengujian Hipotesis', grup: 'Sub-Bab · Bab III', jenis: 'sub', ket: 'Kriteria keputusan uji statistik.' },

  { key: 'sub:karakteristik_responden', label: '4.x Karakteristik Responden', grup: 'Sub-Bab · Bab IV', jenis: 'sub', ket: 'Tabel demografi responden.' },
  { key: 'sub:deskripsi_variabel', label: '4.x Deskripsi Variabel', grup: 'Sub-Bab · Bab IV', jenis: 'sub', ket: 'Mean/kategori per variabel.' },
  { key: 'sub:hasil_analisis', label: '4.x Hasil Analisis', grup: 'Sub-Bab · Bab IV', jenis: 'sub', ket: 'Seluruh tabel hasil olah data.' },
  { key: 'sub:evaluasi_smartpls', label: '4.x Evaluasi PLS-SEM', grup: 'Sub-Bab · Bab IV', jenis: 'sub', ket: 'Outer/inner model, R², path.' },
  { key: 'sub:pembahasan_7_jalur', label: '4.x Pembahasan', grup: 'Sub-Bab · Bab IV', jenis: 'sub', ket: 'Pembahasan per hipotesis (4 pilar).' },

  { key: 'sub:simpulan', label: '5.x Simpulan', grup: 'Sub-Bab · Bab V', jenis: 'sub', ket: 'Menjawab rumusan masalah.' },
  { key: 'sub:saran', label: '5.x Saran', grup: 'Sub-Bab · Bab V', jenis: 'sub', ket: 'Saran praktis & akademis.' },
  { key: 'sub:implikasi_penelitian', label: '5.x Implikasi', grup: 'Sub-Bab · Bab V', jenis: 'sub', ket: 'Implikasi teoretis & manajerial.' },

  { key: 'sub:kisi_kisi', label: '6.x Kisi-Kisi Penelitian', grup: 'Sub-Bab · Lampiran', jenis: 'sub', ket: 'Tabel dimensi–indikator–butir.' },
  { key: 'sub:kuisioner', label: '6.x Kuisioner', grup: 'Sub-Bab · Lampiran', jenis: 'sub', ket: 'Tabel pernyataan skala Likert.' },
  { key: 'sub:tabulasi_data', label: '6.x Tabulasi Data', grup: 'Sub-Bab · Lampiran', jenis: 'sub', ket: 'Rekap jawaban responden.' },
  { key: 'sub:output_smartpls', label: '6.x Output SmartPLS', grup: 'Sub-Bab · Lampiran', jenis: 'sub', ket: 'Ringkasan output PLS-SEM.' },
  { key: 'sub:turnitin', label: '6.x Laporan Turnitin', grup: 'Sub-Bab · Lampiran', jenis: 'sub', ket: 'Tabel similarity.' },

  // ————— Fitur AI mandiri —————
  { key: 'fitur:artikel', label: 'Generate Artikel Jurnal', grup: 'Fitur AI', jenis: 'fitur', ket: 'Artikel Sinta/Scopus lengkap.' },
  { key: 'fitur:karil', label: 'Karil UT', grup: 'Fitur AI', jenis: 'fitur', ket: 'Karya Ilmiah UT (MKWI4560).' },
  { key: 'fitur:abstrak', label: 'Abstrak ID + EN', grup: 'Fitur AI', jenis: 'fitur', ket: 'Abstrak 150–200 kata + kata kunci.' },
  { key: 'fitur:ppt', label: 'Generate PPT', grup: 'Fitur AI', jenis: 'fitur', ket: 'Outline slide Sempro/Semhas.' },
  { key: 'fitur:kata_pengantar', label: 'Kata Pengantar', grup: 'Fitur AI', jenis: 'fitur', ket: 'Kata pengantar sesuai jenis karya.' },
  { key: 'fitur:tambah_sitasi', label: 'Tambah Sitasi', grup: 'Fitur AI', jenis: 'fitur', ket: '1 paragraf ber-bodynote.' },
  { key: 'fitur:parafrase', label: 'Parafrase Akademik', grup: 'Fitur AI', jenis: 'fitur', ket: 'Parafrase tanpa mengubah substansi.' },
  { key: 'fitur:plagiasi', label: 'Cek Plagiasi', grup: 'Fitur AI', jenis: 'fitur', ket: 'Analisis kemiripan.' },
  { key: 'fitur:novelty', label: 'Temukan Novelty', grup: 'Fitur AI', jenis: 'fitur', ket: 'Celah kebaruan penelitian.' },
  { key: 'fitur:kelayakan', label: 'Kelayakan Judul', grup: 'Fitur AI', jenis: 'fitur', ket: 'Uji kelayakan judul.' },
  { key: 'fitur:brainstorming', label: 'Brainstorming Judul', grup: 'Fitur AI', jenis: 'fitur', ket: 'Ide judul penelitian.' },
  { key: 'fitur:chat', label: 'AI Asisten / Chat', grup: 'Fitur AI', jenis: 'fitur', ket: 'Chat asisten skripsi & prediksi pertanyaan sidang.' },
  { key: 'fitur:revisi', label: 'Revisi / AI Writer', grup: 'Fitur AI', jenis: 'fitur', ket: 'Perbaikan & lanjutan tulisan.' },
  { key: 'fitur:olahdata', label: 'Olah Data — Interpretasi (SPSS)', grup: 'Fitur AI', jenis: 'fitur', ket: 'Narasi hasil olah data SPSS (angka tetap dari mesin).' },
  { key: 'fitur:transkripsi', label: 'Olah Data — Transkripsi', grup: 'Fitur AI', jenis: 'fitur', ket: 'Rapikan transkrip audio/video.' },
  { key: 'fitur:kualitatif', label: 'Olah Data — Analisis Kualitatif', grup: 'Fitur AI', jenis: 'fitur', ket: 'Analisis tematik/coding transkrip.' },
  { key: 'fitur:dokumen', label: 'Olah Data — Analisis Dokumen', grup: 'Fitur AI', jenis: 'fitur', ket: 'Analisis teks/wacana dokumen.' },
  { key: 'fitur:visual', label: 'Olah Data — Analisis Visual', grup: 'Fitur AI', jenis: 'fitur', ket: 'Analisis media/visual adegan.' },
  { key: 'fitur:tuton_tugas', label: 'Tuton — Tugas', grup: 'Fitur AI', jenis: 'fitur', ket: 'Jawaban tugas tuton UT.' },
  { key: 'fitur:tuton_diskusi', label: 'Tuton — Diskusi', grup: 'Fitur AI', jenis: 'fitur', ket: 'Jawaban diskusi tuton UT.' },
  { key: 'fitur:sidang_15', label: 'Simulasi Sidang 15 menit', grup: 'Fitur AI', jenis: 'fitur', ket: 'Pertanyaan & jawaban sidang.' },
  { key: 'fitur:sidang_30', label: 'Simulasi Sidang 30 menit', grup: 'Fitur AI', jenis: 'fitur', ket: 'Pertanyaan & jawaban sidang.' },
  { key: 'fitur:tinjau', label: 'Tinjau Hasil', grup: 'Fitur AI', jenis: 'fitur', ket: 'Kelebihan, kekurangan, pertanyaan penguji.' },
  { key: 'fitur:sesuaikan', label: 'Sesuaikan Skripsi', grup: 'Fitur AI', jenis: 'fitur', ket: 'Selaraskan tujuan/hipotesis/kerangka.' },
  { key: 'fitur:perkaya', label: 'Perkaya Sub-Bab', grup: 'Fitur AI', jenis: 'fitur', ket: 'Tambah paragraf pendalaman.' },
  { key: 'fitur:ringkas', label: 'Ringkas Sub-Bab', grup: 'Fitur AI', jenis: 'fitur', ket: 'Padatkan tanpa menghilangkan sitasi.' },
  { key: 'fitur:penjelasan', label: 'Penjelasan Sub-Bab', grup: 'Fitur AI', jenis: 'fitur', ket: 'Penjelasan & kemungkinan pertanyaan penguji.' },
  { key: 'fitur:tambah_sub', label: 'Tambah Sub-Bab (AI)', grup: 'Fitur AI', jenis: 'fitur', ket: 'Menulis isi sub-bab baru.' },
];

const KUNCI_SAH = new Set(KATALOG_PROMPT.map((u) => u.key));

export function kunciPromptSah(key: string): boolean {
  return KUNCI_SAH.has(key);
}

/**
 * Katalog + nilai arahan tersimpan (untuk UI admin).
 * `extraSub` = unit sub-bab dinamis (dari semua varian proyek) yang belum ada
 * di katalog statis; ditambahkan tanpa menimpa yang sudah ada.
 */
export function daftarPrompt(extraSub: UnitPrompt[] = []) {
  const peta = new Map<string, UnitPrompt>();
  for (const u of KATALOG_PROMPT) peta.set(u.key, { ...u });
  // Gabungkan unit dinamis (mis. sub-bab dari varian): pertahankan katalog statis
  // bila sudah ada, tetapi UNION kategori & lengkapi grup yang masih kosong.
  for (const u of extraSub) {
    const ada = peta.get(u.key);
    if (ada) {
      const set = new Set([...(ada.kategori || []), ...(u.kategori || [])]);
      ada.kategori = Array.from(set);
      if (!ada.grup && u.grup) ada.grup = u.grup;
    } else {
      peta.set(u.key, { ...u });
    }
  }
  const units = Array.from(peta.values()).map((u) => {
    const kategori = kategoriUnit(u);
    return {
      ...u,
      kategori: kategori.length ? kategori : ['umum'],
      arahan: bacaArahan(u.key),
      terisi: !!bacaArahan(u.key),
    };
  });
  return units;
}

/** Jumlah unit (dari daftar yang diberikan) yang punya arahan tersimpan. */
export function jumlahPromptTerisi(units: { key: string }[] = KATALOG_PROMPT): number {
  return units.filter((u) => !!bacaArahan(u.key)).length;
}
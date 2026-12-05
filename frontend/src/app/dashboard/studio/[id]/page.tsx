'use client';
import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet, apiPost, apiPatch, apiPostStream, apiUpload, apiDelete, apiDownloadJob, isInsufficientCredits } from '@/lib/api';
import { siarkanJob, langgananJob } from '@/lib/notifjob';

const BABS = [
  { id: 'bab1', label: 'Bab I Pendahuluan', gen: 'Bab I: Pendahuluan' },
  { id: 'bab2', label: 'Bab II Tinjauan Pustaka', gen: 'Bab II: Tinjauan Pustaka' },
  { id: 'bab3', label: 'Bab III Metodologi', gen: 'Bab III: Metodologi' },
  { id: 'bab4', label: 'Bab IV Hasil Penelitian dan Pembahasan', gen: 'Bab IV: Hasil & Pembahasan' },
  { id: 'bab5', label: 'Bab V Penutup', gen: 'Bab V: Penutup' },
  { id: 'lampiran', label: 'Lampiran', gen: 'Lampiran' },
];

const SUB_LAMPIRAN_BAWAAN = ['6.1 Kisi-Kisi Instrumen Penelitian', '6.2 Pernyataan Responden'];

// Data lama menyimpan ABSTRAK + ABSTRACT dalam satu blok; pisahkan saat render.
// Data baru menyimpan dua kolom terpisah (content.abstrak & content.abstract).
function pisahAbstrakFE(t: string): { abstrak: string; abstract: string } {
  const s = String(t || '').replace(/\r\n/g, '\n').trim();
  if (!s) return { abstrak: '', abstract: '' };
  const m = s.match(/(?:^|\n)[ \t]*=+[ \t]*ABSTRACT[ \t]*=+[ \t]*\n/i)
    || s.match(/(?:^|\n)[ \t]*#{0,3}[ \t]*ABSTRACT\b[ \t]*:?[ \t]*\n/i);
  if (m && m.index !== undefined) {
    const potong = m.index + (m[0].startsWith('\n') ? 1 : 0);
    return { abstrak: s.slice(0, potong).trim(), abstract: s.slice(m.index + m[0].length).trim() };
  }
  return { abstrak: s, abstract: '' };
}

const JENIS_FOTO_LAMPIRAN = [
  { value: 'kisi_kisi', label: 'Kisi-Kisi Penelitian' },
  { value: 'kuisioner', label: 'Pernyataan Kuisioner' },
  { value: 'dokumentasi_penelitian', label: 'Dokumentasi Penelitian' },
];

/* Opsi dialog metodologi Bab III — paritas mantrariset (chunk 5702/7997) */
type OpsiDesain = { label: string; fokus: string };
const DESAIN_KUANTITATIF: OpsiDesain[] = [
  { label: 'Penelitian Deskriptif', fokus: 'Menggambarkan kondisi suatu variabel' },
  { label: 'Penelitian Komparatif', fokus: 'Membandingkan dua kelompok atau lebih' },
  { label: 'Penelitian Korelasional', fokus: 'Menguji hubungan antarvariabel' },
  { label: 'Penelitian Asosiatif', fokus: 'Menguji hubungan antara dua variabel atau lebih' },
  { label: 'Penelitian Eksplanatori', fokus: 'Menjelaskan pengaruh/hubungan sebab-akibat' },
  { label: 'Penelitian Kausal', fokus: 'Menguji pengaruh variabel bebas terhadap terikat' },
  { label: 'Penelitian Survei', fokus: 'Mengumpulkan data dari sampel via kuesioner' },
  { label: 'Penelitian Eksperimen', fokus: 'Menguji pengaruh perlakuan tertentu' },
  { label: 'Pra-Eksperimen', fokus: 'Eksperimen dengan kontrol terbatas' },
  { label: 'Quasi Experiment', fokus: 'Eksperimen tanpa pengacakan penuh' },
  { label: 'True Experiment', fokus: 'Eksperimen dengan kelompok kontrol & randomisasi' },
  { label: 'Factorial Experiment', fokus: 'Menguji dua/lebih perlakuan sekaligus' },
  { label: 'Ex Post Facto', fokus: 'Mengkaji sebab-akibat setelah peristiwa terjadi' },
  { label: 'Penelitian Longitudinal', fokus: 'Mengamati objek dalam beberapa periode' },
  { label: 'Penelitian Cross-Sectional', fokus: 'Mengumpulkan data pada satu waktu' },
  { label: 'Penelitian Panel', fokus: 'Mengamati objek yang sama beberapa periode' },
  { label: 'Penelitian Time Series', fokus: 'Mengamati data berurutan berdasarkan waktu' },
  { label: 'Penelitian Sensus', fokus: 'Menggunakan seluruh anggota populasi' },
  { label: 'Penelitian Evaluatif Kuantitatif', fokus: 'Menilai efektivitas program dari data angka' },
  { label: 'Meta-Analisis', fokus: 'Menggabungkan hasil beberapa penelitian kuantitatif' },
];
const DESAIN_KUALITATIF: OpsiDesain[] = [
  { label: 'Studi Kasus', fokus: 'Mengkaji satu kasus secara mendalam' },
  { label: 'Fenomenologi', fokus: 'Menggali pengalaman hidup partisipan' },
  { label: 'Etnografi', fokus: 'Mengkaji budaya & pola kehidupan suatu kelompok' },
  { label: 'Grounded Theory', fokus: 'Menyusun teori berdasarkan data lapangan' },
  { label: 'Penelitian Naratif', fokus: 'Mengkaji cerita/perjalanan hidup seseorang' },
  { label: 'Biografi', fokus: 'Mengkaji riwayat hidup tokoh' },
  { label: 'Autobiografi', fokus: 'Pengalaman hidup yang ditulis subjek sendiri' },
  { label: 'Sejarah/Historis', fokus: 'Mengkaji peristiwa masa lalu dari sumber sejarah' },
  { label: 'Analisis Isi Kualitatif', fokus: 'Mengkaji makna isi teks, media, atau dokumen' },
  { label: 'Analisis Wacana', fokus: 'Mengkaji bahasa, ideologi, dan kekuasaan' },
  { label: 'Hermeneutika', fokus: 'Menafsirkan makna teks secara mendalam' },
  { label: 'Semiotika', fokus: 'Mengkaji tanda, simbol, dan makna' },
  { label: 'Studi Dokumen', fokus: 'Mengkaji dokumen sebagai sumber data utama' },
  { label: 'Penelitian Tindakan (PTK)', fokus: 'Memecahkan masalah praktis sambil bertindak' },
  { label: 'Penelitian Evaluatif Kualitatif', fokus: 'Menilai pelaksanaan program secara mendalam' },
  { label: 'Studi Kepustakaan Kualitatif', fokus: 'Menganalisis teori & hasil penelitian dari sumber tertulis' },
];
const DESAIN_CAMPURAN: OpsiDesain[] = [
  { label: 'Sequential Explanatory', fokus: 'Kuantitatif dilanjutkan kualitatif' },
  { label: 'Sequential Exploratory', fokus: 'Kualitatif dilanjutkan kuantitatif' },
  { label: 'Sequential Transformative', fokus: 'Data berurutan berdasarkan perspektif tertentu' },
  { label: 'Concurrent Triangulation', fokus: 'Data kuanti & kuali dikumpulkan bersamaan' },
  { label: 'Concurrent Embedded', fokus: 'Satu metode utama, metode lain pendukung' },
  { label: 'Concurrent Transformative', fokus: 'Data bersamaan dengan kerangka teori tertentu' },
  { label: 'Convergent Parallel Design', fokus: 'Data kuanti & kuali dikumpulkan lalu digabung' },
  { label: 'Embedded Design', fokus: 'Satu jenis data dimasukkan ke metode utama' },
  { label: 'Explanatory Sequential Design', fokus: 'Hasil kuantitatif dijelaskan dengan kualitatif' },
  { label: 'Exploratory Sequential Design', fokus: 'Temuan kualitatif diuji dengan kuantitatif' },
  { label: 'Multiphase Design', fokus: 'Penelitian dalam beberapa tahap' },
  { label: 'Intervention Design', fokus: 'Metode campuran untuk menguji intervensi' },
  { label: 'Case Study Mixed Methods', fokus: 'Studi kasus dengan data kuanti & kuali' },
  { label: 'Experimental Mixed Methods', fokus: 'Eksperimen dipadukan dengan data kualitatif' },
  { label: 'Evaluation Mixed Methods', fokus: 'Evaluasi program dengan dua jenis data' },
  { label: 'Participatory Mixed Methods', fokus: 'Melibatkan partisipasi subjek' },
  { label: 'Transformative Mixed Methods', fokus: 'Menggunakan perspektif perubahan sosial' },
  { label: 'Instrument Development Design', fokus: 'Data kualitatif untuk menyusun instrumen kuantitatif' },
];
const DESAIN_PUSTAKA: OpsiDesain[] = [
  { label: 'Studi Kepustakaan Kualitatif', fokus: 'Menganalisis teori & hasil penelitian dari sumber tertulis' },
  { label: 'Analisis Isi Kualitatif', fokus: 'Mengkaji makna isi teks, media, atau dokumen' },
  { label: 'Hermeneutika', fokus: 'Menafsirkan makna teks secara mendalam' },
  { label: 'Analisis Wacana', fokus: 'Mengkaji bahasa, ideologi, dan kekuasaan' },
  { label: 'Semiotika', fokus: 'Mengkaji tanda, simbol, dan makna' },
  { label: 'Sejarah/Historis', fokus: 'Mengkaji peristiwa masa lalu dari sumber sejarah' },
  { label: 'Studi Dokumen', fokus: 'Mengkaji dokumen sebagai sumber data utama' },
];
const DESAIN_RND: OpsiDesain[] = [
  { label: 'Borg and Gall', fokus: 'Pengembangan & pengujian produk pendidikan' },
  { label: 'ADDIE', fokus: 'Analysis, Design, Development, Implementation, Evaluation' },
  { label: '4D (Thiagarajan)', fokus: 'Define, Design, Develop, Disseminate' },
  { label: 'Dick and Carey', fokus: 'Pengembangan sistem pembelajaran' },
  { label: 'ASSURE', fokus: 'Pembelajaran berbasis karakteristik peserta didik' },
  { label: 'Plomp', fokus: 'Pengembangan produk & pemecahan masalah pendidikan' },
  { label: 'Reeves', fokus: 'Pengembangan berbasis penelitian desain' },
  { label: 'Design-Based Research', fokus: 'Pengembangan solusi dalam kondisi nyata' },
];
const DESAIN_HUKUM: OpsiDesain[] = [
  { label: 'Pendekatan Perundang-undangan (Statute Approach)', fokus: 'Menelaah peraturan yang terkait isu hukum' },
  { label: 'Pendekatan Konseptual (Conceptual Approach)', fokus: 'Beranjak dari doktrin & pandangan ahli hukum' },
  { label: 'Pendekatan Kasus (Case Approach)', fokus: 'Menelaah putusan pengadilan yang terkait' },
  { label: 'Pendekatan Historis (Historical Approach)', fokus: 'Menelusuri latar belakang & perkembangan pengaturan' },
  { label: 'Pendekatan Perbandingan (Comparative Approach)', fokus: 'Membandingkan dengan hukum negara/sistem lain' },
];
const ALAT_KUANTITATIF = [
  { value: 'SPSS', label: 'SPSS' },
  { value: 'SmartPLS', label: 'SmartPLS (PLS-SEM)' },
  { value: 'AMOS', label: 'AMOS (CB-SEM)' },
  { value: 'LISREL', label: 'LISREL (CB-SEM)' },
  { value: 'EViews', label: 'EViews' },
  { value: 'Stata', label: 'Stata' },
  { value: 'R', label: 'R / RStudio' },
  { value: 'JASP', label: 'JASP' },
  { value: 'Minitab', label: 'Minitab' },
  { value: 'Lainnya', label: 'Lainnya…' },
];
const ALAT_KUALITATIF = [
  { value: 'Manual', label: 'Manual (koding manual)' },
  { value: 'NVivo', label: 'NVivo' },
  { value: 'ATLAS.ti', label: 'ATLAS.ti' },
  { value: 'MAXQDA', label: 'MAXQDA' },
  { value: 'Lainnya', label: 'Lainnya…' },
];

/* Ikon lucide (inline SVG) — paritas referensi, tanpa dependency tambahan */
const LUCIDE: Record<string, string> = {
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" x2="12" y1="3" y2="15"></line>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" x2="12" y1="15" y2="3"></line>',
  help: '<circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path>',
  clipboard:
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"></rect><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><path d="M12 11h4"></path><path d="M12 16h4"></path><path d="M8 11h.01"></path><path d="M8 16h.01"></path>',
  presentation: '<path d="M2 3h20"></path><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"></path><path d="m7 21 5-5 5 5"></path>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path>',
  book: '<path d="M12 7v14"></path><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"></path>',
  flask:
    '<path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"></path><path d="M6.453 15h11.094"></path><path d="M8.5 2h7"></path>',
  quote:
    '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"></path><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"></path>',
  sparkles:
    '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path><path d="M20 3v4"></path><path d="M22 5h-4"></path><path d="M4 17v2"></path><path d="M5 18H3"></path>',
  plus: '<path d="M5 12h14"></path><path d="M12 5v14"></path>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"></path><circle cx="12" cy="13" r="3"></circle>',
  info: '<circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle>',
};

function Ico({ n, className = 'size-3.5' }: { n: keyof typeof LUCIDE | string; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: LUCIDE[n] || '' }}
    />
  );
}

export default function StudioWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [proyek, setProyek] = useState<any>(null);
  const [active, setActive] = useState('bab1');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [needsTopup, setNeedsTopup] = useState(false);
  const [studi, setStudi] = useState('10');
  const [soal, setSoal] = useState('');
  const [soalLoading, setSoalLoading] = useState(false);
  const [refs, setRefs] = useState<any[]>([]);
  const [abstrakLoading, setAbstrakLoading] = useState(false);
  const [pptLoading, setPptLoading] = useState(false);
  const [nomor, setNomor] = useState('angka');
  const [outline, setOutline] = useState<any>(null);
  // Modal "Bukti Kutipan" saat sitasi diklik — paritas mantrariset
  const [bukti, setBukti] = useState<any>(null);

  // Sesuaikan Skripsi
  const [sesLoading, setSesLoading] = useState(false);
  const [sesHasil, setSesHasil] = useState<any>(null);
  // Tinjau Hasil
  const [tinjauLoading, setTinjauLoading] = useState(false);
  const [tinjau, setTinjau] = useState<any>(null);
  // Aksi sub-bab (Perkaya / Ringkas / Penjelasan) + pesan sukses
  const [subLoading, setSubLoading] = useState<{ bab: string; judul: string; aksi: 'perkaya' | 'ringkas' | 'penjelasan' } | null>(null);
  const [penjelasan, setPenjelasan] = useState<{ bab: string; judul: string; teks: string } | null>(null);
  const [pesan, setPesan] = useState('');
  // Disclaimer mobile: Lihat / Tutup
  const [discOpen, setDiscOpen] = useState(false);
  // Cek Sitasi
  const [sitasiLoading, setSitasiLoading] = useState(false);
  const [sitasi, setSitasi] = useState<any>(null);
  const [sitasiOpen, setSitasiOpen] = useState(false);
  // Unggah Artikel Sendiri
  const [showUpload, setShowUpload] = useState(false);
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upLoading, setUpLoading] = useState(false);
  const [upMsg, setUpMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Tambah Sub-bab (paritas referensi): sisipkan sub-bab baru ke bab terpilih.
  // Isi bisa diketik sendiri (gratis) atau ditulis AI (1 kredit).
  const [showSubBab, setShowSubBab] = useState(false);
  const [sbBab, setSbBab] = useState('bab1');
  const [sbJudul, setSbJudul] = useState('');
  const [sbIsi, setSbIsi] = useState('');
  const [sbTulis, setSbTulis] = useState(false);
  const [sbArahan, setSbArahan] = useState('');
  const [sbLoading, setSbLoading] = useState(false);
  const [sbErr, setSbErr] = useState('');
  // Setelan Naskah — data identitas untuk halaman muka (sampul + lembar front matter)
  const [showSetelan, setShowSetelan] = useState(false);
  const [idForm, setIdForm] = useState({ nama: '', nim: '', jurusan: '', fakultas: '', kampus: '', pembimbing: '', kota: '', tahun: '' });
  const [idLoading, setIdLoading] = useState(false);
  const [idErr, setIdErr] = useState('');
  // Setelan Naskah (paritas referensi): jumlah rumusan masalah & jatah referensi.
  const [showSetelanNaskah, setShowSetelanNaskah] = useState(false);
  const [setRumusan, setSetRumusan] = useState('');
  const [setRefMode, setSetRefMode] = useState('sedang');
  const [setNaskahLoading, setSetNaskahLoading] = useState(false);
  // Foto dokumentasi lampiran (paritas referensi): select jenis + tambah/hapus foto.
  const [fotoJenis, setFotoJenis] = useState('kisi_kisi');
  const [fotoLoading, setFotoLoading] = useState(false);
  const fotoRef = useRef<HTMLInputElement>(null);
  // Data awal per bab ("Saran data / Tambah data awal") — konteks, tidak masuk naskah.
  const [dataAwalDraft, setDataAwalDraft] = useState<Record<string, string>>({});
  const [daBukaBab, setDaBukaBab] = useState('');
  const [daLoading, setDaLoading] = useState(false);
  // Opsi A: unggah tabulasi .xlsx/.csv → angka Bab IV memakai data asli pengguna
  const [tabFile, setTabFile] = useState<File | null>(null);
  const [tabLoading, setTabLoading] = useState(false);
  const [tabMsg, setTabMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Guardrail Bab IV: status kesiapan data + dialog "Masukkan Hasil Olah Data"
  const [kesiapan, setKesiapan] = useState<any>(null);
  const [dlgData, setDlgData] = useState(false);
  // Aksi 1 — Olah Data SPSS otomatis (deterministik, 3 kredit)
  const [olahFile, setOlahFile] = useState<File | null>(null);
  const [olahLoading, setOlahLoading] = useState(false);
  const [olahMsg, setOlahMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Aksi 3 — tempel/unggah hasil olah data
  const [dataTeks, setDataTeks] = useState('');
  const [dataFile, setDataFile] = useState<File | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataMsg, setDataMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Editor inline per paragraf (paritas referensi): klik → textarea, simpan saat blur.
  // `editBab` diperlukan karena dokumen penuh merender semua bab sekaligus.
  const [editBab, setEditBab] = useState<string | null>(null);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editVal, setEditVal] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Alur berantai paritas referensi: dialog Bagan Kerangka Berpikir (Bab II),
  // dialog metodologi (Bab III), lalu Lampiran gratis setelah Bab III
  const chainRef = useRef(false);
  const [dlgBagan, setDlgBagan] = useState(false);
  const [baganPilihan, setBaganPilihan] = useState<'ai' | 'kirim' | null>(null);
  const [baganTeks, setBaganTeks] = useState('');
  const [dlgMetode, setDlgMetode] = useState(false);
  const [mPop, setMPop] = useState('');
  const [mTak, setMTak] = useState(false);
  const [mKepercayaan, setMKepercayaan] = useState('95');
  const [mMargin, setMMargin] = useState('0.05');
  const [mProporsi, setMProporsi] = useState('0.5');
  const [mDesain, setMDesain] = useState('');
  const [mAlat, setMAlat] = useState('SPSS');
  const [mAlatLain, setMAlatLain] = useState('');
  const mulaiRef = useRef(false);
  const bab4AutoRef = useRef(false);

  // Antrean tugas (job queue): generate berjalan di latar belakang, UI mem-poll
  // status {status, progress, label}. Resilien — bila tab ditutup, tugas tetap
  // jalan dan bisa di-re-attach saat Studio dibuka kembali.
  const [job, setJob] = useState<any>(null);
  const [modeAntrean, setModeAntrean] = useState(false);
  // Studio "ikut Word" (pendekatan A): tab Draf (render lama) vs Hasil Word
  // (HTML hasil konversi DOCX unduhan yang sama via mammoth di server).
  const [tampilWord, setTampilWord] = useState(false);
  const [wordHtml, setWordHtml] = useState('');
  const [wordLoading, setWordLoading] = useState(false);
  const [wordErr, setWordErr] = useState('');
  const pollRef = useRef<number | null>(null);
  // Salinan id tugas terbaru untuk dipakai di dalam listener lintas-tab.
  const jobRef = useRef<any>(null);
  useEffect(() => { jobRef.current = job; }, [job]);

  const ROMAWI_HURUF = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const hurufBesar = (n: number) => ROMAWI_HURUF[(n - 1 + 26) % 26] || String(n);
  const hurufKecil = (n: number) => String.fromCharCode(97 + ((n - 1 + 26) % 26));

  // Format penomoran TAMPILAN sub-bab (paritas referensi, 4 mode). Naskah tetap
  // menyimpan pola hierarkis "N.M", "N.M.K", "N.M.K.L" — mode hanya mengubah
  // tampilannya:
  //   angka       : 1.1 / 1.1.1  (biarkan apa adanya)
  //   huruf       : A. / 1. / a.
  //   angka_huruf : 1.1 / 1.1.1 / a.
  //   tanpa       : Tanpa nomor
  function fmtHeading(line: string): string {
    const m = line.match(/^(\d+(?:\.\d+){1,3})\.?\s+(.*)$/);
    if (!m) return line;
    const grp = m[1].split('.').map((x) => parseInt(x, 10));
    const judul = m[2];
    const tingkat = grp.length - 1; // 1 = sub-bab, 2 = anak, 3 = cucu
    if (nomor === 'tanpa') return judul;
    if (nomor === 'huruf') {
      if (tingkat <= 1) return `${hurufBesar(grp[1])}. ${judul}`;
      if (tingkat === 2) return `${grp[2]}. ${judul}`;
      return `${hurufKecil(grp[3])}. ${judul}`;
    }
    if (nomor === 'angka_huruf' && tingkat >= 3) return `${hurufKecil(grp[3])}. ${judul}`;
    return line; // 'angka' (bawaan) — biarkan penomoran aslinya
  }

  function cleanMd(s: string): string {
    return s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2').trim();
  }

  /* ---------------- Editor inline per paragraf (paritas referensi) ---------------- */
  function mulaiEdit(idx: number, nilai: string, bab = active) {
    setErr('');
    setEditBab(bab);
    setEditIdx(idx);
    setEditVal(nilai);
  }

  async function simpanEdit(idx: number, nilai: string, bab = editBab || active) {
    const lama = String(proyek?.content?.[bab] ?? '');
    const baris = lama.split('\n');
    if ((baris[idx] ?? '') === nilai) return; // tak ada perubahan → tak usah kirim
    const sebelum = baris[idx] ?? '';
    baris[idx] = nilai;
    const baru = baris.join('\n');
    setEditSaving(true);
    try {
      await apiPatch(`/api/projects/${id}/content`, { key: bab, text: baru });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), [bab]: baru } }));
    } catch (e: any) {
      setErr(`Gagal menyimpan perubahan: ${e.message}`);
      // kembalikan teks editor agar pengguna tak kehilangan ketikan
      setEditBab(bab);
      setEditIdx(idx);
      setEditVal(sebelum);
    } finally {
      setEditSaving(false);
    }
  }

  function renderDoc(body: string, babKey: string) {
    const lines = body.split('\n');
    const awal: any[] = [];
    const bagian: { raw: string; anak: any[] }[] = [];
    let target: any[] = awal;
    let i = 0;
    // Baris "BAB …" baru tampil → baris HURUF BESAR berikutnya ("PENDAHULUAN")
    // adalah NAMA BAB — ikut judul (tebal rata tengah), persis ekspor DOCX.
    let baruBab = false;
    // Status caption (paritas ekspor DOCX Opsi A): nomor bab dari kunci konten,
    // penghitung tabel, judul sub-bab aktif (fallback judul caption), dan judul
    // objek tertunda dari baris "Judul Tabel:/Gambar:".
    const NO_BAB: Record<string, number> = { bab1: 1, bab2: 2, bab3: 3, bab4: 4, bab5: 5 };
    const lampiranAktif = babKey === 'lampiran';
    const noBab = NO_BAB[babKey] || 0; // konstan per bab (satu renderDoc = satu bab)
    let nTabel = 0, judulAktif = '', judulObjek = '';
    // Label tebal tanpa nomor (paritas template; regex disalin dari ekspor DOCX) —
    // "Definisi Konseptual", "Kuesioner Variabel X", "Petunjuk Pengisian", dst.
    const LABEL_TEBAL = /^(?:Definisi Konseptual|Definisi Operasional|Kisi-?Kisi Instrumen|Kisi-?Kisi Penelitian|Variabel [A-Z]\w*(?: dan [A-Z]\w*)?|Kuesioner (?:Variabel )?[A-Z][A-Za-z ]{0,40}(?: \([A-Z0-9]{1,4}\))?|Pertanyaan Penyaring \(Screening Questions\)|Pertanyaan Penyaring|Identitas Responden(?:\s+\d+(?:-\d+)?)?|Kuesioner Utama|Deskriptif Data Demografis Responden|Analisis Statistik Deskriptif|Analisis Statistik Inferensial|Analisa Outer Model|Analisa Inner Model|Convergent Validity|Discriminant Validity|Cross Loading|Pengujian Hipotesis|Analisis Regresi Linear Berganda|Uji Reliabilitas|Uji Validitas|Uji Asumsi Klasik|Uji Hipotesis|Analisis? (?:Outer|Inner) Model|Outer Loading|Average Variance Extracted|Akar Kuadrat AVE|Validitas Diskriminan|R-?Square|F-?Square|Pengaruh Langsung|Pengaruh Tidak Langsung|Persamaan Struktural|Pengertian [A-Z]\w*(?: dan [A-Z]\w*)?|Dimensi dan Indikator [A-Z]\w*|Analisis Deskriptif|Tabulasi Data|Hasil Uji Asumsi Klasik|Uji Normalitas|Uji Multikolinearitas|Uji Heteroskedastisitas|KUESIONER UTAMA|Petunjuk Pengisian|Pilihan Jawaban|Variabel [A-Z][^.?!]{0,60}\))\s*:?\s*$/i;
    // Label yang dipakai tebal + DIGARIS BAWAHI (paritas contoh format kuesioner #20)
    const LABEL_GARIS = /^(?:Identitas Responden(?:\s+\d+(?:-\d+)?)?|Petunjuk Pengisian)\s*:?\s*$/i;
    // Caption "Tabel 2.1 <judul>" — tebal rata tengah di ATAS objek (paritas DOCX);
    // lampiran memakai nomor "Tabel L<n>". Tanpa nomor bab (pustaka/abstrak) → tanpa caption.
    const caption = (label: 'Tabel' | 'Gambar', n: number, judul?: string) => {
      if (!noBab && !lampiranAktif) return;
      const nomor = lampiranAktif ? `${label} L${n}` : `${label} ${noBab}.${n}`;
      target.push(
        <p key={`cap-${label}-${n}`} className="mt-3 mb-1 text-center text-xs font-bold text-text-primary">
          {nomor}{judul ? ` ${judul}` : ''}
        </p>
      );
    };
    // Penomoran daftar (paritas ekspor DOCX #3/#5/#6): hierarki 1. → a. → 1). → a).
    // Marker "nol bullet" — baris "-", "*", "•" ikut dihitung jadi angka. Setiap tingkat
    // tampil dihitung sendiri dan di-reset tiap kali tingkat di atasnya maju (persis
    // numbering multilevel Word), plus keputusan "lanjut/blok baru" meniru pushNum backend.
    let blokList = 0; // blok daftar aktif (0 = belum ada / tertutup)
    let prevListW = false; // baris sebelumnya masih butir daftar (pemutus blok tingkat-0)
    const hitungW: Record<number, number> = {};
    let mdList: RegExpMatchArray | null = null; // hasil regex daftar per baris (dipakai cabang daftar)
    const resetDaftar = () => {
      blokList = 0; prevListW = false;
      for (const k of Object.keys(hitungW)) delete hitungW[+k];
    };
    const tingkatDari = (tanda: string, ind: number): number => {
      if (tanda === '-' || tanda === '*' || tanda === '•') return ind >= 12 ? 3 : ind >= 8 ? 2 : ind >= 4 ? 1 : 0;
      if (/^\d/.test(tanda)) return tanda.endsWith(')') ? 2 : 0;
      return tanda.endsWith(')') ? 3 : 1; // [a-z]
    };
    const tandaList = (lvl: number, n: number): string => {
      const huruf = String.fromCharCode(96 + ((n - 1) % 26) + 1); // 1→a, 2→b, …
      if (lvl === 0) return `${n}.`;
      if (lvl === 1) return `${huruf}.`;
      if (lvl === 2) return `${n})`;
      return `${huruf})`;
    };
    // Tabel markdown: pipe eksternal opsional + sel kosong dipertahankan —
    // parser identik dengan ekspor DOCX (proyek "No | Nama (Tahun) | …" tampil sebagai tabel juga)
    const sel = (s: string) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const pemisah = (s: string) => {
      const p = sel(s);
      return p.length >= 2 && p.every((c) => /^:?-+:?$/.test(c));
    };
    // "<br>" dalam sel tabel → baris baru (paritas DOCX: ekspor mengubahnya jadi
    // line break, jadi penanda "<br>" tidak pernah tampil sebagai teks literal)
    const teksBr = (s: string) => (
      <>{String(s).split(/<br\s*\/?>/gi).map((seg, n) => (
        <span key={`brseg-${n}`}>{n > 0 ? <br /> : null}{seg}</span>
      ))}</>
    );
    while (i < lines.length) {
      const raw = lines[i];
      const t = raw.trim();
      if (!t || /^---+$/.test(t)) { i++; continue; }
      // Status baris sebelumnya (untuk logika lanjut-blok daftar) — baris kosong/---
      // tidak memutus rentetan daftar (paritas backend), jadi reset di bawah skip keduanya.
      const prevSebelum = prevListW;
      prevListW = false; // default: baris ini bukan daftar; cabang daftar akan set true
      // Judul tabel/gambar ("Judul Tabel: …") — OPSI B (diputuskan owner): paragraf
      // TIDAK dicetak; teksnya hanya dipakai jadi caption "Tabel 2.1 …" di atas objek
      if (/^Judul\s+(Tabel|Gambar)\s*:/i.test(t)) {
        baruBab = false;
        const mJo = t.match(/^Judul\s+(Tabel|Gambar)\s*:\s*(.{2,400})$/i);
        if (mJo) judulObjek = mJo[2].replace(/\*\*/g, '').trim();
        i++; continue;
      }
      // Judul tertunda tapi objek berikutnya bukan tabel → buang (tak ada paragraf yang dicetak)
      if (judulObjek && !(t.includes('|') && i + 1 < lines.length && pemisah(lines[i + 1].trim()))) judulObjek = '';
      if (t.includes('|') && i + 1 < lines.length && pemisah(lines[i + 1].trim())) {
        baruBab = false;
        const head = sel(t).map(cleanMd);
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')
          && !/^(#{1,6}\s|BAB\s+[IVX]|DAFTAR |LAMPIRAN\b)/i.test(lines[i].trim())) {
          rows.push(sel(lines[i]).map(cleanMd));
          i++;
        }
        // Caption "Tabel 2.1 <judul>" di atas tabel (paritas DOCX Opsi A)
        nTabel++;
        caption('Tabel', nTabel, judulObjek || judulAktif);
        judulObjek = '';
        target.push(
          <table key={`tbl-${i}`} className="w-full text-xs border-collapse my-4">
            <thead><tr>{head.map((h, k) => <th key={k} className="border border-border-strong px-2 py-1 text-left font-semibold">{teksBr(h)}</th>)}</tr></thead>
            <tbody>{rows.map((r, k) => <tr key={k}>{head.map((_, j) => <td key={j} className="border border-border-strong px-2 py-1 align-top">{teksBr(r[j] || '')}</td>)}</tr>)}</tbody>
          </table>
        );
        // Item 12: baris "Sumber:" menempel mepet di bawah tabel (paritas DOCX)
        let js = i;
        while (js < lines.length && !lines[js].trim()) js++;
        const barisSumber = (lines[js] || '').replace(/\*\*/g, '').trim();
        if (/^Sumber\s*:/i.test(barisSumber)) {
          target.push(
            <p key={`sumber-${js}`} className="mt-0 mb-3 text-left text-xs leading-snug text-text-secondary">
              {barisSumber}
            </p>
          );
          i = js + 1;
        }
        continue;
      }
      const dt = cleanMd(t);
      if (dt.length < 160 && /^(BAB\s+[IVX0-9]+(\s+.*)?|DAFTAR PUSTAKA|ABSTRAK|ABSTRACT|KATA PENGANTAR|DAFTAR ISI|DAFTAR TABEL|LEMBAR .*)$/i.test(dt)) {
        // Judul bab: "BAB I" ATAU "BAB II TINJAUAN PUSTAKA" → tebal rata tengah
        // (sebelumnya hanya "BAB X" murni yang match — judul satubar dianggap paragraf)
        target.push(<h2 key={i} className="text-center font-bold text-lg mt-6 mb-3 scroll-mt-24">{dt}</h2>);
        baruBab = /^BAB\s+[IVX0-9]+/i.test(dt);
        resetDaftar(); // judul bab memutus rentetan daftar → penomoran mulai blok baru
      } else if (baruBab && !/^\d/.test(dt) && dt.length < 80 && dt === dt.toUpperCase() && /[A-Z]{3,}/.test(dt)) {
        // Nama bab dua baris ("BAB I" ⏎ "PENDAHULUAN") → judul kedua, tebal rata tengah
        target.push(<h2 key={`bab-nama-${i}`} className="text-center font-bold text-lg mt-0 mb-3">{dt}</h2>);
        baruBab = false;
      } else if (/^\d+\.\d+\.?\s+\S/.test(dt)) {
        // Sub-bab baru (boleh "1.1 Judul" atau "1.1. Judul") → kelompok sendiri untuk kontrol Perkaya / Hapus
        baruBab = false;
        judulAktif = dt.replace(/^\d+\.\d+\.?\s+/, ''); // fallback judul caption (paritas DOCX)
        bagian.push({ raw: dt, anak: [] });
        target = bagian[bagian.length - 1].anak;
        resetDaftar(); // sub-bab baru memutus rentetan daftar → penomoran mulai blok baru
      } else if (editIdx === i && editBab === babKey) {
        // Editor inline (paritas referensi): textarea + petunjuk Markdown, simpan saat blur
        baruBab = false;
        target.push(
          <div key={`edit-${i}`} className="mb-3">
            <textarea
              value={editVal}
              autoFocus
              onChange={(e) => setEditVal(e.target.value)}
              onBlur={() => { const idx = editIdx; const nilai = editVal; setEditIdx(null); setEditBab(null); simpanEdit(idx, nilai, babKey); }}
              ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
              className="w-full resize-none overflow-hidden rounded-md border border-brand-primary/40 bg-brand-primary/5 p-3 font-sans text-sm leading-relaxed text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
              style={{ minHeight: '6rem' }}
            />
            <p className="mt-1 font-sans text-[11px] text-text-muted">
              Ketik langsung seperti di Word. Klik di luar kotak untuk menyimpan. (Markdown: **tebal**, tabel |…|, poin, ### sub-sub-bab.)
            </p>
          </div>
        );
      } else if ((mdList = t.match(/^(\d{1,2}\.|\d{1,2}\)|[a-z]\.|[a-z]\)|[-*•])\s+(.*)$/i))) {
        // Butir daftar → hierarki 1. → a. → 1). → a). (paritas DOCX #3/#5/#6). Marker
        // "nol bullet" — "-", "*", "•" dihitung jadi angka. Nomor tampil dihitung sendiri
        // (tiap tingkat reset saat tingkat di atasnya maju, persis numbering multilevel
        // Word) + keputusan blok-baru meniru pushNum backend (nomor sumber / baris sebelumnya).
        baruBab = false;
        const tanda = mdList[1];
        const isi = mdList[2];
        const ind = (raw.match(/^[ \t]*/) || [''])[0].length;
        const lvl = tingkatDari(tanda, ind);
        const nomor = /^\d/.test(tanda) ? +tanda.replace(/[.)]$/, '') : undefined;
        // Tingkat >0 selalu menyambung blok aktif; tingkat 0 hanya bila nomor sumber
        // lanjutan ATAU baris sebelumnya masih butir daftar (paritas pushNum).
        const lanjut = blokList > 0 && (lvl > 0
          ? true
          : nomor != null ? nomor >= (hitungW[0] || 0) + 1 : prevSebelum);
        if (!lanjut) { blokList = 1; for (const k of Object.keys(hitungW)) delete hitungW[+k]; }
        hitungW[lvl] = (hitungW[lvl] || 0) + 1;
        for (let d = lvl + 1; d <= 3; d++) delete hitungW[d]; // tingkat dalam reset saat maju
        prevListW = true;
        const tampil = tandaList(lvl, hitungW[lvl]);
        const tebalItem = LABEL_TEBAL.test(cleanMd(isi));
        const idxL = i;
        target.push(
          <p
            key={`list-${idxL}`}
            onClick={(e) => { if ((e.target as HTMLElement).closest('a')) return; mulaiEdit(idxL, lines[idxL], babKey); }}
            style={{ paddingLeft: `${1 + lvl * 1.5}rem` }}
            className={`cursor-text -mx-1 mb-1 rounded-md px-1 text-justify leading-relaxed transition-colors hover:bg-brand-primary/5${tebalItem ? ' font-semibold' : ''}`}
          >
            <span className="mr-1 select-none text-text-secondary">{tampil}</span>
            {renderSitasi(cleanMd(isi), `l${idxL}-`)}
          </p>
        );
        i++; continue;
      } else {
        // `idx` ditangkap per-iterasi: `i` adalah variabel loop yang nilainya berubah
        // setelah renderDoc selesai, sehingga penutup (closure) tak boleh memakai `i` langsung.
        baruBab = false;
        const idx = i;
        const teks = cleanMd(t);
        // Paritas DOCX: label tebal tanpa nomor (LABEL_GARIS ikut digarisbawahi),
        // baris "Sumber:" rata kiri tanpa indeks — paragraf biasa tetap justify + indent-8.
        const garis = LABEL_GARIS.test(teks);
        // Sub-sub-bab (3+ tingkat, mis. "4.1.1 Profil") → tebal + ikut mode penomoran.
        const deepHead = /^\d+(?:\.\d+){2,}\.?\s+\S/.test(teks) && teks.length < 140;
        const tebal = garis || LABEL_TEBAL.test(teks) || deepHead;
        const sumber = /^Sumber\s*:/i.test(teks);
        const kelas = tebal
          ? `cursor-text -mx-1 mb-2 rounded-md px-1 text-left font-semibold leading-snug transition-colors hover:bg-brand-primary/5${garis ? ' underline underline-offset-2' : ''}`
          : sumber
            ? 'cursor-text -mx-1 mb-2 rounded-md px-1 text-left text-xs leading-snug text-text-secondary transition-colors hover:bg-brand-primary/5'
            : 'cursor-text -mx-1 mb-3 rounded-md px-1 text-justify indent-8 leading-relaxed transition-colors hover:bg-brand-primary/5';
        target.push(
          <p
            key={idx}
            onClick={(e) => { if ((e.target as HTMLElement).closest('a')) return; mulaiEdit(idx, lines[idx], babKey); }}
            className={kelas}
          >
            {renderSitasi(deepHead ? fmtHeading(teks) : teks, `l${idx}-`)}
          </p>
        );
      }
      i++;
    }
    return (
      <>
        {awal}
        {bagian.map((b, bi) => (
          <section key={`sec-${bi}`} className="group/sec">
            <div className="mt-5 mb-2 flex items-start gap-2">
              <h3 className="flex-1 text-sm font-semibold leading-snug text-text-primary">{fmtHeading(b.raw)}</h3>
              <button
                type="button"
                onClick={() => perkayaSub(b.raw, babKey)}
                disabled={!!subLoading || loading}
                title="Perdalam sub-bab ini — gratis sekali per bab, berikutnya 1 kredit. Isi yang sudah ada tidak diubah, hanya ditambah"
                className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-sans text-xs font-semibold text-brand-primary transition-opacity hover:bg-brand-primary/10 focus-visible:opacity-100 group-hover/sec:opacity-100 [@media(hover:hover)]:opacity-0 disabled:opacity-50"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" /></svg>
                {subLoading?.bab === babKey && subLoading?.judul === b.raw && subLoading.aksi === 'perkaya' ? 'Memerdalam…' : 'Perkaya'}
              </button>
              <button
                type="button"
                onClick={() => ringkasSub(b.raw, babKey)}
                disabled={!!subLoading || loading}
                title="Ringkas sub-bab ini — isi diganti versi lebih padat, sitasi & angka penting dipertahankan (1 kredit; admin gratis)"
                className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-sans text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-primary/10 disabled:opacity-50"
              >
                {subLoading?.bab === babKey && subLoading?.judul === b.raw && subLoading.aksi === 'ringkas' ? 'Meringkas…' : 'Ringkas'}
              </button>
              <button
                type="button"
                onClick={() => penjelasanSub(b.raw, babKey)}
                disabled={!!subLoading || loading}
                title="Jelaskan isi sub-bab ini, kaitannya dengan alur skripsi, istilah kunci, dan kemungkinan pertanyaan penguji (gratis, naskah tidak diubah)"
                className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-sans text-xs font-semibold text-brand-primary transition-colors hover:bg-brand-primary/10 disabled:opacity-50"
              >
                {subLoading?.bab === babKey && subLoading?.judul === b.raw && subLoading.aksi === 'penjelasan' ? 'Menjelaskan…' : 'Penjelasan'}
              </button>
              <button
                type="button"
                onClick={() => hapusSub(b.raw, babKey)}
                disabled={!!subLoading}
                title="Hapus sub-bab"
                className="mt-0.5 shrink-0 rounded p-1 text-text-muted transition-opacity hover:text-accent-red focus-visible:opacity-100 group-hover/sec:opacity-100 [@media(hover:hover)]:opacity-0"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /></svg>
              </button>
            </div>
            {b.anak}
            {penjelasan && penjelasan.bab === babKey && penjelasan.judul === b.raw && (
              <div className="mb-4 rounded-md border border-brand-primary/30 bg-brand-primary/5 p-3 font-sans text-xs leading-relaxed text-text-secondary">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-bold text-brand-primary">Penjelasan sub-bab</span>
                  <button type="button" onClick={() => setPenjelasan(null)} className="rounded px-1.5 py-0.5 font-semibold text-text-muted hover:bg-bg-surface-hover">Tutup</button>
                </div>
                <p className="whitespace-pre-wrap">{penjelasan.teks}</p>
              </div>
            )}
          </section>
        ))}
      </>
    );
  }
  const [showDisc, setShowDisc] = useState(false);

  // Tutup editor inline saat pindah tab/bab — indeks baris lama tak berlaku
  useEffect(() => {
    setEditBab(null);
    setEditIdx(null);
    setEditVal('');
  }, [active]);

  useEffect(() => {
    try {
      if (!localStorage.getItem(`sp-disc-${id}`)) setShowDisc(true);
    } catch { /* abaikan */ }
  }, [id]);

  function closeDisc() {
    setShowDisc(false);
    try { localStorage.setItem(`sp-disc-${id}`, '1'); } catch { /* abaikan */ }
  }

  async function generateAbstrak() {
    setAbstrakLoading(true); setErr('');
    try {
      const r = await apiPost(`/api/projects/${id}/generate-abstrak`, {});
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), abstrak: r.abstrak ?? r.text ?? '', abstract: r.abstract ?? '' } }));
      setPesan('Abstrak Indonesia & ABSTRACT tersimpan.');
    } catch (e: any) {
      setErr(e.message);
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setAbstrakLoading(false);
  }

  /* ---------------- Setelan Naskah (jumlah rumusan masalah & jatah referensi) ---------------- */
  function bukaSetelanNaskah() {
    const it = proyek?.identitas || {};
    setSetRumusan(String(it.rumusan || ''));
    setSetRefMode(String(it.refMode || 'sedang'));
    setShowSetelanNaskah((v) => !v);
  }

  async function simpanSetelanNaskah() {
    if (setNaskahLoading) return;
    setSetNaskahLoading(true); setErr('');
    try {
      const r = await apiPatch(`/api/projects/${id}/setelan-naskah`, { rumusan: setRumusan, refMode: setRefMode });
      setProyek((p: any) => ({ ...p, identitas: { ...(p?.identitas || {}), rumusan: r.setelan.rumusan, refMode: r.setelan.refMode } }));
      setPesan('Setelan naskah tersimpan — berlaku untuk bab yang ditulis atau ditulis ulang berikutnya.');
    } catch (e: any) { setErr(e.message); }
    setSetNaskahLoading(false);
  }

  /* ---------------- Data awal per bab ("Saran data" / "Tambah data awal") ---------------- */
  function bukaDataAwal(bid: string) {
    setDataAwalDraft((d) => ({ ...d, [bid]: String(proyek?.content?.dataAwal?.[bid] || '') }));
    setDaBukaBab((cur) => (cur === bid ? '' : bid));
  }

  async function simpanDataAwal(bid: string) {
    if (daLoading) return;
    setDaLoading(true); setErr('');
    try {
      const r = await apiPatch(`/api/projects/${id}/data-awal`, { bab: bid, teks: dataAwalDraft[bid] || '' });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), dataAwal: r.dataAwal } }));
      setPesan('Data awal tersimpan — dipakai sebagai konteks saat bab ini ditulis/ditulis ulang.');
      setDaBukaBab('');
    } catch (e: any) { setErr(e.message); }
    setDaLoading(false);
  }

  /* ---------------- Foto dokumentasi lampiran ---------------- */
  // Perkecil foto di browser (via canvas) → EXIF/GPS ikut terbuang, tanpa dependency server.
  function kompresFoto(file: File): Promise<{ nama: string; dataUrl: string; w: number; h: number }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          try {
            const maxW = 1100;
            const skala = Math.min(1, maxW / Math.max(1, img.width));
            const w = Math.max(1, Math.round(img.width * skala));
            const h = Math.max(1, Math.round(img.height * skala));
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) { reject(new Error('Canvas tidak tersedia')); return; }
            ctx.drawImage(img, 0, 0, w, h);
            resolve({ nama: file.name.replace(/\.[^.]+$/, ''), dataUrl: canvas.toDataURL('image/jpeg', 0.72), w, h });
          } catch (e) { reject(e as Error); }
        };
        img.onerror = () => reject(new Error('Gagal membaca gambar'));
        img.src = String(reader.result || '');
      };
      reader.onerror = () => reject(new Error('Gagal membaca berkas'));
      reader.readAsDataURL(file);
    });
  }

  async function pilihFoto(e: any) {
    const files = Array.from(e.target.files || []) as File[];
    e.target.value = '';
    const img = files.filter((f) => /^image\//.test(f.type) && /(jpe?g|png|webp)/i.test(f.type));
    if (!img.length) { setErr('Pilih foto JPG, PNG, atau WebP.'); return; }
    setFotoLoading(true); setErr('');
    try {
      const hasil: { nama: string; dataUrl: string; w: number; h: number }[] = [];
      for (const f of img.slice(0, 10)) { try { hasil.push(await kompresFoto(f)); } catch { /* lewati yang rusak */ } }
      if (!hasil.length) throw new Error('Tidak ada foto valid (JPG/PNG/WebP).');
      const r = await apiPost(`/api/projects/${id}/lampiran/foto`, { jenis: fotoJenis, foto: hasil });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), lampiranFoto: r.semua } }));
      setPesan(`${r.foto.length} foto ditambahkan.`);
    } catch (ex: any) { setErr(ex.message); }
    setFotoLoading(false);
  }

  async function hapusFoto(fotoId: string) {
    setErr('');
    try {
      const r = await apiDelete(`/api/projects/${id}/lampiran/foto/${fotoId}`);
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), lampiranFoto: r.semua } }));
    } catch (ex: any) { setErr(ex.message); }
  }

  async function tambahSitasi() {
    if (!active || active === 'pustaka') return;
    setLoading(true); setErr('');
    try {
      await apiPost(`/api/projects/${id}/tambah-sitasi`, { bab: active });
      await load();
      setErr('');
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }

  function refId(r: any, i: number) {
    return `ref-${i}`;
  }

  // Label judul bab dari varian outline (paritas mantrariset) — fallback ke BABS
  function labelBab(bid: string): string {
    return outline?.[bid]?.bab || BABS.find((b) => b.id === bid)?.label || 'Bab';
  }

  // Lompat ke bagian dokumen (rail/chip) — semua bab kini dirender dalam satu kertas.
  function gotoBab(bid: string) {
    setActive(bid);
    const el = typeof document !== 'undefined' ? document.getElementById(bid) : null;
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function findRef(cite: string): number {
    const m = cite.match(/([A-Za-zÀ-Ž\-']+)[^,]*,\s?(\d{4})/);
    if (!m) return -1;
    const surname = m[1].toLowerCase();
    const year = m[2];
    return refs.findIndex((r: any) =>
      String(r.authors || '').toLowerCase().includes(surname) && String(r.year || '') === year
    );
  }

  function renderSitasi(body: string, prefix = '') {
    const parts = body.split(/(\([A-ZÀ-Ž][^()]{1,80}?,\s?\d{4}[a-z]?\))/g);
    return parts.map((seg, i) => {
      if (i % 2 === 1) {
        const ri = findRef(seg);
        // Klik sitasi → modal "Bukti Kutipan" (paritas mantrariset); belum ketemu → tab Pustaka
        return (
          <button
            key={`${prefix}${i}`}
            type="button"
            title={ri >= 0 ? 'Lihat bukti kutipan' : 'Verifikasi di Daftar Pustaka'}
            onClick={() => { if (ri >= 0) setBukti(refs[ri]); else gotoBab('pustaka'); }}
            className="text-brand-primary underline decoration-dotted font-semibold hover:underline"
          >
            {seg}
          </button>
        );
      }
      return <span key={`${prefix}${i}`}>{seg}</span>;
    });
  }

  async function prediksiSoal() {
    if (soalLoading) return;
    setSoalLoading(true);
    try {
      const { aiGenerate } = await import('@/lib/api');
      const data = await aiGenerate(
        `Sebagai dosen penguji sidang skripsi. Judul: ${proyek?.judul}. Metode: ${proyek?.metode}. Materi: ${(text || '').slice(0, 3000)}. Buatkan 7 prediksi pertanyaan sidang paling mungkin + kata kunci jawabannya. Markdown bernomor.`,
        'chat'
      );
      setSoal(data.result);
    } catch (e: any) { setErr(e.message); }
    setSoalLoading(false);
  }

  async function load() {
    let pr: any = null;
    try {
      const r = await apiGet(`/api/projects/${id}`);
      pr = r.item;
      setProyek(pr);
    } catch (e: any) { setErr(e.message); }
    try {
      const r = await apiGet(`/api/projects/${id}/references`);
      setRefs(r.items || []);
    } catch { /* abaikan */ }
    try {
      // Struktur baku per metode+jenis (paritas mantrariset — kualitatif ≠ kuantitatif)
      const q = pr
        ? `?metode=${encodeURIComponent(pr.metode || '')}&jenis=${encodeURIComponent(pr.jenis || '')}`
        : '';
      const r = await apiGet(`/api/projects/meta/outline${q}`);
      setOutline(r.outline || null);
    } catch { /* abaikan */ }
    try {
      // Guardrail Bab IV: apakah data olah data sudah siap
      const r = await apiGet(`/api/projects/${id}/bab4/kesiapan`);
      setKesiapan(r);
    } catch { /* abaikan */ }
  }
  useEffect(() => { load(); }, [id]);

  // Paritas referensi: proyek baru dengan ?mulai=1 → Bab I langsung digenerate,
  // lalu rantai berhenti menunggu konfirmasi dialog Bagan (Bab II).
  useEffect(() => {
    if (!proyek || mulaiRef.current) return;
    mulaiRef.current = true;
    let mulai = false;
    try { mulai = new URLSearchParams(window.location.search).get('mulai') === '1'; } catch { /* abaikan */ }
    if (!mulai) return;
    if (proyek.content?.bab1 || loading) return;
    chainRef.current = true;
    jalankanGenerate(false, undefined, undefined, 'bab1');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyek]);

  // Auto-trigger: balik dari Olah Data "Jadikan Data Bab IV" (?bab4auto=1) →
  // pindah ke Bab IV lalu langsung generate begitu data terpasang.
  useEffect(() => {
    if (!proyek || bab4AutoRef.current) return;
    let auto = false;
    try { auto = new URLSearchParams(window.location.search).get('bab4auto') === '1'; } catch { /* abaikan */ }
    if (!auto) return;
    if (!kesiapan?.siap || loading) return; // tunggu status kesiapan termuat (load() mengisinya)
    bab4AutoRef.current = true;
    try { window.history.replaceState({}, '', window.location.pathname); } catch { /* abaikan */ }
    setActive('bab4');
    jalankanGenerate(false, undefined, undefined, 'bab4');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyek, kesiapan]);

  // Re-attach antrean: saat Studio dibuka/di-reload, bila masih ada tugas aktif
  // untuk proyek ini → tampilkan lagi progres + lanjut polling (resilien).
  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const r = await apiGet(`/api/projects/${id}/jobs?aktif=1`);
        const j = (r.items || [])[0];
        if (batal || !j) return;
        setJob(j);
        setModeAntrean(true);
        const b = String(j.tipe || '');
        if (b.startsWith('bab:')) {
          const bid = b.slice(4);
          if (BABS.some((x) => x.id === bid)) setActive(bid);
        }
        startPolling(j.id);
      } catch { /* abaikan */ }
    })();
    return () => { batal = true; stopPoll(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Notifikasi lintas-tab: bila tugas untuk proyek ini berakhir di tab lain,
  // segarkan naskah + hentikan polling lokal bila menunjuk tugas yang sama.
  useEffect(() => {
    const lepas = langgananJob((p) => {
      if (p.proyekId && p.proyekId !== id) return;
      if (jobRef.current?.id === p.id) stopPoll();
      void load();
      if (p.status === 'selesai') setPesan('Tugas di tab lain selesai — naskah diperbarui.');
      else if (p.status === 'gagal') setErr('Tugas di tab lain gagal diproses.');
      else setPesan('Tugas di tab lain dibatalkan.');
    });
    return lepas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function generate(force = false, instruksi?: string, ekstra?: Record<string, unknown>, babAwal?: string) {
    const bab = babAwal || active;
    if (bab === 'pustaka') return;
    // GUARDRAIL Bab IV: butuh data dulu — "no data → no Bab IV".
    if (bab === 'bab4' && kesiapan?.butuhData && !kesiapan?.siap) {
      setDlgData(true);
      return;
    }
    // Jeda interaktif paritas referensi: dialog Bagan (Bab II) & metodologi (Bab III)
    if (!force && !ekstra && !proyek?.content?.[bab]) {
      if (bab === 'bab2') { setActive('bab2'); setDlgBagan(true); return; }
      if (bab === 'bab3') { setActive('bab3'); setDlgMetode(true); return; }
    }
    setLoading(true); setErr(''); setNeedsTopup(false); setPesan('');
    if (!force && (bab === 'bab1' || bab === 'bab2' || bab === 'bab3') && !proyek?.content?.[bab]) chainRef.current = true;
    try {
      const r = await apiPostStream(`/api/projects/${id}/generate-bab-stream${force ? '?ulang=1' : ''}`, { bab, studi: bab === 'bab2' ? studi : undefined, force, instruksi: instruksi || undefined, ...ekstra }, (t) => {
        setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), [bab]: t } }));
      });
      if (r.cached) setErr('');
      if (force && !r.cached) setPesan(`${labelBab(active)} selesai ditulis ulang.`);
      await load();
      window.dispatchEvent(new Event('sp:balance'));
      // Alur berantai (paritas referensi): Bab I → dialog Bagan (Bab II) →
      // dialog metodologi (Bab III) → Lampiran otomatis GRATIS
      if (chainRef.current && !force && !r.cached) {
        if (bab === 'bab1') { setLoading(false); setActive('bab2'); setDlgBagan(true); return; }
        if (bab === 'bab2') { setLoading(false); setActive('bab3'); setDlgMetode(true); return; }
        if (bab === 'bab3') {
          setPesan('Bab III selesai. Lampiran dibuat otomatis — GRATIS.');
          setActive('lampiran');
          chainRef.current = false;
          setLoading(false);
          generate(false, undefined, { lewatRantai: true }, 'lampiran');
          return;
        }
      }
      chainRef.current = false;
    } catch (e: any) {
      if (e?.data?.code === 'BAB4_BUTUH_DATA' || e?.code === 'BAB4_BUTUH_DATA') {
        setErr('');
        setDlgData(true);
        try { const k = await apiGet(`/api/projects/${id}/bab4/kesiapan`); setKesiapan(k); } catch { /* abaikan */ }
      } else if (e?.data?.code === 'BAB5_BUTUH_BAB4' || e?.code === 'BAB5_BUTUH_BAB4') {
        setErr('Bab V memerlukan Bab IV yang sudah digenerate. Selesaikan Bab IV dulu — simpulan bersumber dari temuan Bab IV.');
        setActive('bab4');
      } else {
        setErr(e.message);
        if (isInsufficientCredits(e)) setNeedsTopup(true);
      }
      chainRef.current = false;
    }
    setLoading(false);
  }

  /* ---------------- Antrean tugas (job queue): generate latar belakang + polling ---------------- */
  function stopPoll() {
    if (pollRef.current !== null) { window.clearInterval(pollRef.current); pollRef.current = null; }
  }

  // Poll status satu tugas; berhenti otomatis saat selesai/gagal/dibatal, lalu muat ulang isi.
  async function cekJob(jobId: string) {
    try {
      const r = await apiGet(`/api/projects/${id}/jobs/${jobId}`);
      const j = r.job;
      setJob(j);
      const akhir = !j || j.status === 'selesai' || j.status === 'gagal' || j.status === 'dibatal';
      if (!akhir) return;
      stopPoll();
      // Beri tahu tab lain di peramban yang sama bahwa tugas ini berakhir.
      if (j) siarkanJob({ id: jobId, proyekId: id, tipe: j.tipe, status: j.status });
      if (j?.status === 'selesai') {
        const tipe = String(j.tipe || '');
        // PPT: hasil biner disimpan di server — unduh otomatis begitu selesai.
        if (tipe === 'ppt') {
          try {
            await apiDownloadJob(id, jobId, 'presentasi.pptx');
            setPesan('Presentasi selesai dibuat dan diunduh (antrean).');
          } catch (e: any) { setErr(e.message); }
          setPptLoading(false);
          window.dispatchEvent(new Event('sp:balance'));
          return;
        }
        await load();
        window.dispatchEvent(new Event('sp:balance'));
        if (tipe.startsWith('bab:')) {
          const bid = tipe.slice(4);
          setPesan(`${labelBab(bid)} selesai digenerate (antrean).`);
          // Alur berantai (paritas stream): Bab I → dialog Bagan (Bab II) →
          // dialog metodologi (Bab III) → Lampiran otomatis GRATIS.
          if (chainRef.current) {
            if (bid === 'bab1') { setActive('bab2'); setDlgBagan(true); return; }
            if (bid === 'bab2') { setActive('bab3'); setDlgMetode(true); return; }
            if (bid === 'bab3') {
              setPesan('Bab III selesai. Lampiran dibuat otomatis — GRATIS.');
              setActive('lampiran');
              chainRef.current = false;
              void generateAntrean(false, undefined, { lewatRantai: true }, 'lampiran');
              return;
            }
          }
          chainRef.current = false;
        } else if (tipe.startsWith('olah:')) {
          setPesan('Olah data selesai (antrean). Hasil tersedia di halaman Olah Data.');
        }
      } else if (j?.status === 'gagal') {
        setErr(j.error || 'Tugas gagal diproses.');
        setPptLoading(false);
        chainRef.current = false;
      } else if (j?.status === 'dibatal') {
        setPesan('Tugas dibatalkan. Kredit yang terpakai (bila ada) dikembalikan.');
        setPptLoading(false);
        chainRef.current = false;
      }
    } catch {
      // Jaringan putus sementara → biarkan polling lanjut; tugas tetap jalan di server.
    }
  }

  // Batalkan tugas antrean aktif (kooperatif). Tugas menunggu → langsung batal;
  // tugas berjalan → berhenti di titik aman. Refund diproses server.
  async function batalJob() {
    if (!job?.id) return;
    try {
      const r = await apiDelete(`/api/projects/${id}/jobs/${job.id}`);
      if (r?.job) setJob(r.job);
      void cekJob(job.id);
    } catch (e: any) { setErr(e.message); }
  }

  function startPolling(jobId: string) {
    stopPoll();
    cekJob(jobId);
    pollRef.current = window.setInterval(() => { cekJob(jobId); }, 2500);
  }

  // Kirim tugas bab ke antrean server (bukan stream langsung). Guardrail & dialog
  // interaktif tetap sama seperti generate(); hasilnya dipoll lewat startPolling().
  async function generateAntrean(force = false, instruksi?: string, ekstra?: Record<string, unknown>, babAwal?: string) {
    const bab = babAwal || active;
    if (bab === 'pustaka') return;
    if (bab === 'bab4' && kesiapan?.butuhData && !kesiapan?.siap) { setDlgData(true); return; }
    if (!force && !ekstra && !proyek?.content?.[bab]) {
      if (bab === 'bab2') { setActive('bab2'); setDlgBagan(true); return; }
      if (bab === 'bab3') { setActive('bab3'); setDlgMetode(true); return; }
    }
    setErr(''); setNeedsTopup(false); setPesan('');
    if (!force && (bab === 'bab1' || bab === 'bab2' || bab === 'bab3') && !proyek?.content?.[bab]) chainRef.current = true;
    try {
      const r = await apiPost(`/api/projects/${id}/jobs/bab`, {
        bab, force,
        studi: bab === 'bab2' ? studi : undefined,
        instruksi: instruksi || undefined,
        ...ekstra,
      });
      if (r.cached) {
        setJob(null);
        chainRef.current = false;
        setPesan(`${labelBab(bab)} sudah tersedia.`);
        await load();
        return;
      }
      setJob(r.job || null);
      if (r.job?.id) startPolling(r.job.id);
    } catch (e: any) {
      chainRef.current = false;
      if (e?.data?.code === 'BAB4_BUTUH_DATA' || e?.code === 'BAB4_BUTUH_DATA') {
        setErr('');
        setDlgData(true);
        try { const k = await apiGet(`/api/projects/${id}/bab4/kesiapan`); setKesiapan(k); } catch { /* abaikan */ }
      } else if (e?.data?.code === 'BAB5_BUTUH_BAB4' || e?.code === 'BAB5_BUTUH_BAB4') {
        setErr('Bab V memerlukan Bab IV yang sudah digenerate. Selesaikan Bab IV dulu — simpulan bersumber dari temuan Bab IV.');
        setActive('bab4');
      } else {
        setErr(e.message);
        if (isInsufficientCredits(e)) setNeedsTopup(true);
      }
    }
  }

  // Dispatcher tunggal: semua pemicu generate bab memakai ini agar perilakunya
  // konsisten — lewat antrean bila pengguna mengaktifkan "Proses di latar belakang",
  // atau stream langsung bila tidak. Guardrail/dialog tetap di dalam masing-masing.
  function jalankanGenerate(force = false, instruksi?: string, ekstra?: Record<string, unknown>, babAwal?: string) {
    if (modeAntrean) void generateAntrean(force, instruksi, ekstra, babAwal);
    else void generate(force, instruksi, ekstra, babAwal);
  }

  // Tombol utama: pakai antrean bila mode antrean aktif, jika tidak pakai stream.
  function mulaiGenerate() {
    jalankanGenerate();
  }

  /* ---------------- Konfirmasi dialog Bagan Kerangka Berpikir (Bab II) ---------------- */
  function konfirmasiBagan(pilihan: 'ai' | 'kirim') {
    const ekstra: Record<string, unknown> = { bagan: pilihan };
    if (pilihan === 'kirim') {
      const teks = baganTeks.trim();
      if (teks.length < 10) { setErr('Tulis dulu deskripsi baganmu (min. 10 karakter).'); return; }
      ekstra.baganTeks = teks;
    }
    setErr('');
    setDlgBagan(false);
    setBaganPilihan(null);
    setBaganTeks('');
    jalankanGenerate(false, undefined, ekstra);
  }

  /* ---------------- Konfirmasi dialog metodologi (Bab III) ---------------- */
  function konfirmasiMetodologi(lewati: boolean) {
    const metode = String(proyek?.metode || '');
    const kual = /kualitatif/i.test(metode);
    const wajib = !kual && !/pustaka/i.test(metode);
    if (!lewati && wajib && !mTak && !/^\d+$/.test(mPop.trim())) {
      setErr('Jumlah populasi wajib diisi angka, atau centang "Populasi tidak diketahui".');
      return;
    }
    setErr('');
    setDlgMetode(false);
    if (lewati) { jalankanGenerate(false, undefined, { lewatRantai: true }); return; }
    jalankanGenerate(false, undefined, {
      populasi: /^\d+$/.test(mPop.trim()) ? Number(mPop.trim()) : undefined,
      takDiketahui: mTak,
      desain: mDesain || undefined,
      software: mAlat === 'Lainnya' ? mAlatLain.trim() || undefined : mAlat,
      kepercayaan: mKepercayaan,
      margin: mMargin,
      proporsi: mProporsi,
      lewatRantai: true,
    });
  }

  /* ---------------- Generate Ulang Bab Ini (tulis ulang + arahan, alur referensi) ---------------- */
  function tulisUlang(babKey?: string) {
    const bab = babKey || active;
    const isi = String(proyek?.content?.[bab] || '');
    if (loading || bab === 'pustaka' || !isi) return;
    const butuhData = bab === 'bab4' && kesiapan?.butuhData === true && !kesiapan?.siap;
    const butuhBab4 = bab === 'bab5' && !String(proyek?.content?.bab4 || '').trim();
    setActive(bab);
    if (butuhData) { setDlgData(true); return; }
    if (butuhBab4) { setErr('Bab V memerlukan Bab IV yang sudah digenerate.'); setActive('bab4'); return; }
    const a = labelBab(bab) || 'bab ini';
    const i = window.prompt(
      `Tulis ulang ${a} — apa yang perlu diperbaiki? Contoh: "fokuskan pada UMKM kuliner di Surabaya, jangan bahas regulasi" atau "perbanyak data statistik, kurangi teori". Kosongkan bila ingin ditulis ulang biasa tanpa arahan khusus.`,
      ''
    );
    if (i === null) return;
    const r = i.trim().slice(0, 1500);
    const ok = window.confirm(
      `Tulis ulang ${a}${r ? ' dengan arahanmu' : ' dari awal'}? ` +
      (r ? `Arahanmu: "${r.slice(0, 180)}${r.length > 180 ? '…' : ''}" ` : '') +
      `• Isi ${a} yang sekarang akan DITULIS ULANG, termasuk bagian yang sudah kamu sunting manual — suntinganmu akan hilang. ` +
      `• Dikenakan ${bab === 'lampiran' ? 'GRATIS — Lampiran tidak memotong kredit' : '1 kredit'}. ` +
      (r
        ? `• Arahanmu diikuti sejauh tidak melanggar aturan penulisan (struktur, sitasi, panjang). `
        : `• Kalau kamu mengulang karena datanya salah, perbaiki dulu data di pengaturan proyek — kalau tidak, hasilnya akan sama saja. `) +
      ' Lanjutkan?'
    );
    if (!ok) return;
    jalankanGenerate(true, r, undefined, bab);
  }

  /* ---------------- Perkaya sub-bab: GRATIS sekali per bab, sesudahnya 1 kredit ---------------- */
  async function perkayaSub(judul: string, bab: string) {
    if (subLoading || bab === 'pustaka') return;
    setSubLoading({ bab, judul, aksi: 'perkaya' }); setErr(''); setPesan(''); setNeedsTopup(false);
    try {
      const c = await apiPost(`/api/projects/${id}/perkaya/cek`, { bab });
      const info = c.ok
        ? c.gratis
          ? `GRATIS — ini pemakaian pertama untuk ${c.namaBab}. Berikutnya 1 kredit.`
          : `Biaya ${c.biaya} kredit (jatah gratis ${c.namaBab} sudah terpakai). Sisa kreditmu ${c.sisaKredit}.`
        : 'Gratis sekali untuk tiap bab; berikutnya 1 kredit.';
      if (c.ok && !c.gratis && c.sisaKredit < c.biaya) {
        setErr(`Kredit kurang. Butuh ${c.biaya}, sisa ${c.sisaKredit}.`);
        setNeedsTopup(true);
        setSubLoading(null);
        return;
      }
      const ok = window.confirm(
        `Perdalam "${judul}"? Isi yang sudah ada TIDAK diubah — hanya ditambah (dimensi, indikator, pandangan ahli lain, contoh penerapan). Referensi baru ditarik bila diperlukan, dan yang benar-benar disitasi masuk Daftar Pustaka. ${info} Lanjutkan?`
      );
      if (!ok) { setSubLoading(null); return; }
      const rr = await apiPost(`/api/projects/${id}/perkaya`, { bab, judul });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), [bab]: rr.content } }));
      setPesan(`Sub-bab "${judul}" diperdalam${rr.gratis ? ' — GRATIS' : ''}. Sisa kredit ${rr.sisaKredit}.`);
    } catch (e: any) {
      setErr(e.message);
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setSubLoading(null);
  }

  /* ---------------- Ringkas sub-bab: isi diganti versi lebih padat (1 kredit) ---------------- */
  async function ringkasSub(judul: string, bab: string) {
    if (subLoading || bab === 'pustaka') return;
    const ok = window.confirm(
      `Ringkas "${judul}"? Isi sub-bab akan DIGANTI versi lebih padat (sekitar 45–60% panjang aslinya). ` +
      `Seluruh sitasi dan angka penting tetap dipertahankan. Suntingan manual pada bagian ini akan ikut tergantikan. ` +
      `Dikenakan 1 kredit (admin gratis). Lanjutkan?`
    );
    if (!ok) return;
    setSubLoading({ bab, judul, aksi: 'ringkas' }); setErr(''); setPesan(''); setNeedsTopup(false);
    try {
      const rr = await apiPost(`/api/projects/${id}/ringkas`, { bab, judul });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), [bab]: rr.content } }));
      setPesan(`Sub-bab "${judul}" diringkas (${rr.sebelum} → ${rr.sesudah} karakter). Sisa kredit ${rr.sisaKredit}.`);
    } catch (e: any) {
      setErr(e.message);
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setSubLoading(null);
  }

  /* ---------------- Penjelasan sub-bab (gratis, baca-saja — naskah tidak diubah) ---------------- */
  async function penjelasanSub(judul: string, bab: string) {
    if (subLoading || bab === 'pustaka') return;
    // Klik ulang sub-bab yang sama → tutup panel (toggle).
    if (penjelasan && penjelasan.bab === bab && penjelasan.judul === judul) { setPenjelasan(null); return; }
    setSubLoading({ bab, judul, aksi: 'penjelasan' }); setErr(''); setPesan('');
    try {
      const rr = await apiPost(`/api/projects/${id}/penjelasan`, { bab, judul });
      setPenjelasan({ bab, judul, teks: rr.penjelasan || 'Tidak ada penjelasan.' });
    } catch (e: any) { setErr(e.message); }
    setSubLoading(null);
  }

  /* ---------------- Hapus sub-bab (gratis, konfirmasi seperti referensi) ---------------- */
  async function hapusSub(judul: string, bab: string) {
    if (subLoading || bab === 'pustaka') return;
    if (!window.confirm(`Hapus sub-bab "${judul}"? Isi bagian ini akan dihapus permanen.`)) return;
    setErr(''); setPesan('');
    try {
      const r = await apiPost(`/api/projects/${id}/sub-bab/hapus`, { bab, judul });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), [bab]: r.content } }));
      setPesan(`Sub-bab "${judul}" dihapus.`);
    } catch (e: any) { setErr(e.message); }
  }

  /* ---------------- Tambah Sub-bab (paritas referensi) ----------------
     Sisipkan sub-bab baru ke akhir bab terpilih. Isi boleh diketik sendiri
     (gratis) atau ditulis AI (1 kredit). Nomor sub-bab dibuat otomatis. */
  function openTambahSubBab(bab: string) {
    const target = BABS.some((b) => b.id === bab) ? bab : active;
    if (!String(proyek?.content?.[target] || '').trim()) {
      setErr('Generate bab ini dulu sebelum menambah sub-bab.');
      return;
    }
    setErr(''); setPesan('');
    setSbBab(target); setSbJudul(''); setSbIsi(''); setSbTulis(false); setSbArahan(''); setSbErr('');
    setShowSubBab(true);
  }

  async function tambahSubBab() {
    const judul = sbJudul.trim();
    if (!judul) { setSbErr('Judul sub-bab wajib diisi.'); return; }
    if (judul.length > 120) { setSbErr('Judul terlalu panjang (maks 120 karakter).'); return; }
    if (sbTulis && !window.confirm(
      `Tulis isi sub-bab "${judul}" dengan AI? Dikenakan 1 kredit (admin gratis). ` +
      `Isi yang sudah ada tidak diubah — sub-bab baru ditambahkan di akhir bab. Lanjutkan?`
    )) return;
    setSbLoading(true); setSbErr(''); setNeedsTopup(false);
    try {
      const r = await apiPost(`/api/projects/${id}/sub-bab/tambah`, {
        bab: sbBab, judul,
        isi: sbIsi.trim() || undefined,
        tulis: sbTulis,
        arahan: sbArahan.trim() || undefined,
      });
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), [sbBab]: r.content } }));
      setShowSubBab(false);
      setPesan(`Sub-bab "${r.judul || judul}" ditambahkan ke ${labelBab(sbBab)}${sbTulis ? '' : ' (isi kosong — klik bagiannya untuk menulis)'}.`);
    } catch (e: any) {
      setSbErr(e.message);
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setSbLoading(false);
  }

  /* ---------------- Setelan Naskah (data identitas halaman muka) ---------------- */
  function openSetelan() {
    const it = proyek?.identitas || {};
    setIdForm({
      nama: String(it.nama || ''),
      nim: String(it.nim || ''),
      jurusan: String(it.jurusan || ''),
      fakultas: String(it.fakultas || ''),
      kampus: String(it.kampus || ''),
      pembimbing: String(it.pembimbing || ''),
      kota: String(it.kota || ''),
      tahun: String(it.tahun || new Date().getFullYear()),
    });
    setIdErr(''); setShowSetelan(true);
  }

  async function simpanIdentitas() {
    if (idLoading) return;
    if (!idForm.nama.trim()) { setIdErr('Nama penulis wajib diisi.'); return; }
    setIdLoading(true); setIdErr(''); setErr('');
    try {
      const r = await apiPatch(`/api/projects/${id}/identitas`, idForm);
      setProyek((p: any) => ({ ...p, identitas: r.identitas }));
      setShowSetelan(false);
      setPesan('Data identitas tersimpan — halaman muka & lembar front matter sudah diperbarui.');
    } catch (e: any) { setIdErr(e.message); }
    setIdLoading(false);
  }

  /* ---------------- Sesuaikan Skripsi (5 kredit) ---------------- */
  async function sesuaikan() {
    if (sesLoading) return;
    setSesLoading(true); setErr(''); setNeedsTopup(false); setSesHasil(null);
    try {
      const r = await apiPost(`/api/projects/${id}/sesuaikan`, {});
      setSesHasil(r);
      await load();
    } catch (e: any) {
      setErr(e.message);
      if (isInsufficientCredits(e)) setNeedsTopup(true);
      if (e?.data?.catatan?.length) setSesHasil({ diterapkan: [], catatan: e.data.catatan });
    }
    setSesLoading(false);
  }

  /* ---------------- Tinjau Hasil (5 kredit) ---------------- */
  async function tinjauHasil() {
    if (tinjauLoading) return;
    setTinjauLoading(true); setErr(''); setNeedsTopup(false);
    try {
      const r = await apiPost(`/api/projects/${id}/tinjau`, {});
      setTinjau(r.hasil);
    } catch (e: any) {
      setErr(e.message);
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setTinjauLoading(false);
  }

  /* ---------------- Cek Sitasi (GRATIS) ---------------- */
  async function cekSitasi() {
    if (sitasiLoading) return;
    setSitasiLoading(true); setErr('');
    try {
      const r = await apiPost(`/api/projects/${id}/cek-sitasi`, {});
      setSitasi(r);
      setSitasiOpen(true);
    } catch (e: any) { setErr(e.message); }
    setSitasiLoading(false);
  }

  /* ---------------- Unggah Artikel Sendiri (GRATIS) ---------------- */
  async function kirimArtikel() {
    if (!upFile || upLoading) return;
    setUpLoading(true); setUpMsg(null);
    try {
      const r = await apiUpload(`/api/projects/${id}/references/upload`, upFile);
      setRefs(r.refs || []);
      setUpMsg({ ok: true, text: `Tersimpan: ${r.ref?.title || upFile.name}${r.ref?.year ? ` (${r.ref.year})` : ''} — masuk Daftar Pustaka (${r.total}).` });
      setUpFile(null);
    } catch (e: any) {
      setUpMsg({ ok: false, text: e.message });
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setUpLoading(false);
  }

  /* ---------------- Opsi A: tabulasi Bab IV (.xlsx/.csv) ---------------- */
  async function kirimTabulasi() {
    if (!tabFile || tabLoading) return;
    setTabLoading(true); setTabMsg(null);
    try {
      const r = await apiUpload(`/api/projects/${id}/tabulasi`, tabFile);
      setProyek((p: any) => ({ ...p, content: { ...(p?.content || {}), tabulasi: r.tabulasi } }));
      setTabMsg({ ok: true, text: `Tersimpan: ${r.chars} karakter · ${r.baris} baris${r.namaFile ? ` · ${r.namaFile}` : ''}. Angka Bab IV kini memakai data ini.` });
      setTabFile(null);
    } catch (e: any) {
      setTabMsg({ ok: false, text: e.message });
    }
    setTabLoading(false);
  }

  async function hapusTabulasi() {
    if (tabLoading) return;
    setTabLoading(true); setTabMsg(null);
    try {
      await apiDelete(`/api/projects/${id}/tabulasi`);
      setProyek((p: any) => {
        const c = { ...(p?.content || {}) };
        delete c.tabulasi;
        return { ...p, content: c };
      });
      setTabMsg({ ok: true, text: 'Data tabulasi dihapus.' });
      await muatKesiapan();
    } catch (e: any) {
      setTabMsg({ ok: false, text: e.message });
    }
    setTabLoading(false);
  }

  /* ---------------- Guardrail Bab IV: kesiapan data + 3 aksi penyiapan ---------------- */
  async function muatKesiapan() {
    try {
      const r = await apiGet(`/api/projects/${id}/bab4/kesiapan`);
      setKesiapan(r);
      return r;
    } catch { return null; }
  }

  // Aksi 1 — Olah Data SPSS otomatis (angka deterministik), langsung jadi data Bab IV.
  async function olahSpssBab4() {
    if (!olahFile || olahLoading) return;
    setOlahLoading(true); setOlahMsg(null);
    try {
      const r = await apiUpload(`/api/projects/${id}/olah-data/spss?simpan=1`, olahFile);
      setOlahMsg({ ok: true, text: `Tersimpan — ${r.ringkas || `n=${r.n}`}. Bab IV siap digenerate.` });
      setOlahFile(null);
      await muatKesiapan();
      await load();
    } catch (e: any) {
      setOlahMsg({ ok: false, text: e.message });
      if (isInsufficientCredits(e)) setNeedsTopup(true);
    }
    setOlahLoading(false);
  }

  // Aksi 3 — tempel/unggah hasil olah data (SPSS dsb) sebagai sumber angka Bab IV.
  async function kirimDataBab4() {
    if (dataLoading) return;
    const teks = dataTeks.trim();
    if (!teks && !dataFile) { setDataMsg({ ok: false, text: 'Tempel atau unggah hasil olah data dulu.' }); return; }
    setDataLoading(true); setDataMsg(null);
    try {
      const r: any = dataFile
        ? await apiUpload(`/api/projects/${id}/data-bab4`, dataFile)
        : await apiPost(`/api/projects/${id}/data-bab4`, { teks });
      setDataMsg({ ok: true, text: `Tersimpan: ${r.chars} karakter · ${r.baris} baris. Bab IV siap digenerate.` });
      setDataTeks(''); setDataFile(null);
      await muatKesiapan();
      await load();
    } catch (e: any) {
      setDataMsg({ ok: false, text: e.message });
    }
    setDataLoading(false);
  }

  async function hapusDataBab4() {
    setDataLoading(true); setDataMsg(null);
    try {
      await apiDelete(`/api/projects/${id}/data-bab4`);
      setProyek((p: any) => {
        const c = { ...(p?.content || {}) };
        delete c.dataBab4;
        return { ...p, content: c };
      });
      setDataMsg({ ok: true, text: 'Data tempelan dihapus.' });
      await muatKesiapan();
    } catch (e: any) {
      setDataMsg({ ok: false, text: e.message });
    }
    setDataLoading(false);
  }

  async function downloadRis() {
    try {
      const { supabase } = await import('@/lib/supabase');
      const { data } = await supabase.auth.getSession();
      const t = data.session?.access_token || '';
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
      const res = await fetch(`${API}/api/projects/${id}/references/ris`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!res.ok) {
        let msg = 'Gagal mengunduh RIS';
        try { msg = (await res.json()).error || msg; } catch { /* abaikan */ }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'daftar-pustaka.ris';
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e: any) { setErr(e.message); }
  }

  async function downloadWord() {
    try {
      const { supabase } = await import('@/lib/supabase');
      const { data } = await supabase.auth.getSession();
      const t = data.session?.access_token || '';
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
      const res = await fetch(`${API}/api/projects/${id}/export-docx`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!res.ok) throw new Error('Gagal ekspor Word');
      const disp = res.headers.get('Content-Disposition') || '';
      const nm = /filename="([^"]+)"/.exec(disp)?.[1];
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nm || 'skripsi.docx';
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e: any) { setErr(e.message); }
  }

  /* ---------------- Pratinjau "Hasil Word" (pendekatan A) ----------------
     Mengambil DOCX final yang sama dengan unduhan, lalu server mengonversinya
     ke HTML (mammoth). Studio menampilkan naskah yang benar-benar akan diunduh,
     termasuk gambar, caption, tabel, dan Daftar Pustaka hasil mesin ekspor. */
  async function muatWordPreview(paksa = false) {
    if (wordLoading) return;
    if (!paksa && wordHtml) { setTampilWord(true); return; }
    setWordLoading(true); setWordErr('');
    try {
      const { supabase } = await import('@/lib/supabase');
      const { data } = await supabase.auth.getSession();
      const t = data.session?.access_token || '';
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
      const res = await fetch(`${API}/api/projects/${id}/export-docx?format=html`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!res.ok) throw new Error('Gagal memuat pratinjau Word');
      const j = await res.json();
      setWordHtml(String(j.html || ''));
      setTampilWord(true);
    } catch (e: any) { setWordErr(e.message); } finally { setWordLoading(false); }
  }

  /* ---------------- PPT dipindah ke halaman /dashboard/generate-ppt ---------------- */

  const text = active === 'pustaka' ? '' : (proyek?.content?.[active] || '');
  const isPustaka = active === 'pustaka';
  // Dokumen penuh (paritas referensi): semua bab yang sudah ada dirender menerus
  // dalam satu "kertas", plus Lampiran dan Daftar Pustaka.
  const babIsi = BABS.filter((b) => b.id !== 'lampiran' && String(proyek?.content?.[b.id] || '').trim());
  const lampiranTeks = String(proyek?.content?.lampiran || '');
  const abstrakMentah = String(proyek?.content?.abstrak || '');
  const abstractMentah = String(proyek?.content?.abstract || '');
  const abstrakPisah = pisahAbstrakFE(abstrakMentah);
  const abstrakTeks = abstractMentah.trim() ? abstrakMentah : abstrakPisah.abstrak;
  const abstractTeks = abstractMentah.trim() ? abstractMentah : abstrakPisah.abstract;
  const fotoLampiran: any[] = Array.isArray(proyek?.content?.lampiranFoto) ? proyek.content.lampiranFoto : [];
  const adaIsi = babIsi.length > 0 || !!lampiranTeks.trim() || !!abstrakTeks.trim() || !!abstractTeks.trim();
  const tabulasiAda = Boolean(proyek?.content?.tabulasi);
  const dataBab4Ada = Boolean(proyek?.content?.dataBab4);
  // Guardrail Bab IV: generate ditahan sampai ada data (kecuali tahap proposal)
  const bab4ButuhData = active === 'bab4' && kesiapan?.butuhData === true && !kesiapan?.siap;
  // Guardrail Bab V: generate ditahan sampai Bab IV sudah ada (simpulan dari temuan)
  const bab5ButuhBab4 = active === 'bab5' && !String(proyek?.content?.bab4 || '').trim();
  // Ada tugas antrean yang sedang berjalan/menunggu untuk proyek ini.
  const jobAktif = !!job && (job.status === 'menunggu' || job.status === 'berjalan');
  // Guardrail Bab IV: framing per metode — kualitatif pakai transkrip/analisis (dataBab4); kuantitatif pakai angka SPSS.
  const bab4Metode: 'kualitatif' | 'campuran' | 'kuantitatif' = (kesiapan?.metode as any) || 'kuantitatif';
  const bab4Kualitatif = bab4Metode === 'kualitatif';
  const bab4NonAngka = bab4Metode === 'kualitatif' || bab4Metode === 'campuran';
  const bab4JudulData = bab4NonAngka ? (bab4Kualitatif ? 'Masukkan Data Penelitian' : 'Masukkan Data Penelitian (Mixed)') : 'Masukkan Hasil Olah Data';
  const bab4Petunjuk = (kesiapan?.petunjuk as string) || '';
  const subsLampiran = outline?.lampiran?.subs?.length ? outline.lampiran.subs : SUB_LAMPIRAN_BAWAAN;
  // Progress rail (paritas referensi): "N dari 5 Bab · NN% selesai"
  const nBabSelesai = BABS.filter((b) => b.id !== 'lampiran' && proyek?.content?.[b.id]).length;
  const pctSelesai = Math.round((nBabSelesai / 5) * 100);

  // Data identitas untuk halaman muka (sampul + lembar front matter).
  const ident: any = proyek?.identitas || {};
  const identLengkap = !!String(ident.nama || '').trim();
  const jenisNaskah = (proyek?.jenis === 'tesis' || proyek?.jenis === 'tesis_tridinanti') ? 'TESIS' : proyek?.jenis === 'disertasi' ? 'DISERTASI' : 'SKRIPSI';
  const jenisNaskahTitle = jenisNaskah.charAt(0) + jenisNaskah.slice(1).toLowerCase();
  const identTahun = String(ident.tahun || new Date().getFullYear());
  const judulNaskah = String(proyek?.judul || '').replace(/\s*\n\s*/g, ' ').trim();
  const identKotaTahun = `${ident.kota ? `${ident.kota}, ` : ''}${identTahun}`;

  const btnUtil = 'border border-border-strong bg-bg-surface px-5 py-2.5 rounded-lg text-sm font-bold text-text-primary hover:bg-bg-surface-hover disabled:opacity-50';
  const btnChip =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap border border-border-strong bg-bg-surface px-3 py-1.5 rounded-lg text-xs font-semibold text-text-primary hover:bg-bg-surface-hover disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0';

  // Halaman muka + lembar front matter (paritas referensi). Ditampilkan bila
  // identitas penulis sudah ada; bila belum, tampilkan ajakan mengisi Setelan Naskah.
  const frontMatter = identLengkap ? (
    <>
      {/* Sampul */}
      <section className="mb-10 flex min-h-[560px] flex-col items-center justify-center gap-5 border-b border-border-subtle pb-10 text-center sm:min-h-[720px]">
        <p className="text-base font-bold tracking-[0.35em]">{jenisNaskah}</p>
        <h1 className="max-w-xl text-xl font-bold uppercase leading-snug">{judulNaskah}</h1>
        <p className="text-sm">Diajukan untuk memenuhi salah satu syarat memperoleh gelar akademik</p>
        <div className="text-sm">
          <p>Disusun oleh:</p>
          <p className="mt-2 text-base font-bold uppercase">{ident.nama}</p>
          {!!String(ident.nim || '').trim() && <p>NIM. {ident.nim}</p>}
        </div>
        <div className="text-sm font-bold uppercase leading-relaxed">
          {!!String(ident.jurusan || '').trim() && <p>{ident.jurusan}</p>}
          {!!String(ident.fakultas || '').trim() && <p>{ident.fakultas}</p>}
          {!!String(ident.kampus || '').trim() && <p>{ident.kampus}</p>}
          <p>{identTahun}</p>
        </div>
      </section>

      {/* Kata Pengantar */}
      <section className="mt-8 border-t border-border-subtle pt-8">
        <h2 className="mb-4 text-center text-lg font-bold">KATA PENGANTAR</h2>
        <div className="space-y-3 text-justify leading-relaxed">
          <p>Puji dan syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga penulis dapat menyelesaikan {jenisNaskahTitle.toLowerCase()} yang berjudul “{judulNaskah}”.</p>
          <p>{jenisNaskahTitle} ini disusun untuk memenuhi salah satu syarat memperoleh gelar akademik pada {ident.jurusan || '-'}{ident.kampus ? ` ${ident.kampus}` : ''}.</p>
          <p>Penulis menyampaikan terima kasih kepada:</p>
          <ol className="list-decimal space-y-1 pl-6 text-left">
            {!!String(ident.pembimbing || '').trim() && (
              <li>{ident.pembimbing}, selaku dosen pembimbing yang telah meluangkan waktu, tenaga, dan pikiran untuk memberikan bimbingan serta arahan;</li>
            )}
            <li>Seluruh dosen dan tenaga kependidikan{ident.jurusan ? ` Program Studi ${ident.jurusan}` : ''}{ident.kampus ? ` ${ident.kampus}` : ''} atas ilmu dan pelayanan akademik selama penulis menempuh pendidikan;</li>
            <li>Kedua orang tua dan seluruh keluarga tercinta yang tiada henti memberikan doa, kasih sayang, serta dukungan moral maupun materiil;</li>
            <li>Rekan-rekan seperjuangan dan semua pihak yang tidak dapat penulis sebutkan satu per satu atas bantuan dan semangat yang diberikan.</li>
          </ol>
          <p>Penulis menyadari bahwa {jenisNaskahTitle.toLowerCase()} ini masih jauh dari sempurna. Oleh karena itu, kritik dan saran yang membangun sangat penulis harapkan. Semoga karya ini bermanfaat bagi pengembangan ilmu pengetahuan.</p>
          <div className="mt-6 text-right">
            <p>{identKotaTahun}</p>
            <p>Penulis,</p>
            <p className="mt-8 font-semibold">{ident.nama}</p>
          </div>
        </div>
      </section>

      {/* Lembar Persetujuan */}
      <section className="mt-8 border-t border-border-subtle pt-8">
        <h2 className="mb-4 text-center text-lg font-bold">LEMBAR PERSETUJUAN</h2>
        <div className="space-y-3 text-justify leading-relaxed">
          <p>{jenisNaskahTitle} dengan judul:</p>
          <p className="text-center font-semibold">“{judulNaskah}”</p>
          <p>yang disusun oleh {ident.nama}{ident.nim ? `, NIM ${ident.nim}` : ''}{ident.jurusan ? `, Program Studi ${ident.jurusan}` : ''}, telah diperiksa dan disetujui oleh dosen pembimbing untuk diujikan dalam sidang {jenisNaskahTitle.toLowerCase()}.</p>
          <div className="mt-8 flex justify-end">
            <div className="text-center">
              <p>Menyetujui,</p>
              <p>Dosen Pembimbing</p>
              <p className="mt-16">({ident.pembimbing || '........................................'})</p>
            </div>
          </div>
        </div>
      </section>

      {/* Lembar Pengesahan */}
      <section className="mt-8 border-t border-border-subtle pt-8">
        <h2 className="mb-4 text-center text-lg font-bold">LEMBAR PENGESAHAN</h2>
        <div className="space-y-3 text-justify leading-relaxed">
          <p>{jenisNaskahTitle} dengan judul:</p>
          <p className="text-center font-semibold">“{judulNaskah}”</p>
          <p>yang disusun oleh {ident.nama}{ident.nim ? `, NIM ${ident.nim}` : ''}{ident.jurusan ? `, Program Studi ${ident.jurusan}` : ''}, telah dipertahankan di depan dewan penguji dan disahkan sebagai salah satu syarat memperoleh gelar pada {ident.jurusan || '-'}{ident.kampus ? ` ${ident.kampus}` : ''}.</p>
          <div className="mt-8 flex flex-wrap justify-between gap-6 text-center">
            <div>
              <p>Mengesahkan,</p>
              <p>Dosen Pembimbing</p>
              <p className="mt-16">({ident.pembimbing || '........................................'})</p>
            </div>
            <div>
              <p>Mengetahui,</p>
              <p>Ketua {ident.jurusan || 'Program Studi'}</p>
              <p className="mt-16">(........................................)</p>
            </div>
          </div>
        </div>
      </section>

      {/* Lembar Pernyataan Keaslian */}
      <section className="mt-8 border-t border-border-subtle pt-8">
        <h2 className="mb-4 text-center text-lg font-bold">LEMBAR PERNYATAAN KEASLIAN</h2>
        <div className="space-y-3 text-justify leading-relaxed">
          <p>Yang bertanda tangan di bawah ini:</p>
          <div className="space-y-1">
            <p>Nama : {ident.nama}</p>
            <p>NIM : {ident.nim || '-'}</p>
            <p>Program Studi : {ident.jurusan || '-'}</p>
          </div>
          <p>Dengan ini menyatakan bahwa {jenisNaskahTitle.toLowerCase()} yang berjudul “{judulNaskah}” adalah benar-benar hasil karya sendiri dan bukan merupakan plagiat dari karya orang lain. Apabila di kemudian hari terbukti sebaliknya, penulis bersedia menerima sanksi sesuai ketentuan yang berlaku.</p>
          <div className="mt-6 text-right">
            <p>{identKotaTahun}</p>
            <p>Yang menyatakan,</p>
            <p className="mt-8 font-semibold">{ident.nama}</p>
            {!!String(ident.nim || '').trim() && <p>NIM {ident.nim}</p>}
          </div>
        </div>
      </section>
    </>
  ) : (
    <section className="mb-6 rounded-lg border border-dashed border-brand-primary/40 bg-brand-primary/5 p-4 text-center font-sans">
      <p className="text-sm font-semibold text-text-primary">Halaman muka belum aktif</p>
      <p className="mt-1 text-xs text-text-secondary">Lengkapi NIM, program studi, fakultas, universitas, dan pembimbing agar sampul, Kata Pengantar, serta lembar persetujuan/pengesahan/pernyataan terisi otomatis.</p>
      <button onClick={openSetelan} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white">
        <Ico n="settings" /> Atur Data Identitas
      </button>
    </section>
  );

  // Panel foto dokumentasi lampiran — paritas referensi (select jenis + Tambah foto).
  const lampiranFotoPanel = (
    <div className="mx-auto mt-6 max-w-2xl rounded-md border border-border-subtle bg-bg-surface p-4 font-sans sm:p-5">
      <p className="text-sm font-semibold text-text-primary">Foto Dokumentasi Lampiran</p>
      <p className="mt-0.5 text-xs leading-relaxed text-text-muted">Foto wawancara, observasi, atau dokumen penelitian — maks 30 foto per lampiran. Di Word setiap foto tercetak dengan keterangannya (mis. &quot;Gambar L6.1 Wawancara dengan kepala sekolah&quot;) sesuai urutan di sini.</p>
      <label className="mt-3 block text-xs text-text-primary">
        <span className="mb-1 block font-semibold">Masukkan ke lampiran</span>
        <select
          value={fotoJenis}
          onChange={(e) => setFotoJenis(e.target.value)}
          className="w-full cursor-pointer rounded-md border border-border-strong bg-bg-surface p-2 text-sm text-text-primary"
          title="Pilih lampiran tujuan foto"
        >
          {JENIS_FOTO_LAMPIRAN.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <input ref={fotoRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={pilihFoto} />
      <div className="mt-3">
        <button onClick={() => fotoRef.current?.click()} disabled={fotoLoading} className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-surface-hover disabled:opacity-50">
          <Ico n="camera" /> {fotoLoading ? 'Mengunggah...' : 'Tambah foto'}
        </button>
        <p className="mt-1.5 text-[10.5px] leading-relaxed text-text-muted">JPG, PNG, atau WebP — boleh pilih beberapa sekaligus. Foto diperkecil otomatis dan data lokasi (GPS) di dalamnya dibuang.</p>
      </div>
      {fotoLampiran.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fotoLampiran.map((f: any) => (
            <figure key={f.id} className="group relative overflow-hidden rounded-md border border-border-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.dataUrl} alt={f.nama || 'Foto lampiran'} className="h-24 w-full object-cover" />
              <figcaption className="truncate px-2 py-1 text-[10px] text-text-muted" title={`${f.nama}${f.jenis ? ` · ${JENIS_FOTO_LAMPIRAN.find((x) => x.value === f.jenis)?.label || ''}` : ''}`}>
                {f.nama}{f.jenis ? ` · ${JENIS_FOTO_LAMPIRAN.find((x) => x.value === f.jenis)?.label || ''}` : ''}
              </figcaption>
              <button onClick={() => hapusFoto(f.id)} title="Hapus foto" className="absolute right-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100">×</button>
            </figure>
          ))}
        </div>
      )}
    </div>
  );

  // Panel "Setelan naskah" — paritas referensi: atur jumlah rumusan masalah & jatah referensi.
  const setelanNaskahPanel = showSetelanNaskah ? (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 lg:px-8">
      <div className="rounded-lg border border-border-subtle bg-bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-text-primary">Setelan naskah</p>
            <p className="mt-0.5 text-xs text-text-secondary">Berlaku untuk bab yang ditulis atau ditulis ulang sesudah ini — tulisan yang sudah ada tidak berubah sendiri.</p>
          </div>
          <button onClick={() => setShowSetelanNaskah(false)} className="rounded p-1 text-xs font-semibold text-text-muted hover:bg-bg-surface-hover">Tutup</button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-text-primary">
            Jumlah rumusan masalah
            <select value={setRumusan} onChange={(e) => setSetRumusan(e.target.value)} className="mt-1 w-full rounded-lg border border-border-strong bg-bg-surface p-2 text-xs font-semibold text-text-primary">
              <option value="">Otomatis (bawaan)</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={String(n)}>{n} butir</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-text-primary">
            Jumlah referensi
            <select value={setRefMode} onChange={(e) => setSetRefMode(e.target.value)} className="mt-1 w-full rounded-lg border border-border-strong bg-bg-surface p-2 text-xs font-semibold text-text-primary">
              <option value="sedikit">Sedikit</option>
              <option value="sedang">Sedang (bawaan)</option>
              <option value="banyak">Banyak</option>
            </select>
          </label>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-text-muted">Kuantitatif bervariabel: satu butir per variabel bebas ditambah butir simultan bila diuji, supaya hipotesis, kuesioner, dan uji di Bab IV tetap sejalan. Jumlah referensi mengatur jatah rujukan BARU tiap bab (Sedikit ±60%, Banyak ±140% dari bawaan); Daftar Pustaka hanya memuat yang disitir.</p>
        <div className="mt-3 flex justify-end">
          <button onClick={simpanSetelanNaskah} disabled={setNaskahLoading} className="rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
            {setNaskahLoading ? 'Menyimpan...' : 'Simpan setelan'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Panel "Saran data / Tambah data awal" per bab — konteks tambahan, tidak masuk naskah.
  const panelSaranData = (bid: string) => (
    <div className="mt-3 rounded-lg border border-amber-300/70 bg-amber-50/70 p-3 font-sans text-sm text-text-primary dark:border-amber-400/30 dark:bg-amber-400/10">
      <div className="flex items-start gap-2">
        <Ico n="info" className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Saran data (tidak masuk naskah)</p>
          <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">Bagian ini akan lebih kuat bila ditambah data pendukung (data instansi, statistik, atau hasil prasurvei) beserta sumber dan tahunnya.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => bukaDataAwal(bid)} className={btnChip}>
              <Ico n="plus" /> Tambah data awal
            </button>
            {!!String(proyek?.content?.dataAwal?.[bid] || '').trim() && daBukaBab !== bid && (
              <span className="self-center text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Data awal tersimpan ✓</span>
            )}
          </div>
          {daBukaBab === bid && (
            <div className="mt-2">
              <textarea
                rows={4}
                value={dataAwalDraft[bid] ?? ''}
                onChange={(e) => setDataAwalDraft((d) => ({ ...d, [bid]: e.target.value }))}
                placeholder="Tempel data awalmu (boleh berupa tabel). Contoh: capaian target kerja dan hasil penilaian beberapa periode terakhir (sumber: laporan instansi atau prasurvei, tahun ...)."
                className="w-full rounded-md border border-border-strong bg-bg-surface p-2 text-sm text-text-primary"
              />
              <div className="mt-2 flex gap-2">
                <button onClick={() => simpanDataAwal(bid)} disabled={daLoading} className="rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                  {daLoading ? 'Menyimpan...' : 'Simpan data awal'}
                </button>
                <button onClick={() => setDaBukaBab('')} className={btnChip}>Batal</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full bg-bg-base">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-border-subtle bg-bg-surface lg:flex lg:sticky lg:top-0 lg:h-full">
        <div className="shrink-0 border-b border-border-subtle p-4">
          <p className="line-clamp-2 text-sm font-bold text-text-primary">{proyek?.judul || 'Memuat...'}</p>
          <span className="mt-1.5 inline-block rounded bg-brand-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-primary">Skripsi</span>
        </div>
        <div className="shrink-0 px-3 pt-3">
          <div className="flex items-baseline justify-between text-[11px] text-text-secondary">
            <span>{nBabSelesai} dari 5 Bab</span>
            <span>{pctSelesai}% selesai</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg-surface-hover">
            <div className="h-full rounded-full bg-brand-primary transition-all" style={{ width: `${pctSelesai}%` }} />
          </div>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden p-3">
          {BABS.map((b) => (
            <button
              key={b.id}
              onClick={() => gotoBab(b.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold transition-colors ${active === b.id ? 'bg-brand-primary/10 text-brand-primary' : 'text-text-secondary hover:bg-bg-surface-hover'}`}
            >
              <span className="truncate">{labelBab(b.id)}</span>
              {proyek?.content?.[b.id] && <span aria-hidden>✓</span>}
            </button>
          ))}
          <div className="my-2 border-t border-border-subtle" />
          <button onClick={() => gotoBab('pustaka')} className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold transition-colors ${isPustaka ? 'bg-brand-primary/10 text-brand-primary' : 'text-text-secondary hover:bg-bg-surface-hover'}`}>
            <span className="flex items-center gap-2 truncate">Daftar Pustaka</span>
            <span>({refs.length})</span>
          </button>
          <Link href="/dashboard/lab-revisi" className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover">
            <Ico n="flask" className="size-4 shrink-0" />
            Lab Revisi
          </Link>
          <div className="px-3 py-2">
            <button onClick={tambahSitasi} disabled={loading || !text} className="flex w-full items-center gap-2 rounded-md py-0.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:text-text-primary disabled:opacity-60">
              <Ico n="quote" className="size-4 shrink-0" />
              Tambah Sitasi
              <span className="rounded-full bg-brand-primary/10 px-2 py-0.5 text-[10px] font-bold text-brand-primary">GRATIS</span>
            </button>
          </div>
          <button
            onClick={() => openTambahSubBab(active)}
            title="Sisipkan sub-bab baru, atau ikuti pedoman kampus (PDF/Word)"
            className="flex w-full items-start gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover"
          >
            <Ico n="plus" className="mt-0.5 size-4 shrink-0" />
            <span>
              Tambah Sub-bab
              <span className="mt-0.5 block text-xs font-normal text-text-muted">Sisipkan sub-bab baru, atau ikuti pedoman kampus (PDF/Word).</span>
            </span>
          </button>
          <button
            onClick={() => { setShowUpload(true); }}
            title="Tambahkan artikel PDF milikmu sendiri sebagai referensi (maksimal 10)"
            className="flex w-full items-start gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover"
          >
            <Ico n="upload" className="mt-0.5 size-4 shrink-0" />
            <span>
              Unggah Artikel Sendiri
              <span className="mt-0.5 block text-xs font-normal text-text-muted">PDF dari pembimbing atau jurnal berlangganan — maks 10.</span>
            </span>
          </button>
          <button
            onClick={prediksiSoal}
            disabled={soalLoading || !text}
            className="flex w-full items-start gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover disabled:opacity-60"
          >
            <Ico n="help" className="mt-0.5 size-4 shrink-0" />
            <span>
              Prediksi Soal Sidang
              <span className="mt-0.5 block text-xs font-normal text-text-muted">Daftar pertanyaan &amp; jawaban dalam bentuk teks. Ingin berlatih bicara dengan penguji AI? Buka menu Simulasi Sidang.</span>
            </span>
          </button>
          <button
            onClick={tinjauHasil}
            disabled={tinjauLoading}
            title="Catatan revisi per bab: kelebihan, kekurangan & pertanyaan penguji (5 kredit)"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover disabled:opacity-60"
          >
            <Ico n="clipboard" className="size-4 shrink-0" />
            {tinjauLoading ? 'Meninjau…' : 'Tinjau Hasil'}
          </button>
          <button
            onClick={generateAbstrak}
            disabled={abstrakLoading}
            title="Abstrak Indonesia + Inggris (1 kredit)"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover disabled:opacity-60"
          >
            {abstrakLoading ? 'Menyusun…' : 'Abstrak ID+EN'}
          </button>
          <button
            onClick={openSetelan}
            title="Atur NIM, prodi, fakultas, universitas, dan pembimbing untuk halaman muka"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover"
          >
            <Ico n="settings" className="size-4 shrink-0" />
            Data Identitas
          </button>
          <button
            onClick={bukaSetelanNaskah}
            title="Atur jumlah rumusan masalah dan jumlah referensi"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-text-secondary transition-colors hover:bg-bg-surface-hover"
          >
            <Ico n="info" className="size-4 shrink-0" />
            Setelan Naskah
          </button>
        </nav>
      </aside>

      <div className="min-w-0 flex-1 overflow-y-auto">
        {/* Rail chip horizontal (mobile) — paritas referensi */}
        <div className="sticky top-0 z-10 border-b border-border-subtle bg-bg-base lg:hidden">
          {/* Baris progres (mobile) — paritas referensi: "1/5 Bab — bar — 20%" */}
          <div className="flex items-center gap-2 px-3 pt-2">
            <span className="shrink-0 text-[11px] font-semibold text-text-secondary">{nBabSelesai}/5 Bab</span>
            <div
              className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-bg-surface-hover"
              role="progressbar"
              aria-valuenow={pctSelesai}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progres penulisan ${pctSelesai} persen`}
            >
              <div className="h-full rounded-full bg-brand-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pctSelesai}%` }} />
            </div>
            <span className="shrink-0 text-[11px] tabular-nums text-text-muted">{pctSelesai}%</span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {BABS.map((b, i) => {
              const ada = !!proyek?.content?.[b.id];
              const aktif = active === b.id;
              return (
                <button
                  key={b.id}
                  onClick={() => gotoBab(b.id)}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${aktif ? 'bg-brand-primary text-white' : ada ? 'bg-brand-primary/15 text-brand-primary' : 'bg-bg-surface text-text-secondary'}`}
                >
                  BAB {i + 1}{ada ? ' ✓' : ''}
                </button>
              );
            })}
            <button
              onClick={() => gotoBab('pustaka')}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${isPustaka ? 'bg-brand-primary text-white' : 'bg-bg-surface text-text-secondary'}`}
            >
              <Ico n="book" />
              Pustaka ({refs.length})
            </button>
            <Link href="/dashboard/lab-revisi" className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold bg-bg-surface text-text-secondary">
              <Ico n="flask" />
              Revisi
            </Link>
          </div>
        </div>

        {/* Toolbar sticky — paritas referensi: tombol cepat (mobile) + grup utama (grid) */}
        <div className="border-b border-border-subtle bg-bg-base lg:sticky lg:top-0 lg:z-10">
          <div className="flex flex-col gap-2.5 px-3 py-3 lg:flex-row lg:items-center">
            <div className="flex flex-wrap gap-1.5 lg:hidden">
              <button onClick={() => setShowUpload((v) => !v)} className={btnChip}>
                <Ico n="upload" /> Unggah Artikel
              </button>
              <button onClick={prediksiSoal} disabled={soalLoading || !text} className={btnChip} title="Daftar pertanyaan & jawaban dalam bentuk teks. Ingin berlatih bicara dengan penguji AI? Buka menu Simulasi Sidang.">
                <Ico n="help" /> {soalLoading ? 'Menyusun...' : 'Prediksi Soal'}
              </button>
              <button onClick={tinjauHasil} disabled={tinjauLoading} className={btnChip} title="Catatan revisi per bab: kelebihan, kekurangan & pertanyaan penguji (5 kredit)">
                <Ico n="clipboard" /> {tinjauLoading ? 'Meninjau...' : 'Tinjau'}
              </button>
              <Link href={`/dashboard/generate-ppt?proyek=${id}`} className={`${btnChip} inline-flex`} title="Buat slide presentasi (.pptx) di halaman Generate PPT">
                <Ico n="presentation" /> PPT
              </Link>
              <button onClick={cekSitasi} disabled={sitasiLoading} className={btnChip} title="Deteksi sitasi palsu/yatim — GRATIS, tanpa kredit">
                <Ico n="shield" /> {sitasiLoading ? 'Memeriksa...' : 'Cek Sitasi'}
              </button>
              <button onClick={openSetelan} className={btnChip} title="Atur data identitas untuk halaman muka">
                <Ico n="settings" /> Identitas
              </button>
              <button onClick={bukaSetelanNaskah} className={btnChip} title="Atur jumlah rumusan masalah dan jumlah referensi">
                <Ico n="info" /> Setelan Naskah
              </button>
            </div>
            <p className="hidden truncate text-sm font-semibold text-text-secondary xl:block">{proyek?.judul}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:ml-auto lg:flex lg:flex-wrap lg:items-center">
              {text && (
                <button onClick={downloadWord} className={`${btnChip} col-span-2`} title="Unduh naskah (.docx)"><Ico n="download" /> {proyek?.tahap === 'proposal' ? 'Unduh Proposal' : 'Unduh Word'}</button>
              )}
              <button onClick={downloadRis} className={btnChip} title="Berkas .ris berisi referensi proyek untuk diimpor ke Mendeley/Zotero/EndNote — bukan untuk dibuka di Word"><Ico n="download" /> RIS (Mendeley)</button>
              <Link href={`/dashboard/plagiasi?proyek=${id}`} className={`${btnChip} inline-flex`} title="Cek Plagiasi"><Ico n="shield" /> Cek Plagiasi</Link>
              <Link href={`/dashboard/generate-ppt?proyek=${id}`} className={`${btnChip} inline-flex`} title="Buat slide presentasi (.pptx) di halaman Generate PPT">
                <Ico n="presentation" /> PPT
              </Link>
              <button onClick={cekSitasi} disabled={sitasiLoading} className={btnChip} title="Deteksi sitasi palsu/yatim — GRATIS, tanpa kredit">
                <Ico n="shield" /> {sitasiLoading ? 'Memeriksa...' : 'Cek Sitasi'}
              </button>
              <Link href={`/dashboard/simulasi?proyek=${id}`} className={`${btnChip} inline-flex`} title="Latihan sidang lisan dengan penguji AI — halaman Simulasi Sidang">
                <Ico n="help" /> Simulasi Sidang
              </Link>
              <button onClick={openSetelan} className={btnChip} title="Atur NIM, prodi, fakultas, universitas, dan pembimbing untuk halaman muka">
                <Ico n="settings" /> Data Identitas
              </button>
              <button onClick={bukaSetelanNaskah} className={btnChip} title="Atur jumlah rumusan masalah dan jumlah referensi">
                <Ico n="info" /> Setelan Naskah
              </button>
              <select value={nomor} onChange={(e) => setNomor(e.target.value)} className="rounded-lg border border-border-strong bg-bg-surface p-2 text-xs font-semibold text-text-primary" title="Format penomoran sub-bab">
                <option value="angka">Nomor 1.1 / 1.1.1</option>
                <option value="huruf">Nomor A. / 1. / a.</option>
                <option value="angka_huruf">Nomor 1.1 / 1.1.1 / a.</option>
                <option value="tanpa">Tanpa nomor</option>
              </select>
              <select value={studi} onChange={(e) => setStudi(e.target.value)} className="rounded-lg border border-border-strong bg-bg-surface p-2 text-xs font-semibold text-text-primary" title='Berapa studi yang dibahas di "Penelitian Terdahulu". Berlaku saat sub-bab itu ditulis ulang.'>
                {['3', '5', '8', '10', '15', '20', '25', '30', '35', '40', '45', '50'].map((n) => (
                  <option key={n} value={n}>Studi terdahulu: {n}{n === '10' ? ' (bawaan)' : Number(n) <= 8 ? ` (tabel ${n} baris)` : ' (1 paragraf/studi)'}</option>
                ))}
              </select>
              <button onClick={generateAbstrak} disabled={abstrakLoading} className={btnChip} title="Abstrak Indonesia + Inggris (1 kredit)">
                {abstrakLoading ? '...' : 'Abstrak ID+EN'}
              </button>
              <button onClick={sesuaikan} disabled={sesLoading || !proyek?.content?.bab1} className={btnChip} title="Rapikan tujuan, hipotesis, kerangka konsep & Bab III agar sesuai rumusan masalah terbaru">
                <Ico n="sparkles" /> {sesLoading ? 'Menyesuaikan...' : 'Sesuaikan Skripsi'}
              </button>
            </div>
          </div>
        </div>

        {setelanNaskahPanel}

        <div className="mx-auto w-full max-w-3xl space-y-4 p-4 lg:p-8">
          {err && <p className="text-sm text-accent-red">{err}</p>}
          {pesan && <p className="text-sm text-emerald-600 dark:text-emerald-400">{pesan}</p>}
          {job && (job.status === 'menunggu' || job.status === 'berjalan') && (
            <div className="rounded-lg border border-brand-primary/30 bg-brand-primary/5 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-text-primary">
                  {job.status === 'menunggu' ? 'Menunggu antrean…' : 'Memproses di latar belakang…'}
                </span>
                <span className="text-xs tabular-nums text-text-muted">{Math.max(0, Math.min(100, Math.round(job.progress || 0)))}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-surface-hover" role="progressbar" aria-valuenow={Math.round(job.progress || 0)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-brand-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(100, Math.round(job.progress || 0)))}%` }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <p className="text-[11px] text-text-muted">{job.label || 'Memproses...'} — tugas tetap berjalan walau tab ditutup; buka lagi nanti untuk memantau.</p>
                <button onClick={batalJob} className="shrink-0 rounded-md border border-border-strong px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:bg-bg-surface-hover">Batalkan</button>
              </div>
            </div>
          )}
        {needsTopup && (
          <div className="bg-accent-red/10 border border-accent-red/30 rounded-lg p-4 text-sm text-text-primary flex items-center justify-between gap-3">
            <span>Kredit habis. Top-up untuk lanjut generate.</span>
            <Link href="/dashboard/billing" className="bg-brand-primary text-white px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap">Pilih Paket →</Link>
          </div>
        )}
        {/* Disclaimer — teks & toggle Lihat/Tutup persis paritas referensi */}
        <div className="mx-auto mb-0 flex max-w-3xl items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200 sm:px-4 sm:text-xs">
          <div
            id="disclaimer-studio"
            className={discOpen
              ? 'min-w-0 flex-1 sm:flex sm:items-start sm:gap-2'
              : 'min-w-0 flex-1 sm:flex sm:items-start sm:gap-2 truncate sm:overflow-visible sm:whitespace-normal'}
          >
            <span className="mr-1 font-bold sm:mr-0 sm:shrink-0">⚠️ Disclaimer:</span>
            <span>
              Hasil ini adalah DRAFT AWAL yang dibuat AI. Anda wajib mendalami, mengkritisi, memverifikasi fakta/data/referensi, dan merevisi secara menyeluruh. Tanggung jawab atas karya akhir sepenuhnya berada pada Anda — sejalan dengan Permendiknas No. 17 Tahun 2010 tentang Pencegahan dan Penanggulangan Plagiat di Perguruan Tinggi.{' '}
              <Link href="/dashboard/tutorial" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Selengkapnya</Link>
            </span>
          </div>
          <button
            type="button"
            aria-expanded={discOpen}
            aria-controls="disclaimer-studio"
            onClick={() => setDiscOpen((v) => !v)}
            className="-my-2 -mr-2 flex shrink-0 items-center gap-0.5 rounded px-2 py-2 font-semibold sm:hidden"
          >
            {discOpen ? 'Tutup' : 'Lihat'}
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`size-3.5 transition-transform motion-reduce:transition-none ${discOpen ? 'rotate-180' : ''}`} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </div>

        {/* Hint sitasi — paritas referensi */}
        {text && !isPustaka && (
          <div className="mx-auto flex max-w-3xl items-center gap-2 rounded-md border border-brand-primary/30 bg-brand-primary/5 px-3 py-2 text-[11px] leading-relaxed text-text-secondary sm:px-4 sm:text-xs">
            Klik sitasi (Penulis, Tahun) yang bergaris biru untuk melihat kalimat pendukung yang dikutip beserta nomor halamannya.
          </div>
        )}

        {/* Hasil Sesuaikan Skripsi */}
        {sesHasil && (
          <div className="bg-bg-surface border border-brand-primary/30 rounded-xl p-4 text-sm text-text-primary space-y-2">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold text-brand-primary">
                {sesHasil.diterapkan?.length
                  ? `Sesuaikan Skripsi: ${sesHasil.diterapkan.length} bagian diperbarui di naskah.`
                  : 'Sesuaikan Skripsi: belum ada bagian yang bisa ditimpa.'}
              </p>
              <button onClick={() => setSesHasil(null)} className="text-xs text-text-muted hover:text-text-primary">Tutup</button>
            </div>
            {!!sesHasil.diterapkan?.length && (
              <ul className="list-disc pl-5 text-xs text-text-secondary space-y-0.5">
                {sesHasil.diterapkan.map((d: any) => <li key={d.key + d.judul}>{d.judul}</li>)}
              </ul>
            )}
            {!!sesHasil.catatan?.length && (
              <div className="bg-amber-50 dark:bg-amber-400/10 border border-amber-300 dark:border-amber-400/40 rounded-lg p-3 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-bold mb-1">Penyelarasan Bab III yang perlu kamu cek:</p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {sesHasil.catatan.map((c: string, i: number) => <li key={i}>{c}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        {soal && (
          <div className="bg-bg-surface border border-border-subtle rounded-xl p-6 text-sm text-text-primary whitespace-pre-wrap">
            <h3 className="font-bold text-base mb-3 text-brand-primary">Prediksi Soal Sidang</h3>
            {soal}
          </div>
        )}
        {/* Tab Lampiran (Bab VI) */}
        {active === 'lampiran' && !text && (
          <div className="bg-bg-surface border border-border-subtle rounded-xl p-6 space-y-3">
            <h3 className="font-bold text-base text-text-primary">Lampiran</h3>
            <ul className="text-sm text-text-secondary space-y-1 list-disc pl-5">
              {subsLampiran.map((s: string) => <li key={s}>{s}</li>)}
            </ul>
            <p className="text-xs text-text-muted">Isinya diturunkan dari kajian pustaka dan metode artikelmu.</p>
            {!proyek?.content?.bab3 && (
              <p className="text-xs text-text-muted">Bab III belum lengkap. Lampiran tetap bisa dibuat sekarang, tetapi isinya paling tepat bila instrumen di Bab III sudah ada.</p>
            )}
            <button onClick={() => jalankanGenerate()} disabled={loading || jobAktif} className="bg-brand-primary text-white px-5 py-2.5 rounded-lg text-sm font-bold disabled:opacity-50">
              {loading ? 'Membuat…' : 'Generate Lampiran'}
            </button>
            {lampiranFotoPanel}
          </div>
        )}

        {/* Kartu "Referensi Terverifikasi" DIHAPUS — tidak ada di mantrariset.
            Klik sitasi di naskah → modal "Bukti Kutipan" (lihat render di bawah). */}

        {outline?.bab2?.subs?.some((s: string) => /hipotesis/i.test(s)) && active === 'bab2' && text && !/hipotesis/i.test(text) && (
          <div className="bg-amber-50 dark:bg-amber-400/10 border border-amber-300 dark:border-amber-400/40 rounded-lg p-4 text-xs text-amber-900 dark:text-amber-200">
            <strong>Penelitianmu belum punya Hipotesis.</strong> Sub-bab Hipotesis sudah ada di kerangka tetapi belum ditulis. Generate bab ini supaya lengkap — penguji hampir selalu menanyakannya pada penelitian kuantitatif.
          </div>
        )}

        {/* Naskah: SATU dokumen penuh (paritas referensi) — semua bab yang sudah ada,
            Lampiran, dan Daftar Pustaka dirender menerus dalam satu "kertas". */}
        {adaIsi && (
          <div className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-2">
            <span className="mr-auto text-xs text-text-muted">Tampilan naskah:</span>
            <button onClick={() => setTampilWord(false)} className={`${btnChip} ${!tampilWord ? 'border-brand-primary bg-brand-primary text-white hover:bg-brand-primary' : ''}`} title="Render draf studio (bisa diklik untuk menyunting)">
              Draf
            </button>
            <button onClick={() => muatWordPreview()} disabled={wordLoading} className={`${btnChip} ${tampilWord ? 'border-brand-primary bg-brand-primary text-white hover:bg-brand-primary' : ''}`} title="Naskah final persis seperti berkas Word yang diunduh">
              {wordLoading ? 'Menyiapkan…' : 'Hasil Word'}
            </button>
            {tampilWord && (
              <button onClick={() => muatWordPreview(true)} disabled={wordLoading} className={btnChip} title="Ambil ulang setelah naskah berubah">
                Muat ulang
              </button>
            )}
          </div>
        )}
        {wordErr && <p className="mx-auto mb-2 max-w-3xl text-xs text-accent-red">{wordErr}</p>}
        {adaIsi && (
          <div id="dapus" className="mx-auto max-w-3xl rounded-md border border-border-subtle bg-white p-4 text-sm text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_2px_8px_rgba(15,23,42,0.06)] sm:p-8 lg:p-14 dark:bg-bg-surface dark:text-text-primary" style={{ fontFamily: "'Times New Roman', Georgia, serif" }}>
            {tampilWord && (
              <>
                <style>{`
                  .naskah-word { font-family: 'Times New Roman', Georgia, serif; font-size: 15px; line-height: 1.6; color: inherit; }
                  .naskah-word h1 { font-size: 1.25rem; font-weight: 700; text-align: center; margin: 1.6rem 0 0.8rem; }
                  .naskah-word h2 { font-size: 1.05rem; font-weight: 700; margin: 1.2rem 0 0.5rem; }
                  .naskah-word h3, .naskah-word h4 { font-size: 1rem; font-weight: 700; margin: 1rem 0 0.4rem; }
                  .naskah-word p { margin: 0 0 0.75rem; text-align: justify; }
                  .naskah-word table { border-collapse: collapse; width: 100%; margin: 0.75rem 0; font-size: 13px; }
                  .naskah-word td, .naskah-word th { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; }
                  .naskah-word img { max-width: 100%; height: auto; display: block; margin: 0.75rem auto; }
                  .naskah-word ul, .naskah-word ol { margin: 0 0 0.75rem 1.25rem; }
                  .naskah-word a { color: #1d4ed8; text-decoration: underline; }
                `}</style>
                <div className="naskah-word" dangerouslySetInnerHTML={{ __html: wordHtml }} />
                <p className="mt-4 border-t border-border-subtle pt-3 font-sans text-[11px] text-text-muted">
                  Pratinjau ini dihasilkan dari berkas Word yang sama dengan tombol Unduh Word. Nomor halaman serta Daftar Isi/Tabel/Gambar otomatis dimutakhirkan Word saat berkas dibuka (Update Field).
                </p>
              </>
            )}
            {!tampilWord && (
              <>
            {/* Banner penyelesaian (paritas referensi) — muncul saat kelima bab lengkap. */}
            {nBabSelesai >= 5 && (
              <div className="mb-6 rounded-lg border border-brand-primary/40 bg-brand-primary/5 p-4 text-center font-sans sm:p-6">
                <p className="text-lg" aria-hidden>🎉🥳🎊</p>
                <h3 className="mt-2 text-lg font-bold text-text-primary">Selamat! Penelitian Anda sudah selesai 🎓✨</h3>
                <p className="mt-1 text-sm text-text-secondary">Semua bab sudah lengkap. Lanjut siapkan presentasi atau latihan sidang? 💪</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Link href={`/dashboard/generate-ppt?proyek=${id}`} className={`${btnChip} inline-flex`} title="Buat slide presentasi (.pptx) di halaman Generate PPT">
                    <Ico n="presentation" /> Buat PPT 📊
                  </Link>
                  <button onClick={prediksiSoal} disabled={soalLoading} className={btnChip} title="Daftar pertanyaan & jawaban dalam bentuk teks">
                    <Ico n="help" /> {soalLoading ? 'Menyusun...' : 'Buat Pertanyaan Sidang 🎤'}
                  </button>
                </div>
              </div>
            )}
            {frontMatter}
            {!!abstrakTeks.trim() && (
              <section id="abstrak" className="mt-8 scroll-mt-20 border-t border-border-subtle pt-8">
                <h2 className="mb-3 text-center text-lg font-bold">ABSTRAK</h2>
                <div className="whitespace-pre-wrap text-justify leading-relaxed">{abstrakTeks.replace(/^\s*={2,}\s*ABSTRACT\s*={2,}\s*[\s\S]*$/i, '').trim()}</div>
              </section>
            )}
            {!!abstractTeks.trim() && (
              <section id="abstract" className="mt-8 scroll-mt-20 border-t border-border-subtle pt-8">
                <h2 className="mb-3 text-center text-lg font-bold">ABSTRACT</h2>
                <div className="whitespace-pre-wrap text-justify leading-relaxed">{abstractTeks}</div>
              </section>
            )}

            {babIsi.map((b) => (
              <section key={b.id} id={b.id} className="group relative mt-8 scroll-mt-20 border-t border-border-subtle pt-8 first:mt-0 first:border-t-0 first:pt-0">
                {/* Sebagian naskah lama tidak menyimpan baris judul bab. Tampilkan
                    judul dari outline agar dokumen penuh tetap rapi seperti referensi. */}
                {!/^\s*BAB\s+[IVX0-9]+/im.test(String(proyek?.content?.[b.id] || '')) && (
                  <h2 className="mb-3 text-center text-lg font-bold">{labelBab(b.id).toUpperCase()}</h2>
                )}
                {renderDoc(String(proyek?.content?.[b.id] || ''), b.id)}
                {panelSaranData(b.id)}
                <div className="mt-8 flex flex-col items-center gap-2 text-center">
                  <p className="text-xs text-text-secondary">Datanya salah atau hasilnya kurang tepat? Bab ini bisa ditulis ulang dari awal.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button onClick={() => tulisUlang(b.id)} disabled={loading || jobAktif} className={btnUtil}>
                      {loading && active === b.id ? 'Menggenerate...' : 'Generate Ulang Bab Ini'}
                    </button>
                    <button onClick={() => openTambahSubBab(b.id)} disabled={loading || jobAktif} className={btnUtil}>
                      Tambah Sub-bab
                    </button>
                  </div>
                </div>
              </section>
            ))}

            {!!lampiranTeks.trim() && (
              <section id="lampiran" className="group relative mt-8 scroll-mt-20 border-t border-border-subtle pt-8">
                {!/^\s*(LAMPIRAN|BAB\s+VI)/im.test(lampiranTeks) && (
                  <h2 className="mb-3 text-center text-lg font-bold">LAMPIRAN</h2>
                )}
                {renderDoc(lampiranTeks, 'lampiran')}
                {lampiranFotoPanel}
                <div className="mt-8 flex flex-col items-center gap-2 text-center">
                  <p className="text-xs text-text-secondary">Isi Lampiran bisa ditulis ulang tanpa memotong kredit.</p>
                  <button onClick={() => tulisUlang('lampiran')} disabled={loading || jobAktif} className={btnUtil}>
                    {loading && active === 'lampiran' ? 'Menggenerate...' : 'Generate Ulang Lampiran'}
                  </button>
                </div>
              </section>
            )}

            <section id="pustaka" className="group relative mt-8 scroll-mt-20 border-t border-border-subtle pt-8">
              <h2 className="mb-1 text-center text-lg font-bold">DAFTAR PUSTAKA</h2>
              <p className="mb-3 text-center text-xs text-text-muted">Klik sitasi biru di naskah untuk melompat ke entri ini.</p>
              <div className="mb-4 flex justify-center font-sans">
                <button onClick={downloadRis} className={btnChip} title="Unduh referensi yang dikutip di daftar ini (.ris) — tinggal impor ke Mendeley/Zotero">
                  <Ico n="download" /> Unduh RIS (Mendeley/Zotero)
                </button>
              </div>
              {refs.length === 0 && <p className="text-center text-sm text-text-muted">Belum ada referensi. Unggah artikel sendiri atau generate bab dulu.</p>}
              <div className="space-y-2">
                {refs.map((r: any, i: number) => (
                  <div key={i} id={refId(r, i)} className="scroll-mt-24 text-xs leading-relaxed">
                    <span className="font-bold">{r.authors} ({r.year}). </span>
                    <span>{r.title}. </span>
                    {r.jurnal && <span className="italic">{r.jurnal}. </span>}
                    {r.sumber === 'unggahan' && <span className="font-semibold text-brand-primary">[diunggah: {r.file}] </span>}
                    {r.doi && <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer" className="text-brand-primary">DOI</a>}
                    {!r.doi && r.url && <a href={r.url} target="_blank" rel="noreferrer" className="break-all text-brand-primary">{r.url}</a>}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-center">
                <button onClick={() => setShowUpload(true)} className="rounded-lg border border-dashed border-brand-primary/50 bg-brand-primary/5 px-4 py-2 text-xs font-semibold text-brand-primary hover:bg-brand-primary/10">+ Unggah Artikel Sendiri</button>
              </div>
            </section>
              </>
            )}
          </div>
        )}

        {/* Sumber Data Bab IV — wajib sebelum generate (guardrail "no data → no Bab IV") */}
        {active === 'bab4' && !isPustaka && (
          <div className="mt-10 border border-border-subtle rounded-lg bg-bg-surface p-4 text-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-text-primary">Data Bab IV <span className="font-normal text-text-muted">(wajib sebelum generate)</span></h3>
              {kesiapan?.siap && (
                <span className="text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full">Terpasang{kesiapan?.jenis ? ` · ${kesiapan.jenis}` : ''}</span>
              )}
            </div>
            {/* Kuantitatif/campuran: Olah Data otomatis (SPSS) — angka deterministik, bukan AI */}
            {!bab4Kualitatif && (
            <div className="space-y-2 rounded-lg border border-brand-primary/30 bg-brand-primary/5 p-3">
              <p className="font-bold text-text-primary">Olah Data otomatis (SPSS) <span className="font-normal text-text-muted">— 3 kredit</span></p>
              <p className="text-text-secondary">Unggah data mentah (.xlsx/.csv berisi kolom X1…, X2…, Y…). Sistem menghitung deskriptif, validitas, reliabilitas, asumsi klasik, dan regresi secara deterministik, lalu langsung menjadikannya data Bab IV — tanpa dikarang AI.</p>
              <div className="flex items-center gap-2 flex-wrap">
                <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setOlahFile(e.target.files?.[0] || null); setOlahMsg(null); }} className="block w-full text-[11px] text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand-primary file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:opacity-90 sm:w-auto" />
                <button onClick={olahSpssBab4} disabled={!olahFile || olahLoading} className="bg-brand-primary text-white px-4 py-2 rounded-lg font-bold disabled:opacity-50">{olahLoading ? 'Menghitung...' : 'Olah Data otomatis'}</button>
              </div>
              {olahMsg && <p className={`text-[11px] ${olahMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent-red'}`}>{olahMsg.text}</p>}
            </div>
            )}
            {bab4Kualitatif && (
            <div className="space-y-1 rounded-lg border border-brand-primary/30 bg-brand-primary/5 p-3">
              <p className="font-bold text-text-primary">Data Bab IV kualitatif (transkrip &amp; analisis tema)</p>
              <p className="text-text-secondary">{bab4Petunjuk || 'Tempel transkrip wawancara/observasi dan catatan analisis tema sebagai data Bab IV.'}</p>
            </div>
            )}

            {tabulasiAda ? (
              <div className="space-y-2">
                <p className="text-text-secondary">Angka Bab IV diambil <b>persis</b> dari data ini (hasil uji, koefisien, hipotesis) — tanpa mengarang angka lain.</p>
                <pre className="max-h-32 overflow-auto bg-bg-base border border-border-subtle rounded p-2 text-[11px] text-text-muted whitespace-pre-wrap">{String(proyek?.content?.tabulasi || '').slice(0, 1200)}</pre>
                <div className="flex items-center gap-2 flex-wrap">
                  <input id="tab-ganti" type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { const f = e.target.files?.[0] || null; if (f) { setTabFile(f); setTabMsg(null); } }} className="hidden" />
                  <button onClick={() => document.getElementById('tab-ganti')?.click()} disabled={tabLoading} className="rounded-md border border-border-strong px-3 py-1.5 font-semibold text-text-primary disabled:opacity-50">Ganti file</button>
                  <button onClick={hapusTabulasi} disabled={tabLoading} className="rounded-md border border-border-strong px-3 py-1.5 font-semibold text-accent-red disabled:opacity-50">{tabLoading ? 'Memproses…' : 'Hapus'}</button>
                  {tabFile && (
                    <button onClick={kirimTabulasi} disabled={tabLoading} className="rounded-md bg-brand-primary text-white px-3 py-1.5 font-bold disabled:opacity-50">{tabLoading ? 'Menyimpan…' : `Simpan ${tabFile.name}`}</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-text-secondary">{bab4NonAngka ? 'Tempel/masukkan transkrip wawancara, observasi, atau hasil analisis temamu — Bab IV kualitatif dibangun dari data ini. Tanpa data, Bab IV tidak bisa digenerate.' : 'Punya tabel hasil dari SPSS/Excel, atau ingin menempel/mengunggah hasilnya? Bab IV memakai angka aslimu. Tanpa data, Bab IV tidak bisa digenerate — angka hasil penelitian tidak boleh dikarang AI.'}</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={() => setDlgData(true)} className="border border-border-strong text-text-primary px-4 py-2 rounded-lg text-xs font-bold">{bab4JudulData}</button>
                </div>
              </div>
            )}
            {tabMsg && <p className={`text-[11px] ${tabMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent-red'}`}>{tabMsg.text}</p>}
          </div>
        )}

        {/* Footer "Mulai Generate" — muncul hanya bila bab aktif belum punya isi.
            Bab yang sudah ada punya footer "Generate Ulang Bab Ini" di dalam kertas. */}
        {!isPustaka && !text && active !== 'lampiran' && (
          <div className="mt-10 flex flex-col items-center gap-2 text-center">
            <p className="text-sm text-text-secondary">Bab belum dibuat.</p>
                {active === 'bab4' && (
                  <p className="max-w-xl text-xs text-text-muted">
                    {bab4ButuhData
                      ? <>Bab IV memerlukan {bab4NonAngka ? 'data penelitian (transkrip/analisis tema)' : 'hasil olah data'}. Klik <button onClick={() => setDlgData(true)} className="font-bold text-brand-primary underline">{bab4JudulData}</button> — Bab IV tidak boleh dikarang tanpa data.</>
                      : <>Sumber data Bab IV sudah terpasang ({kesiapan?.jenis || 'data'}). Siap digenerate.</>}
                  </p>
                )}
                {bab5ButuhBab4 && (
                  <p className="max-w-xl text-xs text-text-muted">
                    Bab V (Penutup) memerlukan <button onClick={() => setActive('bab4')} className="font-bold text-brand-primary underline">Bab IV</button> yang sudah digenerate — simpulan dan saran bersumber dari temuan Bab IV.
                  </p>
                )}
                {bab4ButuhData && (
                  <button onClick={() => setDlgData(true)} className="inline-flex items-center gap-2 rounded-lg border border-brand-primary px-5 py-2.5 text-sm font-bold text-brand-primary">
                    {bab4JudulData}
                  </button>
                )}
                <label className="inline-flex items-center gap-2 text-xs text-text-muted">
                  <input type="checkbox" checked={modeAntrean} onChange={(e) => setModeAntrean(e.target.checked)} className="accent-brand-primary" />
                  Proses di latar belakang (antrean) — tetap jalan walau tab ditutup
                </label>
                <button onClick={mulaiGenerate} disabled={loading || jobAktif || bab4ButuhData || bab5ButuhBab4} title={bab4ButuhData ? 'Bab IV butuh data dulu' : bab5ButuhBab4 ? 'Bab V butuh Bab IV dulu' : undefined} className="inline-flex items-center gap-2 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" /></svg>
                  {jobAktif ? 'Diproses di antrean...' : loading ? 'Menggenerate...' : 'Mulai Generate'}
                </button>
          </div>
        )}

        {/* Unggah Artikel Sendiri — panel biru di bawah naskah (seperti referensi) */}
        {showUpload && (
          <div className="-mx-4 lg:-mx-8 border-t border-brand-primary/30 bg-brand-primary/5 px-4 py-3 lg:px-8">
            <div className="mx-auto max-w-3xl space-y-2">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="font-bold text-base text-brand-primary">Unggah Artikel Sendiri</h3>
                <button onClick={() => { setShowUpload(false); setUpMsg(null); }} className="ml-auto text-xs font-semibold text-text-secondary hover:underline">Tutup</button>
              </div>
              <p className="text-xs text-text-secondary">PDF dari pembimbing atau jurnal berlangganan — maks 10. Metadatanya (penulis, tahun, judul, DOI) dicocokkan ke Crossref lalu masuk Daftar Pustaka proyekmu.</p>
              <input
                type="file"
                accept=".pdf,.docx"
                onChange={(e) => { setUpFile(e.target.files?.[0] || null); setUpMsg(null); }}
                className="block w-full text-xs text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand-primary file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:opacity-90"
              />
              <button onClick={kirimArtikel} disabled={!upFile || upLoading} className="bg-brand-primary text-white px-5 py-2.5 rounded-lg text-sm font-bold disabled:opacity-50">
                {upLoading ? 'Membaca & mencocokkan…' : 'Tambahkan ke Daftar Pustaka'}
              </button>
              {upMsg && (
                <p className={`text-xs ${upMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent-red'}`}>{upMsg.text}</p>
              )}
              {upMsg?.ok && (
                <p className="text-[11px] text-text-muted">Sumber baru tersimpan. Klik <b>Tambah Sitasi</b> untuk menyisipkan sitasinya ke naskah.</p>
              )}
            </div>
          </div>
        )}

        {/* Modal: Setelan Naskah — data identitas halaman muka (gratis) */}
        {showSetelan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { if (!idLoading) setShowSetelan(false); }}>
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-base text-text-primary">Data Identitas</h3>
                <button onClick={() => setShowSetelan(false)} disabled={idLoading} className="rounded p-1 text-xs font-semibold text-text-muted hover:bg-bg-surface-hover disabled:opacity-50">Tutup</button>
              </div>
              <p className="mb-3 text-xs text-text-secondary">Data ini mengisi sampul, Kata Pengantar, dan lembar persetujuan/pengesahan/pernyataan pada dokumen penuh. Tidak memakai kredit.</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {([
                  ['nama', 'Nama penulis', 'mis. JARSYAH', true],
                  ['nim', 'NIM', 'mis. 202012345', false],
                  ['jurusan', 'Program Studi', 'mis. Manajemen', false],
                  ['fakultas', 'Fakultas', 'mis. Ekonomi dan Bisnis', false],
                  ['kampus', 'Universitas', 'mis. Universitas Tridinanti', true],
                  ['pembimbing', 'Dosen Pembimbing', 'mis. Dr. Nama Pembimbing, M.M.', true],
                  ['kota', 'Kota', 'mis. Palembang', false],
                  ['tahun', 'Tahun', 'mis. 2026', false],
                ] as [keyof typeof idForm, string, string, boolean][]).map(([k, label, ph, lebar]) => (
                  <label key={k} className={`block text-xs font-semibold text-text-primary ${lebar ? 'sm:col-span-2' : ''}`}>
                    {label}
                    <input
                      value={idForm[k]}
                      onChange={(e) => setIdForm((f) => ({ ...f, [k]: e.target.value }))}
                      placeholder={ph}
                      className="mt-1 w-full rounded-lg border border-border-strong bg-bg-surface p-2 text-sm font-normal text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                  </label>
                ))}
              </div>
              {idErr && <p className="mt-2 text-xs text-accent-red">{idErr}</p>}
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setShowSetelan(false)} disabled={idLoading} className="rounded-lg border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary hover:bg-bg-surface-hover disabled:opacity-50">Batal</button>
                <button onClick={simpanIdentitas} disabled={idLoading} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                  {idLoading ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Tambah Sub-bab (paritas referensi) */}
        {showSubBab && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { if (!sbLoading) setShowSubBab(false); }}>
            <div className="w-full max-w-lg rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-base text-text-primary">Tambah Sub-bab</h3>
                <button onClick={() => setShowSubBab(false)} disabled={sbLoading} className="rounded p-1 text-xs font-semibold text-text-muted hover:bg-bg-surface-hover disabled:opacity-50">Tutup</button>
              </div>
              <p className="mb-3 text-xs text-text-secondary">Sisipkan sub-bab baru di akhir bab. Nomornya dibuat otomatis dan naskah lama tidak diubah.</p>

              <label className="mb-1 block text-xs font-semibold text-text-primary">Bab tujuan</label>
              <select value={sbBab} onChange={(e) => setSbBab(e.target.value)} className="mb-3 w-full rounded-lg border border-border-strong bg-bg-surface p-2 text-sm font-semibold text-text-primary">
                {BABS.filter((b) => b.id !== 'lampiran').map((b) => (
                  <option key={b.id} value={b.id} disabled={!proyek?.content?.[b.id]}>{labelBab(b.id)}{proyek?.content?.[b.id] ? '' : ' (belum digenerate)'}</option>
                ))}
              </select>

              <label className="mb-1 block text-xs font-semibold text-text-primary">Judul sub-bab</label>
              <input
                value={sbJudul}
                onChange={(e) => setSbJudul(e.target.value)}
                maxLength={120}
                placeholder="mis. Analisis Tambahan Kompensasi"
                className="mb-3 w-full rounded-lg border border-border-strong bg-bg-surface p-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
              />

              <label className="mb-1 block text-xs font-semibold text-text-primary">Isi (opsional — ketik sendiri, gratis)</label>
              <textarea
                value={sbIsi}
                onChange={(e) => setSbIsi(e.target.value)}
                rows={4}
                placeholder="Kosongkan bila ingin ditulis AI (centang di bawah)."
                className="mb-3 w-full resize-y rounded-lg border border-border-strong bg-bg-surface p-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
              />

              <label className="mb-2 flex items-start gap-2 text-xs text-text-primary">
                <input type="checkbox" checked={sbTulis} onChange={(e) => setSbTulis(e.target.checked)} className="mt-0.5 accent-brand-primary" disabled={!!sbIsi.trim()} />
                <span>
                  Tulis isinya dengan AI <span className="font-semibold text-brand-primary">(1 kredit)</span> — diabaikan bila isi sudah diketik di atas.
                </span>
              </label>
              {sbTulis && !sbIsi.trim() && (
                <input
                  value={sbArahan}
                  onChange={(e) => setSbArahan(e.target.value)}
                  placeholder="Arahan singkat untuk AI (opsional)"
                  className="mb-2 w-full rounded-lg border border-border-strong bg-bg-surface p-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              )}

              {sbErr && <p className="mb-2 text-xs text-accent-red">{sbErr}</p>}
              <div className="mt-1 flex justify-end gap-2">
                <button onClick={() => setShowSubBab(false)} disabled={sbLoading} className="rounded-lg border border-border-strong bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary hover:bg-bg-surface-hover disabled:opacity-50">Batal</button>
                <button onClick={tambahSubBab} disabled={sbLoading || !sbJudul.trim()} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                  {sbLoading ? (sbTulis && !sbIsi.trim() ? 'Menulis...' : 'Menyisipkan...') : 'Tambah Sub-bab'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Bukti Kutipan — paritas mantrariset (klik sitasi di naskah) */}
        {bukti && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setBukti(null)}>
            <div className="w-full max-w-lg rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-bold text-base text-text-primary">Bukti Kutipan</h3>
                <button onClick={() => setBukti(null)} className="rounded p-1 text-xs font-semibold text-text-muted hover:bg-bg-surface-hover">Tutup</button>
              </div>
              <p className="text-sm font-bold text-text-primary">{bukti.authors} ({bukti.year})</p>
              <p className="mt-1 text-sm text-text-secondary">
                {bukti.title}.{' '}
                {bukti.jurnal && <span className="italic">{bukti.jurnal}.</span>}
              </p>
              {bukti.sumber === 'unggahan' && (
                <p className="mt-2 text-xs text-brand-primary font-semibold">Artikel yang kamu unggah sendiri ({bukti.file})</p>
              )}
              {bukti.doi && (
                <a href={`https://doi.org/${bukti.doi}`} target="_blank" rel="noreferrer" className="mt-3 inline-block break-all text-sm text-brand-primary underline">
                  doi.org/{bukti.doi}
                </a>
              )}
              {!bukti.doi && !bukti.url && (
                <div className="mt-3 rounded-lg border border-amber-300 dark:border-amber-400/40 bg-amber-50 dark:bg-amber-400/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                  Referensi ini belum memiliki tautan DOI. Periksa keasliannya lewat{' '}
                  <a
                    href={`https://scholar.google.com/scholar?q=${encodeURIComponent(`${bukti.title || ''} ${bukti.authors || ''}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    Google Scholar
                  </a>
                  .
                </div>
              )}
              {!bukti.doi && bukti.url && (
                <a href={bukti.url} target="_blank" rel="noreferrer" className="mt-3 inline-block break-all text-sm text-brand-primary underline">
                  {bukti.url}
                </a>
              )}
              <div className="mt-5 flex justify-end">
                <button
                  onClick={() => {
                    const i = refs.indexOf(bukti);
                    setBukti(null);
                    setActive('pustaka');
                    if (i >= 0) setTimeout(() => document.getElementById(refId(bukti, i))?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
                  }}
                  className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white hover:opacity-90"
                >
                  Buka di tab Pustaka
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Tinjau Hasil */}
        {tinjau && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setTinjau(null)}>
            <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-lg text-text-primary">Tinjau Hasil</h3>
                <button onClick={() => setTinjau(null)} className="rounded p-1 text-text-muted hover:bg-bg-surface-hover">✕</button>
              </div>
              <div className="space-y-4 text-sm">
                <div>
                  <p className="mb-1 font-semibold text-emerald-700 dark:text-emerald-300">Kelebihan</p>
                  <ul className="list-disc space-y-1 pl-5 text-text-primary">{tinjau.kelebihan.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                </div>
                <div>
                  <p className="mb-1 font-semibold text-amber-700 dark:text-amber-300">Kekurangan</p>
                  <ul className="list-disc space-y-1 pl-5 text-text-primary">{tinjau.kekurangan.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                </div>
                <div>
                  <p className="mb-1 font-semibold text-brand-primary">Pertanyaan Penelitian (kemungkinan diajukan penguji)</p>
                  <ul className="list-disc space-y-1 pl-5 text-text-primary">{tinjau.pertanyaan.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                </div>
                <p className="mt-4 text-[11px] text-text-muted">Tinjauan AI berdasarkan draf saat ini — untuk persiapan bimbingan &amp; sidang.</p>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Cek Sitasi */}
        {sitasiOpen && sitasi && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setSitasiOpen(false)}>
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-bold text-base text-text-primary">Cek Sitasi</h3>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-brand-primary/10 px-2.5 py-1 text-[11px] font-bold text-brand-primary">GRATIS</span>
                  <button onClick={() => setSitasiOpen(false)} className="rounded p-1 text-text-muted hover:bg-bg-surface-hover">✕</button>
                </div>
              </div>

              <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-bg-surface-hover p-2">
                  <div className="text-lg font-bold text-text-primary">{sitasi.total}</div>
                  <div className="text-[11px] text-text-secondary">total sitasi</div>
                </div>
                <div className="rounded-lg bg-emerald-500/10 p-2">
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{sitasi.nyata}</div>
                  <div className="text-[11px] text-text-secondary">nyata ✓</div>
                </div>
                <div className="rounded-lg bg-accent-red/10 p-2">
                  <div className="text-lg font-bold text-accent-red">{sitasi.perluDitinjau}</div>
                  <div className="text-[11px] text-text-secondary">perlu ditinjau</div>
                </div>
              </div>

              {sitasi.catatan && <p className="mb-3 text-xs text-text-muted">{sitasi.catatan}</p>}

              {sitasi.semuaCocok && !sitasi.catatan ? (
                <p className="flex items-start gap-2 text-sm text-text-primary">
                  <span className="text-emerald-600">✓</span> Semua sitasi cocok dengan referensi nyata di daftar pustakamu. Aman.
                </p>
              ) : sitasi.perluDitinjau > 0 ? (
                <>
                  <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-400/40 bg-amber-50 dark:bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    <span className="shrink-0">⚠️</span>
                    <span>
                      <b>Sitasi &quot;yatim&quot;</b> = tidak ada di daftar referensi nyata proyek. Kemungkinan dikarang AI, atau teori klasik tanpa entri Daftar Pustaka. Tinjau: ganti manual atau hapus.
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {sitasi.temuan.filter((t: any) => t.status === 'yatim').map((t: any, i: number) => (
                      <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${t.saran ? 'border-amber-300 dark:border-amber-400/40 bg-amber-50 dark:bg-amber-400/10' : 'border-accent-red/30 bg-accent-red/5'}`}>
                        <p className="font-semibold text-text-primary">{t.raw}</p>
                        <p className="text-xs text-text-secondary">
                          {t.saran
                            ? <>Ada di Crossref tapi belum ada di Daftar Pustakamu — mis. {t.saran.title} ({t.saran.year})</>
                            : 'Tidak ditemukan di Crossref maupun daftar pustakamu — cek manual (bisa sumber institusi/teori klasik yang tak punya entri).'}
                        </p>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}

              {sitasi.nyata > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-text-secondary">Lihat {sitasi.nyata} sitasi nyata</summary>
                  <ul className="mt-2 space-y-1.5">
                    {sitasi.temuan.filter((t: any) => t.status === 'nyata').map((t: any, i: number) => (
                      <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${t.dukungan === 'lemah' ? 'border-amber-300 dark:border-amber-400/40 bg-amber-50 dark:bg-amber-400/10' : 'border-emerald-500/30 bg-emerald-500/5'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-text-primary">{t.raw}</span>
                          <span className="shrink-0 text-xs">{t.dukungan === 'lemah' ? '🟡' : '✓'}</span>
                        </div>
                        <p className="text-xs text-text-secondary">{t.rujukan?.title} ({t.rujukan?.year})</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </div>
        )}

        {/* Dialog: Masukkan Hasil Olah Data (guardrail Bab IV — no data → no Bab IV) */}
        {dlgData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDlgData(false)}>
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="font-bold text-lg text-text-primary">{bab4JudulData}</h3>
                <button onClick={() => setDlgData(false)} className="rounded p-1 text-text-muted hover:bg-bg-surface-hover">✕</button>
              </div>
              <p className="mb-4 text-sm text-text-secondary">
                {bab4NonAngka
                  ? <>Bab IV {bab4Kualitatif ? 'kualitatif' : 'campuran (mixed)'} dibangun dari <b>data penelitian</b> (transkrip wawancara/observasi &amp; analisis tema), bukan angka karangan. Tanpa data, Bab IV <b>tidak boleh dikarang</b>. {bab4Petunjuk}</>
                  : <>Bab IV memuat hasil penelitian berupa angka. Tanpa data, Bab IV <b>tidak boleh dikarang</b> — pilih salah satu cara menyiapkan datanya di bawah. Semua angka dihitung sistem secara deterministik, bukan dikarang AI.</>}
              </p>

              <div className={`mb-4 rounded-lg border p-3 text-xs ${kesiapan?.siap ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-amber-400/40 bg-amber-400/10 text-amber-800 dark:text-amber-200'}`}>
                {kesiapan?.siap
                  ? <>Data terpasang ({kesiapan.jenis}) — Bab IV siap digenerate.{kesiapan.ringkas ? ` ${kesiapan.ringkas}` : ''}</>
                  : <>Belum ada data Bab IV.</>}
              </div>

              {/* Aksi 1 — Olah Data SPSS otomatis (kuantitatif/campuran) */}
              {!bab4Kualitatif && (
              <section className="mb-4 rounded-lg border border-border-strong p-4">
                <p className="text-sm font-bold text-text-primary">1. Olah Data SPSS otomatis <span className="font-normal text-text-muted">(3 kredit)</span></p>
                <p className="mt-1 text-xs text-text-secondary">Unggah data mentah (.xlsx/.csv) dengan kolom X1…, X2…, Y… — sistem menghitung deskriptif, validitas, reliabilitas, asumsi klasik, dan regresi, lalu menyimpannya sebagai data Bab IV.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setOlahFile(e.target.files?.[0] || null); setOlahMsg(null); }} className="block w-full text-[11px] text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand-primary file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:opacity-90 sm:w-auto" />
                  <button onClick={olahSpssBab4} disabled={!olahFile || olahLoading} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{olahLoading ? 'Menghitung...' : 'Olah & pakai untuk Bab IV'}</button>
                </div>
                {olahMsg && <p className={`mt-2 text-[11px] ${olahMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent-red'}`}>{olahMsg.text}</p>}
              </section>
              )}

              {/* Aksi 2 — unggah tabel hasil olah data (kuantitatif/campuran) */}
              {!bab4Kualitatif && (
              <section className="mb-4 rounded-lg border border-border-strong p-4">
                <p className="text-sm font-bold text-text-primary">2. Unggah tabel hasil olah data <span className="font-normal text-text-muted">(.xlsx/.csv)</span></p>
                <p className="mt-1 text-xs text-text-secondary">Punya tabel hasil dari SPSS/Excel? Unggah supaya Bab IV menyalin angka aslimu apa adanya.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setTabFile(e.target.files?.[0] || null); setTabMsg(null); }} className="block w-full text-[11px] text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand-primary file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:opacity-90 sm:w-auto" />
                  <button onClick={kirimTabulasi} disabled={!tabFile || tabLoading} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{tabLoading ? 'Membaca...' : 'Pasang untuk Bab IV'}</button>
                </div>
                {tabMsg && <p className={`mt-2 text-[11px] ${tabMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent-red'}`}>{tabMsg.text}</p>}
              </section>
              )}

              {/* Aksi — tempel/unggah data penelitian (utama untuk kualitatif) */}
              <section className="rounded-lg border border-border-strong p-4">
                <p className="text-sm font-bold text-text-primary">{bab4Kualitatif ? '1.' : '3.'} {bab4NonAngka ? 'Tempel / unggah data penelitian (transkrip & analisis tema)' : 'Tempel / unggah hasil olah data'}</p>
                <p className="mt-1 text-xs text-text-secondary">{bab4NonAngka ? 'Tempel transkrip wawancara/observasi atau catatan analisis temamu, atau unggah berkas .pdf/.docx/.txt/.xlsx/.csv.' : 'Tempel tabel hasil (copy dari SPSS, Word, atau Excel) atau unggah berkas .pdf/.docx/.xlsx/.csv/.txt.'}</p>
                <textarea rows={5} value={dataTeks} onChange={(e) => setDataTeks(e.target.value)} placeholder={bab4NonAngka ? 'Tempel transkrip wawancara/observasi atau catatan analisis tema di sini…' : 'Contoh: tabel uji t, koefisien, R², signifikansi …'} className="mt-2 w-full rounded-lg border border-border-strong bg-bg-base p-3 font-mono text-xs text-text-primary" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="file" accept=".pdf,.docx,.xlsx,.xls,.csv,.txt" onChange={(e) => { setDataFile(e.target.files?.[0] || null); setDataMsg(null); }} className="block w-full text-[11px] text-text-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand-primary file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:opacity-90 sm:w-auto" />
                  <button onClick={kirimDataBab4} disabled={dataLoading || (!dataTeks.trim() && !dataFile)} className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{dataLoading ? 'Menyimpan...' : 'Simpan sebagai data Bab IV'}</button>
                </div>
                {dataMsg && <p className={`mt-2 text-[11px] ${dataMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent-red'}`}>{dataMsg.text}</p>}
                {dataBab4Ada && (
                  <button onClick={hapusDataBab4} disabled={dataLoading} className="mt-3 text-[11px] font-semibold text-accent-red hover:underline disabled:opacity-50">Hapus data tempelan</button>
                )}
              </section>

              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button onClick={() => setDlgData(false)} className="rounded-lg border border-border-strong px-4 py-2 text-sm font-bold text-text-primary">Tutup</button>
                <button
                  onClick={() => { setDlgData(false); jalankanGenerate(); }}
                  disabled={!kesiapan?.siap || loading}
                  className="rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  Simpan &amp; Generate Bab IV
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Dialog: Bagan Kerangka Berpikir (Bab II) — paritas referensi */}
        {dlgBagan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDlgBagan(false)}>
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="font-bold text-lg text-text-primary">Bagan Kerangka Berpikir</h3>
                <button onClick={() => setDlgBagan(false)} className="rounded p-1 text-text-muted hover:bg-bg-surface-hover">✕</button>
              </div>
              <p className="mb-4 text-sm text-text-secondary">
                Bab II memuat bagan Kerangka Berpikir. Biarkan AI menyusunkannya dari judulmu, atau gambar sendiri kalau kerangkamu punya bentuk khusus.
              </p>
              {!baganPilihan ? (
                <div className="space-y-3">
                  <button onClick={() => konfirmasiBagan('ai')} className="w-full rounded-lg border border-brand-primary bg-brand-primary/5 p-4 text-left transition-colors hover:bg-brand-primary/10">
                    <p className="text-sm font-bold text-brand-primary">Biarkan AI menyusunkan</p>
                    <p className="mt-1 text-xs text-text-secondary">Bagan dibuat otomatis dari judul &amp; variabel penelitianmu. Masih bisa diubah kapan saja lewat tombol <b>Ubah bagan</b> di Bab II.</p>
                  </button>
                  <button onClick={() => setBaganPilihan('kirim')} className="w-full rounded-lg border border-border-strong p-4 text-left transition-colors hover:bg-bg-surface-hover">
                    <p className="text-sm font-bold text-text-primary">Gambar sendiri bagannya</p>
                    <p className="mt-1 text-xs text-text-secondary">Tulis deskripsi kotak &amp; panah baganmu - mis. {"\u201cBudaya Kerja Digital \u2192 Motivasi Kerja \u2192 Prestasi Kerja, dengan Work Overload sebagai variabel antara\u201d"}.</p>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="text-sm font-semibold text-text-primary" htmlFor="bagan-teks">Deskripsi bagan (kotak &amp; panah)</label>
                  <textarea
                    id="bagan-teks"
                    rows={6}
                    value={baganTeks}
                    onChange={(e) => setBaganTeks(e.target.value)}
                    placeholder="Tulis urutan kotak dan panahnya — AI akan menggambar sesuai deskripsimu."
                    className="w-full rounded-lg border border-border-strong bg-bg-surface p-3 text-sm text-text-primary"
                  />
                  <div className="flex justify-end gap-2">
                    <button onClick={() => { setBaganPilihan(null); setBaganTeks(''); }} className="border border-border-strong rounded-lg px-4 py-2 text-sm font-bold text-text-primary">Kembali</button>
                    <button onClick={() => konfirmasiBagan('kirim')} className="bg-brand-primary text-white rounded-lg px-5 py-2 text-sm font-bold">Kirim &amp; Generate</button>
                  </div>
                </div>
              )}
              {err && <p className="mt-2 text-sm text-accent-red">{err}</p>}
            </div>
          </div>
        )}

        {/* Dialog: Metodologi Penelitian (Bab III) — paritas referensi */}
        {dlgMetode && (() => {
          const metode = String(proyek?.metode || '');
          const kual = /kualitatif/i.test(metode);
          const pustakaOnly = /pustaka/i.test(metode);
          const campuran = /mixed|campuran/i.test(metode);
          const wajib = !kual && !pustakaOnly;
          const judulJumlah = pustakaOnly ? 'Jumlah Sumber Utama' : kual ? 'Jumlah Informan' : 'Jumlah Populasi';
          const tanyaJumlah = pustakaOnly
            ? 'Berapa jumlah sumber utama (buku & artikel) yang akan dianalisis? Angka ini menjadi dasar pembahasan di Bab III.'
            : kual
              ? 'Berapa jumlah informan/partisipan penelitianmu? Angka ini menjadi dasar Subjek Penelitian di Bab III.'
              : 'Berapa total populasi penelitianmu? Angka ini menjadi dasar populasi & perhitungan sampel di Bab III (≥100: rumus Slovin; <100: sampling jenuh tanpa rumus).';
          const desain = campuran ? DESAIN_CAMPURAN : kual ? DESAIN_KUALITATIF : pustakaOnly ? DESAIN_PUSTAKA : DESAIN_KUANTITATIF;
          const alat = kual ? ALAT_KUALITATIF : ALAT_KUANTITATIF;
          const lemeshow = wajib;
          const disabled = wajib && !mTak && !/^\d+$/.test(mPop.trim());
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDlgMetode(false)}>
              <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl bg-bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
                <div className="mb-1 flex items-center gap-2">
                  <h3 className="font-bold text-lg text-text-primary">{judulJumlah}</h3>
                </div>
                <p className="mb-4 text-sm text-text-secondary">{tanyaJumlah}</p>
                <input
                  type="number"
                  min={1}
                  value={mPop}
                  onChange={(e) => setMPop(e.target.value)}
                  placeholder={kual ? 'mis. 12' : pustakaOnly ? 'mis. 25' : 'mis. 285'}
                  disabled={mTak}
                  autoFocus
                  className={`h-11 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm text-text-primary disabled:bg-bg-surface-hover disabled:text-text-muted ${lemeshow ? 'mb-2' : 'mb-4'}`}
                />
                {lemeshow && (
                  <div className="mb-4 rounded-lg border border-border-strong bg-bg-surface-hover p-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-text-primary">
                      <input type="checkbox" checked={mTak} onChange={(e) => setMTak(e.target.checked)} />
                      Populasi tidak diketahui — hitung sampel dengan rumus Lemeshow
                    </label>
                    {mTak && (
                      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                        <label className="space-y-1">
                          <span className="text-text-secondary">Kepercayaan</span>
                          <select value={mKepercayaan} onChange={(e) => setMKepercayaan(e.target.value)} className="h-9 w-full rounded border border-border-strong bg-bg-surface px-2 text-text-primary">
                            <option value="90">90%</option>
                            <option value="95">95%</option>
                            <option value="99">99%</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-text-secondary">Margin error</span>
                          <select value={mMargin} onChange={(e) => setMMargin(e.target.value)} className="h-9 w-full rounded border border-border-strong bg-bg-surface px-2 text-text-primary">
                            <option value="0.10">10%</option>
                            <option value="0.05">5%</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-text-secondary">Proporsi</span>
                          <select value={mProporsi} onChange={(e) => setMProporsi(e.target.value)} className="h-9 w-full rounded border border-border-strong bg-bg-surface px-2 text-text-primary">
                            <option value="0.5">P 0,5</option>
                            <option value="0.3">P 0,3</option>
                            <option value="0.2">P 0,2</option>
                            <option value="0.1">P 0,1</option>
                          </select>
                        </label>
                      </div>
                    )}
                    <p className="mt-2 text-[11px] text-text-muted">95% + 10% + P 0,5 → 97 responden · 95% + 5% + P 0,5 → 385 responden. Perhitungan ditulis lengkap di Bab III.</p>
                  </div>
                )}
                <div className="mb-4 space-y-1.5">
                  <label className="text-sm font-semibold text-text-primary" htmlFor="desain-pen">Jenis / desain penelitian</label>
                  <select id="desain-pen" value={mDesain} onChange={(e) => setMDesain(e.target.value)} className="h-11 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm text-text-primary">
                    <option value="">✨ Sarankan AI (otomatis, sesuai judul)</option>
                    {desain.map((o) => (
                      <option key={o.label} value={o.label}>{o.label} — {o.fokus}</option>
                    ))}
                  </select>
                  <p className="text-xs text-text-muted">
                    {mDesain
                      ? 'Dipakai sebagai fokus metodologismu di Bab III.'
                      : 'Biarkan "Sarankan AI" agar AI memilih yang paling sesuai, atau pilih sendiri.'}
                  </p>
                </div>
                <div className="mb-5 space-y-1.5">
                  <label className="text-sm font-semibold text-text-primary" htmlFor="alat-olah">{kual ? 'Alat bantu analisis' : 'Alat olah data'}</label>
                  <select id="alat-olah" value={mAlat} onChange={(e) => setMAlat(e.target.value)} className="h-11 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm text-text-primary">
                    {alat.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  {mAlat === 'Lainnya' && (
                    <input type="text" value={mAlatLain} onChange={(e) => setMAlatLain(e.target.value)} placeholder="Tulis nama perangkat lunak (mis. GeoGebra, Excel)" className="mt-2 h-11 w-full rounded-lg border border-border-strong bg-bg-surface px-3 text-sm text-text-primary" />
                  )}
                  <p className="text-xs text-text-muted">Bagian Teknik Analisis Data menyesuaikan alat ini.</p>
                </div>
                {err && <p className="mb-2 text-sm text-accent-red">{err}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                  <button onClick={() => konfirmasiMetodologi(true)} className="border border-border-strong rounded-lg px-4 py-2.5 text-sm font-bold text-text-primary">Lewati</button>
                  <button onClick={() => konfirmasiMetodologi(false)} disabled={disabled} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                    <Ico n="sparkles" /> Generate Bab III Metodologi
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {showDisc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-bg-surface border border-border-subtle rounded-2xl max-w-md w-full p-6 text-center space-y-3">
              <h2 className="font-bold text-text-primary">⚠️ Perhatian</h2>
              <p className="text-sm text-text-secondary">Hasil ini adalah <strong>DRAF AWAL</strong> AI. Wajib didalami, dikritisi, diverifikasi fakta/data/referensinya, dan direvisi menyeluruh — tanggung jawab karya akhir ada pada Anda (Permendiknas No. 17/2010). <Link href="/dashboard/tutorial" className="text-brand-primary underline">Selengkapnya</Link></p>
              <button onClick={closeDisc} className="bg-brand-primary text-white px-6 py-2.5 rounded-lg text-sm font-bold">Saya mengerti</button>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

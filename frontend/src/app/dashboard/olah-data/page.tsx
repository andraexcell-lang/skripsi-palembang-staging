"use client";

import { aiGenerate, apiGet, apiPost, apiDelete, apiUpload, apiDownloadOlah, apiDownloadOlahProyek, isInsufficientCredits } from "@/lib/api";
import { siarkanJob, langgananJob } from "@/lib/notifjob";
import CreditBadge from "@/components/CreditBadge";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import Link from "next/link";

/*
 * Halaman Olah Data — paritas UI mantrariset.com/dashboard/member/olah-data.
 * Tujuh kartu fitur (urutan, judul, tag, dan harga mengikuti referensi) lalu
 * tiap kartu membuka form di tempat yang sama dengan tautan "Pilih fitur lain".
 * Angka analisis tetap dihitung mesin deterministik backend; narasi oleh AI.
 */

type ToolId = "transkripsi" | "spss" | "smartpls" | "eviews" | "kualitatif" | "dokumen" | "visual";

/* ————— Ikon garis (tanpa dependensi) ————— */
function Garis({ children, size = 20, className = "" }: { children: ReactNode; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>
  );
}
const IcMic = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><line x1="12" y1="19" x2="12" y2="22" /><line x1="8" y1="22" x2="16" y2="22" /></Garis>
);
const IcChart = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></Garis>
);
const IcNetwork = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></Garis>
);
const IcTrend = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" /></Garis>
);
const IcUsers = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></Garis>
);
const IcBook = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></Garis>
);
const IcVideo = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" /></Garis>
);
const IcDoc = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></Garis>
);
const IcUpload = ({ size = 18 }: { size?: number }) => (
  <Garis size={size}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></Garis>
);
const IcPlay = ({ size = 18 }: { size?: number }) => (
  <Garis size={size}><polygon points="5 3 19 12 5 21 5 3" /></Garis>
);
const IcArrowLeft = ({ size = 16 }: { size?: number }) => (
  <Garis size={size}><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></Garis>
);
const IcChevron = ({ size = 16, className = "" }: { size?: number; className?: string }) => (
  <Garis size={size} className={className}><polyline points="9 18 15 12 9 6" /></Garis>
);
const IcCoin = ({ size = 14 }: { size?: number }) => (
  <Garis size={size}><circle cx="12" cy="12" r="8" /><path d="M10 9v6" /><path d="M14 9l-3 3 3 3" /></Garis>
);
const IcPlus = ({ size = 16 }: { size?: number }) => (
  <Garis size={size}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></Garis>
);
const IcTrash = ({ size = 16 }: { size?: number }) => (
  <Garis size={size}><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></Garis>
);

/* ————— Data kartu (paritas mantrariset §Olah Data) ————— */
type Tool = {
  id: ToolId;
  judul: string;
  tag: string;
  harga: string;
  desc: string;
  aksen: "green" | "blue";
  icon: ReactNode;
};

const TOOLS: Tool[] = [
  {
    id: "transkripsi",
    judul: "Transkripsi Audio/Video",
    tag: "KUALITATIF",
    harga: "1 kredit / 10 menit audio",
    desc: "Unggah audio atau video wawancara → transkrip otomatis dengan label pembicara & timestamp. Edit, unduh Word, atau lanjut ke Analisis Kualitatif untuk jadi data Bab IV.",
    aksen: "blue",
    icon: <IcMic />,
  },
  {
    id: "spss",
    judul: "Olah Data SPSS",
    tag: "KUANTITATIF",
    harga: "3 kredit / analisis",
    desc: "Unggah Excel data mentah kuisioner → uji statistik otomatis (validitas, reliabilitas, asumsi klasik, regresi) dengan tabel gaya SPSS + interpretasi.",
    aksen: "green",
    icon: <IcChart />,
  },
  {
    id: "smartpls",
    judul: "Olah Data SmartPLS",
    tag: "PLS-SEM · MEDIASI",
    harga: "5 kredit / analisis",
    desc: "Unggah Excel kuisioner → model persamaan struktural lengkap: outer loadings, reliabilitas & AVE, validitas diskriminan (HTMT), path coefficients + bootstrap, uji mediasi (VAF), R², f², Q², SRMR.",
    aksen: "blue",
    icon: <IcNetwork />,
  },
  {
    id: "eviews",
    judul: "Olah Data EViews",
    tag: "DATA SEKUNDER · PANEL & RUNTUN WAKTU",
    harga: "3 kredit / analisis",
    desc: "Unggah Excel data sekunder (BEI, BPS, laporan keuangan) → regresi data panel CEM/FEM/REM + uji Chow, Hausman, LM, uji stasioneritas ADF, asumsi klasik & uji hipotesis dengan tabel gaya EViews + interpretasi.",
    aksen: "blue",
    icon: <IcTrend />,
  },
  {
    id: "kualitatif",
    judul: "Analisis Kualitatif",
    tag: "KODING & TEMA",
    harga: "1 kredit / 3 informan (min 2)",
    desc: "Transkrip wawancara → open coding, kategorisasi, tema, matriks tema×informan (Miles & Huberman / Braun & Clarke) — kutipan diverifikasi verbatim.",
    aksen: "blue",
    icon: <IcUsers />,
  },
  {
    id: "dokumen",
    judul: "Analisis Dokumen",
    tag: "BUKU · NOVEL · ARTIKEL",
    harga: "1 kredit / 3 segmen (min 2)",
    desc: "Unggah PDF/Word (buku, novel, artikel) → analisis isi/tematik/naratif/wacana: koding, tema, kutipan + nomor halaman — verbatim, siap jadi Bab IV.",
    aksen: "blue",
    icon: <IcBook />,
  },
  {
    id: "visual",
    judul: "Analisis Visual Video",
    tag: "FILM · IKLAN · SEMIOTIKA",
    harga: "~4 kredit / video",
    desc: "Unggah video → sistem ambil keyframe → analisis visual (semiotika, mise-en-scène): adegan kunci, makna/simbol, tema visual + narasi.",
    aksen: "blue",
    icon: <IcVideo />,
  },
];

// Mode uji lanjutan (dulu kartu "SPSS Lanjutan" terpisah) — kini satu tab di dalam SPSS.
const MODE_LANJUTAN: { id: string; label: string; butuh: string[] }[] = [
  { id: "korelasi", label: "Korelasi Pearson (matriks + signifikansi)", butuh: ["korelasi"] },
  { id: "uji-beda", label: "Uji Beda (t / ANOVA + Mann-Whitney/Kruskal-Wallis)", butuh: ["grup"] },
  { id: "uji-berpasangan", label: "Uji Berpasangan (paired t / Wilcoxon)", butuh: ["pre", "post"] },
  { id: "chi-square", label: "Chi-square + Cramér's V (kategorikal)", butuh: ["baris", "kolom"] },
  { id: "mra", label: "MRA — Moderated Regression (moderasi)", butuh: ["x", "m", "y"] },
  { id: "sobel", label: "Sobel — Mediasi + VAF", butuh: ["x", "m", "y"] },
  { id: "deskriptif", label: "Statistik Deskriptif", butuh: [] },
];

const TEKNIK_KUAL = [
  { value: "miles", label: "Miles & Huberman (kondensasi–display–verifikasi)" },
  { value: "braun", label: "Braun & Clarke (reflexive thematic analysis)" },
];
const METODE_DOK = [
  { value: "isi", label: "Analisis Isi (Content Analysis)" },
  { value: "tematik", label: "Analisis Tematik" },
  { value: "naratif", label: "Analisis Naratif" },
  { value: "wacana", label: "Analisis Wacana" },
];
const METODE_VISUAL = [
  { value: "semiotika", label: "Semiotika (Barthes/Peirce)" },
  { value: "mise", label: "Mise-en-scène" },
  { value: "framing", label: "Analisis Framing" },
];

const inputCls = "w-full rounded-lg border border-border-strong bg-bg-base px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none";
const selectCls = inputCls + " pr-8";

/* ————— Komponen kecil ————— */
function Info({ tone = "amber", children }: { tone?: "amber" | "green" | "blue"; children: ReactNode }) {
  const map = {
    amber: "border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100",
    green: "border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100",
    blue: "border-brand-primary/25 bg-brand-primary/5 text-text-secondary",
  } as const;
  return <div className={`my-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${map[tone]}`}>{children}</div>;
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-4">
      <label className="mb-1.5 block text-sm font-semibold text-text-primary">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-text-muted">{hint}</p>}
    </div>
  );
}

function FilePicker({ accept, multiple, onFiles, nama }: {
  accept?: string; multiple?: boolean; onFiles: (files: FileList) => void; nama?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center overflow-hidden rounded-lg border border-border-strong bg-bg-surface">
      <span className="shrink-0 border-r border-border-strong bg-bg-base px-4 py-2.5 text-sm font-semibold text-brand-primary">Pilih File</span>
      <span className="truncate px-4 py-2.5 text-sm text-text-secondary">{nama || "Tidak ada file yang dipilih"}</span>
      <input type="file" className="hidden" accept={accept} multiple={multiple}
        onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.currentTarget.value = ""; }} />
    </label>
  );
}

function Tombol({ children, onClick, disabled, variant = "primary", icon }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "soft"; icon?: ReactNode;
}) {
  const base = "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
  const styles = variant === "primary"
    ? "bg-teal-600 text-white hover:bg-teal-700"
    : "border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300";
  return <button type="button" onClick={onClick} disabled={disabled} className={`${base} ${styles}`}>{icon}{children}</button>;
}

function Pill({ aktif, onClick, children }: { aktif: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${aktif
        ? "border-border-strong bg-bg-surface text-text-primary shadow-sm"
        : "border-transparent text-text-muted hover:bg-bg-surface-hover hover:text-text-primary"}`}>
      {children}
    </button>
  );
}

/* Renderer Markdown ringan (tanpa dependensi): heading, tabel, daftar, kutipan, paragraf. */
function inline(s: string): ReactNode {
  const parts = String(s).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith("**") && p.endsWith("**")
    ? <strong key={i}>{p.slice(2, -2)}</strong>
    : <span key={i}>{p}</span>));
}

function MdView({ md }: { md: string }) {
  const baris = md.split("\n");
  const out: ReactNode[] = [];
  const sel = (s: string) => s.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const pemisah = (s: string) => { const p = sel(s); return p.length >= 2 && p.every((c) => /^:?-+:?$/.test(c)); };
  let i = 0, key = 0;
  while (i < baris.length) {
    const t = baris[i].trim();
    if (!t) { i++; continue; }
    if (t.includes("|") && i + 1 < baris.length && pemisah(baris[i + 1].trim())) {
      const head = sel(t);
      const rows: string[][] = [];
      i += 2;
      while (i < baris.length && baris[i].trim() && baris[i].includes("|")) { rows.push(sel(baris[i])); i++; }
      out.push(
        <div key={key++} className="my-3 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead><tr>{head.map((h, k) => <th key={k} className="border border-border-strong bg-bg-surface-hover px-2 py-1 text-left font-semibold">{inline(h)}</th>)}</tr></thead>
            <tbody>{rows.map((r, k) => <tr key={k}>{head.map((_, j) => <td key={j} className="border border-border-strong px-2 py-1 align-top">{inline(r[j] || "")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      out.push(<p key={key++} className={`mt-4 mb-1 font-bold text-text-primary ${h[1].length <= 3 ? "text-sm" : "text-xs"}`}>{inline(h[2])}</p>);
      i++; continue;
    }
    if (/^\s*[-*]\s+/.test(baris[i])) {
      const items: string[] = [];
      while (i < baris.length && /^\s*[-*]\s+/.test(baris[i])) { items.push(baris[i].trim().replace(/^[-*]\s+/, "")); i++; }
      out.push(<ul key={key++} className="my-2 list-disc space-y-0.5 pl-5">{items.map((it, k) => <li key={k} className="text-xs leading-relaxed">{inline(it)}</li>)}</ul>);
      continue;
    }
    if (/^>\s?/.test(t)) {
      out.push(<p key={key++} className="my-2 border-l-2 border-brand-primary/40 pl-3 text-xs italic text-text-secondary">{inline(t.replace(/^>\s?/, ""))}</p>);
      i++; continue;
    }
    out.push(<p key={key++} className="my-1 text-xs leading-relaxed text-text-primary">{inline(t)}</p>);
    i++;
  }
  return <div>{out}</div>;
}

export default function OlahDataPage() {
  const router = useRouter();
  const [selectedTool, setSelectedTool] = useState<ToolId | null>(null);
  const [judul, setJudul] = useState("");
  const [dataInput, setDataInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState("");
  const [needsTopup, setNeedsTopup] = useState(false);
  const [spssFile, setSpssFile] = useState<File | null>(null);
  const [spssNama, setSpssNama] = useState("");
  const [spssTab, setSpssTab] = useState<"primer" | "sekunder" | "lanjutan">("primer");
  const [berkasNama, setBerkasNama] = useState("");
  const [ekstrakLoading, setEkstrakLoading] = useState(false);
  const [ekstrakMsg, setEkstrakMsg] = useState("");
  // Hasil olah data lengkap (angka deterministik + markdown) & proyek tujuan "Jadikan Data Bab IV"
  const [lengkap, setLengkap] = useState<any>(null);
  const [proyekList, setProyekList] = useState<any[]>([]);
  const [proyekId, setProyekId] = useState("");
  const [simpanan, setSimpanan] = useState<any>(null);
  const [simpananBuka, setSimpananBuka] = useState(false);
  const [terapkanLoading, setTerapkanLoading] = useState(false);
  const [terapkanMsg, setTerapkanMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Unduh hasil olah data deterministik → Word/Excel (gratis, hasil sudah dibayar)
  const [unduhLoading, setUnduhLoading] = useState<string | null>(null);
  const [unduhMsg, setUnduhMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // SPSS Lanjutan: mode + pemetaan variabel + preview kolom
  const [lanjutanMode, setLanjutanMode] = useState("korelasi");
  const [lanMode, setLanMode] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ numerik: string[]; kategorikal: string[]; n: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  // Antrean tugas (job queue): olah data deterministik bisa jalan di latar belakang.
  const [modeAntrean, setModeAntrean] = useState(false);
  const [job, setJob] = useState<any>(null);
  const pollRef = useRef<number | null>(null);
  // Input khas tiap fitur kualitatif
  const [pembicara, setPembicara] = useState("");
  const [topikWawancara, setTopikWawancara] = useState("");
  const [teknik, setTeknik] = useState("miles");
  const [fokus, setFokus] = useState("");
  const [metodeDok, setMetodeDok] = useState("isi");
  const [metodeVisual, setMetodeVisual] = useState("semiotika");
  const [informan, setInforman] = useState<{ nama: string; teks: string }[]>([{ nama: "", teks: "" }]);
  // Menu "Buat Google Form + Spreadsheet Respons" (khusus akun admin/demo)
  const [demoAkses, setDemoAkses] = useState(false);
  const [formBuka, setFormBuka] = useState(false);
  const [formN, setFormN] = useState(110);
  const [formX1, setFormX1] = useState(10);
  const [formX2, setFormX2] = useState(10);
  const [formY, setFormY] = useState(10);
  const [formLoading, setFormLoading] = useState(false);
  const [formHasil, setFormHasil] = useState<{ script: string; csv: string; xlsx: string; verifikasi?: any; n?: number } | null>(null);
  const [formMsg, setFormMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [salinTeks, setSalinTeks] = useState("");
  const [formTarget, setFormTarget] = useState<"spss" | "smartpls">("spss");
  // Menu generator data panel EViews (khusus akun admin/demo)
  const [panelBuka, setPanelBuka] = useState(false);
  const [panelEntitas, setPanelEntitas] = useState(12);
  const [panelPeriode, setPanelPeriode] = useState(8);
  const [panelX, setPanelX] = useState(2);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelHasil, setPanelHasil] = useState<{ csv: string; xlsx: string; verifikasi?: any; n?: number } | null>(null);
  const [panelMsg, setPanelMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    apiGet("/api/projects").then((r: any) => {
      const items = r.items || [];
      setProyekList(items);
      // JANGAN otomatis memilih proyek pertama: proyek tujuan ditentukan dari
      // judul penelitian yang sedang dikerjakan (lihat `nilaiProyek`).
    }).catch(() => { /* abaikan */ });
  }, []);

  // Cek apakah akun ini boleh memakai menu generator (khusus admin/demo).
  useEffect(() => {
    apiGet("/api/files/akses-demo").then((r: any) => setDemoAkses(!!r.admin)).catch(() => setDemoAkses(false));
  }, []);

  // Hasil olah data tersimpan pada proyek terpilih (baris "tersimpan" ala referensi).
  useEffect(() => {
    if (!proyekId) { setSimpanan(null); return; }
    let batal = false;
    apiGet(`/api/projects/${proyekId}/olah-data`)
      .then((r: any) => { if (!batal) setSimpanan(r.item || null); })
      .catch(() => { if (!batal) setSimpanan(null); });
    return () => { batal = true; };
  }, [proyekId]);

  // Hentikan polling saat halaman ditinggalkan (tugas tetap jalan di server).
  useEffect(() => () => { if (pollRef.current !== null) window.clearInterval(pollRef.current); }, []);

  // Notifikasi lintas-tab: tugas olah data untuk proyek terpilih yang berakhir di
  // tab lain → tarik hasilnya ke tab ini. `dariTabLain` mencegah siaran ulang.
  useEffect(() => {
    if (!proyekId) return;
    const lepas = langgananJob((p) => {
      if (p.proyekId && p.proyekId !== proyekId) return;
      if (p.status === "selesai" && p.id) void cekJobAntrean(p.id, true);
      else if (p.status === "gagal") setHasil("Error: tugas di tab lain gagal diproses.");
      else setHasil("Tugas di tab lain dibatalkan. Kredit yang terpakai dikembalikan.");
    });
    return lepas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyekId]);

  function stopPoll() {
    if (pollRef.current !== null) { window.clearInterval(pollRef.current); pollRef.current = null; }
  }

  async function cekJobAntrean(jobId: string, dariTabLain = false) {
    try {
      const r = await apiGet(`/api/projects/${proyekId}/jobs/${jobId}`);
      const j = r.job;
      setJob(j);
      const akhir = !j || j.status === "selesai" || j.status === "gagal" || j.status === "dibatal";
      if (!akhir) return;
      stopPoll();
      if (j && !dariTabLain) siarkanJob({ id: jobId, proyekId: proyekId || j.proyekId, tipe: j.tipe, status: j.status });
      if (j?.status === "selesai") {
        const h = j.hasil;
        if (h) {
          setLengkap(h);
          setHasil(h.markdown || `N=${h.n ?? ""}\n\n${h.interpretasi || h.ringkas || ""}`);
        } else {
          setHasil("Selesai, tetapi hasil kosong.");
        }
        window.dispatchEvent(new Event("sp:balance"));
        apiGet(`/api/projects/${proyekId}/olah-data`).then((r: any) => setSimpanan(r.item || null)).catch(() => {});
      } else if (j?.status === "gagal") {
        setHasil("Error: " + (j.error || "Tugas gagal diproses."));
      } else {
        setHasil("Analisis dibatalkan. Kredit yang terpakai dikembalikan.");
      }
      setLoading(false);
    } catch { /* jaringan putus sementara → biarkan polling lanjut */ }
  }

  function mulaiPollAntrean(jobId: string) {
    stopPoll();
    void cekJobAntrean(jobId);
    pollRef.current = window.setInterval(() => { void cekJobAntrean(jobId); }, 2500);
  }

  async function batalJobAntrean() {
    if (!job?.id || !proyekId) return;
    try {
      const r = await apiDelete(`/api/projects/${proyekId}/jobs/${job.id}`);
      if (r?.job) setJob(r.job);
      void cekJobAntrean(job.id);
    } catch { /* abaikan */ }
  }

  // Tujuan "Jadikan Data Bab IV" ditentukan dari judul penelitian yang sedang
  // dikerjakan, bukan dari proyek pertama di daftar. Bila belum ada proyek dengan
  // judul yang sama, tawarkan opsi membuat proyek baru dari judul tersebut.
  const normJudul = (s: string) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  const proyekCocok = proyekList.find((p) => normJudul(p.judul) === normJudul(judul));
  const bisaBuatBaru = judul.trim().length >= 10 && !proyekCocok;
  const nilaiProyek = proyekId && (proyekId === "__baru__" || proyekList.some((p) => p.id === proyekId))
    ? proyekId
    : (proyekCocok?.id || (judul.trim().length >= 10 ? "__baru__" : (proyekList[0]?.id || "")));

  const terapkanBab4 = async () => {
    if (!lengkap) return;
    let targetId = nilaiProyek;
    setTerapkanLoading(true);
    setTerapkanMsg(null);
    try {
      // Bila opsi "proyek baru" dipilih, buat proyek dari judul penelitian dulu.
      if (targetId === "__baru__") {
        const j = judul.trim();
        if (j.length < 10) {
          setTerapkanMsg({ ok: false, text: "Judul minimal 10 karakter untuk membuat proyek baru. Lengkapi “Judul penelitian” dulu." });
          setTerapkanLoading(false);
          return;
        }
        const metode = selectedTool === "eviews" ? "Kuantitatif — Data Sekunder" : "Kuantitatif";
        const baru = await apiPost("/api/projects", { judul: j, jenis: "skripsi", metode, tahap: "full" });
        targetId = baru.item.id;
        setProyekList((prev) => [baru.item, ...prev]);
        setProyekId(targetId);
      }
      if (!targetId) {
        setTerapkanMsg({ ok: false, text: "Pilih proyek tujuan dulu." });
        setTerapkanLoading(false);
        return;
      }
      const alat = selectedTool === "smartpls" ? "smartpls" : selectedTool === "eviews" ? "eviews"
        : (selectedTool === "spss" && spssTab === "lanjutan") ? "spss/lanjutan" : "spss";
      const r = await apiPost(`/api/projects/${targetId}/olah-data/${alat}/terapkan`, { hasil: lengkap });
      setTerapkanMsg({ ok: true, text: `Tersimpan${r.ringkas ? ` (${r.ringkas})` : ""}. Membuka studio untuk generate Bab IV...` });
      apiGet(`/api/projects/${targetId}/olah-data`).then((x: any) => setSimpanan(x.item || null)).catch(() => {});
      router.push(`/dashboard/studio/${targetId}?bab4auto=1`);
    } catch (e: any) {
      setTerapkanMsg({ ok: false, text: e.message });
    }
    setTerapkanLoading(false);
  };

  const unduhOlah = async (format: "docx" | "xlsx") => {
    if (!lengkap) return;
    setUnduhLoading(format);
    setUnduhMsg(null);
    try {
      await apiDownloadOlah(format, {
        judul: judul || `Hasil Olah Data — ${TOOLS.find((t) => t.id === selectedTool)?.judul || "Analisis"}`,
        markdown: lengkap.markdown,
        angka: lengkap.angka,
        ringkas: lengkap.ringkas,
        n: lengkap.n,
        variabel: lengkap.variabel,
        dibuat: lengkap.dibuat,
      });
      setUnduhMsg({ ok: true, text: `Berhasil mengunduh .${format}.` });
    } catch (e: any) {
      setUnduhMsg({ ok: false, text: `Gagal mengunduh: ${e?.message || "tidak diketahui"}` });
    }
    setUnduhLoading(null);
  };

  const unduhTeks = async (format: "docx" | "xlsx") => {
    if (!hasil.trim()) return;
    setUnduhLoading(format);
    setUnduhMsg(null);
    try {
      await apiDownloadOlah(format, {
        judul: judul || `Hasil Olah Data — ${TOOLS.find((t) => t.id === selectedTool)?.judul || "Analisis"}`,
        markdown: hasil,
      });
      setUnduhMsg({ ok: true, text: `Berhasil mengunduh .${format}.` });
    } catch (e: any) {
      setUnduhMsg({ ok: false, text: `Gagal mengunduh: ${e?.message || "tidak diketahui"}` });
    }
    setUnduhLoading(null);
  };

  const unduhSimpanan = async (format: "docx" | "xlsx") => {
    if (!proyekId) return;
    try {
      await apiDownloadOlahProyek(proyekId, format);
    } catch (e: any) {
      setUnduhMsg({ ok: false, text: `Gagal mengunduh: ${e?.message || "tidak diketahui"}` });
    }
  };

  const hapusSimpanan = async () => {
    if (!proyekId) return;
    try {
      await apiDelete(`/api/projects/${proyekId}/olah-data`);
      setSimpanan(null);
    } catch { /* abaikan */ }
  };

  /* ————— Menu: Buat Google Form + Spreadsheet (khusus admin/demo) ————— */
  const unduhBlob = (nama: string, isi: BlobPart, mime: string) => {
    const url = URL.createObjectURL(new Blob([isi], { type: mime }));
    const a = document.createElement("a");
    a.href = url; a.download = nama; a.click();
    URL.revokeObjectURL(url);
  };
  const unduhBase64 = (nama: string, b64: string, mime: string) => {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    unduhBlob(nama, arr, mime);
  };

  const buatGoogleForm = async () => {
    setFormLoading(true); setFormMsg(null); setFormHasil(null); setSalinTeks("");
    try {
      const r = await apiPost("/api/files/google-form-script", {
        judul: judul || undefined, n: formN, x1: formX1, x2: formX2, y: formY, demografi: true,
      });
      setFormHasil({ script: r.script, csv: r.csv, xlsx: r.xlsx, verifikasi: r.verifikasi, n: r.n });
    } catch (e: any) {
      setFormMsg({ ok: false, text: e.message || "Gagal membuat skrip." });
    }
    setFormLoading(false);
  };

  const salinScript = async () => {
    if (!formHasil) return;
    try { await navigator.clipboard.writeText(formHasil.script); setSalinTeks("Kode tersalin ✓"); }
    catch { setSalinTeks("Gagal menyalin — blok lalu salin manual."); }
    window.setTimeout(() => setSalinTeks(""), 2500);
  };

  const pakaiDataOlah = () => {
    if (!formHasil) return;
    const f = new File([formHasil.csv], "data-kuisioner.csv", { type: "text/csv" });
    setSpssFile(f); setSpssNama(f.name); setSelectedTool(formTarget); setSpssTab("primer");
    setFormBuka(false); setFormHasil(null);
    setFormMsg({ ok: true, text: `Data terpasang di form ${formTarget === "smartpls" ? "SmartPLS" : "SPSS"}. Klik tombol unggah untuk menjalankan uji.` });
  };

  const buatPanel = async () => {
    setPanelLoading(true); setPanelMsg(null); setPanelHasil(null);
    try {
      const r = await apiPost("/api/files/generate-panel", { entitas: panelEntitas, periode: panelPeriode, x: panelX });
      setPanelHasil({ csv: r.csv, xlsx: r.xlsx, verifikasi: r.verifikasi, n: r.n });
    } catch (e: any) {
      setPanelMsg({ ok: false, text: e.message || "Gagal membuat data panel." });
    }
    setPanelLoading(false);
  };

  const pakaiDataPanel = () => {
    if (!panelHasil) return;
    const f = new File([panelHasil.csv], "data-panel.csv", { type: "text/csv" });
    setSpssFile(f); setSpssNama(f.name); setSelectedTool("eviews"); setSpssTab("primer");
    setPanelBuka(false); setPanelHasil(null);
    setPanelMsg({ ok: true, text: "Data panel terpasang. Klik “Unggah & Periksa Variabel” untuk menjalankan uji." });
  };

  const alatDeterministik = selectedTool === "spss" || selectedTool === "smartpls" || selectedTool === "eviews";
  const isFormValid = alatDeterministik
    ? (!!spssFile || dataInput.trim().length > 0)
    : selectedTool === "kualitatif"
      ? (informan.some((i) => i.teks.trim()) || dataInput.trim().length > 0)
      : dataInput.trim().length > 0;
  const jobAktif = !!job && (job.status === "menunggu" || job.status === "berjalan");

  // Susun opsi untuk endpoint SPSS Lanjutan dari pemetaan variabel.
  const opsiLanjutan = () => {
    const o: any = { mode: lanjutanMode };
    const pisah = (s?: string) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
    if (lanjutanMode === "korelasi") { const v = pisah(lanMode.korelasi); if (v.length) o.korelasi = v; }
    if (lanjutanMode === "uji-beda") { o.grup = (lanMode.grup || "").trim(); const v = pisah(lanMode.variabel); if (v.length) o.variabel = v; }
    if (lanjutanMode === "uji-berpasangan") { o.pre = (lanMode.pre || "").trim(); o.post = (lanMode.post || "").trim(); }
    if (lanjutanMode === "chi-square") { o.baris = (lanMode.baris || "").trim(); o.kolom = (lanMode.kolom || "").trim(); }
    if (lanjutanMode === "mra" || lanjutanMode === "sobel") { o.x = (lanMode.x || "").trim(); o.m = (lanMode.m || "").trim(); o.y = (lanMode.y || "").trim(); }
    return o;
  };

  async function muatPreview() {
    if (!proyekId) { setHasil("Error: pilih proyek dulu untuk memuat kolom."); return; }
    if (!spssFile && !dataInput.trim()) { setHasil("Error: tempel data CSV atau unggah file dulu."); return; }
    setPreviewLoading(true);
    try {
      const { supabase } = await import("@/lib/supabase");
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token || "";
      const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
      const fd = new FormData();
      if (spssFile) fd.append("file", spssFile); else fd.append("csv", dataInput.trim());
      const res = await fetch(`${API}/api/projects/${proyekId}/olah-data/preview`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Gagal memuat kolom");
      setPreview({ numerik: j.numerik || [], kategorikal: j.kategorikal || [], n: j.n || 0 });
    } catch (e: any) { setHasil("Error: " + e.message); }
    setPreviewLoading(false);
  }

  async function downloadTemplate() {
    try {
      const { supabase } = await import("@/lib/supabase");
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token || "";
      const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
      const res = await fetch(`${API}/api/files/template-olahdata`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) { let m = "Gagal mengunduh template"; try { m = (await res.json()).error || m; } catch { /* abaikan */ } throw new Error(m); }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "template-olah-data.xlsx";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e: any) { setHasil("Error: " + e.message); }
  }

  // Baca berkas teks (txt/docx/pdf/xlsx/csv) → tempel ke area teks.
  async function ekstrakKe(files: FileList, mode: "tambah" | "ganti" = "tambah") {
    setEkstrakLoading(true);
    setEkstrakMsg("");
    let gabung = "";
    for (const f of Array.from(files)) {
      try {
        const r = await apiUpload("/api/files/extract", f);
        gabung += `${gabung ? "\n\n" : ""}${r.text || ""}`;
      } catch (e: any) {
        setEkstrakMsg(`Gagal membaca ${f.name}: ${e.message}`);
      }
    }
    if (gabung) {
      setDataInput((prev) => (mode === "ganti" || !prev ? gabung : `${prev}\n\n${gabung}`));
      setEkstrakMsg(`Berhasil membaca ${files.length} berkas.`);
    }
    setEkstrakLoading(false);
  }

  const handleOlah = async () => {
    if (!selectedTool || !isFormValid) return;
    setLoading(true);
    setHasil("");
    setLengkap(null);
    setTerapkanMsg(null);
    setUnduhMsg(null);
    setNeedsTopup(false);

    // ——— Jalur deterministik: SPSS / SmartPLS / EViews (+ uji lanjutan) ———
    if (alatDeterministik) {
      const alat = selectedTool === "spss"
        ? (spssTab === "lanjutan" ? "spss-lanjutan" : "spss")
        : selectedTool;
      const csvTeks = dataInput.trim();
      if (!spssFile && !csvTeks) {
        setHasil("Error: unggah file .xlsx/.csv atau tempel data CSV dulu.");
        setLoading(false);
        return;
      }
      if (alat === "spss-lanjutan") {
        const butuh = MODE_LANJUTAN.find((m) => m.id === lanjutanMode)?.butuh || [];
        const kosong = butuh.filter((b) => !String(lanMode[b] || "").trim());
        if (kosong.length) {
          setHasil(`Error: lengkapi variabel untuk mode ini (${kosong.join(", ")}). Klik "Muat Kolom" untuk melihat nama kolom.`);
          setLoading(false);
          return;
        }
      }
      let antre = false;
      try {
        const { supabase } = await import("@/lib/supabase");
        const { data: sess } = await supabase.auth.getSession();
        let token = sess.session?.access_token || "";
        if (!token) {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i) || "";
            if (k.endsWith("-auth-token")) {
              try { token = JSON.parse(localStorage.getItem(k) || "").access_token || ""; if (token) break; } catch { /* abaikan */ }
            }
          }
        }
        const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
        const lewatProyek = !!proyekId || alat === "spss-lanjutan";
        if (alat === "spss-lanjutan" && !proyekId) {
          setHasil("Error: uji lanjutan butuh proyek tujuan. Buat/pilih proyek dulu.");
          setLoading(false);
          return;
        }
        if (modeAntrean && lewatProyek && proyekId) {
          setJob(null);
          const fd = new FormData();
          fd.append("alat", alat === "spss-lanjutan" ? "spss-lanjutan" : selectedTool);
          if (spssFile) fd.append("file", spssFile); else fd.append("csv", csvTeks);
          if (alat === "spss-lanjutan") fd.append("mapping", JSON.stringify(opsiLanjutan()));
          const resA = await fetch(`${API}/api/projects/${proyekId}/jobs/olah`, {
            method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
          });
          const jsonA = await resA.json().catch(() => ({}));
          if (!resA.ok) {
            if (resA.status === 402) setNeedsTopup(true);
            throw new Error(jsonA.error || "Gagal memulai antrean olah data");
          }
          if (jsonA.job) { setJob(jsonA.job); mulaiPollAntrean(jsonA.job.id); antre = true; }
          return;
        }
        const url = lewatProyek ? `${API}/api/projects/${proyekId}/olah-data/${alat}` : `${API}/api/files/${alat}`;
        let res: Response;
        if (spssFile) {
          const fd = new FormData();
          fd.append("file", spssFile);
          if (alat === "spss-lanjutan") fd.append("opsi", JSON.stringify(opsiLanjutan()));
          res = await fetch(url, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
        } else {
          const body: any = { csv: csvTeks };
          if (alat === "spss-lanjutan") body.mapping = JSON.stringify(opsiLanjutan());
          res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify(body),
          });
        }
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 402) setNeedsTopup(true);
          throw new Error(json.error || `Gagal olah ${alat.startsWith("smartpls") ? "SmartPLS" : alat.startsWith("eviews") ? "EViews" : "SPSS"}`);
        }
        const hasilObj = json.lengkap
          ? { ...json.lengkap, n: json.n, variabel: json.variabel, interpretasi: json.interpretasi }
          : json;
        setLengkap(hasilObj);
        setHasil(hasilObj.markdown || `N=${json.n}\n\n${json.interpretasi || ""}`);
      } catch (error: any) {
        setHasil("Error: " + error.message + (/kredit kurang/i.test(error.message || "") ? " Buka Billing untuk top-up." : ""));
      } finally {
        if (!antre) setLoading(false);
      }
      return;
    }

    // ——— Jalur AI: transkripsi / kualitatif / dokumen / visual ———
    let prompt = "";
    const konteks = judul.trim() ? `Judul penelitian: ${judul.trim()}\n` : "";
    const fokusBaris = fokus.trim() ? `Fokus / rumusan masalah: ${fokus.trim()}\n` : "";
    if (selectedTool === "transkripsi") {
      prompt = `Berperanlah sebagai perekam transkrip profesional. Rapikan teks kasar hasil audio/video berikut menjadi transkrip rapi: pembicara (Pembicara 1, Pembicara 2, ...) per giliran, hilangkan kata pengulang yang tidak bermakna, rapikan tanda baca, sisipkan [tak terdengar] bila teks tidak jelas, pertahankan penanda waktu bila ada. Format Markdown.${pembicara ? `\nPembicara: ${pembicara}` : ""}${topikWawancara ? `\nTopik wawancara: ${topikWawancara}` : ""}\n\nTeks kasar:\n\n${dataInput}`;
    } else if (selectedTool === "kualitatif") {
      const transkrip = informan
        .filter((i) => i.teks.trim())
        .map((i, idx) => `### Informan ${idx + 1}${i.nama.trim() ? ` — ${i.nama.trim()}` : ""}\n${i.teks}`)
        .join("\n\n") || dataInput;
      const labelTeknik = TEKNIK_KUAL.find((t) => t.value === teknik)?.label || teknik;
      prompt = `Berperanlah sebagai peneliti kualitatif. Lakukan analisis tematik (coding) pada transkrip wawancara berikut. Kelompokkan menjadi beberapa tema utama dan berikan matriks tema beserta kutipan verbatimnya (format Markdown).\n${konteks}Teknik analisis: ${labelTeknik}\n${fokusBaris}\nTranskrip:\n\n${transkrip}`;
    } else if (selectedTool === "dokumen") {
      const labelMetode = METODE_DOK.find((m) => m.value === metodeDok)?.label || metodeDok;
      prompt = `Berperanlah sebagai analis dokumen. Pada dokumen berikut: (1) identifikasi tema utama; (2) simpul-simpul informasi; (3) analisis teks/wacana (sudut pandang & tujuan penulis); (4) kesimpulan dan pemanfaatan untuk penelitian. Metode: ${labelMetode}. Format Markdown.\n${konteks}${fokusBaris}\nDokumen:\n\n${dataInput}`;
    } else {
      const labelMetode = METODE_VISUAL.find((m) => m.value === metodeVisual)?.label || metodeVisual;
      prompt = `Berperanlah sebagai analis media/visual. Dari deskripsi atau catatan adegan video berikut, susun analisis visual: (1) objek & elemen per adegan; (2) komposisi dan pesan visual; (3) temuan relevan untuk penelitian; (4) ringkasan. Metode: ${labelMetode}. Format Markdown.\n${konteks}${fokusBaris}\nCatatan adegan:\n\n${dataInput}`;
    }

    try {
      const data = await aiGenerate(prompt, selectedTool);
      setHasil(data.result);
    } catch (error: any) {
      if (isInsufficientCredits(error)) setNeedsTopup(true);
      setHasil("Error: " + error.message + (/kredit kurang/i.test(error.message || "") ? " Buka Billing untuk top-up." : ""));
    } finally {
      setLoading(false);
    }
  };

  function kembali() {
    setSelectedTool(null);
    setHasil("");
    setDataInput("");
    setJudul("");
    setSpssFile(null);
    setSpssNama("");
    setBerkasNama("");
    setSpssTab("primer");
    setLengkap(null);
    setTerapkanMsg(null);
    setUnduhMsg(null);
    setJob(null);
    setModeAntrean(false);
    setSimpananBuka(false);
    setFokus("");
    setPembicara("");
    setTopikWawancara("");
    setInforman([{ nama: "", teks: "" }]);
    setEkstrakMsg("");
    stopPoll();
  }

  const toolAktif = TOOLS.find((t) => t.id === selectedTool);
  // Baris hasil tersimpan: nama proyek + tanggal (paritas kartu "tersimpan" referensi).
  const jumlahSimpanan = simpanan ? 1 : 0;
  const judulSimpanan = proyekList.find((p) => p.id === proyekId)?.judul || "Hasil Olah Data";
  const tanggalSimpanan = simpanan?.dibuat
    ? new Date(simpanan.dibuat).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : "";

  const kartuHasil = hasil ? (
    <div className="mt-4 rounded-2xl border border-brand-primary/20 bg-bg-surface p-5 shadow-sm sm:p-6">
      <h3 className="mb-4 border-b border-border-subtle pb-2 text-base font-bold text-brand-primary">
        {alatDeterministik ? "Output Bab IV:" : "Hasil Analisis:"}
      </h3>
      {alatDeterministik && lengkap?.markdown ? (
        <>
          {lengkap.ringkas && (
            <div className="mb-4 rounded-lg border border-border-subtle bg-bg-surface-hover p-3 text-xs text-text-secondary">{lengkap.ringkas}</div>
          )}
          <MdView md={lengkap.markdown} />
          {lengkap.interpretasi && <p className="mt-4 text-xs leading-relaxed text-text-secondary">{lengkap.interpretasi}</p>}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
            <span className="text-xs font-bold text-text-primary">Unduh hasil:</span>
            <button onClick={() => unduhOlah("docx")} disabled={!!unduhLoading} className="rounded-lg border border-border-strong bg-bg-base px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand-primary disabled:opacity-50">
              {unduhLoading === "docx" ? "Menyiapkan..." : "Unduh Word (.docx)"}
            </button>
            <button onClick={() => unduhOlah("xlsx")} disabled={!!unduhLoading} className="rounded-lg border border-border-strong bg-bg-base px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand-primary disabled:opacity-50">
              {unduhLoading === "xlsx" ? "Menyiapkan..." : "Unduh Excel (.xlsx)"}
            </button>
            <span className="text-[11px] text-text-muted">Gratis — hasil sudah dibayar saat analisis.</span>
          </div>
          {unduhMsg && <p className={`mt-2 text-[11px] ${unduhMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-accent-red"}`}>{unduhMsg.text}</p>}

          <div className="mt-6 space-y-2 border-t border-border-subtle pt-4">
            <label className="block text-xs font-bold text-text-primary">Jadikan Data Bab IV (pilih proyek)</label>
            {(proyekList.length > 0 || bisaBuatBaru) ? (
              <div className="flex flex-wrap items-center gap-2">
                <select value={nilaiProyek} onChange={(e) => { setProyekId(e.target.value); setTerapkanMsg(null); }} className="max-w-full rounded-lg border border-border-strong bg-bg-base px-3 py-2 text-xs text-text-primary">
                  {proyekList.map((p) => <option key={p.id} value={p.id}>{p.judul}</option>)}
                  {bisaBuatBaru && <option value="__baru__">➕ Buat proyek baru: “{judul.trim()}”</option>}
                </select>
                <button onClick={terapkanBab4} disabled={!nilaiProyek || terapkanLoading} className="rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {terapkanLoading ? "Menyimpan..." : "Jadikan Data Bab IV"}
                </button>
              </div>
            ) : (
              <p className="text-xs text-text-muted">
                {proyekList.length
                  ? "Isi “Judul penelitian” minimal 10 karakter untuk membuat proyek baru, atau pilih proyek di atas."
                  : "Belum ada proyek. Isi “Judul penelitian” (minimal 10 karakter) untuk membuat proyek baru secara otomatis."}
              </p>
            )}
            {terapkanMsg && <p className={`text-[11px] ${terapkanMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-accent-red"}`}>{terapkanMsg.text}</p>}
          </div>
        </>
      ) : (
        <>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-text-primary">{hasil}</div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
            <span className="text-xs font-bold text-text-primary">Unduh hasil:</span>
            <button onClick={() => unduhTeks("docx")} disabled={!!unduhLoading} className="rounded-lg border border-border-strong bg-bg-base px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand-primary disabled:opacity-50">
              {unduhLoading === "docx" ? "Menyiapkan..." : "Unduh Word (.docx)"}
            </button>
            <button onClick={() => unduhTeks("xlsx")} disabled={!!unduhLoading} className="rounded-lg border border-border-strong bg-bg-base px-3 py-1.5 text-xs font-bold text-text-primary hover:border-brand-primary disabled:opacity-50">
              {unduhLoading === "xlsx" ? "Menyiapkan..." : "Unduh Excel (.xlsx)"}
            </button>
          </div>
          {unduhMsg && <p className={`mt-2 text-[11px] ${unduhMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-accent-red"}`}>{unduhMsg.text}</p>}
        </>
      )}
    </div>
  ) : null;

  /* ————— Panel kontrol per fitur ————— */
  const panelTranskripsi = (
    <>
      <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcMic /></div>
          <div>
            <h2 className="text-base font-bold text-text-primary">Transkripsi Audio / Video Wawancara</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Audio MP3/M4A/WAV · Video MP4/MOV/MKV/AVI · maks 1GB / 3 jam · hasil bisa diedit</p>
          </div>
        </div>
        <Info>
          🎙️ <b>Agar akurat:</b> gunakan rekaman yang jelas (mic ≤30cm dari pembicara, ruangan tenang). Audio bising/menggema menurunkan akurasi model mana pun. Selalu periksa & koreksi transkrip sebelum dipakai di skripsi.
        </Info>
        <Field label="File audio / video" hint="Versi lokal memproses teks: unggah transkrip (PDF/Word/TXT) untuk dibaca otomatis, atau tempel teks kasar di bawah. Transkripsi audio otomatis belum tersedia di mesin lokal.">
          <FilePicker accept="audio/*,video/*,.txt,.docx,.pdf,.xlsx,.csv" nama={berkasNama || undefined}
            onFiles={(files) => {
              const f = files[0];
              setBerkasNama(f.name);
              if (/\.(txt|docx|pdf|xlsx|csv)$/i.test(f.name)) void ekstrakKe(files, "ganti");
              else setEkstrakMsg("Berkas media tersimpan. Tempel teks kasar/transkrip di bawah untuk dianalisis.");
            }} />
        </Field>
        {ekstrakMsg && <p className="mt-2 text-[11px] text-text-muted">{ekstrakMsg}</p>}
        <Field label="Pembicara (opsional — meningkatkan akurasi)">
          <input value={pembicara} onChange={(e) => setPembicara(e.target.value)} placeholder="mis. 2 orang: Peneliti (Andi) & Informan (Bu Sari, guru)" className={inputCls} />
        </Field>
        <Field label="Topik wawancara (opsional)">
          <input value={topikWawancara} onChange={(e) => setTopikWawancara(e.target.value)} placeholder="mis. peran guru PAI di era digital" className={inputCls} />
        </Field>
        <Field label="Teks kasar transkrip">
          <textarea rows={8} value={dataInput} onChange={(e) => setDataInput(e.target.value)} placeholder="[00:12] selamat pagi... kami bahas latar belakang dulu&#10;[00:41] oke jadi datanya dari kantor" className={`${inputCls} font-mono`} />
        </Field>
        <div className="mt-5">
          <Tombol onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcUpload />}>
            {loading ? "Memproses..." : "Unggah & Transkrip"}
          </Tombol>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><IcDoc /></div>
          <div>
            <h2 className="text-base font-bold text-text-primary">Sudah punya transkrip tertulis?</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Unggah berkasnya langsung — PDF / Word / TXT · gratis, tanpa potong kredit</p>
          </div>
        </div>
        <Info tone="green">
          Untuk transkrip yang sudah kamu ketik sendiri atau dari alat lain — tak perlu diunggah sebagai audio. Setelah masuk, transkrip bisa langsung <b>dianalisis kualitatif</b> (koding & tema) dan <b>disinkronkan ke proyek</b> sebagai data Bab IV.
        </Info>
        <Field label="File transkrip" hint="Maks 15MB. PDF hasil SCAN/foto tak bisa dibaca — pakai .docx atau .txt.">
          <FilePicker accept=".pdf,.docx,.txt" nama={ekstrakLoading ? "Membaca berkas..." : undefined}
            onFiles={(files) => void ekstrakKe(files, "ganti")} />
        </Field>
        <div className="mt-5">
          <Tombol variant="soft" onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcUpload />}>
            Unggah Transkrip
          </Tombol>
        </div>
      </div>
    </>
  );

  const panelSpss = (
    <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><IcChart /></div>
        <div>
          <h2 className="text-base font-bold text-text-primary">Analisis Statistik (Gaya SPSS) — Kuantitatif</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Excel/CSV data mentah kuisioner · angka dihitung mesin statistik deterministik, BUKAN AI</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 rounded-xl border border-border-subtle bg-bg-surface-hover p-1.5">
        <Pill aktif={spssTab === "primer"} onClick={() => setSpssTab("primer")}>Kuisioner (data primer)</Pill>
        <Pill aktif={spssTab === "sekunder"} onClick={() => setSpssTab("sekunder")}>Data Sekunder (BEI / laporan keuangan)</Pill>
        <Pill aktif={spssTab === "lanjutan"} onClick={() => setSpssTab("lanjutan")}>Uji Lanjutan</Pill>
      </div>

      {spssTab === "lanjutan" ? (
        <Info tone="blue">
          🧪 <b>Uji lanjutan deterministik:</b> korelasi, uji beda, berpasangan, chi-square, MRA (moderasi), Sobel (mediasi + VAF), dan statistik deskriptif. Angka dihitung mesin, bukan AI.
        </Info>
      ) : (
        <Info>
          📋 <b>Format Excel:</b> baris 1 = nama kolom (mis. X1.1, X1.2, …, X2.1, …, Y.1, …), baris berikutnya = jawaban angka tiap responden. <b>Semua variabel (X dan Y) dalam SATU sheet</b> — satu baris = satu responden. Jumlah pertanyaan tiap variabel <b>boleh berbeda</b>. Kolom total (mis. TX1) opsional. Kategori responden ditulis sebagai kode angka. <b>Belum punya format?</b>{" "}
          <button onClick={downloadTemplate} className="font-semibold text-brand-primary hover:underline">Unduh template kosong →</button>
        </Info>
      )}

      {demoAkses && (
        <div className="mt-4 rounded-xl border border-teal-600/30 bg-teal-600/5 p-3">
          <button type="button" onClick={() => { setFormTarget("spss"); setFormBuka(true); setFormHasil(null); setFormMsg(null); setSalinTeks(""); }}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-teal-700">
            📋 Buat Google Form + Spreadsheet Respons (Salin Apps Script)
          </button>
          <p className="mt-1.5 text-[11px] leading-relaxed text-text-muted">
            Menghasilkan link Google Form + Spreadsheet yang sudah terisi jawaban responden (termasuk jenis kelamin, usia, pendidikan). Seluruh jawaban diverifikasi lulus uji SPSS &amp; SmartPLS.
          </p>
          {formMsg && formTarget === "spss" && (
            <p className={`mt-1.5 text-[11px] ${formMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-accent-red"}`}>{formMsg.text}</p>
          )}
        </div>
      )}

      <Field label={spssTab === "lanjutan" ? "File data (.xlsx / .csv)" : "File data mentah (.xlsx / .csv)"}>
        <FilePicker accept=".xlsx,.xls,.csv" nama={spssNama || undefined}
          onFiles={(files) => { setSpssFile(files[0]); setSpssNama(files[0].name); }} />
      </Field>

      <Field label="Judul penelitian (opsional — bantu AI memetakan variabel)">
        <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Pengaruh Literasi Keuangan dan Gaya Hidup terhadap Perilaku Konsumtif" className={inputCls} />
      </Field>

      {spssTab === "lanjutan" && (
        <div className="mt-4 space-y-3 rounded-xl border border-border-subtle bg-bg-base p-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[240px] flex-1">
              <label className="mb-1 block text-xs font-bold text-text-primary">Mode Analisis</label>
              <select value={lanjutanMode} onChange={(e) => { setLanjutanMode(e.target.value); setTerapkanMsg(null); }} className={selectCls}>
                {MODE_LANJUTAN.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>
            <button onClick={muatPreview} disabled={previewLoading} className="rounded-lg border border-brand-primary px-4 py-2 text-xs font-bold text-brand-primary disabled:opacity-50">
              {previewLoading ? "Memuat..." : "Muat Kolom"}
            </button>
            <button onClick={downloadTemplate} className="rounded-lg border border-border-strong px-4 py-2 text-xs font-bold text-text-secondary">
              Unduh Template .xlsx
            </button>
          </div>

          {preview && (
            <p className="text-[11px] leading-relaxed text-text-muted">
              {preview.n} baris · <span className="font-semibold text-text-secondary">Angka:</span> {preview.numerik.join(", ") || "—"} · <span className="font-semibold text-text-secondary">Kategori:</span> {preview.kategorikal.join(", ") || "—"}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            {lanjutanMode === "korelasi" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Variabel (opsional, pisah koma)</label>
                <input value={lanMode.korelasi || ""} onChange={(e) => setLanMode({ ...lanMode, korelasi: e.target.value })} placeholder={preview?.numerik.join(", ") || "X1, X2, Y"} className="w-64 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                <p className="mt-1 text-[10px] text-text-muted">Kosongkan untuk memakai semua kolom angka.</p>
              </div>
            )}
            {lanjutanMode === "uji-beda" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Kolom Kelompok *</label>
                  <input value={lanMode.grup || ""} onChange={(e) => setLanMode({ ...lanMode, grup: e.target.value })} placeholder={preview?.kategorikal.join(", ") || "jenis_kelamin"} className="w-48 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Variabel diuji (opsional, pisah koma)</label>
                  <input value={lanMode.variabel || ""} onChange={(e) => setLanMode({ ...lanMode, variabel: e.target.value })} placeholder={preview?.numerik.join(", ") || "X, Y"} className="w-64 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
              </>
            )}
            {lanjutanMode === "uji-berpasangan" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Sebelum (pre) *</label>
                  <input value={lanMode.pre || ""} onChange={(e) => setLanMode({ ...lanMode, pre: e.target.value })} placeholder="pre" className="w-40 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Sesudah (post) *</label>
                  <input value={lanMode.post || ""} onChange={(e) => setLanMode({ ...lanMode, post: e.target.value })} placeholder="post" className="w-40 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
              </>
            )}
            {lanjutanMode === "chi-square" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Baris (kategorikal) *</label>
                  <input value={lanMode.baris || ""} onChange={(e) => setLanMode({ ...lanMode, baris: e.target.value })} placeholder={preview?.kategorikal.join(", ") || "jenis_kelamin"} className="w-48 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Kolom (kategorikal) *</label>
                  <input value={lanMode.kolom || ""} onChange={(e) => setLanMode({ ...lanMode, kolom: e.target.value })} placeholder={preview?.kategorikal.slice(1).join(", ") || "kelas"} className="w-48 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
              </>
            )}
            {(lanjutanMode === "mra" || lanjutanMode === "sobel") && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">X (bebas/prediktor) *</label>
                  <input value={lanMode.x || ""} onChange={(e) => setLanMode({ ...lanMode, x: e.target.value })} placeholder="X1" className="w-36 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">M ({lanjutanMode === "mra" ? "moderator" : "mediator"}) *</label>
                  <input value={lanMode.m || ""} onChange={(e) => setLanMode({ ...lanMode, m: e.target.value })} placeholder="M" className="w-36 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-text-primary">Y (terikat) *</label>
                  <input value={lanMode.y || ""} onChange={(e) => setLanMode({ ...lanMode, y: e.target.value })} placeholder="Y" className="w-36 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary" />
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <details className="mt-4 rounded-lg border border-border-subtle bg-bg-base px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-text-secondary">Atau tempel data CSV</summary>
        <textarea rows={6} value={dataInput} onChange={(e) => setDataInput(e.target.value)} placeholder={"Responden,jenis_kelamin,kelas,pre,post,X1,X2,M,Y\n1,L,A,60,68,4,3,4,4\n2,P,B,55,62,3,4,3,4"} className={`${inputCls} mt-2 font-mono`} />
      </details>

      {proyekId && (
        <label className="mt-4 inline-flex items-center gap-2 text-xs text-text-muted">
          <input type="checkbox" checked={modeAntrean} onChange={(e) => setModeAntrean(e.target.checked)} className="accent-brand-primary" />
          Proses di latar belakang (antrean) — tetap jalan walau tab ditutup
        </label>
      )}

      <div className="mt-5">
        <Tombol onClick={handleOlah} disabled={!isFormValid || loading || jobAktif} icon={<IcUpload />}>
          {loading || jobAktif ? "Memproses..." : spssTab === "lanjutan" ? "Jalankan Uji Lanjutan" : "Unggah & Petakan Variabel"}
        </Tombol>
      </div>

      {simpanan && (
        <div className="mt-4 rounded-xl border border-border-subtle bg-bg-surface-hover px-3 py-2.5">
          <div className="flex items-center gap-3">
            <div className="shrink-0 text-text-muted"><IcDoc size={18} /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-text-primary">{judulSimpanan}</p>
              <p className="text-[10px] text-text-muted">{tanggalSimpanan}</p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">selesai</span>
            <button onClick={() => setSimpananBuka((v) => !v)} aria-label="Buka detail hasil tersimpan" aria-expanded={simpananBuka} className="shrink-0 text-text-muted hover:text-text-primary">
              <IcChevron size={16} className={simpananBuka ? "rotate-90 transition-transform" : "transition-transform"} />
            </button>
            <button onClick={hapusSimpanan} aria-label="Hapus hasil tersimpan" className="shrink-0 text-text-muted hover:text-accent-red"><IcTrash /></button>
          </div>
          {simpananBuka && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-2">
              <span className="text-[10px] text-text-muted">{simpanan.n ? `N=${simpanan.n} · ` : ""}Unduh tanpa potong kredit:</span>
              <button onClick={() => unduhSimpanan("docx")} className="rounded-md border border-border-strong bg-bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:border-teal-600">Word</button>
              <button onClick={() => unduhSimpanan("xlsx")} className="rounded-md border border-border-strong bg-bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:border-teal-600">Excel</button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const panelSmartpls = (
    <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcNetwork /></div>
        <div>
          <h2 className="text-base font-bold text-text-primary">Analisis SmartPLS (PLS-SEM)</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Outer & inner model + bootstrap + mediasi · angka dihitung mesin statistik deterministik, BUKAN AI</p>
        </div>
      </div>
      <Info tone="blue">
        🔀 <b>Format Excel:</b> baris 1 = nama kolom indikator per konstruk (mis. X1.1, X1.2, …, Z.1, …, Y.1, …), baris berikutnya = jawaban tiap responden. Cocok untuk model dengan <b>variabel mediasi/intervening maupun moderasi</b> — panah antar-konstruk kamu tentukan sendiri di langkah berikutnya. Hasil: outer loadings, reliabilitas (alpha, rho_A, CR, AVE), validitas diskriminan (Fornell-Larcker, cross-loadings, HTMT), inner VIF, path coefficients + bootstrap, mediasi (VAF), moderasi (efek interaksi), R², f², Q², SRMR.
      </Info>
      {demoAkses && (
        <div className="mt-4 rounded-xl border border-teal-600/30 bg-teal-600/5 p-3">
          <button type="button" onClick={() => { setFormTarget("smartpls"); setFormBuka(true); setFormHasil(null); setFormMsg(null); setSalinTeks(""); }}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-teal-700">
            📋 Buat Google Form + Spreadsheet Respons (Salin Apps Script)
          </button>
          <p className="mt-1.5 text-[11px] leading-relaxed text-text-muted">
            Menghasilkan link Google Form + Spreadsheet yang sudah terisi jawaban responden. Data diverifikasi lulus uji SmartPLS (outer/inner model, AVE, HTMT, path coefficients).
          </p>
          {formMsg && formTarget === "smartpls" && (
            <p className={`mt-1.5 text-[11px] ${formMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-accent-red"}`}>{formMsg.text}</p>
          )}
        </div>
      )}

      <Field label="File data mentah (.xlsx / .csv)">
        <FilePicker accept=".xlsx,.xls,.csv" nama={spssNama || undefined}
          onFiles={(files) => { setSpssFile(files[0]); setSpssNama(files[0].name); }} />
      </Field>
      <Field label="Judul penelitian (opsional — bantu AI memetakan konstruk)">
        <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Pengaruh Kualitas Layanan terhadap Loyalitas melalui Kepuasan" className={inputCls} />
      </Field>
      <details className="mt-4 rounded-lg border border-border-subtle bg-bg-base px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-text-secondary">Atau tempel data CSV</summary>
        <textarea rows={6} value={dataInput} onChange={(e) => setDataInput(e.target.value)} placeholder={"No,X1.1,X1.2,X2.1,X2.2,M1,M2,Y1,Y2\n1,4,5,3,4,4,4,5,4\n2,3,4,4,3,3,4,4,3"} className={`${inputCls} mt-2 font-mono`} />
      </details>
      <div className="mt-5">
        <Tombol onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcUpload />}>
          {loading ? "Memproses..." : "Unggah & Petakan Konstruk"}
        </Tombol>
      </div>
    </div>
  );

  const panelEviews = (
    <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcTrend /></div>
        <div>
          <h2 className="text-base font-bold text-text-primary">Olah Data EViews (Data Sekunder)</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Regresi data panel, runtun waktu, lintang · tabel bergaya EViews · angka dihitung mesin statistik deterministik, BUKAN AI</p>
        </div>
      </div>
      <Info tone="blue">
        📊 <b>Format Excel (format long):</b> satu baris = satu observasi. Data panel: Kode Emiten | Tahun | DER | CR | ROA (tiap emiten mengulang tiap tahun). Runtun waktu: Tahun | Inflasi | Kurs | IHSG. Hasil data panel: estimasi <b>CEM, FEM, REM</b>, uji <b>Chow, Hausman, Lagrange Multiplier</b>, model terpilih, asumsi klasik (Jarque-Bera, korelasi/VIF, Glejser, Durbin-Watson), uji t, uji F, R². Runtun waktu: uji stasioneritas <b>ADF</b>, Breusch-Godfrey, Breusch-Pagan-Godfrey. Opsi Ln untuk variabel bernilai besar (total aset). Ada variabel mediasi/intervening? Tandai <b>Peran: Mediator</b> → analisis jalur (dua persamaan subkultur + uji Sobel). <button onClick={downloadTemplate} className="font-semibold text-brand-primary hover:underline">Unduh template →</button>
      </Info>
      {demoAkses && (
        <div className="mt-4 rounded-xl border border-teal-600/30 bg-teal-600/5 p-3">
          <button type="button" onClick={() => { setPanelBuka(true); setPanelHasil(null); setPanelMsg(null); }}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-teal-700">
            📊 Buat Data Panel EViews (Lulus Uji)
          </button>
          <p className="mt-1.5 text-[11px] leading-relaxed text-text-muted">
            Menghasilkan data panel (entitas × periode) yang diverifikasi lulus uji Chow/Hausman/LM, stasioneritas ADF, asumsi klasik, dan koefisien signifikan.
          </p>
          {panelMsg && (
            <p className={`mt-1.5 text-[11px] ${panelMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-accent-red"}`}>{panelMsg.text}</p>
          )}
        </div>
      )}

      <Field label="File data (.xlsx / .csv)">
        <FilePicker accept=".xlsx,.xls,.csv" nama={spssNama || undefined}
          onFiles={(files) => { setSpssFile(files[0]); setSpssNama(files[0].name); }} />
      </Field>
      <Field label="Judul penelitian (opsional — membantu menebak variabel terikat)">
        <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Pengaruh DER dan CR terhadap ROA pada Perusahaan Perbankan" className={inputCls} />
      </Field>
      <details className="mt-4 rounded-lg border border-border-subtle bg-bg-base px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-text-secondary">Atau tempel data CSV</summary>
        <textarea rows={6} value={dataInput} onChange={(e) => setDataInput(e.target.value)} placeholder={"id,tahun,X1,X2,Y\nA,2022,4,5,4\nA,2023,5,4,5\nB,2022,3,3,4\nB,2023,4,4,5"} className={`${inputCls} mt-2 font-mono`} />
      </details>
      <div className="mt-5">
        <Tombol onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcUpload />}>
          {loading ? "Memproses..." : "Unggah & Periksa Variabel"}
        </Tombol>
      </div>
    </div>
  );

  const panelKualitatif = (
    <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcUsers /></div>
        <div>
          <h2 className="text-base font-bold text-text-primary">Analisis Kualitatif — Koding & Tema</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Transkrip wawancara → open coding → kategorisasi → tema + matriks informan · kutipan diverifikasi verbatim</p>
        </div>
      </div>

      <Field label="Judul penelitian (opsional)">
        <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Peran Guru PAI dalam Penguatan Karakter..." className={inputCls} />
      </Field>
      <Field label="Teknik analisis">
        <select value={teknik} onChange={(e) => setTeknik(e.target.value)} className={selectCls}>
          {TEKNIK_KUAL.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </Field>
      <Field label="Fokus / rumusan masalah (opsional — memandu tema)">
        <textarea rows={3} value={fokus} onChange={(e) => setFokus(e.target.value)} placeholder="mis. 1) Bagaimana peran guru...? 2) Apa strategi yang digunakan...?" className={inputCls} />
      </Field>

      <div className="mt-5 rounded-xl border border-border-subtle bg-bg-base p-4">
        <p className="text-xs font-bold text-text-primary">Sumber data — transkrip tersimpan</p>
        <p className="mt-1 text-[11px] leading-relaxed text-text-muted">
          {dataInput.trim() || informan.some((i) => i.teks.trim())
            ? "Transkrip siap dianalisis. Kamu bisa menambah informan di bawah."
            : "Belum ada transkrip selesai. Buat dulu di Transkripsi Wawancara, atau tempel teks manual di bawah."}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-text-primary">
            Teks wawancara manual <span className="font-normal text-text-muted">(opsional)</span>
          </span>
          <button onClick={() => setInforman((arr) => [...arr, { nama: "", teks: "" }])} className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary">
            <IcPlus size={14} /> Tambah informan
          </button>
        </div>
        <div className="mt-3 space-y-3">
          {informan.map((inf, idx) => (
            <div key={idx} className="rounded-lg border border-border-subtle bg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2">
                <input value={inf.nama} onChange={(e) => setInforman((arr) => arr.map((x, i) => i === idx ? { ...x, nama: e.target.value } : x))} placeholder={`Nama informan ${idx + 1} (opsional)`} className="w-48 rounded-md border border-border-strong bg-bg-base px-2.5 py-1.5 text-xs text-text-primary" />
                {informan.length > 1 && (
                  <button onClick={() => setInforman((arr) => arr.filter((_, i) => i !== idx))} className="ml-auto text-text-muted hover:text-accent-red" aria-label="Hapus informan"><IcTrash /></button>
                )}
              </div>
              <textarea rows={4} value={inf.teks} onChange={(e) => setInforman((arr) => arr.map((x, i) => i === idx ? { ...x, teks: e.target.value } : x))} placeholder="Tempel transkrip wawancara informan ini..." className={inputCls} />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <Tombol onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcPlay />}>
          {loading ? "Memproses..." : "Mulai Koding & Analisis Tema"}
        </Tombol>
      </div>
    </div>
  );

  const panelDokumen = (
    <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcBook /></div>
        <div>
          <h2 className="text-base font-bold text-text-primary">Analisis Dokumen — Buku, Novel & Artikel</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">PDF/Word → koding → tema + kutipan berhalaman · kutipan diverifikasi verbatim</p>
        </div>
      </div>

      <Field label="Judul penelitian (opsional)">
        <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Nilai Moral dalam Novel Laskar Pelangi" className={inputCls} />
      </Field>
      <Field label="Metode analisis" hint="Kategorisasi & frekuensi makna — cocok untuk artikel, dokumen kebijakan, media.">
        <select value={metodeDok} onChange={(e) => setMetodeDok(e.target.value)} className={selectCls}>
          {METODE_DOK.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </Field>
      <Field label="Fokus / rumusan masalah (opsional — memandu tema)">
        <textarea rows={3} value={fokus} onChange={(e) => setFokus(e.target.value)} placeholder="mis. 1) Nilai moral apa yang terkandung...? 2) Bagaimana penggambarannya...?" className={inputCls} />
      </Field>
      <Field label="Dokumen (PDF / Word / TXT)" hint="PDF hasil scan (gambar) tak terbaca — gunakan PDF berteks. Maks 25MB/file.">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-bg-base px-4 py-6 text-sm text-text-secondary hover:border-brand-primary">
          <span className="text-text-muted">⬆</span>
          <span>{ekstrakLoading ? "Membaca dokumen..." : "Klik untuk pilih file (bisa lebih dari satu)"}</span>
          <input type="file" className="hidden" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" multiple
            onChange={(e) => { if (e.target.files?.length) void ekstrakKe(e.target.files, "tambah"); e.currentTarget.value = ""; }} />
        </label>
      </Field>
      <Field label="Atau tempel teks (opsional)">
        <textarea rows={6} value={dataInput} onChange={(e) => setDataInput(e.target.value)} placeholder="Tempel kutipan bab/artikel yang ingin dianalisis..." className={inputCls} />
      </Field>
      {ekstrakMsg && <p className="mt-2 text-[11px] text-text-muted">{ekstrakMsg}</p>}
      <div className="mt-5">
        <Tombol onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcPlay />}>
          {loading ? "Memproses..." : "Mulai Analisis Dokumen"}
        </Tombol>
      </div>
    </div>
  );

  const panelVisual = (
    <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcVideo /></div>
        <div>
          <h2 className="text-base font-bold text-text-primary">Analisis Visual Video</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">Video → keyframe → analisis semiotika/mise-en-scène: adegan kunci, makna, tema visual</p>
        </div>
      </div>
      <Info>
        🎞️ <b>Menganalisis tampilan visual</b> (bukan suara). Sistem mengambil ±12 keyframe merata lalu menafsirkannya. Untuk analisis ucapan, gunakan <b>Transkripsi lalu Analisis Kualitatif</b>.
      </Info>

      <Field label="Judul penelitian (opsional)">
        <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Representasi Gender dalam Iklan X" className={inputCls} />
      </Field>
      <Field label="Metode analisis" hint="Penanda–petanda, denotasi–konotasi, mitos — cocok untuk iklan & film.">
        <select value={metodeVisual} onChange={(e) => setMetodeVisual(e.target.value)} className={selectCls}>
          {METODE_VISUAL.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </Field>
      <Field label="Fokus / rumusan masalah (opsional)">
        <textarea rows={3} value={fokus} onChange={(e) => setFokus(e.target.value)} placeholder="mis. Bagaimana perempuan direpresentasikan secara visual...?" className={inputCls} />
      </Field>
      <Field label="File video" hint="MP4/MOV/MKV/AVI/WEBM · maks 1GB. Untuk hemat, potong ke bagian penting sebelum unggah. Versi lokal menganalisis teks: tuliskan catatan adegan di bawah.">
        <FilePicker accept="video/*" nama={berkasNama || undefined}
          onFiles={(files) => {
            const f = files[0];
            setBerkasNama(f.name);
            setEkstrakMsg("Berkas video tersimpan. Lengkapi catatan/deskripsi adegan di bawah untuk dianalisis.");
          }} />
      </Field>
      {ekstrakMsg && <p className="mt-2 text-[11px] text-text-muted">{ekstrakMsg}</p>}
      <Field label="Catatan / deskripsi adegan">
        <textarea rows={6} value={dataInput} onChange={(e) => setDataInput(e.target.value)} placeholder="mis.&#10;00:00–00:15 Ruang kelas, dosen menulis di papan&#10;00:16–00:40 Siswa membalas pesan di ponsel" className={`${inputCls} font-mono`} />
      </Field>
      <div className="mt-5">
        <Tombol variant="soft" onClick={handleOlah} disabled={!isFormValid || loading} icon={<IcPlay />}>
          {loading ? "Memproses..." : "Mulai Analisis Visual"}
        </Tombol>
      </div>
    </div>
  );

  const modalForm = formBuka ? (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-8" role="dialog" aria-modal="true">
      <div className="w-full max-w-2xl rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-text-primary">📋 Buat Google Form + Spreadsheet Respons{formTarget === "smartpls" ? " (SmartPLS)" : " (SPSS)"}</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">
              Sistem menyiapkan kode Apps Script. Jalankan di Google → terbentuk Form + Spreadsheet berisi jawaban responden yang sudah lulus uji.
            </p>
          </div>
          <button type="button" onClick={() => setFormBuka(false)} aria-label="Tutup" className="shrink-0 rounded-md px-2 py-1 text-text-muted hover:bg-bg-surface-hover">✕</button>
        </div>

        {!formHasil ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Jumlah responden</label>
                <input type="number" min={30} max={600} value={formN} onChange={(e) => setFormN(Number(e.target.value))} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Butir X1</label>
                <input type="number" min={3} max={20} value={formX1} onChange={(e) => setFormX1(Number(e.target.value))} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Butir X2</label>
                <input type="number" min={3} max={20} value={formX2} onChange={(e) => setFormX2(Number(e.target.value))} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Butir Y</label>
                <input type="number" min={3} max={20} value={formY} onChange={(e) => setFormY(Number(e.target.value))} className={inputCls} />
              </div>
            </div>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-bold text-text-primary">Judul form (dari “Judul penelitian”)</label>
              <input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Pengaruh Motivasi Kerja dan Budaya Organisasi terhadap Kinerja Pegawai" className={inputCls} />
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-text-muted">
              Skala Likert 1–5 · demografi: jenis kelamin, usia, pendidikan · jawaban diverifikasi lulus SPSS + SmartPLS.
            </p>
            <div className="mt-5 flex items-center gap-3">
              <Tombol onClick={buatGoogleForm} disabled={formLoading}>
                {formLoading ? "Menyusun..." : "Buat Google Form + Spreadsheet"}
              </Tombol>
              {formMsg && <span className={`text-[11px] ${formMsg.ok ? "text-emerald-600" : "text-accent-red"}`}>{formMsg.text}</span>}
            </div>
          </>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                ✓ Lulus uji SPSS{formHasil.verifikasi?.smartpls ? " + SmartPLS" : ""}
              </span>
              <span className="text-[11px] text-text-muted">N={formHasil.n} · siap dijalankan di Google</span>
            </div>

            <ol className="mt-3 list-decimal space-y-1 pl-5 text-[11px] leading-relaxed text-text-secondary">
              <li>Buka <span className="font-semibold">script.google.com</span> → New project.</li>
              <li>Tempel kode di bawah, klik <b>Run</b> lalu izinkan akses.</li>
              <li>Buka menu <b>Executions → Logs</b>: di sana ada link Form &amp; Spreadsheet.</li>
            </ol>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={salinScript} className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700">Salin Apps Script</button>
              <button type="button" onClick={() => formHasil && unduhBlob("google-form.gs", formHasil.script, "text/plain")} className="rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-surface-hover">Unduh .gs</button>
              <button type="button" onClick={() => formHasil && unduhBlob("data-kuisioner.csv", formHasil.csv, "text/csv")} className="rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-surface-hover">Unduh CSV</button>
              <button type="button" onClick={() => formHasil && unduhBase64("data-kuisioner.xlsx", formHasil.xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")} className="rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-surface-hover">Unduh XLSX</button>
              {salinTeks && <span className="text-[11px] text-emerald-600">{salinTeks}</span>}
            </div>

            <textarea readOnly value={formHasil.script} rows={10} className={`${inputCls} mt-3 font-mono text-[10px]`} aria-label="Kode Google Apps Script" />

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-4">
              <Tombol variant="soft" onClick={pakaiDataOlah}>Pakai data ini untuk Olah Data</Tombol>
              <button type="button" onClick={() => setFormHasil(null)} className="text-[11px] text-text-muted hover:text-text-primary">Atur ulang</button>
            </div>
          </>
        )}
      </div>
    </div>
  ) : null;

  const modalPanel = panelBuka ? (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-8" role="dialog" aria-modal="true">
      <div className="w-full max-w-2xl rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-text-primary">📊 Buat Data Panel EViews (Lulus Uji)</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">
              Sistem menyusun data panel (entitas × periode) yang diverifikasi lulus uji Chow/Hausman/LM, stasioneritas ADF, asumsi klasik, dan koefisien signifikan.
            </p>
          </div>
          <button type="button" onClick={() => setPanelBuka(false)} aria-label="Tutup" className="shrink-0 rounded-md px-2 py-1 text-text-muted hover:bg-bg-surface-hover">✕</button>
        </div>

        {!panelHasil ? (
          <>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Jumlah entitas</label>
                <input type="number" min={3} max={60} value={panelEntitas} onChange={(e) => setPanelEntitas(Number(e.target.value))} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Jumlah periode</label>
                <input type="number" min={6} max={24} value={panelPeriode} onChange={(e) => setPanelPeriode(Number(e.target.value))} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-text-primary">Jumlah prediktor</label>
                <input type="number" min={1} max={5} value={panelX} onChange={(e) => setPanelX(Number(e.target.value))} className={inputCls} />
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-text-muted">
              Struktur kolom <span className="font-mono">id, tahun, X1…, Y</span> · model panel terpilih otomatis (CEM/FEM/REM) · siap diunggah ke Olah Data EViews.
            </p>
            <div className="mt-5 flex items-center gap-3">
              <Tombol onClick={buatPanel} disabled={panelLoading}>
                {panelLoading ? "Menyusun..." : "Buat Data Panel"}
              </Tombol>
              {panelMsg && <span className={`text-[11px] ${panelMsg.ok ? "text-emerald-600" : "text-accent-red"}`}>{panelMsg.text}</span>}
            </div>
          </>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                ✓ Lulus uji EViews
              </span>
              <span className="text-[11px] text-text-muted">
                N={panelHasil.n} · {panelEntitas} entitas × {panelPeriode} periode
                {panelHasil.verifikasi?.model ? ` · model terpilih: ${panelHasil.verifikasi.model}` : ""}
              </span>
            </div>

            {Array.isArray(panelHasil.verifikasi?.catatan) && panelHasil.verifikasi.catatan.length > 0 && (
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">{panelHasil.verifikasi.catatan.join(" · ")}</p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => panelHasil && unduhBlob("data-panel.csv", panelHasil.csv, "text/csv")} className="rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-surface-hover">Unduh CSV</button>
              <button type="button" onClick={() => panelHasil && unduhBase64("data-panel.xlsx", panelHasil.xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")} className="rounded-lg border border-border-strong px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-surface-hover">Unduh XLSX</button>
            </div>

            <textarea readOnly value={panelHasil.csv} rows={8} className={`${inputCls} mt-3 font-mono text-[10px]`} aria-label="Pratinjau data panel (CSV)" />

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-4">
              <Tombol variant="soft" onClick={pakaiDataPanel}>Pakai data ini untuk Olah Data</Tombol>
              <button type="button" onClick={() => setPanelHasil(null)} className="text-[11px] text-text-muted hover:text-text-primary">Atur ulang</button>
            </div>
          </>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex h-full flex-col bg-bg-base">
      {/* Top Header (paritas: chip kredit di kanan) */}
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border-subtle bg-bg-surface px-4 sm:px-8">
        <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-bg-surface-hover text-text-secondary"><IcChart size={16} /></span>
          Olah Data
        </div>
        <CreditBadge />
      </header>

      <div className="flex-1 overflow-y-auto pb-24">
        {!selectedTool ? (
          <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
            <div className="mb-6 flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/10 text-brand-primary"><IcChart /></div>
              <div>
                <h1 className="text-xl font-bold text-text-primary sm:text-2xl">Olah Data</h1>
                <p className="mt-1 text-sm text-text-secondary">Pilih jenis olah data sesuai penelitianmu — hasilnya bisa langsung jadi data Bab IV.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {TOOLS.map((t) => (
                <button key={t.id} type="button" onClick={() => { setSelectedTool(t.id); setHasil(""); setLengkap(null); }}
                  className="group flex flex-col rounded-2xl border border-border-subtle bg-bg-surface p-5 text-left transition-colors hover:border-brand-primary/60 hover:shadow-sm">
                  <div className={`mb-3 flex h-11 w-11 items-center justify-center rounded-xl ${t.aksen === "green" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-brand-primary/10 text-brand-primary"}`}>
                    {t.icon}
                  </div>
                  <h2 className="flex items-center gap-1 text-base font-bold text-text-primary transition-colors group-hover:text-brand-primary">
                    {t.judul}
                    <IcChevron size={15} className="opacity-30 transition-opacity group-hover:opacity-100" />
                  </h2>
                  <p className={`mt-1 text-[10px] font-bold uppercase tracking-widest ${t.aksen === "green" ? "text-emerald-600 dark:text-emerald-400" : "text-brand-primary"}`}>{t.tag}</p>
                  <p className="mt-3 flex-1 text-sm leading-relaxed text-text-secondary">{t.desc}</p>
                  <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                    <IcCoin /> {t.harga}
                  </p>
                  {t.id === "spss" && jumlahSimpanan > 0 && (
                    <p className="mt-1.5 text-[11px] text-text-muted">{jumlahSimpanan} analisis tersimpan</p>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
            <button type="button" onClick={kembali} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline">
              <IcArrowLeft /> Pilih fitur lain
            </button>

            <div className="mb-4 flex items-center gap-2 text-xs text-text-muted">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-bg-surface text-brand-primary">{toolAktif?.icon}</span>
              <span className="font-semibold uppercase tracking-widest">{toolAktif?.tag}</span>
            </div>

            {selectedTool === "transkripsi" && panelTranskripsi}
            {selectedTool === "spss" && panelSpss}
            {selectedTool === "smartpls" && panelSmartpls}
            {selectedTool === "eviews" && panelEviews}
            {selectedTool === "kualitatif" && panelKualitatif}
            {selectedTool === "dokumen" && panelDokumen}
            {selectedTool === "visual" && panelVisual}

            {jobAktif && (
              <div className="mt-4 rounded-xl border border-brand-primary/30 bg-brand-primary/5 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-text-primary">{job.status === "menunggu" ? "Menunggu antrean..." : "Memproses di latar belakang..."}</span>
                  <span className="text-xs tabular-nums text-text-muted">{Math.max(0, Math.min(100, Math.round(job.progress || 0)))}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-surface-hover" role="progressbar" aria-valuenow={Math.round(job.progress || 0)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-brand-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(100, Math.round(job.progress || 0)))}%` }} />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <p className="text-[11px] text-text-muted">{job.label || "Memproses..."} — tugas tetap berjalan walau tab ditutup.</p>
                  <button onClick={batalJobAntrean} className="shrink-0 rounded-md border border-border-strong px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:bg-bg-surface-hover">Batalkan</button>
                </div>
              </div>
            )}

            {needsTopup && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-accent-red/30 bg-accent-red/10 p-4 text-sm text-text-primary">
                <span>Kredit habis. Top-up untuk lanjut.</span>
                <Link href="/dashboard/billing" className="whitespace-nowrap rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white">Pilih Paket →</Link>
              </div>
            )}

            {kartuHasil}
          </div>
        )}
      </div>
      {modalForm}
      {modalPanel}
    </div>
  );
}
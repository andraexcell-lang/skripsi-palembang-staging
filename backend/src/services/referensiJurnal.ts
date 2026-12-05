/**
 * MESIN REFERENSI JOURNAL-FIRST (kuantitatif).
 *
 * Alur:
 *   judul → variabel & hipotesis → 3 jurnal unik per hipotesis (rentang tahun pengguna)
 *   → baca daftar referensi tiap jurnal → panen buku (Crossref + OpenAlex)
 *   → pilih sumber dimensi/indikator per variabel → blok prompt + entri pustaka.
 *
 * Semua data berasal dari Crossref/OpenAlex (tanpa data fiktif). Bila sebuah
 * jurnal tidak punya daftar referensi, jurnal itu tetap dipakai sebagai sitasi
 * tetapi tidak menyumbang buku.
 */
import { createHash } from 'crypto';

const MAILTO = 'admin@skripsiplg.my.id';
// Batas atas selalu tahun berjalan (tidak ada kolom tahun akhir di aplikasi).
const TAHUN_BERJALAN = new Date().getFullYear();
// Default bila pengguna tidak mengisi "Tahun terbit minimum".
const DEFAULT_JURNAL_MIN = 2022;
const DEFAULT_BUKU_MIN = 2018;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Rentang tahun referensi yang WAJIB diikuti mesin.
 * - Pengguna mengisi min_year  → jurnal DAN buku harus >= min_year (<= tahun berjalan).
 * - Pengguna tidak mengisi    → jurnal 2022–sekarang, buku fallback 2018–sekarang.
 */
export type RentangTahun = { jurnalMin: number; bukuMin: number; max: number };

export function rentangTahun(minYear?: number | string | null): RentangTahun {
  const max = TAHUN_BERJALAN;
  const n = Number(minYear);
  if (Number.isFinite(n) && n >= 1900 && n <= max) {
    const m = Math.floor(n);
    return { jurnalMin: m, bukuMin: m, max };
  }
  return { jurnalMin: DEFAULT_JURNAL_MIN, bukuMin: DEFAULT_BUKU_MIN, max };
}

function dalamRentang(tahun: string | number, min: number, max: number): boolean {
  const y = typeof tahun === 'number' ? tahun : parseInt(String(tahun || ''), 10);
  return Number.isFinite(y) && y >= min && y <= max;
}

/* ------------------------------------------------------------------ */
/* Tipe                                                               */
/* ------------------------------------------------------------------ */

export type VariabelModel = { kode: string; nama: string };
export type ModelPenelitian = {
  x: VariabelModel[];
  y: string;
  m: string | null;
  objek: string;
  judul: string;
};
export type HipotesisModel = {
  kode: string;          // H1, H2, ...
  dari: string;
  ke: string;
  via?: string;
  label: string;
  vars: string[];
};
export type BukuRef = {
  authors: string;
  year: string;
  title: string;
  publisher?: string;
  doi?: string;
  jenis: 'buku' | 'bab-buku' | 'cadangan';
  sumberJurnal?: string; // DOI jurnal asal
};
export type JurnalRef = {
  doi: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  url: string;
  abstract?: string;
  hipotesis: string[];   // hipotesis yang didukung
  refCount: number;
  buku: BukuRef[];
};
export type PoolReferensi = {
  versi: 1;
  judul: string;
  model: ModelPenelitian;
  hipotesis: HipotesisModel[];
  jurnal: JurnalRef[];
  bukuPerVar: Record<string, BukuRef[]>;
  dimSource: Record<string, { label: string; sumber: string; abstrak?: string; jenis: 'jurnal' | 'buku' }>;
  dibuat: number;
  lengkap: boolean;      // true bila 3 jurnal/hipotesis terpenuhi
  tahunMin: number;      // batas bawah jurnal (dan buku bila diisi pengguna)
  tahunBukuMin: number;  // batas bawah buku
  tahunMax: number;      // tahun berjalan
};

/* ------------------------------------------------------------------ */
/* Util                                                               */
/* ------------------------------------------------------------------ */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const low = (s: any) => String(s || '').toLowerCase();
const norm = (s: any) => low(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function getJson(url: string, timeoutMs = 12000): Promise<any | null> {
  for (let coba = 0; coba < 4; coba++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: ctl.signal,
        headers: { 'User-Agent': `mesin-referensi/1.0 (mailto:${MAILTO})` },
      });
      clearTimeout(t);
      if (res.status === 429 || res.status >= 500) { await sleep(1200 * (coba + 1)); continue; }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      clearTimeout(t);
      await sleep(600 * (coba + 1));
    }
  }
  return null;
}

function abstrakOpenAlex(inv: any): string {
  if (!inv || typeof inv !== 'object') return '';
  const kata: [string, number][] = [];
  for (const [w, pos] of Object.entries(inv)) {
    for (const p of (pos as number[]) || []) kata.push([w, Number(p)]);
  }
  kata.sort((a, b) => a[1] - b[1]);
  return kata.map((k) => k[0]).join(' ').slice(0, 1600);
}

/* ------------------------------------------------------------------ */
/* Kamus istilah (ID ↔ EN) untuk pencarian & relevansi                 */
/* ------------------------------------------------------------------ */

const SINONIM: Record<string, string[]> = {
  kompensasi: ['compensation', 'remuneration'],
  remunerasi: ['remuneration', 'compensation'],
  finansial: ['financial', 'finance'],
  financial: ['finansial', 'keuangan'],
  non: ['non'],
  turnover: ['turnover', 'perputaran', 'keluar'],
  intention: ['intention', 'intensi', 'niat'],
  intensi: ['intention', 'niat'],
  niat: ['intention', 'intensi'],
  engagement: ['engagement', 'keterlibatan', 'keterikatan'],
  keterlibatan: ['engagement', 'keterikatan'],
  keterikatan: ['engagement', 'keterlibatan'],
  support: ['support', 'dukungan'],
  dukungan: ['support'],
  organisasi: ['organizational', 'organization', 'organisasi'],
  organizational: ['organisasi', 'organisasi'],
  kepuasan: ['satisfaction'],
  satisfaction: ['kepuasan'],
  kerja: ['work', 'job', 'kerja'],
  karyawan: ['employee', 'pegawai', 'karyawan'],
  pegawai: ['employee', 'karyawan'],
  employee: ['karyawan', 'pegawai'],
  kinerja: ['performance'],
  performance: ['kinerja'],
  motivasi: ['motivation'],
  motivation: ['motivasi'],
  disiplin: ['discipline'],
  kepemimpinan: ['leadership'],
  leadership: ['kepemimpinan'],
  stres: ['stress'],
  beban: ['workload', 'load'],
  lingkungan: ['environment', 'work environment'],
  budaya: ['culture'],
  komitmen: ['commitment'],
  loyalitas: ['loyalty'],
  pengembangan: ['development'],
  karir: ['career'],
  pelatihan: ['training'],
  penghargaan: ['reward', 'recognition'],
  fleksibilitas: ['flexibility'],
  keadilan: ['justice'],
  kepercayaan: ['trust'],
  mediasi: ['mediation', 'mediating'],
  intervening: ['intervening', 'mediation'],
  retensi: ['retention'],
  keputusan: ['decision'],
  pindah: ['turnover', 'quit'],
};

const STOPWORD = new Set(['pengaruh', 'terhadap', 'melalui', 'antara', 'hubungan', 'peran', 'peranan', 'model', 'kajian', 'analisis', 'studi', 'kasus', 'dan', 'di', 'dalam', 'pada', 'untuk', 'dengan', 'serta', 'the', 'of', 'on', 'in', 'using', 'toward', 'towards', 'effect', 'relationship', 'between', 'through', 'and', 'to', 'for', 'a', 'an', 'sebagai', 'variabel', 'mederasi', 'moderasi', 'intervening', 'mediasi']);

function kataPenting(nama: string): string[] {
  return norm(nama).split(/\s+/).filter((w) => w.length >= 4 && !STOPWORD.has(w));
}

function sinonimKata(w: string): string[] {
  const out = new Set<string>([w]);
  for (const s of SINONIM[w] || []) out.add(s);
  return [...out];
}

function tokenCocok(teks: string, nama: string): boolean {
  const t = norm(teks);
  const penting = kataPenting(nama);
  if (!penting.length) return false;
  return penting.some((w) => sinonimKata(w).some((s) => t.includes(norm(s))));
}

/** Jumlah kata penting variabel yang muncul di teks (untuk relevansi buku). */
function jumlahCocok(teks: string, nama: string): number {
  const t = norm(teks);
  let n = 0;
  for (const w of kataPenting(nama)) {
    if (sinonimKata(w).some((s) => t.includes(norm(s)))) n++;
  }
  return n;
}

/** Kata inti variabel: dipakai agar buku cadangan benar-benar bertopik. */
function intiVariabel(nama: string): string[] {
  const n = norm(nama);
  if (/kompensasi|compensation|remuneration/.test(n)) return ['kompensasi', 'compensation', 'remuneration'];
  if (/turnover|pergantian/.test(n)) return ['turnover', 'pergantian'];
  if (/engagement|keterikatan|keterlibatan/.test(n)) return ['engagement', 'keterikatan', 'keterlibatan'];
  if (/support|dukungan/.test(n)) return ['support', 'dukungan'];
  if (/kepuasan|satisfaction/.test(n)) return ['kepuasan', 'satisfaction'];
  if (/kinerja|performance/.test(n)) return ['kinerja', 'performance'];
  if (/motivasi|motivation/.test(n)) return ['motivasi', 'motivation'];
  if (/disiplin|discipline/.test(n)) return ['disiplin', 'discipline'];
  if (/kepemimpinan|leadership/.test(n)) return ['kepemimpinan', 'leadership'];
  if (/budaya|culture/.test(n)) return ['budaya', 'culture'];
  if (/komitmen|commitment/.test(n)) return ['komitmen', 'commitment'];
  if (/loyalitas|loyalty/.test(n)) return ['loyalitas', 'loyalty'];
  if (/stres|stress/.test(n)) return ['stres', 'stress'];
  if (/lingkungan|environment/.test(n)) return ['lingkungan', 'environment'];
  return kataPenting(nama).slice(0, 2);
}

function cocokInti(teks: string, nama: string): boolean {
  const t = norm(teks);
  return intiVariabel(nama).some((x) => t.includes(norm(x)));
}

/** Saringan topik buku cadangan: frasa topik harus spesifik, bukan kata umum. */
function bukuTopikCocok(teks: string, nama: string): boolean {
  const t = ` ${norm(teks)} `;
  const n = norm(nama);
  if (/kompensasi|compensation|remuneration/.test(n)) {
    const inti = /kompensasi|compensation|remuneration/.test(t);
    const konteks = /manajemen|management|benefit|reward|employee|karyawan|human resource|sdm|strategic|total reward|insentif|incentive|non.?finansial|non.?financial/.test(t);
    const salah = /indigenous|wrongful|conviction|insurance|liability|civil|legal|hukum|profit|laba|tax|pajak|algorithm|apologies|abandonment|bank|asuransi|ganti rugi|carbon|neutrality|human rights|violations?|european community|commodity|securities|ceo|\bboard\b|loss and\/or expense|direct loss|sustainable development|searchability|data accuracy|recovery of direct|\bbau\b/.test(t);
    // Buang buku yang secara eksplisit HANYA tentang kompensasi finansial pasar/legal
    // (variabel penelitian adalah kompensasi NON FINANSIAL).
    const hanyaFinansial = /financial compensation|compensation fund|compensation scheme|monetary compensation/.test(t)
      && !/non.?finansial|non.?financial|management|manajemen|human resource|employee|benefit|reward/.test(t);
    return inti && konteks && !salah && !hanyaFinansial;
  }
  if (/turnover|pergantian/.test(n)) {
    const salah = /trade turnover|shift turnover|migration and labour turnover|land plot|legal|hukum|\blaw\b|\btax\b|\btaxes\b|wto|business taxes|restrictions on the turnover|monography|european union|\beu\b|legitimacy|political|parliament|electoral|party system|civil service turnover/i.test(t);
    const konteks = /turnover intention|employee turnover|staff turnover|labor turnover|labour turnover|pergantian karyawan|retention and turnover|workforce|workplace|employee|staff|personnel|human resource|industry|hotel|bank|nurse|karyawan|pegawai/.test(t);
    return /turnover/.test(t) && konteks && !salah;
  }
  if (/engagement|keterikatan|keterlibatan/.test(n)) {
    return /employee engagement|work engagement|keterikatan kerja|keterlibatan kerja|engaged workforce|engagement/.test(t);
  }
  if (/support|dukungan/.test(n)) {
    // Sumber buku POS sering berjudul umum (Organizational Behavior / HRM) tetapi
    // membahas dukungan organisasi; tetap diterima selama topiknya dekat.
    return /perceived organizational support|organizational support|dukungan organisasi|perceived support|organisational support/.test(t)
      || /organizational behavior|perilaku organisasi|human resource management|manajemen sumber daya manusia|social exchange/.test(t);
  }
  return cocokInti(teks, nama);
}

/** Penulis harus nama nyata, bukan placeholder OpenAlex. */
function penulisValid(a: string): boolean {
  const first = String(a || '').split(/[;,]|\s+dan\s+/i)[0].trim();
  return !!first && first.length >= 2 && !PENULIS_JUNK_RE.test(first);
}

/** Saring string yang sebenarnya daftar penulis / heading, bukan judul buku. */
function judulBukanBuku(t: string): boolean {
  const s = String(t || '').trim();
  if (s.length < 8) return true;
  if (JUDUL_JUNK_RE.test(s)) return true;
  // "Ringle CM, Sarstedt M" / "Hair JF, Black WC, Babin BJ" → daftar penulis
  if (/^[A-Z][\p{L}'-]+(?:\s+[A-Z]{1,3})?(?:,\s*[A-Z][\p{L}'-]+(?:\s+[A-Z]{1,3})?)+\s*$/u.test(s)) return true;
  // Judul sangat pendek tanpa kata huruf kecil → kemungkinan nama/heading
  if (s.split(/\s+/).length <= 5 && !/[a-z]{3}/.test(s)
    && !/MANAJEMEN|KINERJA|KEPUASAN|TURNOVER|KOMPENSASI|ENGAGEMENT|ORGANISASI|SUMBER DAYA/i.test(s)) return true;
  // Judul bergaya ARTIKEL (bukan buku teori): sumber dimensi/pengertian sebaiknya
  // buku nyata, bukan artikel yang nyelip di daftar referensi jurnal.
  if (/^(the|a|an)\s+(effect|impact|role|influence|importance|relationship|mediating|influence|determinants?)\b/i.test(s)) return true;
  if (/\b(a study on|an analysis of|bibliometric|systematic (?:literature )?review|scoping review|mediating (?:role|effect)|moderating (?:role|effect)|empirical (?:study|evidence))\b/i.test(s)) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Parser judul → model penelitian                                    */
/* ------------------------------------------------------------------ */

function bersihkanFrasa(s: string): string {
  return String(s || '')
    .replace(/[“”"']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
    .trim();
}

function potongObjek(s: string): { inti: string; objek: string } {
  const t = bersihkanFrasa(s);
  const re = /\b(pada|di|karyawan|pegawai|mahasiswa|siswa|guru|dosen|staf|tenaga|pt\.?|cv\.?|ud\.?|perusahaan|instansi|rumah sakit|bank|kantor|studi kasus|studi pada|objek)\b/i;
  const m = t.search(re);
  if (m < 0) return { inti: t, objek: '' };
  return { inti: bersihkanFrasa(t.slice(0, m)), objek: bersihkanFrasa(t.slice(m)) };
}

function pisahIV(s: string): string[] {
  return bersihkanFrasa(s)
    .split(/\s+(?:dan|serta|&)\s+|,\s*/i)
    .map(bersihkanFrasa)
    .filter((x) => x.length >= 3);
}

/**
 * Parse judul kuantitatif umum. Mengembalikan null bila pola dasar tidak dikenali
 * (pemanggil lalu memakai perilaku lama).
 */
export function parseModelJudul(judulAsli: string): ModelPenelitian | null {
  const judul = bersihkanFrasa(judulAsli);
  if (!judul) return null;
  let s = judul
    .replace(/^(pengaruh|analisis|kajian|studi|peran|implementasi|evaluasi|determinan|faktor-faktor yang mempengaruhi)\s+/i, '')
    .trim();

  // Pola "X sebagai variabel intervening/mediasi/moderasi pada pengaruh A dan
  // B terhadap Y" — sama seperti pola memediasi, mediator mendahului variabel
  // bebas sehingga tanpa cabang ini Z hilang dari model.
  const mSebagai = s.match(
    /^(.+?)\s+sebagai\s+(?:variabel\s+)?(?:intervening|mediasi|moderasi|perantara)\s+(?:pada|dalam|atas)?\s*(?:pengaruh|pengaruhnya|efek|dampak)?\s*(.+?)\s+terhadap\s+(.+)$/i,
  );
  if (mSebagai) {
    const mediator = bersihkanFrasa(mSebagai[1]);
    const iv = pisahIV(mSebagai[2]);
    const dv = potongObjek(mSebagai[3]);
    if (iv.length && dv.inti && mediator.length >= 3) {
      return {
        x: iv.map((nama, i) => ({ kode: `X${i + 1}`, nama })),
        y: dv.inti,
        m: mediator,
        objek: dv.objek,
        judul,
      };
    }
  }

  // Pola mediasi/moderasi dengan tata bahasa "X (dalam) memediasi/memoderasi
  // pengaruh A dan B terhadap Y" — mediator ditulis SEBELUM kata kerja, bukan
  // setelah "melalui"/"dimediasi oleh". Tanpa cabang ini, "MOTIVASI KERJA"
  // ikut masuk variabel bebas dan model kehilangan variabel mediasi (Z).
  const mMed2 = s.match(
    /^(.+?)\s+(?:dalam\s+)?(?:memediasi|memoderasi|mengintervensi)\s+(?:pengaruh|pengaruhnya|efek|dampak)?\s*(.+?)\s+terhadap\s+(.+)$/i,
  );
  if (mMed2) {
    const mediator = bersihkanFrasa(mMed2[1]);
    const iv = pisahIV(mMed2[2]);
    const dv = potongObjek(mMed2[3]);
    if (iv.length && dv.inti && mediator.length >= 3) {
      return {
        x: iv.map((nama, i) => ({ kode: `X${i + 1}`, nama })),
        y: dv.inti,
        m: mediator,
        objek: dv.objek,
        judul,
      };
    }
  }

  // Pola "A dan B terhadap M serta/dan dampaknya pada Y" (mis. "… TERHADAP
  // DISIPLIN KERJA SERTA DAMPAKNYA PADA KINERJA PEGAWAI …"). M adalah variabel
  // mediasi/intervening dan Y variabel terikat akhir. Ruas tengah dibuat
  // non-greedy supaya "terhadap" pertama tetap memisahkan IV → M.
  const mDampak = s.match(
    /^(.+?)\s+terhadap\s+(.+?)\s+(?:(?:serta|dan)\s+)?(?:yang\s+)?(?:berdampak|berpengaruh|dampak|pengaruh|efek|implikasi)(?:nya)?\s+(?:pada|terhadap)\s+(.+)$/i,
  );
  if (mDampak) {
    const mediator = bersihkanFrasa(mDampak[2]);
    const iv = pisahIV(mDampak[1]);
    const dv = potongObjek(mDampak[3]);
    if (iv.length && dv.inti && mediator.length >= 3) {
      return {
        x: iv.map((nama, i) => ({ kode: `X${i + 1}`, nama })),
        y: dv.inti,
        m: mediator,
        objek: dv.objek,
        judul,
      };
    }
  }

  // Pola utama: "... terhadap ... [melalui ...]"
  const mTerhadap = s.match(/^(.+?)\s+terhadap\s+(.+)$/i);
  if (!mTerhadap) {
    // Pola "X dan Y pada Z" / "hubungan X dengan Y"
    const mHub = s.match(/^(.+?)\s+(?:dengan|dan)\s+(.+)$/i);
    if (!mHub) return null;
    const kiri = pisahIV(mHub[1]);
    const kanan = potongObjek(mHub[2]);
    if (!kiri.length || !kanan.inti) return null;
    return {
      x: kiri.map((nama, i) => ({ kode: `X${i + 1}`, nama })),
      y: kanan.inti,
      m: null,
      objek: kanan.objek,
      judul,
    };
  }

  const kiri = mTerhadap[1];
  let kanan = mTerhadap[2];

  // Mediator: "melalui X sebagai variabel mediasi/intervening" atau "dimediasi oleh X"
  let mediator: string | null = null;
  const mMed = kanan.match(/\s+(?:melalui|dimediasi oleh|dengan mediator|yang dimediasi oleh)\s+(.+)$/i);
  if (mMed) {
    mediator = bersihkanFrasa(mMed[1])
      .replace(/\s+sebagai\s+variabel\s+(?:mediasi|intervening|mediator|perantara).*$/i, '')
      .replace(/\s+sebagai\s+(?:variabel\s+)?(?:mediasi|intervening|mediator|perantara).*$/i, '')
      .replace(/\s+\(z\).*$/i, '')
      .trim();
    kanan = kanan.slice(0, mMed.index).trim();
  }

  const iv = pisahIV(kiri);
  const dv = potongObjek(kanan);
  if (!iv.length || !dv.inti) return null;

  return {
    x: iv.map((nama, i) => ({ kode: `X${i + 1}`, nama })),
    y: dv.inti,
    m: mediator && mediator.length >= 3 ? mediator : null,
    objek: dv.objek,
    judul,
  };
}

export function buatHipotesis(model: ModelPenelitian): HipotesisModel[] {
  const x = model.x;
  const y = model.y;
  const m = model.m;
  const out: HipotesisModel[] = [];
  let n = 1;
  const push = (dari: string, ke: string, via?: string) => {
    const kode = `H${n++}`;
    const vars = via ? [dari, via, ke] : [dari, ke];
    out.push({
      kode,
      dari,
      ke,
      via,
      label: via ? `${dari} → ${via} → ${ke}` : `${dari} → ${ke}`,
      vars,
    });
  };

  if (m) {
    if (x[0]) push(x[0].nama, y);
    if (x[1]) push(x[1].nama, y);
    if (x[0]) push(x[0].nama, m);
    if (x[1]) push(x[1].nama, m);
    push(m, y);
    if (x[0]) push(x[0].nama, y, m);
    if (x[1]) push(x[1].nama, y, m);
  } else {
    for (const v of x) push(v.nama, y);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Pencarian jurnal                                                   */
/* ------------------------------------------------------------------ */

type Kandidat = {
  doi: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  citedBy: number;
  crRefs: string[];       // daftar referensi Crossref (unstructured)
  oaRefs: string[];       // referenced_works OpenAlex
  abstract: string;
  buku: BukuRef[];
  skorBuku: number;
};

function queryHipotesis(h: HipotesisModel, model: ModelPenelitian): string[] {
  const q: string[] = [];
  const dasar = h.via ? `${h.dari} ${h.via} ${h.ke}` : `${h.dari} ${h.ke}`;
  q.push(dasar);
  if (h.via) q.push(`${dasar} mediating`);
  // variasi bahasa Inggris dari istilah yang dikenal
  const en = (s: string) => kataPenting(s).map((w) => (SINONIM[w] || [])[0] || w).join(' ');
  const enQ = h.via ? `${en(h.dari)} ${en(h.via)} ${en(h.ke)}` : `${en(h.dari)} ${en(h.ke)}`;
  if (enQ && norm(enQ) !== norm(dasar)) q.push(enQ);
  if (h.via) q.push(`${h.dari} ${h.via} ${h.ke} mediasi`);
  return [...new Set(q.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length >= 8))].slice(0, 4);
}

async function cariCrossref(query: string, rentang: RentangTahun, rows = 25): Promise<Kandidat[]> {
  const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query.slice(0, 200))}`
    + `&rows=${rows}&filter=from-pub-date:${rentang.jurnalMin}-01-01,until-pub-date:${rentang.max}-12-31,type:journal-article`
    + `&select=DOI,title,author,published,container-title,reference,is-referenced-by-count,abstract`
    + `&mailto=${MAILTO}`;
  const j = await getJson(url);
  const out: Kandidat[] = [];
  for (const it of (j?.message?.items || [])) {
    const doi = low(it.DOI).trim();
    const year = String(it.published?.['date-parts']?.[0]?.[0] || '');
    const title = (it.title || [''])[0] || '';
    if (!doi || !title || !year || !dalamRentang(year, rentang.jurnalMin, rentang.max)) continue;
    const refs = (it.reference || []).map((r: any) => String(r.unstructured || [
      r['article-title'], r['volume-title'], r['journal-title'], r.year,
    ].filter(Boolean).join(' | '))).filter(Boolean);
    out.push({
      doi,
      title,
      authors: (it.author || []).slice(0, 6).map((a: any) => `${a.family || ''}${a.given ? ', ' + a.given : ''}`.trim()).filter(Boolean).join('; ').slice(0, 300),
      year,
      venue: (it['container-title'] || [''])[0] || '',
      citedBy: Number(it['is-referenced-by-count'] || 0),
      crRefs: refs,
      oaRefs: [],
      abstract: String(it.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200),
      buku: [],
      skorBuku: 0,
    });
  }
  return out;
}

async function openalexByDoi(doi: string): Promise<{ oaId: string; refs: string[]; abstract: string; citedBy: number } | null> {
  const j = await getJson(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`
    + `?select=id,referenced_works,abstract_inverted_index,cited_by_count&mailto=${MAILTO}`);
  if (!j) return null;
  return {
    oaId: String(j.id || '').replace('https://openalex.org/', ''),
    refs: Array.isArray(j.referenced_works) ? j.referenced_works : [],
    abstract: abstrakOpenAlex(j.abstract_inverted_index),
    citedBy: Number(j.cited_by_count || 0),
  };
}

/* ------------------------------------------------------------------ */
/* Panen buku                                                         */
/* ------------------------------------------------------------------ */

const PENERBIT = [
  'erlangga', 'salemba', 'rajawali', 'raja grafindo', 'rajagrafindo', 'bumi aksara', 'prenada', 'kencana',
  'alfabeta', 'andi publisher', 'penerbit andi', 'gramedia', 'remaja rosdakarya', 'rosdakarya', 'refika',
  'armico', 'tarsito', 'bpfe', 'ugm press', 'ipb press', 'pustaka pelajar', 'prenadamedia', 'prenada media',
  'deepublish', 'pustaka baru', 'pustaka setia', 'sinar baru', 'tiga serangkai', 'mizan', 'balai pustaka',
  'universitas terbuka', 'penerbit universitas', 'nas media', 'gava media', 'media nusa', 'laskar ilmu',
  'pearson', 'mcgraw-hill', 'mcgraw hill', 'wiley', 'john wiley', 'routledge', 'elsevier', 'springer',
  'cengage', 'kogan page', 'palgrave', 'prentice hall', 'addison-wesley', 'addison wesley', 'blackwell',
  'oxford university press', 'cambridge university press', 'harvard business', 'jossey-bass', 'jossey bass',
  'ft press', 'financial times', 'penguin', 'random house', 'houghton mifflin', 'harcourt', 'heinemann',
  'butterworth', 'macmillan', 'edward elgar', 'crc press', 'taylor & francis', 'taylor and francis',
  'emerald', 'world scientific', 'imperial college press', 'university press',
];

const JURNAL_RE = /journal|jurnal|proceedings|conference|seminar|issn|doi\.org|doi:|https?:\/\//i;
const BUKAN_BUKU_RE = /skripsi|tesis|disertasi|thesis|dissertation|proposal|makalah|laporan|artikel|berita|news|review of|book review/i;
const METODOLOGI_RE = /metode penelitian|metodologi|statistik|spss|pls|smartpls|analisis multivariate|multivariate|lisrel|structural equation|partial least|research method|research design|statistical|econometric|analisis data|data analysis|quantitative method|qualitative method/i;
const PROSIDING_RE = /proceedings|conference|web of conferences|advances in economics|advances in social science|knE|atlantis press/i;
const UMUM_SDM_RE = /manajemen sumber daya manusia|human resource management|manajemen sdm|perilaku organisasi|organizational behavior|manajemen organisasi|organizational management|teori organisasi|organization theory/i;
// Metadata sampah dari OpenAlex (penulis placeholder) atau bagian buku yang bukan
// sumber teori variabel. Wajib disaring agar tidak masuk daftar pustaka.
const PENULIS_JUNK_RE = /^(xx+yy+zz*|tanpa penulis|anonim|anonymous|unknown|n\/?a|none)$/i;
const JUDUL_JUNK_RE = /^(foreword|preface|prologue|epilogue|abstract book|book of abstracts)\b|\b(foreword|preface)\b/i;

function tahunDari(s: string): string {
  const m = String(s || '').match(/\b(19|20)\d{2}\b/g);
  return m ? String(m[m.length - 1]) : '';
}

function judulDariUnstructured(s: string): string {
  let t = String(s || '').replace(/^.*?\((\d{4})\)[.,]?\s*/, '');
  // buang "In: ..." → ambil judul bab
  t = t.replace(/\s+In:\s+.*$/i, '').replace(/\s+in:\s+.*$/, '');
  const bagian = t.split(/\.\s+/).map((x) => x.trim()).filter(Boolean);
  const pilih = bagian.find((x) => x.length >= 12 && !PENERBIT.some((p) => low(x) === p)) || bagian[0] || t;
  return pilih.replace(/[.,;:]+$/, '').slice(0, 240);
}

function parseBukuUnstructured(s: string): BukuRef | null {
  const t = String(s || '');
  if (!t.trim() || t.length < 15) return null;
  if (BUKAN_BUKU_RE.test(t)) return null;
  const adaPub = PENERBIT.find((p) => low(t).includes(p));
  const adaIsbn = /isbn/i.test(t);
  const adaEdisi = /\b(\d+\s*(?:st|nd|rd|th)\s+ed\.?|edisi|edition)\b/i.test(t);
  const adaJurnal = JURNAL_RE.test(t);
  if (!adaPub && !adaIsbn && !adaEdisi) return null;
  // Jurnal yang kebetulan menyebut "Press" jangan dianggap buku.
  if (adaJurnal && !adaPub && !adaIsbn) return null;
  if (adaJurnal && /journal|jurnal|proceedings|conference|seminar/i.test(t) && !adaIsbn && !adaEdisi) return null;

  const year = tahunDari(t);
  const authors = t.split(/\((\d{4})\)/)[0].replace(/[.,;:\s]+$/, '').slice(0, 220).trim();
  const title = judulDariUnstructured(t);
  if (!title || title.length < 8 || judulBukanBuku(title)) return null;
  if (!penulisValid(authors)) return null;
  return {
    authors,
    year: year || 't.t.',
    title,
    publisher: adaPub ? adaPub.replace(/\b\w/g, (c) => c.toUpperCase()) : undefined,
    jenis: /\b(in:|in\s+[a-z].*\(eds?\.?\))/i.test(t) ? 'bab-buku' : 'buku',
  };
}

async function openalexBooks(refs: string[]): Promise<BukuRef[]> {
  const ids = refs.map((u) => String(u).replace('https://openalex.org/', '')).filter(Boolean);
  const out: BukuRef[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const j = await getJson(`https://api.openalex.org/works?filter=openalex:${chunk.join('|')}`
      + `&select=id,doi,title,type,publication_year,authorships,primary_location&per-page=100&mailto=${MAILTO}`);
    for (const w of (j?.results || [])) {
      if (w.type === 'book-review') continue;
      if (!['book', 'monograph', 'book-chapter'].includes(w.type)) continue;
      const year = String(w.publication_year || '');
      const title = String(w.title || '').slice(0, 240);
      if (judulBukanBuku(title) || METODOLOGI_RE.test(title)) continue;
      const authors = (w.authorships || []).slice(0, 4).map((a: any) => a.author?.display_name).filter(Boolean).join('; ');
      if (!penulisValid(authors)) continue;
      out.push({
        authors,
        year: year || 't.t.',
        title,
        publisher: w.primary_location?.source?.display_name || undefined,
        doi: String(w.doi || '').replace('https://doi.org/', ''),
        jenis: w.type === 'book-chapter' ? 'bab-buku' : 'buku',
      });
    }
  }
  return out;
}

function dedupBuku(arr: BukuRef[], sumberJurnal?: string): BukuRef[] {
  const seen = new Set<string>();
  const out: BukuRef[] = [];
  for (const b of arr) {
    if (!b.title || b.title.length < 8) continue;
    const k = norm(b.title).slice(0, 90) + '|' + (b.year || '');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...b, sumberJurnal });
  }
  return out;
}

function skorBukuUntuk(b: BukuRef, namaVar: string, rentang: RentangTahun): number {
  let s = 0;
  if (tokenCocok(b.title, namaVar)) s += 6;
  const y = parseInt(b.year, 10);
  if (dalamRentang(y, rentang.jurnalMin, rentang.max)) s += 4;
  else if (dalamRentang(y, rentang.bukuMin, rentang.max)) s += 2;
  if (b.jenis === 'buku') s += 2;
  if (METODOLOGI_RE.test(b.title)) s -= 8;
  return s;
}

/* ------------------------------------------------------------------ */
/* Pembangunan pool                                                   */
/* ------------------------------------------------------------------ */

const poolCache = new Map<string, { at: number; val: PoolReferensi }>();
const inflight = new Map<string, Promise<PoolReferensi | null>>();
const jurnalCache = new Map<string, JurnalRef>();

function kunciPool(judul: string, rentang: RentangTahun): string {
  return createHash('sha1')
    .update(`${norm(judul)}|${rentang.jurnalMin}|${rentang.bukuMin}|${rentang.max}`)
    .digest('hex');
}

function bersihPoolLama(v: any): PoolReferensi | null {
  if (!v || v.versi !== 1 || !v.model || !Array.isArray(v.hipotesis) || !Array.isArray(v.jurnal)) return null;
  const p = v as PoolReferensi;
  // Pool lama belum menyimpan rentang → anggap default agar tetap kompatibel.
  if (!Number.isFinite(Number(p.tahunMin))) p.tahunMin = DEFAULT_JURNAL_MIN;
  if (!Number.isFinite(Number(p.tahunBukuMin))) p.tahunBukuMin = DEFAULT_BUKU_MIN;
  if (!Number.isFinite(Number(p.tahunMax))) p.tahunMax = TAHUN_BERJALAN;
  return p;
}

async function lengkapiJurnal(k: Kandidat, hip: string): Promise<JurnalRef> {
  const key = k.doi;
  const cache = jurnalCache.get(key);
  if (cache) return { ...cache, hipotesis: [hip] };
  const oa = await openalexByDoi(k.doi);
  if (oa) {
    k.oaRefs = oa.refs;
    if (!k.abstract && oa.abstract) k.abstract = oa.abstract;
    k.citedBy = Math.max(k.citedBy, oa.citedBy);
  }
  const dariOa = await openalexBooks(k.oaRefs).catch(() => []);
  const dariCr = (k.crRefs || []).map(parseBukuUnstructured).filter(Boolean) as BukuRef[];
  const buku = dedupBuku([...dariOa, ...dariCr], k.doi);
  const jr: JurnalRef = {
    doi: k.doi,
    title: k.title,
    authors: k.authors,
    year: k.year,
    venue: k.venue,
    url: `https://doi.org/${k.doi}`,
    abstract: k.abstract,
    hipotesis: [hip],
    refCount: Math.max(k.crRefs.length, k.oaRefs.length),
    buku,
  };
  // Simpan SALINAN tanpa hipotesis agar cache tidak "membocorkan" hipotesis lain
  // (satu jurnal tidak boleh dipakai untuk dua hipotesis).
  jurnalCache.set(key, { ...jr, hipotesis: [] });
  return jr;
}

async function kandidatUntukHipotesis(h: HipotesisModel, model: ModelPenelitian, rentang: RentangTahun): Promise<Kandidat[]> {
  const queries = queryHipotesis(h, model);
  const peta = new Map<string, Kandidat>();
  for (const q of queries) {
    const rows = await cariCrossref(q, rentang);
    for (const k of rows) {
      if (peta.has(k.doi)) continue;
      // relevansi: minimal satu kata dari tiap variabel inti muncul di judul
      const cocokDari = tokenCocok(k.title, h.dari);
      const cocokKe = tokenCocok(k.title, h.ke);
      const cocokVia = h.via ? tokenCocok(k.title, h.via) : true;
      if (!cocokDari || !cocokKe || !cocokVia) continue;
      peta.set(k.doi, k);
    }
    await sleep(180);
  }
  return [...peta.values()];
}

export async function bangunPoolReferensi(judul: string, minYear?: number | string | null): Promise<PoolReferensi | null> {
  const model = parseModelJudul(judul);
  if (!model || !model.x.length || !model.y) return null;
  const rentang = rentangTahun(minYear);
  const hipotesis = buatHipotesis(model);
  const digunakan = new Set<string>();
  const jurnal: JurnalRef[] = [];
  const perHip = new Map<string, JurnalRef[]>();

  for (const h of hipotesis) {
    const kandidat = await kandidatUntukHipotesis(h, model, rentang);
    // urutkan kandidat: yang punya daftar referensi & banyak sitasi lebih dulu
    kandidat.sort((a, b) => (Number(b.crRefs.length > 0) - Number(a.crRefs.length > 0)) || b.citedBy - a.citedBy);
    const top = kandidat.slice(0, 6);
    const lengkap: JurnalRef[] = [];
    for (const k of top) {
      if (digunakan.has(k.doi)) continue;
      const jr = await lengkapiJurnal(k, h.kode);
      lengkap.push(jr);
      await sleep(120);
    }
    // pilih 3 dengan buku terbanyak, lalu referensi, lalu sitasi
    lengkap.sort((a, b) => (b.buku.length - a.buku.length) || (b.refCount - a.refCount));
    const pilih: JurnalRef[] = [];
    for (const jr of lengkap) {
      if (pilih.length >= 3) break;
      if (digunakan.has(jr.doi)) continue;
      pilih.push(jr);
      digunakan.add(jr.doi);
    }
    // bila kurang dari 3, pakai kandidat lain (tanpa unggul buku)
    if (pilih.length < 3) {
      for (const k of kandidat) {
        if (pilih.length >= 3) break;
        if (digunakan.has(k.doi)) continue;
        const jr = await lengkapiJurnal(k, h.kode);
        pilih.push(jr);
        digunakan.add(jr.doi);
      }
    }
    for (const jr of pilih) {
      if (!jurnal.some((x) => x.doi === jr.doi)) jurnal.push(jr);
      const arr = perHip.get(h.kode) || [];
      arr.push(jr);
      perHip.set(h.kode, arr);
    }
  }

  // ---------- buku per variabel ----------
  const vars = [
    { kode: 'Y', nama: model.y },
    ...(model.m ? [{ kode: 'Z', nama: model.m }] : []),
    ...model.x.map((v) => ({ kode: v.kode, nama: v.nama })),
  ];
  const bukuPerVar: Record<string, BukuRef[]> = {};
  const bukuTerpakai = new Set<string>();
  const kunciBuku = (b: BukuRef) => norm(b.title).slice(0, 90);
  for (const v of vars) {
    const kumpulan: BukuRef[] = [];
    for (const jr of jurnal) {
      for (const b of jr.buku) {
        // buku metodologi/daftar penulis/penulis placeholder bukan sumber definisi variabel
        if (METODOLOGI_RE.test(b.title) || judulBukanBuku(b.title) || !penulisValid(b.authors)) continue;
        // WAJIB dalam rentang tahun buku (tidak pernah keluar rentang).
        if (!dalamRentang(b.year, rentang.bukuMin, rentang.max)) continue;
        kumpulan.push(b);
      }
    }
    const unik = dedupBuku(kumpulan).filter((b) => !judulBukanBuku(b.title) && penulisValid(b.authors)
      && dalamRentang(b.year, rentang.bukuMin, rentang.max));
    // 1) Buku yang benar-benar relevan dengan nama variabel (minimal 2 kata
    //    penting cocok; variabel 1 kata cukup 1). Prioritaskan yang belum dipakai
    //    variabel lain agar tiap variabel punya sumber berbeda bila tersedia.
    const pentingVar = kataPenting(v.nama).length;
    const ambang = pentingVar >= 2 ? 2 : 1;
    const relevan = unik.filter((b) => jumlahCocok(b.title, v.nama) >= ambang);
    relevan.sort((a, b) => (skorBukuUntuk(b, v.nama, rentang) - skorBukuUntuk(a, v.nama, rentang))
      || (Number(bukuTerpakai.has(kunciBuku(a))) - Number(bukuTerpakai.has(kunciBuku(b)))));
    let pilih = relevan.slice(0, 10);

    // 2) Cadangan: buku lain DI DALAM RENTANG dari OpenAlex, WAJIB relevan dengan variabel.
    if (pilih.length < 5) {
      const en = kataPenting(v.nama).map((w) => (SINONIM[w] || [])[0] || w).join(' ');
      const kueri = [...new Set([
        `${v.nama}`,
        `${en}`,
        `${v.nama} teori`,
        `${en} book theory`,
        `${v.nama} konsep buku`,
        `${en} handbook`,
        ...intiVariabel(v.nama).map((x) => `${x} book`),
        ...intiVariabel(v.nama).map((x) => `${x} teori`),
      ])].filter((q) => q.trim().length >= 5).slice(0, 8);
      const ada = new Set(pilih.map(kunciBuku));
      for (const q of kueri) {
        if (pilih.length >= 10) break;
        const j = await getJson(`https://api.openalex.org/works?search=${encodeURIComponent(q)}`
          + `&filter=type:book|book-chapter,from_publication_date:${rentang.bukuMin}-01-01,to_publication_date:${rentang.max}-12-31&per-page=50`
          + `&select=id,doi,title,type,publication_year,authorships,primary_location&mailto=${MAILTO}`);
        const cadangan: BukuRef[] = (j?.results || []).map((w: any) => ({
          authors: (w.authorships || []).slice(0, 4).map((a: any) => a.author?.display_name).filter(Boolean).join('; ') || 'Tanpa penulis',
          year: String(w.publication_year || ''),
          title: String(w.title || '').slice(0, 240),
          publisher: w.primary_location?.source?.display_name || undefined,
          doi: String(w.doi || '').replace('https://doi.org/', ''),
          jenis: 'cadangan' as const,
          sumberJurnal: 'cadangan-openalex',
        })).filter((b: BukuRef) => b.title && !METODOLOGI_RE.test(b.title) && !judulBukanBuku(b.title)
          && penulisValid(b.authors)
          && dalamRentang(b.year, rentang.bukuMin, rentang.max)
          && !PROSIDING_RE.test(`${b.publisher || ''} ${b.title}`)
          && bukuTopikCocok(b.title, v.nama));
        for (const b of cadangan) {
          if (pilih.length >= 10) break;
          const k = kunciBuku(b);
          if (ada.has(k)) continue;
          ada.add(k);
          pilih.push(b);
        }
        await sleep(150);
      }
    }

    // 3) Jaring terakhir: buku dari daftar referensi jurnal yang relevan atau
    //    buku umum MSDM/Perilaku Organisasi (bukan topik acak).
    if (pilih.length < 5) {
      const sisa = unik.filter((b) => !pilih.some((x) => kunciBuku(x) === kunciBuku(b))
        && (jumlahCocok(b.title, v.nama) >= 1 || UMUM_SDM_RE.test(b.title)));
      sisa.sort((a, b) => skorBukuUntuk(b, v.nama, rentang) - skorBukuUntuk(a, v.nama, rentang));
      for (const b of sisa) {
        if (pilih.length >= 5) break;
        pilih.push(b);
      }
    }

    // 4) Bila masih kurang, ambil buku apa pun dari daftar referensi jurnal.
    if (pilih.length < 5) {
      const sisa2 = unik.filter((b) => !pilih.some((x) => kunciBuku(x) === kunciBuku(b)));
      sisa2.sort((a, b) => skorBukuUntuk(b, v.nama, rentang) - skorBukuUntuk(a, v.nama, rentang));
      for (const b of sisa2) {
        if (pilih.length >= 5) break;
        pilih.push(b);
      }
    }
    for (const b of pilih) bukuTerpakai.add(kunciBuku(b));
    bukuPerVar[v.kode] = pilih.slice(0, 10);
  }

  // ---------- top-up buku: pastikan >=5 buku BERTOPIK per variabel ----------
  // Bila hasil panen referensi jurnal tipis (mis. karena rate limit atau karena
  // rentang tahun pengguna mengecualikan buku lama), cari buku tambahan di dalam
  // rentang yang benar-benar bertopik variabel. Buku yang sama sekali tidak
  // bertopik dibuang bila buku bertopik sudah cukup.
  for (const v of vars) {
    const ada = bukuPerVar[v.kode] || [];
    const bertopik = (b: BukuRef) => bukuTopikCocok(b.title, v.nama) || jumlahCocok(b.title, v.nama) >= 1;
    if (ada.filter(bertopik).length >= 5) {
      bukuPerVar[v.kode] = ada.filter(bertopik).slice(0, 10);
      continue;
    }
    const punya = new Set(ada.map(kunciBuku));
    const en = kataPenting(v.nama).map((w) => (SINONIM[w] || [])[0] || w).join(' ');
    const inti = intiVariabel(v.nama);
    const kueri = [...new Set([
      `${v.nama} buku`,
      `${v.nama} book`,
      `${en} book`,
      `${en} handbook`,
      `${inti[0]} book`,
      `${inti[0]} theory book`,
      `${inti[0]} management book`,
      `buku manajemen ${inti[0]}`,
      `${inti[0]} organizational behavior`,
    ])].filter((q) => q.trim().length >= 5);
    for (let ronde = 0; ronde < 2 && bukuPerVar[v.kode].filter(bertopik).length < 5; ronde++) {
      for (const q of kueri) {
        if (bukuPerVar[v.kode].filter(bertopik).length >= 5) break;
        const j = await getJson(`https://api.openalex.org/works?search=${encodeURIComponent(q)}`
          + `&filter=type:book|book-chapter,from_publication_date:${rentang.bukuMin}-01-01,to_publication_date:${rentang.max}-12-31&per-page=50&page=${ronde + 1}`
          + `&select=id,doi,title,type,publication_year,authorships,primary_location&mailto=${MAILTO}`);
        for (const w of (j?.results || [])) {
          if (bukuPerVar[v.kode].filter(bertopik).length >= 5) break;
          const b: BukuRef = {
            authors: (w.authorships || []).slice(0, 4).map((a: any) => a.author?.display_name).filter(Boolean).join('; ') || 'Tanpa penulis',
            year: String(w.publication_year || ''),
            title: String(w.title || '').slice(0, 240),
            publisher: w.primary_location?.source?.display_name || undefined,
            doi: String(w.doi || '').replace('https://doi.org/', ''),
            jenis: 'cadangan' as const,
            sumberJurnal: 'top-up-openalex',
          };
          if (!b.title || METODOLOGI_RE.test(b.title) || judulBukanBuku(b.title) || !penulisValid(b.authors)) continue;
          if (!dalamRentang(b.year, rentang.bukuMin, rentang.max)) continue;
          if (PROSIDING_RE.test(`${b.publisher || ''} ${b.title}`)) continue;
          const k = kunciBuku(b);
          if (punya.has(k) || !bertopik(b)) continue;
          punya.add(k);
          bukuPerVar[v.kode].push(b);
          bukuTerpakai.add(k);
        }
        await sleep(150);
      }
    }
    // Buang buku non-topik bila buku bertopik sudah mencukupi (>=5).
    const topikal = bukuPerVar[v.kode].filter(bertopik);
    if (topikal.length >= 5) bukuPerVar[v.kode] = topikal.slice(0, 10);
  }

  // ---------- sumber dimensi & indikator ----------
  const dimSource: PoolReferensi['dimSource'] = {};
  const dipakaiDim = new Set<string>();
  const labelJurnal = (jr: JurnalRef) => `${jr.authors || 'Tim penulis'} (${jr.year}). ${jr.title}`;
  for (const v of vars) {
    const terkait = jurnal.filter((jr) => jr.hipotesis.some((hk) => {
      const h = hipotesis.find((x) => x.kode === hk);
      return h?.vars.includes(v.nama);
    }));
    // Sumber dimensi WAJIB bertopik variabel (judul menyebut variabel) dan
    // berpenulis jelas; jurnal yang hanya terkait lewat hipotesis tidak dipakai
    // bila ada kandidat yang tepat topik.
    const bertopik = terkait.filter((jr) => jr.authors.trim() && tokenCocok(jr.title, v.nama));
    const berpenulis = terkait.filter((jr) => jr.authors.trim());
    const dasar = bertopik.length ? bertopik : (berpenulis.length ? berpenulis : terkait);
    const skor = (jr: JurnalRef) => {
      let s = 0;
      const t = low(`${jr.title} ${jr.abstract || ''}`);
      if (/dimensi|indikator|dimension|indicator/.test(t)) s += 10;
      if (/dimensi|indikator|dimension|indicator/.test(low(jr.title))) s += 5;
      if (tokenCocok(jr.title, v.nama)) s += 5;
      if (tokenCocok(jr.abstract || '', v.nama)) s += 2;
      s += Math.min(5, jr.buku.length);
      return s;
    };
    // Utamakan sumber yang belum dipakai variabel lain.
    const belum = dasar.filter((jr) => !dipakaiDim.has(jr.doi));
    const kandidat = (belum.length ? belum : dasar).slice().sort((a, b) => skor(b) - skor(a));
    if (kandidat[0]) {
      dipakaiDim.add(kandidat[0].doi);
      dimSource[v.kode] = {
        label: labelJurnal(kandidat[0]),
        sumber: `https://doi.org/${kandidat[0].doi}`,
        abstrak: kandidat[0].abstract,
        jenis: 'jurnal',
      };
    } else if (bukuPerVar[v.kode]?.[0]) {
      const b = bukuPerVar[v.kode][0];
      dimSource[v.kode] = { label: `${b.authors} (${b.year}). ${b.title}`, sumber: b.doi ? `https://doi.org/${b.doi}` : '', jenis: 'buku' };
    }
  }

  const lengkap = hipotesis.every((h) => (perHip.get(h.kode) || []).length >= 3);
  return {
    versi: 1,
    judul: model.judul,
    model,
    hipotesis,
    jurnal,
    bukuPerVar,
    dimSource,
    dibuat: Date.now(),
    lengkap,
    tahunMin: rentang.jurnalMin,
    tahunBukuMin: rentang.bukuMin,
    tahunMax: rentang.max,
  };
}

/** Ambil pool dari cache / bangun baru. Mengembalikan null bila judul tak dikenali. */
export async function siapkanPoolReferensi(p: any, paksa = false): Promise<PoolReferensi | null> {
  const judul = String(p?.judul || '');
  if (!judul) return null;
  const rentang = rentangTahun(p?.min_year);
  const key = kunciPool(judul, rentang);
  const cocokRentang = (v: PoolReferensi) =>
    Number(v.tahunMin) === rentang.jurnalMin
    && Number(v.tahunBukuMin) === rentang.bukuMin
    && Number(v.tahunMax) === rentang.max;
  if (!paksa) {
    const hit = poolCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.val;
    // pool lama tersimpan di content proyek (bertahan setelah restart).
    // HANYA dipakai bila rentangnya sama; jika pengguna mengubah min_year,
    // pool dibangun ulang agar tidak ada referensi di luar rentang.
    const simpan = bersihPoolLama(p?.content?.referensiPool);
    if (simpan && norm(simpan.judul) === norm(judul) && cocokRentang(simpan)) {
      poolCache.set(key, { at: Date.now(), val: simpan });
      return simpan;
    }
    const jalan = inflight.get(key);
    if (jalan) return jalan;
  }
  const tugas = bangunPoolReferensi(judul, p?.min_year)
    .then((val) => {
      if (val) poolCache.set(key, { at: Date.now(), val });
      return val;
    })
    .catch(() => null)
    .finally(() => inflight.delete(key));
  inflight.set(key, tugas);
  return tugas;
}

/* ------------------------------------------------------------------ */
/* Blok prompt                                                        */
/* ------------------------------------------------------------------ */

function labelVar(pool: PoolReferensi, kode: string): string {
  if (kode === 'Y') return `Y = ${pool.model.y}`;
  if (kode === 'Z') return `Z = ${pool.model.m || 'variabel mediasi'}`;
  const v = pool.model.x.find((x) => x.kode === kode);
  return `${kode} = ${v?.nama || ''}`;
}

/** Pilih TEPAT 8 buku + 4 jurnal untuk sitasi Bab I (2 buku per variabel,
 *  1 jurnal per variabel) agar tidak menyitasi seluruh pool. */
function sitasiWajibBab1(pool: PoolReferensi): { buku: BukuRef[]; jurnal: JurnalRef[] } {
  const vars = [
    { kode: 'Y', nama: pool.model.y },
    ...(pool.model.m ? [{ kode: 'Z', nama: pool.model.m }] : []),
    ...pool.model.x.map((v) => ({ kode: v.kode, nama: v.nama })),
  ];
  const kunci = (b: BukuRef) => norm(b.title).slice(0, 80);
  const buku: BukuRef[] = [];
  const dipakai = new Set<string>();
  for (const v of vars) {
    let n = 0;
    for (const b of (pool.bukuPerVar[v.kode] || [])) {
      if (n >= 2) break;
      const k = kunci(b);
      if (dipakai.has(k)) continue;
      dipakai.add(k);
      buku.push(b);
      n++;
    }
  }
  if (buku.length < 8) {
    for (const arr of Object.values(pool.bukuPerVar)) {
      for (const b of arr) {
        if (buku.length >= 8) break;
        const k = kunci(b);
        if (dipakai.has(k)) continue;
        dipakai.add(k);
        buku.push(b);
      }
    }
  }
  const jurnal: JurnalRef[] = [];
  const jdip = new Set<string>();
  for (const v of vars) {
    const doi = String(pool.dimSource[v.kode]?.sumber || '').replace('https://doi.org/', '');
    const terkait = (j: JurnalRef) => j.hipotesis.some((hk) => {
      const h = pool.hipotesis.find((x) => x.kode === hk);
      return h?.vars.includes(v.nama);
    });
    const j = pool.jurnal.find((x) => x.doi === doi && !jdip.has(x.doi))
      || pool.jurnal.find((x) => !jdip.has(x.doi) && terkait(x) && tokenCocok(x.title, v.nama))
      || pool.jurnal.find((x) => !jdip.has(x.doi) && terkait(x));
    if (j) {
      jdip.add(j.doi);
      jurnal.push(j);
    }
  }
  for (const j of pool.jurnal) {
    if (jurnal.length >= 4) break;
    if (jdip.has(j.doi)) continue;
    jdip.add(j.doi);
    jurnal.push(j);
  }
  return { buku: buku.slice(0, 8), jurnal: jurnal.slice(0, 4) };
}

export function blokReferensiPrompt(pool: PoolReferensi, bab: string): string {
  const L: string[] = [];
  const tahunMaks = Number(pool.tahunMax) || TAHUN_BERJALAN;
  const minJurnal = Number(pool.tahunMin) || DEFAULT_JURNAL_MIN;
  const minBuku = Number(pool.tahunBukuMin) || DEFAULT_BUKU_MIN;
  const rJ = `${minJurnal}–${tahunMaks}`;
  const rB = minBuku === minJurnal ? rJ : `${minBuku}–${tahunMaks}`;
  L.push('=== MESIN REFERENSI JURNAL (SUMBER WAJIB — JANGAN MEMAKAI JURNAL DI LUAR DAFTAR INI) ===');
  L.push(`Model penelitian: ${['Y', 'Z', 'X1', 'X2', 'X3'].filter((k) => k === 'Y' || (k === 'Z' && pool.model.m) || pool.model.x.some((x) => x.kode === k)).map((k) => labelVar(pool, k)).join('; ')}.`);
  L.push(`JURNAL PER HIPOTESIS (3 jurnal unik per hipotesis, terbit ${rJ}; satu jurnal TIDAK boleh dipakai untuk dua hipotesis):`);
  for (const h of pool.hipotesis) {
    const js = pool.jurnal.filter((j) => j.hipotesis.includes(h.kode));
    L.push(`${h.kode} — ${h.label}:`);
    js.forEach((j, i) => L.push(`  ${i + 1}. ${j.authors} (${j.year}). ${j.title}. ${j.venue}. https://doi.org/${j.doi}`));
    if (!js.length) L.push('  (belum tersedia — gunakan jurnal lain yang relevan dan laporkan keterbatasannya)');
  }
  L.push('BUKU YANG TERCANTUM DI DAFTAR REFERENSI JURNAL (per variabel; PILIH TEPAT 5 BUKU PALING RELEVAN — jangan memakai buku di luar daftar ini):');
  for (const v of ['Y', 'Z', 'X1', 'X2', 'X3']) {
    const arr = pool.bukuPerVar[v];
    if (!arr || !arr.length) continue;
    L.push(`  ${labelVar(pool, v)}:`);
    arr.slice(0, 10).forEach((b, i) => L.push(`    ${i + 1}. ${b.authors} (${b.year}). ${b.title}.${b.publisher ? ` ${b.publisher}.` : ''}${b.doi ? ` https://doi.org/${b.doi}` : ''}`));
  }
  L.push('SUMBER DIMENSI & INDIKATOR (1 sumber per variabel; 2–6 dimensi; 2–4 indikator per dimensi):');
  for (const v of ['Y', 'Z', 'X1', 'X2', 'X3']) {
    const d = pool.dimSource[v];
    if (!d) continue;
    L.push(`  ${labelVar(pool, v)}: ${d.label}${d.sumber ? ` — ${d.sumber}` : ''}`);
    if (d.abstrak) L.push(`    Abstrak sumber: ${d.abstrak.slice(0, 700)}`);
  }
  if (bab === 'bab1') {
    const wajib = sitasiWajibBab1(pool);
    const nB = wajib.buku.length;
    const nJ = wajib.jurnal.length;
    L.push(`SITASI WAJIB BAB I — GUNAKAN HANYA ${nB + nJ} SUMBER INI (${nB} BUKU + ${nJ} JURNAL), DILARANG MENYEBUT SUMBER LAIN:`);
    wajib.buku.forEach((b, i) => L.push(`  B${i + 1}. ${b.authors} (${b.year}). ${b.title}.${b.publisher ? ` ${b.publisher}.` : ''}${b.doi ? ` https://doi.org/${b.doi}` : ''}`));
    wajib.jurnal.forEach((j, i) => L.push(`  J${i + 1}. ${j.authors} (${j.year}). ${j.title}. ${j.venue}. https://doi.org/${j.doi}`));
  }
  L.push('ATURAN WAJIB:');
  L.push(`- Jurnal yang disitasi HANYA dari daftar di atas; tahun jurnal ${rJ}. Buku WAJIB terbit ${rB}; DILARANG memakai buku di luar rentang tahun tersebut.`);
  L.push('- Kutipan disajikan SATU PER SATU (dilarang menumpuk beberapa sitasi dalam satu tanda kurung).');
  L.push('- DILARANG menyitasi buku metodologi (Sugiyono, Ghozali, Hair, Creswell, Sekaran, Arikunto, Moleong, Nazir) di Bab I dan Bab II; buku metodologi hanya untuk Bab III.');
  if (bab === 'bab1') {
    L.push('- Latar Belakang: gunakan HANYA 12 sumber pada daftar SITASI WAJIB BAB I di atas (8 buku + 4 jurnal). Jumlah sitasi naratif = 12; DILARANG menambah atau mengulang sumber lain.');
    L.push('- Bila jumlah buku yang tersedia pada daftar kurang dari 8, gunakan SEMUA buku yang tersedia; DILARANG mengarang buku atau memakai buku di luar daftar.');
    L.push('- Setiap nama penulis + tahun yang disebut WAJIB ada persis pada daftar di atas. DILARANG menyebut nama/tahun lain dari pengetahuan umum, termasuk jurnal yang tidak tercantum.');
    L.push('- Fenomena tiap variabel WAJIB disusun dari dimensi & indikator sumber dimensi variabel tersebut (bukan karangan).');
    L.push('- Research gap disusun dari SELURUH jurnal pada daftar di atas.');
  } else if (bab === 'bab2') {
    L.push('- Pengertian SETIAP variabel: TEPAT 5 kutipan jurnal BERBEDA (boleh dari hipotesis mana pun yang memuat variabel itu) + TEPAT 5 kutipan buku BERBEDA dari daftar. DILARANG menambah sumber lain di bagian Pengertian.');
    L.push('- Bila buku untuk suatu variabel kurang dari 5, gunakan SEMUA buku yang tersedia untuk variabel itu; DILARANG mengarang buku atau memakai buku di luar daftar.');
    L.push('- Setiap nama penulis + tahun yang disebut WAJIB ada persis pada daftar di atas. DILARANG menyebut nama/tahun lain dari pengetahuan umum.');
    L.push(`- Faktor-faktor yang mempengaruhi SETIAP variabel: TEPAT 2–3 sumber (jurnal/buku) tahun ${rJ}, sebutkan nama sumbernya; JANGAN menyitasi lebih dari 3 sumber di bagian ini.`);
    L.push(`- Dimensi & indikator SETIAP variabel: 1 sumber (jurnal/buku) tahun ${rJ}, 2–6 dimensi, dan 2–4 indikator per dimensi; turunkan indikator dari dimensi sumber itu.`);
    L.push('- Tabel penelitian terdahulu: SELURUH jurnal pada daftar di atas (bukan 16 jurnal lama).');
    L.push('- Research gap/novelty: disusun dari SELURUH jurnal pada daftar di atas.');
    L.push('- Dimensi & indikator yang ditulis di sini menjadi acuan kisi-kisi Bab III dan kuesioner Lampiran.');
  } else if (bab === 'bab3') {
    L.push('- Kisi-kisi instrumen SETIAP variabel WAJIB memakai dimensi & indikator yang sama dengan Bab II / sumber dimensi di atas.');
    L.push('- Jumlah butir pernyataan = jumlah indikator; kode butir harus konsisten dengan Lampiran.');
  } else if (bab === 'lampiran') {
    L.push('- Kuesioner WAJIB memakai indikator yang sama dengan kisi-kisi Bab III; jumlah butir = jumlah indikator.');
  }
  return L.join('\n') + '\n';
}

/* ------------------------------------------------------------------ */
/* Entri Daftar Pustaka                                               */
/* ------------------------------------------------------------------ */

export type EntriPool = {
  doi: string; title: string; authors: string; year: string; url: string;
  venue?: string; jurnal?: string; sumber?: string; terverifikasi?: boolean;
};

export function entriPustakaPool(pool: PoolReferensi): EntriPool[] {
  const out: EntriPool[] = [];
  for (const j of pool.jurnal) {
    out.push({
      doi: j.doi, title: j.title, authors: j.authors, year: j.year,
      url: j.url, venue: j.venue, jurnal: j.venue, sumber: 'jurnal-pool',
    });
  }
  for (const arr of Object.values(pool.bukuPerVar)) {
    for (const b of arr) {
      out.push({
        doi: b.doi || '', title: b.title, authors: b.authors, year: b.year,
        url: b.doi ? `https://doi.org/${b.doi}` : '', jurnal: b.publisher || '',
        sumber: b.jenis === 'cadangan' ? 'buku-cadangan' : 'buku-pool',
      });
    }
  }
  return out;
}

export function ringkasPool(pool: PoolReferensi): string {
  const per = pool.hipotesis.map((h) => `${h.kode}:${pool.jurnal.filter((j) => j.hipotesis.includes(h.kode)).length}`).join(' ');
  const buku = Object.entries(pool.bukuPerVar).map(([k, v]) => `${k}:${v.length}`).join(' ');
  return `jurnal=${pool.jurnal.length} (${per}) buku={${buku}} lengkap=${pool.lengkap}`;
}

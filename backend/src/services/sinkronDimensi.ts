/**
 * Sinkronisasi deterministik dimensi & indikator lintas bab.
 *
 * Bab II adalah SUMBER KANONIK. Kisi-kisi instrumen di Bab III dan tabel
 * kuesioner di Lampiran WAJIB memakai dimensi/indikator yang persis sama —
 * model bahasa sering mengarang ulang (mengganti nama dimensi, mengurangi
 * jumlah dimensi, atau memakai indikator berbeda). Modul ini menyalin ulang
 * tabel dari Bab II tanpa bergantung pada kepatuhan model.
 */

export type Dim = { nama: string; indikator: string[] };
export type KodeVar = 'Y' | 'Z' | 'X1' | 'X2';
export type DimMap = Partial<Record<KodeVar, Dim[]>>;

const URUT: KodeVar[] = ['Y', 'Z', 'X1', 'X2'];

const norm = (s: unknown): string =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Kata penting nama variabel (buang kata fungsi). */
const STOP = new Set([
  'dan', 'yang', 'untuk', 'pada', 'dalam', 'terhadap', 'dari', 'ke', 'di',
  'the', 'of', 'and', 'to', 'in', 'on', 'a', 'an', 'as', 'for', 'with',
  'variabel', 'variable', 'karyawan', 'employee', 'employees',
]);
const kataPenting = (s: string): string[] =>
  norm(s).split(' ').filter((w) => w.length > 2 && !STOP.has(w));

function skorCocok(judul: string, nama: string): number {
  const j = new Set(kataPenting(judul));
  const n = kataPenting(nama);
  if (!j.size || !n.length) return 0;
  let skor = 0;
  for (const w of n) {
    if (j.has(w)) skor += 3;
    else if ([...j].some((x) => x.startsWith(w) || w.startsWith(x))) skor += 1;
  }
  return skor;
}

/** Tentukan kode variabel dari judul sub-bab 2.1.x (atau posisi bila tak ada model). */
function kodeDariJudul(judul: string, idx: number, model?: any): KodeVar | '' {
  const kandidat: { kode: KodeVar; nama: string }[] = [];
  if (model) {
    if (model.y) kandidat.push({ kode: 'Y', nama: String(model.y) });
    if (model.m) kandidat.push({ kode: 'Z', nama: String(model.m) });
    for (const x of Array.isArray(model.x) ? model.x : []) {
      const kode = String(x?.kode || '').toUpperCase();
      if (kode === 'X1' || kode === 'X2') kandidat.push({ kode, nama: String(x?.nama || '') });
    }
  }
  if (kandidat.length) {
    const skor = kandidat
      .map((k) => ({ ...k, s: skorCocok(judul, k.nama) }))
      .sort((a, b) => b.s - a.s);
    if (skor[0] && skor[0].s >= 3) return skor[0].kode;
  }
  // fallback posisi lazim tesis: 2.1.1 Y, 2.1.2 Z, 2.1.3 X1, 2.1.4 X2
  return URUT[idx] || '';
}

/**
 * Ekstrak dimensi + indikator tiap variabel dari Bab II.
 * Bagian yang dibaca: "c. Dimensi dan Indikator ..." pada masing-masing
 * sub-bab 2.1.1–2.1.4.
 */
export function dimensiDariBab2(bab2: string, model?: any): DimMap {
  const t = String(bab2 || '').replace(/\r\n/g, '\n');
  if (!t.trim()) return {};
  const lines = t.split('\n');
  const heads: { idx: number; judul: string }[] = [];
  lines.forEach((l, i) => {
    const m = l.trim().match(/^2\.1\.(\d)\s+(.+)$/);
    if (m) heads.push({ idx: i, judul: m[2].trim() });
  });
  const hasil: DimMap = {};
  for (let h = 0; h < heads.length; h++) {
    const awal = heads[h].idx;
    const akhir = h + 1 < heads.length ? heads[h + 1].idx : lines.length;
    const seg = lines.slice(awal, akhir).join('\n');
    const kode = kodeDariJudul(heads[h].judul, h, model);
    if (!kode || hasil[kode]?.length) continue;
    const c = seg.search(/^c\.\s*Dimensi dan Indikator\b.*$/m);
    if (c < 0) continue;
    let blok = seg.slice(c);
    const cEnd = blok.search(/\n/);
    blok = cEnd >= 0 ? blok.slice(cEnd + 1) : '';
    const stop = blok.search(/^(?:d\.\s|[2-9]\.\d)/m);
    if (stop > 0) blok = blok.slice(0, stop);

    const dims: Dim[] = [];
    let cur: Dim | null = null;
    for (const raw of blok.split('\n')) {
      const l = raw.replace(/\t/g, ' ').trim();
      if (!l) continue;
      const md = l.match(/^(\d+)\.\s+(.+)$/);
      if (md) {
        cur = { nama: md[2].trim(), indikator: [] };
        dims.push(cur);
        continue;
      }
      const mi = l.match(/^([a-e])\.\s+(.+)$/) || l.match(/^[-*•]\s+(.+)$/);
      if (mi && cur) {
        const teks = (mi[2] ?? mi[1] ?? '').trim();
        if (teks && !/^:?-+:?$/.test(teks)) cur.indikator.push(teks);
      }
    }
    const bersih = dims
      .map((d) => ({ nama: d.nama.trim(), indikator: d.indikator.filter((x) => x.trim()) }))
      .filter((d) => d.nama && d.indikator.length);
    if (bersih.length) hasil[kode] = bersih;
  }
  return hasil;
}

const jumlahIndikator = (dims: Dim[]): number =>
  dims.reduce((n, d) => n + d.indikator.length, 0);

/** Hilangkan imbuhan "Saya " di awal indikator → frasa (aturan owner pokok 6). */
export function tanpaSaya(teks: string): string {
  const s = String(teks ?? '').trim();
  const m = s.match(/^Saya\s+([\s\S]+)$/i);
  return m ? m[1].charAt(0).toLowerCase() + m[1].slice(1) : s;
}

/** Frasa indikator → pernyataan kuesioner (Lampiran tetap kalimat orang pertama). */
export function pernyataanKuesioner(frasa: string): string {
  const s = String(frasa ?? '').trim();
  if (!s) return s;
  return /^[a-z]/.test(s) ? `Saya ${s}` : s.charAt(0).toUpperCase() + s.slice(1);
}

/** Kode item kuesioner: TI01/EE01/KNF01/POS01 — SAMA dengan bangunKuesionerTridinanti. */
export const PRE_KUES: Record<KodeVar, string> = { Y: 'TI', Z: 'EE', X1: 'KNF', X2: 'POS' };
const kodeButir = (kode: KodeVar, no: number): string =>
  `${PRE_KUES[kode]}${String(no).padStart(2, '0')}`;

function pecahBaris(l: string): string[] {
  return l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim());
}

const barisPemisah = (l: string): boolean => /^\|?[\s:|-]+\|?$/.test(l.trim()) && l.includes('-');

/** Deteksi kode variabel dari judul/heading di sekitar tabel. */
function kodeSekitar(lines: string[], start: number, kodeSel: string): KodeVar | '' {
  for (let i = start - 1, n = 0; i >= 0 && n < 10; i--, n++) {
    const l = lines[i].trim();
    if (!l) continue;
    const m = l.match(/\bVariabel\b[^\n]*\((X1|X2|Y|Z|M)\)/i) || l.match(/\((X1|X2|Y|Z|M)\)\s*$/i);
    if (m) {
      const k = m[1].toUpperCase();
      return (k === 'M' ? 'Z' : k) as KodeVar;
    }
    if (/^3\.\d\s/.test(l) && n > 2) break;
  }
  return (kodeSel || '') as KodeVar | '';
}

/** Kode dari sel "No. Butir" pada tabel (mis. X1.2.3 / Z1.1 / Y2.4). */
function kodeDariSel(rows: string[][], kolom: number): KodeVar | '' {
  for (const r of rows) {
    const sel = String(r[kolom] || '').toUpperCase();
    const m = sel.match(/^(X1|X2|M|Z|Y)[.\s-]?\d/);
    if (m) return (m[1] === 'M' ? 'Z' : m[1]) as KodeVar;
  }
  return '';
}

/** Ganti kalimat "terdiri dari X dimensi dengan total Y indikator" per variabel. */
function perbaruiKalimatJumlah(t: string, dims: DimMap): string {
  let s = t;
  const heads = [...s.matchAll(/^Variabel\s+[^\n]*?\((X1|X2|Y|Z)\)\s*$/gim)];
  for (let i = 0; i < heads.length; i++) {
    const mulai = heads[i].index || 0;
    const akhir = i + 1 < heads.length ? (heads[i + 1].index || s.length) : s.length;
    const seg = s.slice(mulai, akhir);
    const kode = heads[i][1].toUpperCase() as KodeVar;
    const d = dims[kode];
    if (!d?.length) continue;
    const baru = seg.replace(
      /terdiri\s+(?:dari|atas)\s+[^.]*?dimensi[^.]*?indikator[^.]*\./i,
      `terdiri dari ${d.length} dimensi dengan total ${jumlahIndikator(d)} indikator/butir pernyataan.`,
    );
    s = s.slice(0, mulai) + baru + s.slice(akhir);
  }
  return s;
}

/**
 * Bangun ulang tabel kisi-kisi di Bab III dari dimensi Bab II.
 * Hanya tabel yang memiliki kolom Dimensi + Indikator (dan opsional No. Butir).
 */
export function sinkronKisiKisiBab3(bab3: string, dims: DimMap): string {
  if (!bab3 || !Object.keys(dims).length) return bab3;
  const lines = String(bab3).replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim().startsWith('|') || i + 1 >= lines.length || !barisPemisah(lines[i + 1])) {
      out.push(l);
      continue;
    }
    const header = pecahBaris(l);
    const low = header.map((h) => h.toLowerCase());
    const iDim = low.findIndex((h) => h.includes('dimensi'));
    const iInd = low.findIndex((h) => h.includes('indikator'));
    if (iDim < 0 || iInd < 0) {
      out.push(l);
      continue;
    }
    // kumpulkan seluruh baris tabel
    const rows: string[][] = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().startsWith('|')) {
      if (!barisPemisah(lines[j])) rows.push(pecahBaris(lines[j]));
      j++;
    }
    const iNo = low.findIndex((h) => /^no\b|nomor/.test(h) && !h.includes('butir'));
    const iButir = low.findIndex((h) => h.includes('butir') || h.includes('item'));
    const kode = kodeSekitar(lines, i, iButir >= 0 ? kodeDariSel(rows, iButir) : '');
    const d = kode ? dims[kode] : undefined;
    if (!kode || !d?.length) {
      out.push(...lines.slice(i, j));
      i = j - 1;
      continue;
    }
    // tulis header (judul kolom butir → "Item Pernyataan") + separator, lalu baris kanonik
    const headerBaru = l.replace(/No\.?\s*Butir\s+Pernyataan/gi, 'Item Pernyataan')
      .replace(/Butir\s+Pernyataan/gi, 'Item Pernyataan');
    out.push(headerBaru, lines[i + 1]);
    let no = 0;
    const kolom = Math.max(header.length, ...rows.map((r) => r.length));
    for (let di = 0; di < d.length; di++) {
      for (let ii = 0; ii < d[di].indikator.length; ii++) {
        no++;
        const cells = new Array(kolom).fill('');
        if (iNo >= 0) cells[iNo] = String(no);
        cells[iDim] = d[di].nama;
        cells[iInd] = tanpaSaya(d[di].indikator[ii]);
        if (iButir >= 0) cells[iButir] = kodeButir(kode, no);
        out.push(`| ${cells.join(' | ')} |`);
      }
    }
    i = j - 1;
  }
  return perbaruiKalimatJumlah(out.join('\n'), dims);
}

/**
 * Bangun ulang tabel kuesioner di Lampiran dari indikator Bab II.
 * Hanya tabel 7 kolom (NO | PERNYATAAN | SS..STS) milik variabel.
 */
export function sinkronKuesionerLampiran(lampiran: string, dims: DimMap): string {
  if (!lampiran || !Object.keys(dims).length) return lampiran;
  const lines = String(lampiran).replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim().startsWith('|') || i + 1 >= lines.length || !barisPemisah(lines[i + 1])) {
      out.push(l);
      continue;
    }
    const header = pecahBaris(l);
    const low = header.map((h) => h.toLowerCase());
    const iPernyataan = low.findIndex((h) => h.includes('pernyataan'));
    const adaSkala = low.some((h) => /\bss\b|\bsts\b|sangat setuju/.test(h));
    if (iPernyataan < 0 || !adaSkala) {
      out.push(l);
      continue;
    }
    const rows: string[][] = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().startsWith('|')) {
      if (!barisPemisah(lines[j])) rows.push(pecahBaris(lines[j]));
      j++;
    }
    const iNo = low.findIndex((h) => /^no\b|nomor/.test(h));
    const kodeHead = kodeSekitar(lines, i, '');
    const kode = kodeHead || (iNo >= 0 ? kodeDariSel(rows, iNo) : '');
    const d = kode ? dims[kode] : undefined;
    if (!kode || !d?.length) {
      out.push(...lines.slice(i, j));
      i = j - 1;
      continue;
    }
    out.push(l, lines[i + 1]);
    let no = 0;
    for (let di = 0; di < d.length; di++) {
      for (let ii = 0; ii < d[di].indikator.length; ii++) {
        no++;
        const cells = new Array(Math.max(header.length, ...rows.map((r) => r.length))).fill('');
        if (iNo >= 0) cells[iNo] = kodeButir(kode, no);
        cells[iPernyataan] = pernyataanKuesioner(d[di].indikator[ii]);
        out.push(`| ${cells.join(' | ')} |`);
      }
    }
    i = j - 1;
  }
  return out.join('\n');
}

/** Terapkan sinkronisasi sesuai jenis bab. */
export function sinkronDimensiKonten(bab: string, bab2: string, model: any, teks: string): string {
  const dims = dimensiDariBab2(bab2, model);
  if (!Object.keys(dims).length) return teks;
  if (bab === 'bab3') return sinkronKisiKisiBab3(teks, dims);
  if (bab === 'lampiran') return sinkronKuesionerLampiran(teks, dims);
  return teks;
}

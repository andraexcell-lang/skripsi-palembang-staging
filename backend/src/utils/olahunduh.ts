/*
 * Util unduhan hasil olah data → Word (.docx) & Excel (.xlsx).
 * Angka tetap deterministik (tidak mengarang); hanya MEMFORMAT hasil yang sudah ada.
 * Dipakai endpoint POST /api/files/olah-unduh dan GET /api/projects/:id/olah-data/unduh.
 */
import * as XLSX from 'xlsx';

export interface PayloadOlahUnduh {
  judul?: string;
  markdown?: string;
  angka?: any;
  ringkas?: string;
  n?: number;
  variabel?: string[];
  dibuat?: string;
}

function tanpaBold(s: string): string {
  return String(s ?? '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')
    .trim();
}

function pecahBaris(s: string): string[] {
  return String(s).trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => tanpaBold(c.trim()));
}

function pemisahTabel(s: string): boolean {
  const p = pecahBaris(s);
  return p.length >= 2 && p.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s/g, '')));
}

/** Ambil semua tabel berpipa (`| ... |`) dari markdown. */
export function tabelDariMarkdown(md: string): string[][][] {
  const lines = String(md || '').split(/\r?\n/);
  const tabel: string[][][] = [];
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (t.includes('|') && i + 1 < lines.length && pemisahTabel(lines[i + 1].trim())) {
      const head = pecahBaris(t);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { rows.push(pecahBaris(lines[i])); i++; }
      tabel.push([head, ...rows]);
      continue;
    }
    i++;
  }
  return tabel;
}

function ratakan(obj: any, awalan: string, out: any[], kedalaman = 0) {
  if (out.length > 4000 || kedalaman > 6) return;
  if (obj === null || obj === undefined) { out.push([awalan, '']); return; }
  if (typeof obj === 'number' || typeof obj === 'boolean' || typeof obj === 'string') { out.push([awalan, obj]); return; }
  if (Array.isArray(obj)) { obj.forEach((v, idx) => ratakan(v, `${awalan}[${idx + 1}]`, out, kedalaman + 1)); return; }
  if (typeof obj === 'object') { for (const k of Object.keys(obj)) ratakan(obj[k], awalan ? `${awalan}.${k}` : k, out, kedalaman + 1); return; }
  out.push([awalan, String(obj)]);
}

/** Bangun .xlsx: Ringkasan, Angka (rinci), satu sheet per tabel markdown, dan Markdown mentah. */
export function buatXlsxOlah(p: PayloadOlahUnduh): Buffer {
  const wb = XLSX.utils.book_new();
  const judul = String(p.judul || 'Hasil Olah Data');
  const ringkasRows: any[][] = [
    [judul], [],
    ['Ringkasan', String(p.ringkas || '-')],
    ['Jumlah data (n)', p.n ?? ''],
    ['Variabel', Array.isArray(p.variabel) ? p.variabel.join(', ') : ''],
    ['Dibuat', p.dibuat || new Date().toISOString()], [],
    ['Catatan', 'Seluruh angka dihitung deterministik oleh sistem (bukan dikarang AI).'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ringkasRows), 'Ringkasan');

  const datar: any[][] = [['Bagian', 'Nilai']];
  if (p.angka && typeof p.angka === 'object') ratakan(p.angka, '', datar);
  if (datar.length > 1) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(datar.slice(0, 4001)), 'Angka (rinci)');

  const tabel = tabelDariMarkdown(String(p.markdown || ''));
  tabel.forEach((t, idx) => {
    const nama = `Tabel ${idx + 1}`.slice(0, 31);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(t), nama);
  });

  const mdLines = String(p.markdown || '').split(/\r?\n/).map((l) => [l]);
  if (mdLines.length > 1) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mdLines.slice(0, 5000)), 'Markdown');

  if (wb.SheetNames.length === 1) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['(tidak ada data)']]), 'Kosong');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/** Bangun .docx dari markdown (heading, tabel, daftar, kutipan) + ringkasan & meta. */
export async function buatDocxOlah(p: PayloadOlahUnduh): Promise<Buffer> {
  const docx: any = await import('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } = docx;

  const runs = (text: string): any[] => {
    const bagian = String(text ?? '').split(/(\*\*[^*]+\*\*)/g).filter((x: string) => x !== '');
    return bagian.map((b: string) => (b.startsWith('**') && b.endsWith('**')
      ? new TextRun({ text: b.slice(2, -2), bold: true })
      : new TextRun({ text: b })));
  };
  const level = (n: number) => (n <= 1 ? HeadingLevel.HEADING_1 : n === 2 ? HeadingLevel.HEADING_2 : n === 3 ? HeadingLevel.HEADING_3 : HeadingLevel.HEADING_4);

  const anak: any[] = [];
  anak.push(new Paragraph({ text: String(p.judul || 'Hasil Olah Data'), heading: HeadingLevel.TITLE, spacing: { after: 160 } }));
  if (p.ringkas) anak.push(new Paragraph({ children: [new TextRun({ text: 'Ringkasan: ', bold: true }), ...runs(String(p.ringkas))], spacing: { after: 80 } }));
  const meta: string[] = [];
  if (p.n !== undefined && p.n !== null) meta.push(`n = ${p.n}`);
  if (Array.isArray(p.variabel) && p.variabel.length) meta.push(`Variabel: ${p.variabel.join(', ')}`);
  if (p.dibuat) meta.push(`Dibuat: ${String(p.dibuat).slice(0, 19).replace('T', ' ')}`);
  if (meta.length) anak.push(new Paragraph({ children: [new TextRun({ text: meta.join('  ·  '), italics: true, size: 18, color: '555555' })], spacing: { after: 160 } }));
  anak.push(new Paragraph({ children: [new TextRun({ text: 'Angka dihitung deterministik oleh sistem — bukan dikarang AI.', italics: true, size: 18, color: '777777' })], spacing: { after: 200 } }));

  const lines = String(p.markdown || '').split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) { i++; continue; }
    if (t.includes('|') && i + 1 < lines.length && pemisahTabel(lines[i + 1].trim())) {
      const head = pecahBaris(t);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { rows.push(pecahBaris(lines[i])); i++; }
      const lebar = Math.max(head.length, ...rows.map((r) => r.length));
      const border = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
      const borders = { top: border, bottom: border, left: border, right: border };
      const sel = (txt: string, tebal = false) => new TableCell({ borders, children: [new Paragraph({ children: tebal ? [new TextRun({ text: txt, bold: true })] : runs(txt) })] });
      const trHead = new TableRow({ tableHeader: true, children: Array.from({ length: lebar }, (_, k) => sel(head[k] || '', true)) });
      const trBody = rows.map((r) => new TableRow({ children: Array.from({ length: lebar }, (_, k) => sel(r[k] || '')) }));
      anak.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [trHead, ...trBody] }));
      anak.push(new Paragraph({ text: '', spacing: { after: 80 } }));
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) { anak.push(new Paragraph({ text: tanpaBold(h[2]), heading: level(h[1].length), spacing: { before: 160, after: 80 } })); i++; continue; }
    if (/^\s*[-*]\s+/.test(lines[i])) {
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const isi = lines[i].trim().replace(/^[-*]\s+/, '');
        anak.push(new Paragraph({ children: runs(isi), bullet: { level: 0 }, spacing: { after: 40 } }));
        i++;
      }
      continue;
    }
    if (/^>\s?/.test(t)) { anak.push(new Paragraph({ children: runs(t.replace(/^>\s?/, '')), indent: { left: 360 } })); i++; continue; }
    anak.push(new Paragraph({ children: runs(t), spacing: { after: 80 } }));
    i++;
  }

  const doc = new Document({ sections: [{ properties: {}, children: anak }] });
  return Packer.toBuffer(doc);
}

/** Nama berkas aman dari judul. */
export function slugUnduhan(judul?: string): string {
  return String(judul || 'hasil-olah-data').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60) || 'hasil-olah-data';
}
/**
 * Sinkronisasi deterministik tabel "Hasil Penelitian yang Relevan" (Bab II).
 *
 * Tabel ini dirangkum model dari 21 jurnal pool. Model kadang:
 *  - menambah baris meta-komentar ("duplikat entry? Wait ..."),
 *  - menggandakan baris (jurnal sama muncul dua kali),
 *  - menulis "(Anonim)" untuk jurnal yang metadatanya minim, atau
 *  - melewatkan satu/lebih jurnal pool.
 * Modul ini menyisir tabel: mempertahankan baris valid, membuang baris meta &
 * duplikat, memperbaiki penulis "(Anonim)", dan menambahkan baris untuk setiap
 * jurnal pool yang belum terwakili (dibangun dari metadata + abstrak).
 */

import type { JurnalRef, PoolReferensi } from './referensiJurnal';
import { titleCaseNama } from './variabelProyek';

const normTeks = (s: unknown): string =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const kataPenting = (s: string): string[] => normTeks(s).split(' ').filter((w) => w.length > 3);

/** Skor kecocokan baris tabel dengan sebuah judul jurnal (jumlah kata judul yang muncul). */
function skorCocok(baris: string, title: string): number {
  const kata = new Set(kataPenting(title));
  if (!kata.size) return 0;
  const punya = new Set(normTeks(baris).split(' '));
  let n = 0;
  for (const w of kata) if (punya.has(w)) n++;
  return n;
}

const pecahBaris = (line: string): string[] =>
  line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

const barisPemisah = (line: string): boolean => /^\|[\s:|-]+\|?$/.test(line.trim());

const tahunBaris = (sel: string): string => {
  const m = String(sel).match(/\((\d{4})\)/);
  return m ? m[1] : '';
};

function pendekPenulis(authors: string): string {
  const parts = String(authors || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return 'Anonim';
  const nama = [...new Set(parts.map((p) => (p.includes(',') ? p.split(',')[0].trim() : p.trim())).filter(Boolean))];
  const tampil = nama.slice(0, 6);
  return tampil.join(', ') + (nama.length > 6 ? ' dkk.' : '');
}

function selPeneliti(j: JurnalRef): string {
  return `${pendekPenulis(j.authors)} (${j.year}). ${j.title}. ${j.venue}.`.replace(/\s+/g, ' ').trim();
}

function metodeDari(ab: string): string {
  const t = normTeks(ab);
  const m: string[] = [];
  if (/partial least|smartpls|pls sem|\bsem\b|structural equation|lisrel|amos/.test(t)) m.push('SEM/PLS');
  if (/path analysis|analisis jalur/.test(t)) m.push('Analisis Jalur');
  if (/multiple regression|regresi linear berganda|regresi berganda/.test(t)) m.push('Regresi Berganda');
  if (/moderat/.test(t)) m.push('Analisis Moderasi');
  if (/mediat/.test(t)) m.push('Analisis Mediasi');
  return [...new Set(m)].join('; ') || 'Kuantitatif';
}

function variabelDariJudul(title: string): { indep: string[]; dep: string } {
  const t = normTeks(title);
  const indep: string[] = [];
  if (/compensation|kompensasi/.test(t)) indep.push('Kompensasi');
  if (/organizational support|perceived organizational support|\bpos\b/.test(t)) indep.push('Perceived Organizational Support');
  if (/job satisfaction|kepuasan kerja/.test(t)) indep.push('Kepuasan Kerja');
  if (/career development|pengembangan karir/.test(t)) indep.push('Pengembangan Karir');
  if (/leadership|kepemimpinan/.test(t)) indep.push('Kepemimpinan');
  if (/culture|budaya/.test(t)) indep.push('Budaya Organisasi');
  if (/commitment|komitmen/.test(t)) indep.push('Komitmen Organisasi');
  if (/engagement|keterlibatan|keterikatan/.test(t)) indep.push('Employee Engagement');
  const dep = /turnover|pergantian/.test(t)
    ? 'Turnover Intention'
    : /engagement|keterlibatan/.test(t)
      ? 'Employee Engagement'
      : /performance|kinerja/.test(t)
        ? 'Kinerja'
        : 'variabel dependen lain';
  return { indep: [...new Set(indep)], dep };
}

function kalimatMetode(ab: string): string {
  const t = String(ab || '').replace(/<\/?[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const m = t.match(/((?:the )?(?:population|sample|respondents?|participants?|data)[^.]*\.)/i);
  return m ? m[0].trim().slice(0, 200) : '';
}

function kalimatHasil(ab: string): string {
  const t = String(ab || '').replace(/<\/?[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return 'Temuan selengkapnya tercantum pada artikel sumber.';
  const m = t.match(/(the (?:results?|findings?)[^.]*\.|hasil penelitian[^.]*\.|findings? (?:show|indicate|reveal|suggest)[^.]*\.)/i);
  const mulai = m ? (m.index as number) : 0;
  const s = t.slice(mulai).split(/(?<=\.)\s+/).slice(0, 2).join(' ').trim();
  return (s || t).slice(0, 360);
}

function barisDariJurnal(j: JurnalRef, pool?: PoolReferensi): string[] {
  const { indep, dep } = variabelDariJudul(j.title);
  const ab = String(j.abstract || '');
  const hip = (j.hipotesis || []).join(', ') || '-';
  return [
    '',
    selPeneliti(j),
    `Variabel dependen: ${dep}; Variabel independen: ${indep.join(', ') || '(lihat artikel)'}; Metode: ${metodeDari(ab)}. ${kalimatMetode(ab)}`.trim(),
    kalimatModelBerbeda(pool, indep, hip),
    kalimatHasil(ab),
  ];
}

/** Kalimat kolom "Perbedaan" — model penelitian ini diambil dari pool (generik). */
function kalimatModelBerbeda(pool: PoolReferensi | undefined, indep: string[], hip: string): string {
  const m = pool?.model;
  const uji = indep.join(', ') || 'variabel lain';
  if (m && m.y) {
    const xNames = (m.x || []).map((v) => titleCaseNama(v.nama)).filter(Boolean);
    const yNama = titleCaseNama(m.y);
    const zNama = m.m ? titleCaseNama(m.m) : '';
    const model = zNama
      ? `${xNames.join(' dan ')} → ${zNama} → ${yNama}`
      : `${xNames.join(' dan ')} → ${yNama}`;
    const jenis = zNama ? 'model mediasi' : 'model penelitian';
    return `Model dan variabel independen berbeda dari penelitian ini; menguji ${uji} tanpa merancang ${jenis} ${model} secara terpadu (kode hipotesis ${hip}).`;
  }
  return `Model dan variabel independen berbeda dari penelitian ini; menguji ${uji} tanpa merancang model penelitian yang sama secara terpadu (kode hipotesis ${hip}).`;
}

export function sinkronTabelPenelitian(bab2: string, pool: PoolReferensi | undefined): string {
  if (!bab2 || !pool?.jurnal?.length) return bab2;
  const lines = String(bab2).replace(/\r\n/g, '\n').split('\n');

  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) continue;
    const head = lines[i].toLowerCase();
    if (head.includes('peneliti') && head.includes('persamaan') && head.includes('perbedaan')) {
      start = i;
      break;
    }
  }
  if (start < 0 || start + 1 >= lines.length || !barisPemisah(lines[start + 1])) return bab2;

  let end = start + 2;
  while (end < lines.length && lines[end].trim().startsWith('|')) end++;

  const header = lines[start];
  const sep = lines[start + 1];
  const dataRows = lines.slice(start + 2, end).filter((l) => l.trim() && !barisPemisah(l));
  const jurnal = pool.jurnal;
  const nKolom = pecahBaris(header).length;

  const terpakai = new Set<number>();
  const rowsOut: string[][] = [];

  for (const row of dataRows) {
    const cells = pecahBaris(row);
    const sel = cells[1] || '';
    const thn = tahunBaris(sel);
    let best = -1;
    let bestSkor = 0;
    for (let k = 0; k < jurnal.length; k++) {
      if (terpakai.has(k)) continue;
      const j = jurnal[k];
      if (thn && j.year && String(j.year) !== thn) continue;
      const sk = skorCocok(sel, j.title);
      const butuh = Math.min(4, kataPenting(j.title).length);
      if (sk >= butuh && sk > bestSkor) {
        best = k;
        bestSkor = sk;
      }
    }
    if (best < 0) continue; // baris meta / tidak cocok dengan jurnal pool → buang
    terpakai.add(best);
    const j = jurnal[best];
    if (/\(\s*anonim|^anonim|tanpa penulis/i.test(sel)) {
      cells[1] = sel.replace(/^\s*\(?\s*anonim\s*\)?/i, pendekPenulis(j.authors)).trim();
    }
    rowsOut.push(cells);
  }

  // Jurnal pool yang belum terwakili → tambahkan baris dari metadata + abstrak.
  for (let k = 0; k < jurnal.length; k++) {
    if (terpakai.has(k)) continue;
    rowsOut.push(barisDariJurnal(jurnal[k], pool));
  }

  if (!rowsOut.length) return bab2;

  const keluar: string[] = [header, sep];
  rowsOut.forEach((cells, idx) => {
    const c = cells.slice(0, nKolom);
    while (c.length < nKolom) c.push('');
    c[0] = String(idx + 1);
    for (let i = 0; i < c.length; i++) c[i] = String(c[i] ?? '').replace(/\|/g, '/').trim();
    keluar.push(`| ${c.join(' | ')} |`);
  });

  lines.splice(start, end - start, ...keluar);
  return lines.join('\n');
}

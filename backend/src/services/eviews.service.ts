/*
 * Service "Olah Data EViews" — analisis DATA PANEL DETERMINISTIK (bukan AI).
 * Paritas permintaan: uji spesifikasi model panel (Chow, Hausman, LM Breusch–Pagan)
 * + uji akar unit panel (ADF-Fisher), lalu estimasi model terpilih.
 *
 * Semua angka dihitung murni TypeScript dari data pengguna; tidak ada dependensi
 * tambahan dan tidak ada angka karangan AI. Data panel = kolom entitas (mis. id/
 * perusahaan/daerah) + waktu (tahun/periode) + variabel Y dan X.
 */
import {
  regresiOLS, invert, transpose, matMul, rata2, fCdf, tCdf,
  chi2Cdf, ujiNormalitasKS, vif, deskriptif,
} from '../lib/statistik';
import { HasilOlahData } from './olahdata.service';

const numOf = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const f3 = (v: number) => (Number.isFinite(v) ? +v.toFixed(3) : '—');

function tabelMd(head: string[], rows: (string | number)[][]): string {
  const l = (r: (string | number)[]) => '| ' + r.map((c) => String(c)).join(' | ') + ' |';
  return [l(head), '| ' + head.map(() => '---').join(' | '), ...rows.map(l)].join('\n');
}

const RE_ENTITY = /^(id|kode|firm|perusahaan|entitas|unit|daerah|provinsi|kabupaten|kota|bank|sekolah|responden|negara|country|company|entity|i)$/i;
const RE_TIME = /^(tahun|year|periode|period|waktu|time|t|bulan|month|kuartal|quarter|triwulan)$/i;
const RE_Y = /^y(\d+)?$/i;

export interface OpsiPanel {
  entity?: string;
  time?: string;
  y?: string;
  x?: string[];
  lagADF?: number;
}

interface BarisPanel { entity: string; time: number; y: number; xs: number[]; }
interface Panel {
  entity: string[];
  waktu: string[];
  yNama: string;
  xNama: string[];
  baris: BarisPanel[];
  nObs: number;
}

/* --------------------------- Parsing data panel --------------------------- */
function parseCsvMentah(teks: string): { header: string[]; rows: string[][] } {
  const baris = String(teks || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (baris.length < 2) return { header: [], rows: [] };
  const hitung = (s: string, c: string) => s.split(c).length - 1;
  const delim = hitung(baris[0], ';') > hitung(baris[0], ',') ? ';' : hitung(baris[0], '\t') > hitung(baris[0], ',') ? '\t' : ',';
  const pisah = (l: string) => l.split(delim).map((v) => v.trim().replace(/^"|"$/g, ''));
  return { header: pisah(baris[0]), rows: baris.slice(1).map(pisah) };
}

function parsePanel(teks: string, opsi: OpsiPanel = {}): Panel {
  const { header, rows } = parseCsvMentah(teks);
  if (!header.length || !rows.length) throw new Error('Data panel tidak terbaca. Kirim CSV/Excel dengan baris header.');

  const cari = (nama?: string) => (nama ? header.findIndex((h) => h.trim().toLowerCase() === nama.trim().toLowerCase()) : -1);
  let iEntity = cari(opsi.entity);
  let iTime = cari(opsi.time);

  if (iEntity < 0) iEntity = header.findIndex((h) => RE_ENTITY.test(h.trim()));
  if (iTime < 0) iTime = header.findIndex((h) => RE_TIME.test(h.trim()));
  // Fallback: entitas = kolom kategorikal (mayoritas non-angka)
  if (iEntity < 0) {
    for (let j = 0; j < header.length; j++) {
      if (j === iTime) continue;
      const vals = rows.map((r) => r[j]).filter((v) => v !== undefined && v !== '');
      if (vals.length && vals.filter((v) => !Number.isFinite(numOf(v))).length / vals.length >= 0.8) { iEntity = j; break; }
    }
  }
  // Fallback: waktu = kolom bilangan bulat tahun 1900–2100
  if (iTime < 0) {
    for (let j = 0; j < header.length; j++) {
      if (j === iEntity) continue;
      const vals = rows.map((r) => numOf(r[j])).filter(Number.isFinite);
      if (vals.length && vals.every((v) => Number.isInteger(v) && v >= 1900 && v <= 2100)) { iTime = j; break; }
    }
  }
  if (iEntity < 0) {
    throw new Error('Kolom entitas tidak ditemukan. Sertakan kolom seperti id/perusahaan/daerah/responden (atau kirim `mapping.entity`).');
  }

  const numerik = header.map((_, j) => j).filter((j) => {
    if (j === iEntity || j === iTime) return false;
    return rows.filter((r) => Number.isFinite(numOf(r[j]))).length / rows.length >= 0.9;
  });
  if (numerik.length < 2) throw new Error('Butuh minimal 2 kolom angka: satu Y dan satu prediktor X.');

  const iY = cari(opsi.y) >= 0 ? cari(opsi.y) : (numerik.find((j) => RE_Y.test(header[j].trim())) ?? numerik[numerik.length - 1]);
  const xDipilih = opsi.x && opsi.x.length
    ? opsi.x.map((n) => header.findIndex((h) => h.trim().toLowerCase() === n.trim().toLowerCase())).filter((j) => j >= 0)
    : numerik.filter((j) => j !== iY);
  if (!xDipilih.length) throw new Error('Prediktor X tidak ditemukan. Beri nama kolom X1, X2, … atau kirim `mapping.x`.');

  // Susun baris valid + waktu sintetis bila kolom waktu tidak ada.
  const hitungWaktu: Record<string, number> = {};
  const baris: BarisPanel[] = [];
  for (const r of rows) {
    const ent = String(r[iEntity] ?? '').trim();
    if (!ent) continue;
    const y = numOf(r[iY]);
    const xs = xDipilih.map((j) => numOf(r[j]));
    if (!Number.isFinite(y) || xs.some((v) => !Number.isFinite(v))) continue;
    let t = iTime >= 0 ? numOf(r[iTime]) : NaN;
    if (!Number.isFinite(t)) { hitungWaktu[ent] = (hitungWaktu[ent] || 0) + 1; t = hitungWaktu[ent]; }
    baris.push({ entity: ent, time: t, y, xs });
  }
  if (baris.length < 6) throw new Error(`Baris panel valid terlalu sedikit (n=${baris.length}). Perlu ≥6 observasi.`);

  baris.sort((a, b) => (a.entity === b.entity ? a.time - b.time : a.entity < b.entity ? -1 : 1));
  const entity = [...new Set(baris.map((b) => b.entity))];
  const waktu = [...new Set(baris.map((b) => String(b.time)))].sort((a, b) => Number(a) - Number(b));
  if (entity.length < 2) throw new Error('Panel perlu ≥2 entitas (mis. beberapa perusahaan/daerah). Data ini hanya punya satu entitas.');

  return { entity, waktu, yNama: header[iY], xNama: xDipilih.map((j) => header[j]), baris, nObs: baris.length };
}

/* --------------------------- Alat panel --------------------------- */
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const sse = (res: number[]) => sum(res.map((r) => r * r));

/** Rata-rata per entitas untuk satu vektor. */
function rataEntitas(p: Panel, ambil: (b: BarisPanel) => number): Record<string, number> {
  const tmp: Record<string, number[]> = {};
  for (const b of p.baris) (tmp[b.entity] ||= []).push(ambil(b));
  return Object.fromEntries(Object.entries(tmp).map(([k, v]) => [k, rata2(v)]));
}

/** Estimasi Fixed Effects (within transformation). */
function fixedEffects(p: Panel) {
  const my = rataEntitas(p, (b) => b.y);
  const mx = p.xNama.map((_, j) => rataEntitas(p, (b) => b.xs[j]));
  const yw = p.baris.map((b) => b.y - my[b.entity]);
  const xw = p.xNama.map((_, j) => p.baris.map((b) => b.xs[j] - mx[j][b.entity]));
  const reg = regresiOLS(yw, xw, p.xNama);
  if (!reg) throw new Error('Regresi Fixed Effects gagal (data terlalu kecil/singular).');
  const k = p.xNama.length;
  const sseFe = sse(reg.residual);
  return { reg, sseFe, beta: reg.koef.slice(1), se: reg.se.slice(1), t: reg.t.slice(1), sig: reg.sig.slice(1) };
}

/** Estimasi Random Effects (Swamy–Arora sederhana) + theta. */
function randomEffects(p: Panel, sseFe: number, dfFe: number) {
  const N = p.entity.length;
  const k = p.xNama.length;
  const tBar = p.nObs / N;
  const sigma2e = dfFe > 0 ? sseFe / dfFe : 0;

  // Regresi antar-entitas (between)
  const my = rataEntitas(p, (b) => b.y);
  const mx = p.xNama.map((_, j) => rataEntitas(p, (b) => b.xs[j]));
  const bY = p.entity.map((e) => my[e]);
  const bX = p.xNama.map((_, j) => p.entity.map((e) => mx[j][e]));
  const regB = N >= k + 2 ? regresiOLS(bY, bX, p.xNama) : null;
  const dfB = N - k - 1;
  const sigma2b = regB && dfB > 0 ? sse(regB.residual) / dfB : 0;
  const sigma2u = Math.max(0, sigma2b - sigma2e / (tBar || 1));
  const denom = tBar * sigma2u + sigma2e;
  const theta = denom > 0 ? 1 - Math.sqrt(sigma2e / denom) : 0;

  // Regresi transformed (quasi-demeaned)
  const yT = p.baris.map((b) => b.y - theta * my[b.entity]);
  const xT = p.xNama.map((_, j) => p.baris.map((b) => b.xs[j] - theta * mx[j][b.entity]));
  const reg = regresiOLS(yT, xT, p.xNama);
  if (!reg) throw new Error('Regresi Random Effects gagal (data terlalu kecil/singular).');
  const sseRe = sse(reg.residual);
  const dfRe = p.nObs - k - 1;
  const sigma2re = dfRe > 0 ? sseRe / dfRe : 0;

  // Matriks kovarians slope: sigma2 * (X'X)^-1 (blok slope)
  const Xfull = p.baris.map((_, i) => [1, ...xT.map((col) => col[i])]);
  const inv = invert(matMul(transpose(Xfull), Xfull));
  const varcov = inv ? Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => sigma2re * inv[a + 1][b + 1])) : null;

  return { reg, beta: reg.koef.slice(1), se: reg.se.slice(1), t: reg.t.slice(1), sig: reg.sig.slice(1), theta: +theta.toFixed(4), sigma2u: +sigma2u.toFixed(5), sigma2e: +sigma2e.toFixed(5), varcov };
}

/** Kovarians slope Fixed Effects (within). */
function varcovFe(p: Panel, sseFe: number, dfFe: number): number[][] | null {
  const k = p.xNama.length;
  const my = rataEntitas(p, (b) => b.y);
  const mx = p.xNama.map((_, j) => rataEntitas(p, (b) => b.xs[j]));
  const xw = p.xNama.map((_, j) => p.baris.map((b) => b.xs[j] - mx[j][b.entity]));
  const X = p.baris.map((_, i) => xw.map((col) => col[i]));
  const inv = invert(matMul(transpose(X), X));
  if (!inv) return null;
  const sigma2 = dfFe > 0 ? sseFe / dfFe : 0;
  return Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => sigma2 * inv[a][b]));
}

/** ADF satu deret (konstan + lag diferensi) → t-statistik ρ dan p satu sisi. */
function adfSatu(deret: number[], lagMaks: number): { t: number; p: number; lag: number; n: number } | null {
  const n = deret.length;
  if (n < 6) return null;
  const dy = deret.slice(1).map((v, i) => v - deret[i]);
  for (let lag = Math.min(lagMaks, Math.floor((n - 1) / 4)); lag >= 0; lag--) {
    const mulai = lag; // indeks pada dy
    const yDep = dy.slice(mulai);
    const pred: number[][] = [deret.slice(mulai, n - 1)]; // y_{t-1}
    for (let j = 1; j <= lag; j++) pred.push(dy.slice(mulai - j, n - 1 - j));
    const reg = regresiOLS(yDep, pred);
    if (!reg) continue;
    const t = reg.t[1];
    const df = reg.df;
    const p = tCdf(t, df); // satu sisi: makin negatif → makin kecil p
    return { t: +t.toFixed(3), p: +Math.max(0, Math.min(1, p)).toFixed(4), lag, n: yDep.length };
  }
  return null;
}

/* ================================ Analisis ================================ */
export function analisisEViews(teks: string, opsi: OpsiPanel = {}): HasilOlahData {
  const p = parsePanel(teks, opsi);
  const N = p.entity.length;
  const k = p.xNama.length;
  const y = p.baris.map((b) => b.y);
  const xs = p.xNama.map((_, j) => p.baris.map((b) => b.xs[j]));

  // --- Pooled OLS (Common Effect) ---
  const pooled = regresiOLS(y, xs, p.xNama);
  if (!pooled) throw new Error('Regresi Pooled OLS gagal (data terlalu kecil/singular).');
  const ssePool = sse(pooled.residual);

  // --- Fixed Effects + Chow ---
  const fe = fixedEffects(p);
  const dfFe = p.nObs - N - k;
  const chowF = dfFe > 0 && N > 1 && sseFeBesar(ssePool, fe.sseFe)
    ? ((ssePool - fe.sseFe) / (N - 1)) / (fe.sseFe / dfFe)
    : 0;
  const chowP = 1 - fCdf(chowF, N - 1, Math.max(1, dfFe));

  // --- Random Effects + Hausman + LM ---
  const re = randomEffects(p, fe.sseFe, dfFe);
  const vFe = varcovFe(p, fe.sseFe, dfFe);
  let hausmanH = 0;
  let hausmanCatatan = '';
  if (vFe && re.varcov) {
    const d = fe.beta.map((b, j) => b - re.beta[j]);
    const diff = vFe.map((row, a) => row.map((v, b) => v - re.varcov![a][b]));
    const inv = invert(diff);
    if (inv) {
      const q = d.reduce((acc, di, a) => acc + di * d.reduce((s, dj, b) => s + inv[a][b] * dj, 0), 0);
      hausmanH = Math.max(0, q);
    } else {
      hausmanCatatan = 'Matriks beda kovarians singular; Hausman memakai nilai 0 (tidak menolak REM).';
    }
  } else {
    hausmanCatatan = 'Kovarians RE/FE tidak dapat dihitung; Hausman memakai nilai 0.';
  }
  const hausmanP = 1 - chi2Cdf(hausmanH, Math.max(1, k));

  // LM Breusch–Pagan (pooled residual)
  const tBar = p.nObs / N;
  const grup: Record<string, number> = {};
  p.baris.forEach((b, i) => { grup[b.entity] = (grup[b.entity] || 0) + pooled.residual[i]; });
  const sumGrup2 = sum(Object.values(grup).map((v) => v * v));
  const lmStat = tBar > 1 && ssePool > 0
    ? +((N * tBar) / (2 * (tBar - 1)) * (sumGrup2 / ssePool - 1) ** 2).toFixed(3)
    : 0;
  const lmP = 1 - chi2Cdf(lmStat, 1);

  // --- Pemilihan model (aturan EViews umum) ---
  const chowSig = chowP < 0.05;
  const hausmanSig = hausmanP < 0.05;
  const lmSig = lmP < 0.05;
  let model = 'Pooled OLS (CEM)';
  if (chowSig) model = hausmanSig ? 'Fixed Effects (FEM)' : 'Random Effects (REM)';
  else if (lmSig) model = 'Random Effects (REM)';

  // --- Uji akar unit panel (ADF-Fisher) ---
  const lagMaks = opsi.lagADF ?? 1;
  const unitRoot: Record<string, { fisher: number; df: number; p: number; stasioner: boolean; perEntitas: { entity: string; t: number; p: number; lag: number; n: number }[] } | null> = {};
  const namaVar = [p.yNama, ...p.xNama];
  const nilaiVar = [y, ...xs];
  namaVar.forEach((nm, vi) => {
    const perEntitas: { entity: string; t: number; p: number; lag: number; n: number }[] = [];
    for (const e of p.entity) {
      const deret = p.baris.filter((b) => b.entity === e).map((b) => (vi === 0 ? b.y : b.xs[vi - 1]));
      const r = adfSatu(deret, lagMaks);
      if (r && r.p > 0 && r.p < 1) perEntitas.push({ entity: e, ...r });
    }
    if (perEntitas.length) {
      const fisher = -2 * sum(perEntitas.map((x) => Math.log(x.p)));
      const df = 2 * perEntitas.length;
      const pv = 1 - chi2Cdf(fisher, df);
      unitRoot[nm] = { fisher: +fisher.toFixed(3), df, p: +pv.toFixed(4), stasioner: pv < 0.05, perEntitas };
    } else unitRoot[nm] = null;
  });

  // --- Asumsi (pooled): normalitas + VIF ---
  const normalitas = ujiNormalitasKS(pooled.residual);
  const vifs = k > 1 ? vif(xs) : [1];

  // --- Angka terstruktur ---
  const angka = {
    n: p.nObs, variabel: [p.yNama, ...p.xNama], yKey: p.yNama, prediktor: p.xNama,
    panel: { entitas: N, periode: p.waktu.length, nObs: p.nObs, tBar: +tBar.toFixed(2), daftarEntitas: p.entity, daftarWaktu: p.waktu },
    deskriptif: Object.fromEntries([p.yNama, ...p.xNama].map((nm, i) => [nm, deskriptif(nilaiVar[i])])),
    pooled: { koef: Object.fromEntries(p.xNama.map((nm, j) => [nm, { B: pooled.koef[j + 1], SE: pooled.se[j + 1], t: pooled.t[j + 1], sig: pooled.sig[j + 1] }])), konstanta: pooled.koef[0], R2: pooled.r2, R2adj: pooled.r2adj, F: pooled.f, sigF: pooled.sigF },
    fixed: { koef: Object.fromEntries(p.xNama.map((nm, j) => [nm, { B: fe.beta[j], SE: fe.se[j], t: fe.t[j], sig: fe.sig[j] }])), R2within: fe.reg.r2, R2adj: fe.reg.r2adj, F: fe.reg.f, sigF: fe.reg.sigF },
    random: { koef: Object.fromEntries(p.xNama.map((nm, j) => [nm, { B: re.beta[j], SE: re.se[j], t: re.t[j], sig: re.sig[j] }])), theta: re.theta, sigma2u: re.sigma2u, sigma2e: re.sigma2e },
    chow: { F: +chowF.toFixed(3), df1: N - 1, df2: Math.max(1, dfFe), p: +chowP.toFixed(4), sig: chowSig },
    hausman: { chi2: +hausmanH.toFixed(3), df: k, p: +hausmanP.toFixed(4), sig: hausmanSig, catatan: hausmanCatatan || undefined },
    lm: { stat: lmStat, df: 1, p: +lmP.toFixed(4), sig: lmSig },
    model,
    unitRoot,
    normalitas,
    vif: Object.fromEntries(p.xNama.map((nm, j) => [nm, vifs[j] ?? null])),
  };

  // ------------------------------- Markdown -------------------------------
  const md: string[] = [];
  md.push(`**Olah Data EViews — Regresi Data Panel (deterministik)** — ${N} entitas × ±${f3(tBar)} periode; ${p.nObs} observasi. Seluruh angka dihitung mesin, bukan dikarang AI.`);

  md.push('\n#### Struktur & Statistik Deskriptif Panel');
  md.push(tabelMd(['Variabel', 'N', 'Mean', 'SD', 'Min', 'Maks'],
    [p.yNama, ...p.xNama].map((nm, i) => {
      const d = deskriptif(nilaiVar[i]);
      return [nm, d.n, d.mean, d.sd, d.min, d.max];
    })));

  md.push('\n#### Uji Spesifikasi Model Panel');
  md.push('##### 1) Uji Chow (Pooled OLS vs Fixed Effects)');
  md.push(`F = ${f3(chowF)}; df = (${N - 1}, ${Math.max(1, dfFe)}); p = ${f3(chowP)} → ${chowSig ? 'Tolak H0: Fixed Effects lebih tepat daripada Pooled OLS' : 'Terima H0: Pooled OLS memadai (efek individu tidak signifikan)'}.`);

  md.push('\n##### 2) Uji Hausman (Fixed vs Random Effects)');
  md.push(`χ² = ${f3(hausmanH)}; df = ${k}; p = ${f3(hausmanP)} → ${hausmanSig ? 'Tolak H0: Fixed Effects lebih tepat daripada Random Effects' : 'Terima H0: Random Effects lebih tepat daripada Fixed Effects'}.${hausmanCatatan ? ` ${hausmanCatatan}` : ''}`);

  md.push('\n##### 3) Uji LM Breusch–Pagan (Pooled OLS vs Random Effects)');
  md.push(`LM = ${f3(lmStat)}; df = 1; p = ${f3(lmP)} → ${lmSig ? 'Tolak H0: terdapat efek acak (Random Effects diperlukan)' : 'Terima H0: tidak ada efek acak (Pooled OLS memadai)'}.`);

  md.push(`\n> **Model terpilih: ${model}.**`);

  md.push('\n#### Uji Akar Unit Panel (ADF-Fisher)');
  const urRows = namaVar.map((nm) => {
    const u = unitRoot[nm];
    return [nm, u ? u.fisher : '—', u ? u.df : '—', u ? u.p : '—', u ? (u.stasioner ? 'Stasioner (p<0,05)' : 'Tidak stasioner') : 'Data tidak cukup'];
  });
  md.push(tabelMd(['Variabel', 'Fisher χ²', 'df', 'p', 'Keterangan'], urRows));
  md.push('> Catatan: ADF-Fisher menggabungkan p-value ADF tiap entitas (Maddala–Wu). H0 = deret memiliki akar unit; p<0,05 → minimal satu deret stasioner. Lag dipilih otomatis (maks 1).');

  md.push(`\n#### Estimasi Model Terpilih — ${model}`);
  if (model.startsWith('Pooled')) {
    md.push('Model: ' + `${p.yNama} = ${f3(pooled.koef[0])} ` + p.xNama.map((nm, j) => `${pooled.koef[j + 1] >= 0 ? '+' : '−'} ${Math.abs(pooled.koef[j + 1])}·${nm}`).join(' '));
    md.push(tabelMd(['Variabel', 'B', 'Std. Error', 't', 'Sig.'], pooled.nama.map((nm, j) => [nm, pooled.koef[j], pooled.se[j], pooled.t[j], pooled.sig[j]])));
    md.push(tabelMd(['R', 'R2', 'R2 adj', 'F', 'Sig. F', 'N'], [[pooled.r, pooled.r2, pooled.r2adj, pooled.f, pooled.sigF, pooled.n]]));
  } else if (model.startsWith('Fixed')) {
    md.push(tabelMd(['Variabel', 'B (within)', 'Std. Error', 't', 'Sig.'], p.xNama.map((nm, j) => [nm, fe.beta[j], fe.se[j], fe.t[j], fe.sig[j]])));
    md.push(tabelMd(['R2 within', 'R2 adj', 'F', 'Sig. F', 'N', 'Entitas'], [[fe.reg.r2, fe.reg.r2adj, fe.reg.f, fe.reg.sigF, p.nObs, N]]));
  } else {
    md.push(tabelMd(['Variabel', 'B (RE)', 'Std. Error', 't', 'Sig.'], p.xNama.map((nm, j) => [nm, re.beta[j], re.se[j], re.t[j], re.sig[j]])));
    md.push(tabelMd(['θ (theta)', 'σ²u', 'σ²e', 'N', 'Entitas'], [[re.theta, re.sigma2u, re.sigma2e, p.nObs, N]]));
  }

  md.push('\n#### Perbandingan Koefisien Tiga Model');
  md.push(tabelMd(['Variabel', 'Pooled (B)', 'Fixed (B)', 'Random (B)'],
    p.xNama.map((nm, j) => [nm, f3(pooled.koef[j + 1]), f3(fe.beta[j]), f3(re.beta[j])])));
  md.push(`\n**Uji asumsi (residual Pooled OLS):** normalitas K–S D = ${f3(normalitas.D)} (sig = ${f3(normalitas.sig)}) → ${normalitas.sig > 0.05 ? 'residual normal' : 'residual tidak normal'}; VIF = ${p.xNama.map((nm, j) => `${nm} ${f3(vifs[j] ?? 1)}`).join(', ')} → ${vifs.every((v) => v < 10) ? 'bebas multikolinearitas' : 'ada multikolinearitas'}.`);

  // Interpretasi deterministik
  const interp: string[] = [];
  interp.push(`Uji Chow ${chowSig ? 'menolak' : 'menerima'} H0 (p=${f3(chowP)}), uji Hausman ${hausmanSig ? 'menolak' : 'menerima'} H0 (p=${f3(hausmanP)}), dan uji LM ${lmSig ? 'menolak' : 'menerima'} H0 (p=${f3(lmP)}); model terpilih **${model}**.`);
  if (!model.startsWith('Pooled')) {
    const b = (model.startsWith('Fixed') ? fe : re).beta;
    interp.push(`Koefisien ${model}: ${p.xNama.map((nm, j) => `${nm} β=${f3(b[j])}`).join('; ')}.`);
  }
  const stasioner = namaVar.filter((nm) => unitRoot[nm]?.stasioner);
  interp.push(stasioner.length
    ? `ADF-Fisher menunjukkan variabel stasioner pada α=5%: ${stasioner.join(', ')}.`
    : 'ADF-Fisher tidak menolak akar unit pada semua variabel (α=5%) — pertimbangkan diferensi/kointegrasi.');
  md.push('\n#### Interpretasi');
  md.push(interp.map((t) => `- ${t}`).join('\n'));

  const betaRingkas = model.startsWith('Fixed') ? fe.beta : model.startsWith('Random') ? re.beta : pooled.koef.slice(1);
  const ringkas = `EViews panel (${N} entitas, n=${p.nObs}): Chow p=${f3(chowP)}, Hausman p=${f3(hausmanP)}, LM p=${f3(lmP)} → ${model}; ${p.xNama.map((nm, j) => `${nm} β=${f3(betaRingkas[j] ?? 0)}`).join('; ')}`;

  return { n: p.nObs, variabel: [p.yNama, ...p.xNama], yKey: p.yNama, prediktor: p.xNama, angka, markdown: md.join('\n'), ringkas };
}

function sseFeBesar(a: number, b: number): boolean {
  return Number.isFinite(a) && Number.isFinite(b) && a >= b;
}
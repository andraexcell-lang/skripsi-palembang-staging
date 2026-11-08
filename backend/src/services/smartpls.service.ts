/*
 * Service "Olah Data SmartPLS" — PLS-SEM DETERMINISTIK (bukan AI), paritas §12.
 * Dipakai oleh: POST /files/smartpls & POST /:id/olah-data/smartpls.
 *
 * Mesin: Mode A (reflective), skema bobot faktor, skor konstruk distandarkan.
 * Semua angka dihitung dari data pengguna; bootstrapping memakai seed tetap
 * sehingga hasil REPRODUSIBEL (bukan karangan AI).
 */
import {
  pearson, cronbachAlpha, regresiOLS, vif, rata2, simpanganBaku, normalCdf,
} from '../lib/statistik';
import { parseTabel, deteksiVariabel, HasilOlahData } from './olahdata.service';

const f3 = (v: number) => (Number.isFinite(v) ? +v.toFixed(3) : '—');

function tabelMd(head: string[], rows: (string | number)[][]): string {
  const l = (r: (string | number)[]) => '| ' + r.map((c) => String(c)).join(' | ') + ' |';
  return [l(head), '| ' + head.map(() => '---').join(' | '), ...rows.map(l)].join('\n');
}

/** Standarisasi z-score; kolom konstan → nol. */
function std(xs: number[]): number[] {
  const m = rata2(xs), s = simpanganBaku(xs);
  return s === 0 ? xs.map(() => 0) : xs.map((v) => (v - m) / s);
}

/** Kovarian sampel. */
function kov(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  const mx = rata2(x), my = rata2(y);
  let s = 0;
  for (let i = 0; i < n; i++) s += (x[i] - mx) * (y[i] - my);
  return s / (n - 1);
}

/** PRNG deterministik (seed tetap) untuk bootstrapping yang reprodusibel. */
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rata-rata korelasi antar-indikator DALAM satu konstruk (monotrait). */
function rataKorelasiDalam(items: number[][]): number {
  if (items.length < 2) return NaN;
  let sum = 0, cnt = 0;
  for (let a = 0; a < items.length; a++)
    for (let b = a + 1; b < items.length; b++) { sum += Math.abs(pearson(items[a], items[b])); cnt++; }
  return cnt ? sum / cnt : NaN;
}

/** HTMT dua konstruk (heterotrait–monotrait ratio). */
function htmt(itemsI: number[][], itemsJ: number[][]): number {
  let sum = 0, cnt = 0;
  for (const xi of itemsI) for (const xj of itemsJ) { sum += Math.abs(pearson(xi, xj)); cnt++; }
  const hetero = cnt ? sum / cnt : NaN;
  const den = Math.sqrt(rataKorelasiDalam(itemsI) * rataKorelasiDalam(itemsJ));
  return den > 0 ? +(hetero / den).toFixed(3) : NaN;
}

/** Q² Stone–Geisser pendekatan leave-one-out (PREDICT). */
function qSquare(y: number[], xs: number[][]): number | null {
  const n = y.length, k = xs.length;
  if (n < k + 3) return null;
  const my = rata2(y);
  let press = 0, sst = 0;
  for (let i = 0; i < n; i++) {
    const yy = y.filter((_, j) => j !== i);
    const xx = xs.map((col) => col.filter((_, j) => j !== i));
    const reg = regresiOLS(yy, xx);
    if (!reg) return null;
    let yhat = reg.koef[0];
    for (let j = 0; j < k; j++) yhat += reg.koef[j + 1] * xs[j][i];
    press += (y[i] - yhat) ** 2;
    sst += (y[i] - my) ** 2;
  }
  if (sst === 0) return null;
  return +(1 - press / sst).toFixed(3);
}

/** Persentil linear dari sampel bootstrap (q ∈ [0,1]). */
function persentil(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/**
 * SRMR (Standardized Root Mean Square Residual) — kecocokan model.
 * Membandingkan korelasi observasi antar-indikator dengan korelasi model:
 *   - indikator sekonstruk: λi·λj
 *   - indikator beda konstruk: λi·r(konstruk)·λj
 * Diagonal dianggap 1 (residual 0). Ambang: <0,08 baik; <0,10 dapat diterima.
 */
function hitungSrmr(
  z: Record<string, number[][]>,
  loading: Record<string, number[]>,
  korelasi: Record<string, Record<string, number>>,
): { srmr: number; nPasangan: number } {
  const items: { konstruk: string; z: number[]; lambda: number }[] = [];
  for (const k of Object.keys(z)) z[k].forEach((col, j) => items.push({ konstruk: k, z: col, lambda: loading[k][j] }));
  const p = items.length;
  if (p < 2) return { srmr: 0, nPasangan: 0 };
  let sum2 = 0, cnt = 0;
  for (let i = 0; i < p; i++) {
    for (let j = i; j < p; j++) {
      const a = items[i], b = items[j];
      let implied: number;
      if (i === j) implied = 1;
      else if (a.konstruk === b.konstruk) implied = a.lambda * b.lambda;
      else implied = a.lambda * (korelasi[a.konstruk]?.[b.konstruk] ?? 0) * b.lambda;
      const obs = i === j ? 1 : pearson(a.z, b.z);
      sum2 += (obs - implied) ** 2;
      cnt++;
    }
  }
  return { srmr: +Math.sqrt(sum2 / cnt).toFixed(4), nPasangan: cnt };
}

/* ================================ Analisis ================================ */
export function analisisSmartPLS(teks: string, mapping?: Record<string, string[]>): HasilOlahData {
  const { kolom, n } = parseTabel(teks);
  if (!kolom.length || n < 10) {
    throw new Error(`Data tidak terbaca atau terlalu kecil (n=${n}, kolom numerik=${kolom.length}). PLS-SEM butuh ≥10 responden & kolom angka.`);
  }

  // Pemetaan indikator per konstruk (mapping manual → deteksi otomatis X/M/Z/Y).
  let grup: Record<string, string[]> = {};
  if (mapping && Object.keys(mapping).length) {
    for (const [k, arr] of Object.entries(mapping)) {
      const ada = (arr || []).filter((nm) => kolom.some((c) => c.nama === nm));
      if (ada.length) grup[k.toUpperCase()] = ada;
    }
  }
  if (!Object.keys(grup).length) grup = deteksiVariabel(kolom);
  const keys = Object.keys(grup).sort();
  if (keys.length < 2) {
    throw new Error('Tidak menemukan ≥2 konstruk dari nama kolom. Beri nama kolom seperti X1.1…, X2.1…, M1…, Y1… atau kirim `mapping`.');
  }

  // Matriks indikator (per item) + z-score.
  const ind: Record<string, number[][]> = {};
  const z: Record<string, number[][]> = {};
  for (const k of keys) {
    ind[k] = grup[k].map((nm) => kolom.find((c) => c.nama === nm)!.data);
    z[k] = ind[k].map(std);
  }

  // --- Algoritma PLS iteratif (Mode A, skema faktor) ---
  const w: Record<string, number[]> = {};
  for (const k of keys) w[k] = new Array(ind[k].length).fill(1);
  let scores: Record<string, number[]> = {};
  let iterasi = 0;
  for (let it = 0; it < 300; it++) {
    iterasi = it + 1;
    // Skor konstruk = Σ w·z, distandarkan.
    for (const k of keys) {
      const s = new Array<number>(n).fill(0);
      for (let j = 0; j < z[k].length; j++) for (let i = 0; i < n; i++) s[i] += w[k][j] * z[k][j][i];
      scores[k] = std(s);
    }
    // Proxy inner = Σ korelasi antar-skor konstruk lain.
    const proxy: Record<string, number[]> = {};
    for (const k of keys) {
      const p = new Array<number>(n).fill(0);
      for (const l of keys) {
        if (l === k) continue;
        const e = pearson(scores[k], scores[l]);
        for (let i = 0; i < n; i++) p[i] += e * scores[l][i];
      }
      proxy[k] = std(p);
    }
    // Bobot outer baru = kovarians indikator dengan proxy inner, dinormalkan.
    let delta = 0;
    for (const k of keys) {
      const baru = z[k].map((xj) => kov(xj, proxy[k]));
      const norm = Math.sqrt(baru.reduce((a, b) => a + b * b, 0)) || 1;
      for (let j = 0; j < baru.length; j++) {
        baru[j] /= norm;
        delta = Math.max(delta, Math.abs(baru[j] - w[k][j]));
      }
      w[k] = baru;
    }
    if (delta < 1e-6) break;
  }
  // Skor final dari bobot konvergen.
  for (const k of keys) {
    const s = new Array<number>(n).fill(0);
    for (let j = 0; j < z[k].length; j++) for (let i = 0; i < n; i++) s[i] += w[k][j] * z[k][j][i];
    scores[k] = std(s);
  }

  // --- Outer model ---
  const loading: Record<string, number[]> = {};
  const ave: Record<string, number> = {};
  const cr: Record<string, number> = {};
  const alpha: Record<string, number> = {};
  const itemStat: Record<string, any[]> = {};
  for (const k of keys) {
    loading[k] = z[k].map((xj) => +pearson(xj, scores[k]).toFixed(4));
    const l = loading[k];
    const sumL = l.reduce((a, v) => a + v, 0);
    const sumL2 = l.reduce((a, v) => a + v * v, 0);
    const err = l.reduce((a, v) => a + (1 - v * v), 0);
    ave[k] = +(sumL2 / l.length).toFixed(4);
    cr[k] = +(sumL * sumL / (sumL * sumL + err)).toFixed(4);
    alpha[k] = cronbachAlpha(ind[k]);
    itemStat[k] = grup[k].map((nm, j) => ({ item: nm, loading: l[j], valid: Math.abs(l[j]) >= 0.7 }));
  }

  // Korelasi antar-konstruk + Fornell-Larcker + HTMT.
  const korelasi: Record<string, Record<string, number>> = {};
  for (const a of keys) {
    korelasi[a] = {};
    for (const b of keys) korelasi[a][b] = a === b ? 1 : +pearson(scores[a], scores[b]).toFixed(3);
  }
  const fornell: Record<string, Record<string, number | string>> = {};
  for (const a of keys) {
    fornell[a] = {};
    for (const b of keys) fornell[a][b] = a === b ? +Math.sqrt(ave[a]).toFixed(3) : korelasi[a][b];
  }
  const htmtMat: Record<string, Record<string, number | string>> = {};
  for (const a of keys) {
    htmtMat[a] = {};
    for (const b of keys) htmtMat[a][b] = a === b ? '—' : htmt(ind[a], ind[b]);
  }

  // --- Inner model: susun persamaan struktural dari peran konstruk ---
  const exogen = keys.filter((k) => /^X/.test(k));
  const med = keys.filter((k) => /^M/.test(k));
  const mod = keys.filter((k) => /^Z/.test(k));
  const yKeys = keys.filter((k) => /^Y/.test(k));
  const equations: { target: string; predictors: string[] }[] = [];
  for (const m of med) if (exogen.length) equations.push({ target: m, predictors: exogen });
  for (const y of yKeys) {
    const pred = [...exogen, ...med, ...mod].filter((k) => k !== y);
    if (pred.length) equations.push({ target: y, predictors: pred });
  }
  if (!equations.length && keys.length >= 2) {
    const target = keys[keys.length - 1];
    equations.push({ target, predictors: keys.slice(0, -1) });
  }

  // Bootstrapping deterministik: 500 sub-sampel, bobot outer tetap.
  const B = 500;
  const rnd = mulberry32(20261108);
  const bootBeta: Record<string, number[]> = {};
  for (const eq of equations) for (const p of eq.predictors) bootBeta[`${eq.target}<-${p}`] = [];
  for (let b = 0; b < B; b++) {
    const idx = Array.from({ length: n }, () => Math.floor(rnd() * n));
    const sb: Record<string, number[]> = {};
    for (const k of keys) {
      const raw = idx.map((i) => {
        let s = 0;
        for (let j = 0; j < w[k].length; j++) s += w[k][j] * z[k][j][i];
        return s;
      });
      sb[k] = std(raw);
    }
    for (const eq of equations) {
      const reg = regresiOLS(sb[eq.target], eq.predictors.map((k) => sb[k]), eq.predictors);
      // NaN menjaga indeks bootstrap tetap selaras antar-jalur (penting untuk produk a×b).
      eq.predictors.forEach((p, j) => bootBeta[`${eq.target}<-${p}`].push(reg ? reg.koef[j + 1] : NaN));
    }
  }

  type Jalur = { dari: string; ke: string; beta: number; se: number; t: number; p: number; sig: boolean; vif: number; f2: number | null };
  const jalur: Jalur[] = [];
  const r2Rows: { target: string; r2: number; q2: number | null; predictors: string[] }[] = [];
  for (const eq of equations) {
    const xs = eq.predictors.map((k) => scores[k]);
    const reg = regresiOLS(scores[eq.target], xs, eq.predictors);
    if (!reg) continue;
    const vifs = eq.predictors.length > 1 ? vif(xs) : [1];
    r2Rows.push({ target: eq.target, r2: reg.r2, q2: qSquare(scores[eq.target], xs), predictors: eq.predictors });
    eq.predictors.forEach((p, j) => {
      const beta = reg.koef[j + 1];
      const boot = bootBeta[`${eq.target}<-${p}`];
      const se = boot.length ? simpanganBaku(boot) : 0;
      const t = se > 0 ? +(beta / se).toFixed(3) : 0;
      const pval = +(2 * (1 - normalCdf(Math.abs(t)))).toFixed(4);
      const others = eq.predictors.filter((x) => x !== p);
      const regEx = others.length ? regresiOLS(scores[eq.target], others.map((k) => scores[k]), others) : null;
      const f2 = others.length && reg.r2 < 1
        ? +((reg.r2 - (regEx ? regEx.r2 : 0)) / (1 - reg.r2)).toFixed(3)
        : null;
      jalur.push({ dari: p, ke: eq.target, beta, se, t, p: pval, sig: Math.abs(t) > 1.96, vif: vifs[j], f2 });
    });
  }
  const yKey = yKeys[0] || (equations[0] ? equations[0].target : keys[keys.length - 1]);
  const prediktor = [...new Set(equations.flatMap((e) => e.predictors))];

  // --- Efek tidak langsung (mediasi) X → M → Y + VAF ---
  type EfekTidakLangsung = {
    dari: string; lewat: string; ke: string; a: number; b: number;
    efek: number; se: number; t: number; p: number; sig: boolean;
    ciBawah: number; ciAtas: number; langsung: number; total: number; vaf: number | null; tipe: string;
  };
  const jalurDari = (dari: string, ke: string) => jalur.find((j) => j.dari === dari && j.ke === ke);
  const tidakLangsung: EfekTidakLangsung[] = [];
  for (const y of yKeys) {
    for (const m of med) {
      for (const x of exogen) {
        const jA = jalurDari(x, m);
        const jB = jalurDari(m, y);
        if (!jA || !jB) continue;
        const a = jA.beta, b = jB.beta, efek = a * b;
        const bootA = bootBeta[`${m}<-${x}`] || [];
        const bootB = bootBeta[`${y}<-${m}`] || [];
        const produk: number[] = [];
        for (let i = 0; i < Math.min(bootA.length, bootB.length); i++) {
          if (Number.isFinite(bootA[i]) && Number.isFinite(bootB[i])) produk.push(bootA[i] * bootB[i]);
        }
        const se = produk.length ? simpanganBaku(produk) : 0;
        const t = se > 0 ? +(efek / se).toFixed(3) : 0;
        const p = +(2 * (1 - normalCdf(Math.abs(t)))).toFixed(4);
        const langsung = jalurDari(x, y)?.beta ?? 0;
        const total = langsung + efek;
        const vaf = total !== 0 ? +(efek / total).toFixed(3) : null;
        const tipe = vaf === null
          ? 'Tidak dapat dihitung (efek total = 0)'
          : vaf >= 0.8 ? 'Mediasi penuh (full mediation)'
          : vaf >= 0.2 ? 'Mediasi sebagian (partial mediation)'
          : 'Bukan mediasi (efek langsung dominan)';
        tidakLangsung.push({
          dari: x, lewat: m, ke: y, a, b, efek, se, t, p, sig: Math.abs(t) > 1.96,
          ciBawah: produk.length ? +persentil(produk, 0.025).toFixed(3) : NaN,
          ciAtas: produk.length ? +persentil(produk, 0.975).toFixed(3) : NaN,
          langsung, total: +total.toFixed(3), vaf, tipe,
        });
      }
    }
  }

  // --- SRMR (kecocokan model) ---
  const srmrHasil = hitungSrmr(z, loading, korelasi);

  // --- Angka terstruktur ---
  const angka = {
    n, variabel: keys, yKey, prediktor, iterasi, bootstrapping: B,
    outer: { loading, ave, cr, alpha, item: itemStat },
    diskriminan: { fornell, htmt: htmtMat, korelasi },
    jalur,
    tidakLangsung,
    srmr: srmrHasil.srmr,
    r2: Object.fromEntries(r2Rows.map((r) => [r.target, { R2: r.r2, Q2: r.q2 }])),
    vif: Object.fromEntries(jalur.map((j) => [`${j.dari}->${j.ke}`, j.vif])),
  };

  // ------------------------------- Markdown -------------------------------
  const md: string[] = [];
  md.push(`**Olah Data SmartPLS — PLS-SEM (deterministik, n=${n})** — seluruh angka dihitung mesin, bukan dikarang AI. Konvergensi: ${iterasi} iterasi; bootstrapping ${B} sub-sampel (seed tetap → reprodusibel).`);

  md.push('\n#### Model Pengukuran (Outer Model)');
  md.push('##### Outer Loadings');
  md.push(tabelMd(['Konstruk', 'Indikator', 'Loading', 'Keterangan'],
    keys.flatMap((k) => itemStat[k].map((it: any) => [k, it.item, it.loading, it.valid ? 'Valid (≥0,70)' : 'Rendah (<0,70)']))));

  md.push('\n##### Validitas Konvergen & Reliabilitas');
  md.push(tabelMd(['Konstruk', 'Jumlah Indikator', 'AVE', 'Composite Reliability', "Cronbach's Alpha", 'Keterangan'],
    keys.map((k) => {
      const ok = ave[k] >= 0.5 && cr[k] >= 0.7 && alpha[k] >= 0.7;
      return [k, grup[k].length, ave[k], cr[k], alpha[k], ok ? 'Memenuhi' : 'Perlu perbaikan'];
    })));

  md.push('\n##### Validitas Diskriminan — Fornell-Larcker (diagonal = √AVE)');
  md.push(tabelMd(['Konstruk', ...keys], keys.map((a) => [a, ...keys.map((b) => fornell[a][b])])));
  md.push('\n##### Validitas Diskriminan — HTMT');
  md.push(tabelMd(['Konstruk', ...keys], keys.map((a) => [a, ...keys.map((b) => htmtMat[a][b])])));
  const htmtTinggi = keys.flatMap((a, i) => keys.slice(i + 1).map((b) => ({ pair: `${a}–${b}`, v: htmtMat[a][b] })))
    .filter((x) => typeof x.v === 'number' && (x.v as number) >= 0.9);
  md.push(htmtTinggi.length
    ? `> Perhatian: HTMT ≥ 0,90 pada ${htmtTinggi.map((x) => `${x.pair} (${x.v})`).join(', ')} — validitas diskriminan perlu ditinjau.`
    : '> Semua nilai HTMT < 0,90 → validitas diskriminan terpenuhi.');

  md.push('\n#### Model Struktural (Inner Model)');
  md.push('##### Koefisien Jalur & Signifikansi (bootstrapping deterministik)');
  md.push(tabelMd(['Jalur', 'Koefisien (β)', 'Std. Error', 't', 'p', 'Keterangan'],
    jalur.map((j) => [`${j.dari} → ${j.ke}`, j.beta, j.se, j.t, j.p, j.sig ? 'Signifikan (t > 1,96)' : 'Tidak signifikan'])));
  if (!jalur.length) md.push('> Jalur struktural tidak dapat dihitung (perlu minimal satu konstruk endogen dan satu prediktor).');

  md.push('\n##### Koefisien Determinasi (R²) & Q²');
  md.push(tabelMd(['Konstruk Endogen', 'R²', 'Q² (LOO)', 'Keterangan'],
    r2Rows.map((r) => {
      const kuat = r.r2 >= 0.75 ? 'Kuat' : r.r2 >= 0.5 ? 'Sedang' : r.r2 >= 0.25 ? 'Lemah' : 'Sangat lemah';
      return [r.target, r.r2, r.q2 === null ? '—' : r.q2, kuat];
    })));

  md.push('\n##### Effect Size (f²)');
  md.push(tabelMd(['Jalur', 'f²', 'Keterangan'],
    jalur.map((j) => {
      const f = j.f2;
      const ket = f === null ? '—' : f >= 0.35 ? 'Besar' : f >= 0.15 ? 'Sedang' : f >= 0.02 ? 'Kecil' : 'Sangat kecil';
      return [`${j.dari} → ${j.ke}`, f === null ? '—' : f, ket];
    })));

  md.push('\n##### Multikolinearitas (VIF)');
  md.push(tabelMd(['Jalur', 'VIF', 'Keterangan'],
    jalur.map((j) => [`${j.dari} → ${j.ke}`, j.vif, j.vif < 5 ? 'Bebas multikolinearitas' : 'Perlu ditinjau (≥5)'])));
  if (keys.some((k) => ind[k].length < 3)) {
    md.push('\n> Catatan: sebagian konstruk punya <3 indikator sehingga AVE/CR/alpha kurang stabil.');
  }

  md.push('\n#### Efek Tidak Langsung (Mediasi) & VAF');
  if (tidakLangsung.length) {
    md.push(tabelMd(
      ['Jalur Mediasi', 'a', 'b', 'Efek (a×b)', 'SE', 't', 'p', 'CI 95% (persentil)', 'VAF', 'Kesimpulan'],
      tidakLangsung.map((e) => [
        `${e.dari} → ${e.lewat} → ${e.ke}`, e.a, e.b, e.efek, e.se, e.t, e.p,
        Number.isFinite(e.ciBawah) ? `[${e.ciBawah}; ${e.ciAtas}]` : '—',
        e.vaf === null ? '—' : e.vaf, e.tipe,
      ])));
    md.push('> VAF = efek tidak langsung ÷ efek total (langsung + tidak langsung). VAF ≥ 0,80 → mediasi penuh; 0,20–0,80 → mediasi sebagian; < 0,20 → efek langsung dominan. Signifikansi memakai bootstrapping deterministik (seed tetap).');
  } else {
    md.push('> Tidak ada jalur mediasi X → M → Y yang dapat dihitung (perlu konstruk X, mediator M, dan Y).');
  }

  md.push('\n#### Kecocokan Model — SRMR');
  md.push(`**SRMR = ${srmrHasil.srmr}** (${srmrHasil.nPasangan} pasangan indikator) → ${srmrHasil.srmr < 0.08 ? 'model cocok (SRMR < 0,08)' : srmrHasil.srmr < 0.10 ? 'model dapat diterima (SRMR < 0,10)' : 'kecocokan model kurang (SRMR ≥ 0,10)'}.`);
  md.push('> SRMR membandingkan korelasi observasi antar-indikator dengan korelasi yang diimplikasikan model (λi·λj untuk indikator sekonstruk; λi·r·λj antar-konstruk).');

  // Interpretasi deterministik (dirangkai dari angka, bukan AI).
  const sig = jalur.filter((j) => j.sig);
  const tidakSig = jalur.filter((j) => !j.sig);
  const rendah = keys.flatMap((k) => itemStat[k].filter((it: any) => !it.valid).map((it: any) => `${it.item} (${it.loading})`));
  const interpretasi: string[] = [];
  interpretasi.push(rendah.length
    ? `Terdapat indikator dengan loading < 0,70: ${rendah.join(', ')}; indikator ini perlu ditinjau atau dieliminasi bertahap.`
    : 'Seluruh indikator memiliki loading ≥ 0,70 sehingga validitas konvergen pada tingkat indikator terpenuhi.');
  const aveRendah = keys.filter((k) => ave[k] < 0.5);
  interpretasi.push(aveRendah.length
    ? `AVE < 0,50 pada ${aveRendah.join(', ')} — validitas konvergen belum terpenuhi pada konstruk tersebut.`
    : 'Seluruh konstruk memiliki AVE ≥ 0,50 sehingga validitas konvergen terpenuhi.');
  const relRendah = keys.filter((k) => cr[k] < 0.7 || alpha[k] < 0.7);
  interpretasi.push(relRendah.length
    ? `Reliabilitas belum memenuhi ambang pada ${relRendah.join(', ')} (CR/alpha < 0,70).`
    : 'Seluruh konstruk memiliki Composite Reliability dan Cronbach\'s Alpha ≥ 0,70 sehingga reliabilitas baik.');
  interpretasi.push(sig.length
    ? `Jalur signifikan (t > 1,96): ${sig.map((j) => `${j.dari} → ${j.ke} (β=${j.beta}, t=${j.t}, p=${j.p})`).join('; ')}.`
    : 'Tidak ada jalur struktural yang signifikan pada α = 5%.');
  if (tidakSig.length) interpretasi.push(`Jalur tidak signifikan: ${tidakSig.map((j) => `${j.dari} → ${j.ke} (t=${j.t})`).join('; ')}.`);
  if (r2Rows.length) interpretasi.push(`R² endogen: ${r2Rows.map((r) => `${r.target} = ${r.r2}${r.q2 !== null ? ` (Q² = ${r.q2})` : ''}`).join('; ')}.`);
  md.push('\n#### Interpretasi');
  md.push(interpretasi.map((t) => `- ${t}`).join('\n'));

  if (tidakLangsung.length) {
    md.push(`**Efek tidak langsung (ringkas):** ${tidakLangsung.map((e) => `${e.dari}→${e.lewat}→${e.ke} a×b=${e.efek}, p=${e.p}, VAF=${e.vaf ?? '—'} → ${e.tipe}`).join('; ')}.`);
  }
  md.push(`**SRMR = ${srmrHasil.srmr}** → ${srmrHasil.srmr < 0.08 ? 'model cocok' : srmrHasil.srmr < 0.10 ? 'model dapat diterima' : 'kecocokan model kurang'}.`);

  const ringkas = jalur.length
    ? `PLS: ${r2Rows.map((r) => `R2 ${r.target}=${r.r2}`).join('; ')}; ${sig.length ? `jalur signifikan: ${sig.map((j) => `${j.dari}→${j.ke} β=${j.beta} (t=${j.t})`).join('; ')}` : 'tidak ada jalur signifikan'}${tidakLangsung.length ? `; ${tidakLangsung.map((e) => `VAF ${e.dari}→${e.lewat}→${e.ke}=${e.vaf ?? '—'}`).join(', ')}` : ''}; SRMR=${srmrHasil.srmr}`
    : `PLS outer model ${keys.join(', ')} (n=${n}); tidak ada model struktural; SRMR=${srmrHasil.srmr}`;

  return { n, variabel: keys, yKey, prediktor, angka, markdown: md.join('\n'), ringkas };
}
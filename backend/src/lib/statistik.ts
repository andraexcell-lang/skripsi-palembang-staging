/*
 * Mesin statistik DETERMINISTIK untuk modul "Olah Data SPSS".
 * Paritas §5/§12 (MantraRiset): ANGKA dihitung di server, bukan dikarang AI.
 * Murni TypeScript — tanpa dependensi tambahan.
 *
 * Cakupan: deskriptif, validitas (Pearson item–total), reliabilitas (Cronbach),
 * asumsi klasik (normalitas K-S, multikolinearitas VIF, heteroskedastisitas
 * Glejser, autokorelasi Durbin–Watson), dan regresi linear berganda (OLS).
 */

export type Matriks = number[][];

/* ============================== Dasar ============================== */
export const jumlah = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
export const rata2 = (xs: number[]): number => (xs.length ? jumlah(xs) / xs.length : 0);

/** Ragam (varians). `sampel=true` → penyebut n−1 (default statistik inferensial). */
export function ragam(xs: number[], sampel = true): number {
  const n = xs.length;
  if (n < 2) return 0;
  const m = rata2(xs);
  const s = xs.reduce((a, b) => a + (b - m) ** 2, 0);
  return s / (sampel ? n - 1 : n);
}

export const simpanganBaku = (xs: number[], sampel = true): number => Math.sqrt(ragam(xs, sampel));

export function kovarian(x: number[], y: number[], sampel = true): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  const mx = rata2(x), my = rata2(y);
  let s = 0;
  for (let i = 0; i < n; i++) s += (x[i] - mx) * (y[i] - my);
  return s / (sampel ? n - 1 : n);
}

/** Korelasi Pearson (r). */
export function pearson(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  const mx = rata2(x), my = rata2(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  const d = Math.sqrt(sxx * syy);
  return d === 0 ? 0 : sxy / d;
}

export interface Deskriptif { n: number; mean: number; sd: number; min: number; max: number; }

export function deskriptif(xs: number[]): Deskriptif {
  const n = xs.length;
  if (!n) return { n: 0, mean: 0, sd: 0, min: 0, max: 0 };
  return { n, mean: +rata2(xs).toFixed(3), sd: +simpanganBaku(xs).toFixed(3), min: Math.min(...xs), max: Math.max(...xs) };
}

/* ============================ Aljabar matriks ============================ */
export const transpose = (a: Matriks): Matriks => a[0].map((_, j) => a.map((r) => r[j]));

export function matMul(a: Matriks, b: Matriks): Matriks {
  const n = a.length, m = b[0].length, k = b.length;
  const out: Matriks = Array.from({ length: n }, () => new Array(m).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      let s = 0;
      for (let t = 0; t < k; t++) s += a[i][t] * b[t][j];
      out[i][j] = s;
    }
  return out;
}

export function matVec(a: Matriks, v: number[]): number[] {
  return a.map((row) => row.reduce((s, val, j) => s + val * v[j], 0));
}

/** Invers matriks (Gauss–Jordan + pivot parsial). `null` bila singular. */
export function invert(a: Matriks): Matriks | null {
  const n = a.length;
  const m: Matriks = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (Math.abs(m[piv][col]) < 1e-12) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    const d = m[col][col];
    for (let j = 0; j < 2 * n; j++) m[col][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) m[r][j] -= f * m[col][j];
    }
  }
  return m.map((row) => row.slice(n));
}

/* ========================= Fungsi distribusi ========================= */
/** Φ(z) — CDF normal baku (aproksimasi Abramowitz–Stegun 7.1.26). */
export function normalCdf(z: number): number {
  const a = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * a);
  const d = 0.3989422804014327 * Math.exp(-a * a / 2);
  const prob = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - prob : prob;
}

function gammaln(x: number): number {
  const cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) { y += 1; ser += cof[j] / y; }
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200, EPS = 3e-12, FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** I_x(a,b) — fungsi beta tak-lengkap teratur. */
function betai(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}

/** CDF distribusi t-Student. */
export function tCdf(t: number, df: number): number {
  if (df <= 0) return 0.5;
  const p = 0.5 * betai(df / 2, 0.5, df / (df + t * t));
  return t > 0 ? 1 - p : p;
}

/** CDF distribusi F. */
export function fCdf(f: number, d1: number, d2: number): number {
  if (f <= 0) return 0;
  return betai(d1 / 2, d2 / 2, (d1 * f) / (d1 * f + d2));
}

/** P(a,x) — fungsi gamma tak-lengkap teratur (bawah). */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    // Deret untuk P(a,x)
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-13) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gammaln(a));
  }
  // Pecahan berlanjut untuk Q(a,x)
  const FPMIN = 1e-300;
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i <= 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - gammaln(a)) * h;
}

/** CDF distribusi Chi-square. */
export function chi2Cdf(x: number, df: number): number {
  if (df <= 0 || x <= 0) return 0;
  return Math.max(0, Math.min(1, gammaP(df / 2, x / 2)));
}

/** Kuantil t: t dengan tCdf(t,df)=p (p ∈ (0,1)). */
export function tInv(p: number, df: number): number {
  let lo = -1e4, hi = 1e4;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** r-tabel: nilai kritis Pearson pada n & alpha (dua arah). */
export function rTabel(n: number, alpha = 0.05): number {
  const df = n - 2;
  if (df < 1) return 1;
  const t = tInv(1 - alpha / 2, df);
  return +(t / Math.sqrt(t * t + df)).toFixed(4);
}

function kolmogorovQ(lam: number): number {
  let s = 0;
  for (let k = 1; k <= 100; k++) s += ((-1) ** (k - 1)) * Math.exp(-2 * k * k * lam * lam);
  return Math.max(0, Math.min(1, 2 * s));
}

/** Uji normalitas Kolmogorov–Smirnov pada residual (μ, σ diestimasi dari sampel). */
export function ujiNormalitasKS(x: number[]): { D: number; sig: number; n: number } {
  const n = x.length;
  if (n < 3) return { D: 0, sig: 1, n };
  const m = rata2(x), s = simpanganBaku(x);
  if (s === 0) return { D: 0, sig: 1, n };
  const z = [...x].map((v) => (v - m) / s).sort((a, b) => a - b);
  let D = 0;
  for (let i = 0; i < n; i++) {
    const F = normalCdf(z[i]);
    D = Math.max(D, (i + 1) / n - F, F - i / n);
  }
  const lam = (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n)) * D;
  return { D: +D.toFixed(4), sig: +kolmogorovQ(lam).toFixed(4), n };
}

/* ========================== Instrumen ========================== */
/** Korelasi item–total terkoreksi (corrected item-total). `items[j]` = jawaban item ke-j. */
export function korelasiItemTotal(items: number[][]): number[] {
  const k = items.length;
  const n = items[0]?.length ?? 0;
  const total: number[] = [];
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += items[j][i]; total.push(s); }
  return items.map((it, j) => +pearson(it, total.map((t, i) => t - it[i])).toFixed(4));
}

/** Cronbach's Alpha. `items[j]` = jawaban item ke-j (skala yang sama). */
export function cronbachAlpha(items: number[][]): number {
  const k = items.length;
  const n = items[0]?.length ?? 0;
  if (k < 2 || n < 2) return 0;
  const total: number[] = [];
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += items[j][i]; total.push(s); }
  const varTotal = ragam(total);
  if (varTotal === 0) return 0;
  const varItems = items.reduce((a, it) => a + ragam(it), 0);
  return +((k / (k - 1)) * (1 - varItems / varTotal)).toFixed(4);
}

/* ========================== Regresi ========================== */
export interface HasilRegresi {
  nama: string[];
  koef: number[];        // [konstanta, b1, b2, ...]
  se: number[];
  t: number[];
  sig: number[];
  r: number;
  r2: number;
  r2adj: number;
  f: number;
  sigF: number;
  n: number;
  df: number;
  residual: number[];
  fitted: number[];
}

/**
 * Regresi linear (OLS) dengan intersep.
 * @param y  variabel terikat (n)
 * @param xs daftar prediktor; xs[j] panjang n
 * @param nama label prediktor (opsional)
 */
export function regresiOLS(y: number[], xs: number[][], nama: string[] = []): HasilRegresi | null {
  const n = y.length;
  const k = xs.length;
  if (n < k + 2 || k < 1) return null;

  // Desain X: [1, x1, x2, ...]
  const X: Matriks = Array.from({ length: n }, (_, i) => [1, ...xs.map((v) => v[i])]);
  const Xt = transpose(X);
  const XtX = matMul(Xt, X);
  const inv = invert(XtX);
  if (!inv) return null;
  const Xty = matVec(Xt, y);
  const beta = matVec(inv, Xty);

  const fitted = X.map((row) => row.reduce((s, v, j) => s + v * beta[j], 0));
  const residual = y.map((v, i) => v - fitted[i]);

  const p = k + 1;
  const df = n - p;
  const sse = residual.reduce((a, e) => a + e * e, 0);
  const my = rata2(y);
  const sst = y.reduce((a, v) => a + (v - my) ** 2, 0);
  const ssr = sst - sse;
  const mse = df > 0 ? sse / df : 0;

  const se = beta.map((_, j) => Math.sqrt(Math.max(0, mse * inv[j][j])));
  const tStat = beta.map((b, j) => (se[j] === 0 ? 0 : b / se[j]));
  const sig = tStat.map((t) => +(2 * (1 - tCdf(Math.abs(t), df))).toFixed(4));

  const r2 = sst === 0 ? 0 : ssr / sst;
  const r2adj = df > 0 ? 1 - (1 - r2) * (n - 1) / df : r2;
  const f = df > 0 ? (ssr / k) / (sse / df) : 0;
  const sigF = +(1 - fCdf(f, k, df)).toFixed(4);

  return {
    nama: ['(Konstanta)', ...(nama.length ? nama : xs.map((_, j) => `X${j + 1}`))],
    koef: beta.map((v) => +v.toFixed(3)),
    se: se.map((v) => +v.toFixed(3)),
    t: tStat.map((v) => +v.toFixed(3)),
    sig,
    r: +Math.sqrt(Math.max(0, r2)).toFixed(3),
    r2: +r2.toFixed(3),
    r2adj: +r2adj.toFixed(3),
    f: +f.toFixed(3),
    sigF,
    n, df, residual, fitted,
  };
}

/** VIF tiap prediktor = 1/(1−R²ⱼ) dari regresi Xⱼ pada prediktor lain. */
export function vif(xs: number[][]): number[] {
  const k = xs.length;
  const out: number[] = [];
  for (let j = 0; j < k; j++) {
    const lain = xs.filter((_, i) => i !== j);
    const reg = lain.length ? regresiOLS(xs[j], lain) : null;
    const r2 = reg ? reg.r2 : 0;
    out.push(r2 >= 1 ? Infinity : +(1 / (1 - r2)).toFixed(3));
  }
  return out;
}

/** Durbin–Watson dari residual. */
export function durbinWatson(residual: number[]): number {
  let num = 0, den = 0;
  for (let i = 0; i < residual.length; i++) {
    den += residual[i] ** 2;
    if (i > 0) num += (residual[i] - residual[i - 1]) ** 2;
  }
  return den === 0 ? 0 : +(num / den).toFixed(3);
}

/** Uji Glejser: regresi |residual| pada prediktor (deteksi heteroskedastisitas). */
export function glejser(y: number[], xs: number[][], nama: string[] = []): HasilRegresi | null {
  const reg = regresiOLS(y, xs, nama);
  if (!reg) return null;
  const abs = reg.residual.map(Math.abs);
  return regresiOLS(abs, xs, nama);
}

export const kategoriAlpha = (a: number): string =>
  a >= 0.9 ? 'Sangat baik' : a >= 0.8 ? 'Baik' : a >= 0.7 ? 'Dapat diterima' : a >= 0.6 ? 'Kurang' : 'Tidak reliabel';

/* ===================== Uji lanjutan (SPSS Lanjutan) ===================== */

/** Uji homogenitas Levene (deviasi absolut dari rata-rata kelompok). */
export function leveneTest(groups: number[][]): { F: number; df1: number; df2: number; p: number } {
  const k = groups.length;
  const n = groups.reduce((a, g) => a + g.length, 0);
  const z = groups.map((g) => { const m = rata2(g); return g.map((v) => Math.abs(v - m)); });
  const zbar = z.map(rata2);
  const zGrand = rata2(z.flat());
  const ssb = z.reduce((s, g, i) => s + g.length * (zbar[i] - zGrand) ** 2, 0);
  const ssw = z.reduce((s, g, i) => s + g.reduce((a, v) => a + (v - zbar[i]) ** 2, 0), 0);
  const df1 = k - 1, df2 = n - k;
  const F = df2 > 0 && ssw > 0 ? (ssb / df1) / (ssw / df2) : 0;
  return { F: +F.toFixed(3), df1, df2, p: +(1 - fCdf(F, df1, Math.max(1, df2))).toFixed(4) };
}

/** ANOVA satu arah. */
export function anovaOneWay(groups: number[][]): { F: number; df1: number; df2: number; p: number; ssBetween: number; ssWithin: number } {
  const k = groups.length;
  const n = groups.reduce((a, g) => a + g.length, 0);
  const grand = rata2(groups.flat());
  const ssBetween = groups.reduce((s, g) => s + g.length * (rata2(g) - grand) ** 2, 0);
  const ssWithin = groups.reduce((s, g) => { const m = rata2(g); return s + g.reduce((a, v) => a + (v - m) ** 2, 0); }, 0);
  const df1 = k - 1, df2 = n - k;
  const F = df2 > 0 && ssWithin > 0 ? (ssBetween / df1) / (ssWithin / df2) : 0;
  return { F: +F.toFixed(3), df1, df2, p: +(1 - fCdf(F, df1, Math.max(1, df2))).toFixed(4), ssBetween: +ssBetween.toFixed(3), ssWithin: +ssWithin.toFixed(3) };
}

/** Uji t dua sampel independen (Welch, tidak mengasumsikan varians sama). */
export function tTestIndependent(a: number[], b: number[]): { t: number; df: number; p: number; bedaMean: number } {
  const n1 = a.length, n2 = b.length;
  const m1 = rata2(a), m2 = rata2(b);
  const v1 = ragam(a), v2 = ragam(b);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  const t = se > 0 ? (m1 - m2) / se : 0;
  const dfNum = (v1 / n1 + v2 / n2) ** 2;
  const dfDen = (v1 / n1) ** 2 / Math.max(1, n1 - 1) + (v2 / n2) ** 2 / Math.max(1, n2 - 1);
  const df = dfDen > 0 ? dfNum / dfDen : n1 + n2 - 2;
  return { t: +t.toFixed(3), df: +df.toFixed(2), p: +(2 * (1 - tCdf(Math.abs(t), df))).toFixed(4), bedaMean: +(m1 - m2).toFixed(3) };
}

/** Peringkat dengan penanganan nilai seri (rata-rata peringkat). */
function peringkat(xs: number[]): number[] {
  const idx = xs.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const r = new Array(xs.length).fill(0);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1].v === idx[i].v) j++;
    const rank = (i + j) / 2 + 1;
    for (let t = i; t <= j; t++) r[idx[t].i] = rank;
    i = j + 1;
  }
  return r;
}

/** Uji Mann–Whitney U (normal approximation). */
export function mannWhitney(a: number[], b: number[]): { U: number; z: number; p: number } {
  const n1 = a.length, n2 = b.length;
  const all = [...a, ...b];
  const r = peringkat(all);
  const R1 = r.slice(0, n1).reduce((s, v) => s + v, 0);
  const U1 = R1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const sigma = Math.sqrt((n1 * n2 * (n1 + n2 + 1)) / 12);
  const z = sigma > 0 ? (U1 - mu) / sigma : 0;
  return { U: +U1.toFixed(3), z: +z.toFixed(3), p: +(2 * (1 - normalCdf(Math.abs(z)))).toFixed(4) };
}

/** Uji Kruskal–Wallis. */
export function kruskalWallis(groups: number[][]): { H: number; df: number; p: number } {
  const all = groups.flat();
  const n = all.length;
  const r = peringkat(all);
  let offset = 0;
  let sum = 0;
  for (const g of groups) {
    const rgs = r.slice(offset, offset + g.length);
    offset += g.length;
    sum += rgs.reduce((a, v) => a + v, 0) ** 2 / g.length;
  }
  const H = n > 0 ? (12 / (n * (n + 1))) * sum - 3 * (n + 1) : 0;
  const df = groups.length - 1;
  return { H: +H.toFixed(3), df, p: +(1 - chi2Cdf(H, df)).toFixed(4) };
}

/** Uji t berpasangan. */
export function tTestPaired(a: number[], b: number[]): { t: number; df: number; p: number; bedaMean: number } {
  const n = Math.min(a.length, b.length);
  const d = Array.from({ length: n }, (_, i) => a[i] - b[i]);
  const md = rata2(d), sd = simpanganBaku(d);
  const se = sd / Math.sqrt(n);
  const t = se > 0 ? md / se : 0;
  return { t: +t.toFixed(3), df: n - 1, p: +(2 * (1 - tCdf(Math.abs(t), n - 1))).toFixed(4), bedaMean: +md.toFixed(3) };
}

/** Uji Wilcoxon signed-rank (normal approximation). */
export function wilcoxonPaired(a: number[], b: number[]): { W: number; z: number; p: number } {
  const n0 = Math.min(a.length, b.length);
  const d = Array.from({ length: n0 }, (_, i) => a[i] - b[i]).filter((v) => v !== 0);
  const n = d.length;
  if (!n) return { W: 0, z: 0, p: 1 };
  const r = peringkat(d.map(Math.abs));
  const Wplus = d.reduce((s, v, i) => s + (v > 0 ? r[i] : 0), 0);
  const mu = (n * (n + 1)) / 4;
  const sigma = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);
  const z = sigma > 0 ? (Wplus - mu) / sigma : 0;
  return { W: +Wplus.toFixed(3), z: +z.toFixed(3), p: +(2 * (1 - normalCdf(Math.abs(z)))).toFixed(4) };
}

/** Uji Chi-square tabel kontingensi + Cramér's V. */
export function chiSquareTest(tabel: number[][]): { chi2: number; df: number; p: number; cramersV: number; n: number } {
  const r = tabel.length, c = tabel[0]?.length ?? 0;
  const total = tabel.flat().reduce((a, v) => a + v, 0);
  if (total <= 0 || r < 2 || c < 2) return { chi2: 0, df: 0, p: 1, cramersV: 0, n: total };
  const rowSum = tabel.map((row) => row.reduce((a, v) => a + v, 0));
  const colSum = Array.from({ length: c }, (_, j) => tabel.reduce((a, row) => a + row[j], 0));
  let chi2 = 0;
  for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
    const e = (rowSum[i] * colSum[j]) / total;
    if (e > 0) chi2 += (tabel[i][j] - e) ** 2 / e;
  }
  const df = (r - 1) * (c - 1);
  const v = Math.sqrt(chi2 / (total * Math.min(r - 1, c - 1)));
  return { chi2: +chi2.toFixed(3), df, p: +(1 - chi2Cdf(chi2, df)).toFixed(4), cramersV: +v.toFixed(3), n: total };
}

/** Uji Sobel (efek mediasi). */
export function sobelTest(a: number, sa: number, b: number, sb: number): { z: number; p: number; efek: number; se: number } {
  const efek = a * b;
  const se = Math.sqrt(b * b * sa * sa + a * a * sb * sb);
  const z = se > 0 ? efek / se : 0;
  return { z: +z.toFixed(3), p: +(2 * (1 - normalCdf(Math.abs(z)))).toFixed(4), efek: +efek.toFixed(3), se: +se.toFixed(3) };
}

/** MRA (Moderated Regression Analysis): Y = a + b1X + b2M + b3(X×M). */
export function mra(y: number[], x: number[], m: number[]): HasilRegresi | null {
  const xm = x.map((v, i) => v * m[i]);
  return regresiOLS(y, [x, m, xm], ['X', 'M', 'X×M']);
}

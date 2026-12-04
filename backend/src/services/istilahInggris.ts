/**
 * Kamus istilah Inggris untuk pemiringan otomatis (italic) di naskah.
 *
 * Aturan owner: SEMUA kata/frasa berbahasa Inggris wajib dicetak miring —
 * di narasi, isi tabel, judul tabel/gambar, dan judul sub-bab — termasuk nama
 * variabel (Turnover Intention, Employee Engagement, Perceived Organizational
 * Support). Nama diri (penulis, tempat, nama jurnal) TIDAK dimiringkan, jadi
 * daftar ini sengaja hanya berisi kosakata/istilah, bukan nama diri.
 *
 * Dipakai oleh `segmentItalic()` di generator DOCX.
 */

// Frasa (multi-kata) — didahulukan agar seluruh frasa dicetak miring utuh.
export const FRASA_INGGRIS: string[] = [
  'Turnover Intention',
  'Employee Engagement',
  'Perceived Organizational Support',
  'Work Engagement',
  'work-life balance',
  'heavy equipment',
  'spare parts',
  'research gap',
  'team building',
  'deep learning',
  'leaky bucket',
  'peak productivity',
  'exit interview',
  'task significance',
  'flexible working hours',
  'smart technology',
  'artificial intelligence',
  'decision making',
  'reference engine',
  'partial least squares',
  'generational cohort',
  'psychological contract breach',
  'contract breach',
  'discretionary effort',
  'organizational support',
  'job demands',
  'social exchange',
  'job satisfaction',
  'job resources',
  'leader-member exchange',
  'well-being',
  'human capital',
  'organizational memory',
  'replacement cost',
  'push factors',
  'pull factors',
  'job demands-resources',
  'self-determination theory',
  'social exchange theory',
  'conservation of resources',
  'organizational support theory',
  'procedural justice',
  'distributive justice',
  'interactional justice',
  'affective commitment',
  'norm of reciprocity',
  'felt obligation',
  'career development',
  'recognition and rewards',
  'positive work environment',
  'supervisor support',
  'organizational care',
  'resource availability',
  'cross loading',
  'fornell-larcker',
  'heterotrait-monotrait',
  'composite reliability',
  'average variance extracted',
  'effect size',
  'path coefficient',
  'path coefficients',
  'specific indirect effects',
  'predictive relevance',
  'utrecht work engagement scale',
  'work engagement scale',
  'intent to search',
  'intent to leave',
  'thoughts of quitting',
  'digital transformation',
  'talent management',
  'organizational culture',
  'organizational commitment',
  'organizational cynicism',
  'perceived supervisor support',
  'perceived co-worker support',
  'talent management practices',
  'total reward strategy',
  'reward management',
  'intrinsic rewards',
  'social rewards',
  'growth rewards',
  'high-involvement work practices',
  'work practices',
  'lower-order',
  'higher-order',
  'behavioral engagement',
  'cognitive engagement',
  'emotional engagement',
  'employee of the month',
  'career path',
  'career stage',
  'internal equity',
  'external equity',
  'pay equity',
  'replacement hiring',
  'retention strategy',
  'attrition rate',
  'labour market',
  'labor market',
];

// Kosakata Inggris tunggal (huruf kecil). Kata Indonesia yang kebetulan sama
// (mis. "data", "model", "total") TIDAK dimasukkan.
export const KATA_INGGRIS: string[] = `
engagement engaged employee employees employer turnover intention intent
support supervisor supervisors organizational organization organizations perceive perceived
work balance theory theories job effect effects justice burnout dedication dedicated
digital career development social management recognition satisfaction procedural compensation
indirect mental distributive distribution search bootstrapping bootstrap research mediator mediation
mediated mediating intervene intervening direct coaching coach measurement measurement indicator indicators
resource resources behavioral behavior talent commitment autonomy average environment care exchange
transformation gender flow appreciation fairness knowledge outer inner validity valid reliability error
errors factor factors replacement feedback attrition millennial strategy strategic dual psychological
study scale status growth buffer ostracism global survey influence financial nurse nurses estimate
estimated felt equity staying personal analog sum squared cost memory platform cognitive emotional
verbal flexible wellness positive purpose grievance advocacy normative spare principal informal resign
resignee upstream retention cohort contract breach structured transparent appraisal initiative case
intrinsic variety task significance modern hotel empowerment esteem belonging stage sequential
competence smart technology artificial intelligence robotics algorithms clan adhocracy market hierarchy
decision reference engine toward motivation motivate relationship relationships process policy enhance
matter structure structural public analysis quality access success empirical central european journal
population result results estimation parallel contextual fundamental solid inequity demands attachment
conservation equation modeling software convergent extracted discriminant cross criterion correlation
ratio construct relevance prediction predictive blindfolding observations coefficients
coefficient standard bias corrected accelerated confidence output form latent moderates moderator
moderate nursing workplace norm reciprocity linear among novelty variance era internal thoughts
participative impact tenure variable experience leader member resources policies knowledge sharing
training practices rewards recognition flexibility participation valuation availability role culture
value interval month human job demands well being leader member exchange transformation literacy
discretionary obligations climbing outsourcing downsizing restructuring fairness teleworking
workload autonomy empowerment competence relatedness vigor absorption dedication
and the for with through open control practice practices systems studies press publishing
examining identification making sampling specific authentic co-worker coworker leadership
loading path paths technostress antecedent antecedents indonesian
p-value p-values t-statistic t-statistics
significance observed bootstrapped resampling predictive relevancy
`.trim().split(/\s+/);

let _re: RegExp | null = null;

/** Pola gabungan: frasa (terpanjang dulu) lalu kata tunggal, case-insensitive. */
export function polaInggris(): RegExp {
  if (_re) return _re;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const frasa = [...new Set(FRASA_INGGRIS.map((s) => s.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((s) => esc(s).replace(/\\?\s+/g, '\\s+'));
  const kata = [...new Set(KATA_INGGRIS.map((s) => s.trim().toLowerCase()).filter((s) => s.length >= 3))]
    .sort((a, b) => b.length - a.length)
    .map(esc);
  // \b di awal & akhir; kata/frasa ASCII sehingga batas kata aman.
  _re = new RegExp(`\\b(${[...frasa, ...kata].join('|')})\\b`, 'gi');
  return _re;
}

/**
 * Pecah teks menjadi segmen non-Inggris / Inggris (italic).
 * Contoh: "peran turnover intention dalam" →
 *   [{s:'peran ',it:false},{s:'turnover intention',it:true},{s:' dalam',it:false}]
 */
export function segmentItalic(teks: string): { s: string; it: boolean }[] {
  const t = String(teks ?? '');
  if (!t) return [{ s: t, it: false }];
  const re = polaInggris();
  re.lastIndex = 0;
  const out: { s: string; it: boolean }[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    if (m.index > last) out.push({ s: t.slice(last, m.index), it: false });
    out.push({ s: m[0], it: true });
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push({ s: t.slice(last), it: false });
  return out;
}

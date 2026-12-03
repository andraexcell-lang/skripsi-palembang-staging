import { Router, Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/admin';
import { bacaSetting, tulisSetting, hapusSetting } from '../services/settings.service';
import { supabaseAdmin } from '../config/supabase';
import {
  MODELS, daftarModel, muatPengaturanModel, statusModel, tesModel, EntriModel,
} from '../services/ai.service';
import {
  daftarPrompt, muatPengaturanPrompt, jumlahPromptTerisi, kunciPromptSah, KATEGORI_PROMPT,
} from '../services/prompt.service';
import { semuaSubPrompt } from './projects.routes';

const router = Router();

const defaultModels = (): EntriModel[] => MODELS.map((id) => ({ id, provider: 'gemini', aktif: true }));

function pesanTabel(e: any): string {
  const m = String(e?.message || e);
  if (/relation .*app_settings|does not exist|42P01/i.test(m)) {
    return 'Tabel app_settings belum ada — jalankan backend/supabase/migration_admin.sql di SQL Editor Supabase dulu.';
  }
  return m;
}

function validasiEntri(list: any): EntriModel[] | string {
  if (!Array.isArray(list) || !list.length) return 'Daftar model minimal 1 entri';
  const bersih: EntriModel[] = [];
  for (const [i, x] of list.entries()) {
    if (!x || typeof x.id !== 'string' || !x.id.trim()) return `Entri #${i + 1}: nama model (id) wajib diisi`;
    const provider = x.provider === 'openai' ? 'openai' : 'gemini';
    if (provider === 'openai') {
      if (!x.baseUrl || typeof x.baseUrl !== 'string') return `Entri #${i + 1} (${x.id}): baseUrl wajib untuk provider openai/gateway`;
      try { new URL(x.baseUrl); } catch { return `Entri #${i + 1} (${x.id}): baseUrl bukan URL valid`; }
    }
    bersih.push({
      id: x.id.trim(),
      provider,
      baseUrl: x.baseUrl ? String(x.baseUrl).replace(/\/+$/, '') : undefined,
      apiKey: x.apiKey ? String(x.apiKey) : undefined,
      aktif: x.aktif !== false,
    });
  }
  if (!bersih.some((e) => e.aktif)) return 'Minimal 1 entri harus aktif';
  return bersih;
}

// ——— Model ———
async function muatLama(): Promise<any[]> {
  try {
    const v = await bacaSetting('ai_models');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

/** Padukan key: '••••'/kosong = pertahankan key tersimpan; hapusKey = buang key. */
function sambungKey(x: any, lama: any[]): any {
  if (x?.hapusKey) return { ...x, apiKey: undefined, hapusKey: undefined };
  if (x?.apiKey && x.apiKey !== '••••') return x;
  const norm = (s: any) => String(s || '').replace(/\/+$/, '');
  const cocok = lama.find(
    (m) => m && m.id === x?.id &&
      (m.provider || 'gemini') === (x?.provider === 'openai' ? 'openai' : 'gemini') &&
      norm(m.baseUrl) === norm(x?.baseUrl),
  );
  return { ...x, apiKey: cocok?.apiKey || undefined };
}

router.get('/models', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const dariDb = await bacaSetting('ai_models');
    const list = Array.isArray(dariDb) && dariDb.length ? dariDb : daftarModel();
    // API key TIDAK dikirim balik ke klien — hanya penanda sudah diisi
    res.json({ models: list.map((e) => ({ ...e, apiKey: e.apiKey ? '••••' : '', punyaKey: !!e.apiKey })) });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

router.put('/models', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const mentah = (req.body || {}).models;
    const lama = await muatLama();
    const dirapikan = Array.isArray(mentah) ? mentah.map((x: any) => sambungKey(x, lama)) : mentah;
    const hasil = validasiEntri(dirapikan);
    if (typeof hasil === 'string') return res.status(400).json({ error: hasil });
    await tulisSetting('ai_models', hasil);
    await muatPengaturanModel();
    res.json({ ok: true, total: hasil.length, aktif: hasil.filter((e) => e.aktif).length });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

// Kembalikan daftar model ke bawaan sistem (hapus pengaturan 'ai_models')
router.post('/models/reset', requireAdmin, async (_req: Request, res: Response) => {
  try {
    await hapusSetting('ai_models');
    await muatPengaturanModel();
    res.json({ ok: true });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

// Tes koneksi 1 entri (belum tentu tersimpan) — 1 request mini ke provider
router.post('/models/test', requireAdmin, async (req: Request, res: Response) => {
  try {
    const x = (req.body || {}).model;
    const hasil = validasiEntri([sambungKey(x, await muatLama())]);
    if (typeof hasil === 'string') return res.status(400).json({ error: hasil });
    const r = await tesModel(hasil[0]);
    res.json(r);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ——— Status runtime (blok kuota / rpm / urutan) ———
router.get('/status', requireAdmin, async (_req: Request, res: Response) => {
  try {
    res.json({ ...statusModel(), defaultModels: MODELS.length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ——— Fitur flags (baca: juga ada endpoint publik GET /api/flags) ———
router.get('/flags', requireAdmin, async (_req: Request, res: Response) => {
  try {
    res.json({ flags: (await bacaSetting('feature_flags')) || {} });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

router.put('/flags', requireAdmin, async (req: Request, res: Response) => {
  try {
    const f = (req.body || {}).flags;
    if (!f || typeof f !== 'object' || Array.isArray(f)) return res.status(400).json({ error: 'flags wajib berupa object { slug: boolean }' });
    const bersih: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(f)) bersih[k] = !!v;
    await tulisSetting('feature_flags', bersih);
    res.json({ ok: true, total: Object.keys(bersih).length });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

// ===========================================================================
// TAB USER — kelola akun terdaftar (ubah plan/kredit/nama, reset password,
// hapus). Semua butuh service-role (SUPABASE_SERVICE_ROLE_KEY).
// ===========================================================================
function dbAdmin() {
  if (!supabaseAdmin) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diset — kelola user butuh service-role.');
  }
  return supabaseAdmin;
}

/** Bersihkan input pencarian agar aman dipakai di filter .or() Supabase. */
function bersihCari(q: string): string {
  return String(q || '').replace(/[,%()*]/g, ' ').trim().slice(0, 80);
}

router.get('/users', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = dbAdmin();
    const q = bersihCari(String(req.query.q || ''));
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || '200'), 10) || 200, 1), 500);
    let query = db
      .from('profiles')
      .select('id,email,full_name,plan,credits,created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (q) query = query.or(`email.ilike.%${q}%,full_name.ilike.%${q}%`);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    res.json({ items: data || [], total: (data || []).length });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/users/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const db = dbAdmin();
    const id = String(req.params.id);
    const { plan, full_name, credits } = req.body || {};
    const patch: Record<string, any> = {};
    if (typeof plan === 'string' && plan.trim()) patch.plan = plan.trim().slice(0, 24);
    if (typeof full_name === 'string') patch.full_name = full_name.trim().slice(0, 120);
    if (credits !== undefined && credits !== null && credits !== '') {
      const n = parseInt(String(credits), 10);
      if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'Kredit harus angka >= 0' });
      patch.credits = n;
    }
    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Tidak ada perubahan (plan/full_name/credits)' });
    const { error } = await db.from('profiles').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
    res.json({ ok: true, patch });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/users/:id/credits', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = dbAdmin();
    const id = String(req.params.id);
    const { delta, set } = req.body || {};
    const { data: prof, error: e0 } = await db.from('profiles').select('credits').eq('id', id).single();
    if (e0 || !prof) return res.status(404).json({ error: 'User tidak ditemukan' });
    const sekarang = parseInt(String(prof.credits ?? 0), 10) || 0;
    let baru: number;
    let catatan: string;
    if (set !== undefined && set !== null && set !== '') {
      baru = parseInt(String(set), 10);
      catatan = `admin set kredit: ${sekarang} → ${baru}`;
    } else {
      const d = parseInt(String(delta ?? ''), 10);
      if (!Number.isFinite(d) || d === 0) return res.status(400).json({ error: 'Isi delta (boleh negatif) atau set' });
      baru = sekarang + d;
      catatan = `admin ubah kredit: ${d > 0 ? '+' : ''}${d} (${sekarang} → ${baru})`;
    }
    if (!Number.isFinite(baru) || baru < 0) return res.status(400).json({ error: 'Kredit akhir harus angka >= 0' });
    const { error } = await db.from('profiles').update({ credits: baru }).eq('id', id);
    if (error) throw new Error(error.message);
    // Jejak audit (best-effort; abaikan bila tabel/kolom tidak ada).
    try {
      await db.from('credit_ledger').insert({
        user_id: id, amount: baru - sekarang, ref: 'admin:sesuaikan', meta: { oleh: 'admin', catatan },
      });
    } catch { /* abaikan */ }
    res.json({ ok: true, sebelum: sekarang, sesudah: baru });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/users/:id/reset-password', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = dbAdmin();
    const id = String(req.params.id);
    const password = (req.body || {}).password;
    // Mode 1: admin menetapkan password baru langsung.
    if (typeof password === 'string' && password.length >= 6) {
      const { error } = await db.auth.admin.updateUserById(id, { password });
      if (error) throw new Error(error.message);
      return res.json({ ok: true, mode: 'password', pesan: 'Password baru tersimpan.' });
    }
    // Mode 2 (default): buat tautan pemulihan agar user set password sendiri.
    const { data: prof, error: e0 } = await db.from('profiles').select('email').eq('id', id).single();
    if (e0 || !prof?.email) return res.status(404).json({ error: 'Email user tidak ditemukan' });
    const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email: prof.email });
    if (error) throw new Error(error.message);
    res.json({
      ok: true,
      mode: 'link',
      email: prof.email,
      link: data?.properties?.action_link || null,
      pesan: 'Tautan reset dibuat. Kirim ke user (berlaku sekali pakai).',
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/users/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const db = dbAdmin();
    const id = String(req.params.id);
    if (id === req.userId) return res.status(400).json({ error: 'Tidak bisa menghapus akun sendiri.' });
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) {
      // Bila user auth sudah tidak ada, setidaknya bersihkan profilnya.
      const { error: e2 } = await db.from('profiles').delete().eq('id', id);
      if (e2) throw new Error(error.message);
    }
    res.json({ ok: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ===========================================================================
// TAB MESIN — kelola arahan prompt per bab / sub-bab / fitur AI.
// Disimpan di app_settings key `prompts`, dibaca generator via prompt.service.
// ===========================================================================
router.get('/prompts', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const subs = semuaSubPrompt().map((s) => ({
      key: `sub:${s.key}`, label: s.label, grup: s.grup, jenis: 'sub' as const, kategori: s.kategori,
    }));
    const units = daftarPrompt(subs);
    res.json({ units, terisi: jumlahPromptTerisi(units), kategori: KATEGORI_PROMPT });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/prompts', requireAdmin, async (req: Request, res: Response) => {
  try {
    const masuk = (req.body || {}).prompts;
    if (!masuk || typeof masuk !== 'object' || Array.isArray(masuk)) {
      return res.status(400).json({ error: 'prompts wajib berupa object { key: teks }' });
    }
    const bersih: Record<string, string> = {};
    for (const [k, v] of Object.entries(masuk)) {
      if (!kunciPromptSah(k) && !/^[a-z0-9:_-]+$/i.test(k)) continue;
      const t = typeof v === 'string' ? v.trim() : '';
      if (t) bersih[k] = t.slice(0, 8000);
    }
    await tulisSetting('prompts', bersih);
    await muatPengaturanPrompt();
    res.json({ ok: true, terisi: Object.keys(bersih).length, total: Object.keys(bersih).length });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

router.post('/prompts/reset', requireAdmin, async (_req: Request, res: Response) => {
  try {
    await hapusSetting('prompts');
    await muatPengaturanPrompt();
    res.json({ ok: true });
  } catch (e: any) {
    res.status(500).json({ error: pesanTabel(e) });
  }
});

export default router;

'use client';
import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { DAFTAR_FITUR, perbaruiFlags } from '@/lib/fitur';

/* ————— tipe ————— */
type Provider = 'gemini' | 'openai';
type Entri = {
  id: string;
  provider: Provider;
  baseUrl?: string;
  apiKey?: string;   // nilai asli; '••••' bila key tersimpan & tidak diubah
  punyaKey?: boolean;
  hapusKey?: boolean; // minta server menghapus key tersimpan
  aktif: boolean;
};
type HasilTes = { ok: boolean; pesan: string; ms?: number };
type Status = { urutanAktif: number; entri: any[] } | null;
type UserBaris = {
  id: string;
  email: string;
  full_name?: string | null;
  plan?: string | null;
  credits?: number | null;
  created_at?: string | null;
};
type UnitPrompt = {
  key: string;
  label: string;
  grup: string;
  jenis: 'bab' | 'sub' | 'fitur';
  ket?: string;
  bawaan?: string;
  arahan?: string;
  terisi?: boolean;
  kategori?: string[];
};
type KategoriPrompt = { id: string; label: string };

/* ————— bantuan ————— */
const inputCls =
  'w-full rounded-md border border-border-strong bg-bg-base px-2.5 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none';
const btnPrimer =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors bg-brand-primary text-white hover:bg-brand-primary-hover disabled:opacity-50 px-4 py-2';
const btnOutline =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors border border-border-strong text-text-primary hover:bg-bg-surface-hover disabled:opacity-50 px-3 py-1.5';
const btnKecil = 'rounded-md border border-border-strong px-2 py-1 text-xs font-medium text-text-secondary hover:bg-bg-surface-hover hover:text-text-primary transition-colors disabled:opacity-50';

function Saklar({ nyala, onChange, label }: { nyala: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={nyala}
      aria-label={label}
      onClick={() => onChange(!nyala)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${nyala ? 'bg-brand-primary' : 'bg-border-strong'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${nyala ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

export default function DashboardAdmin() {
  const [memeriksa, setMemeriksa] = useState(true);
  const [admin, setAdmin] = useState(false);
  const [tab, setTab] = useState<'model' | 'fitur' | 'user' | 'mesin'>('model');

  const [models, setModels] = useState<Entri[]>([]);
  const [status, setStatus] = useState<Status>(null);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [tes, setTes] = useState<Record<number, HasilTes>>({});
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ teks: string; jenis: 'ok' | 'err' } | null>(null);

  // Tab User
  const [users, setUsers] = useState<UserBaris[]>([]);
  const [cariUser, setCariUser] = useState('');
  const [muatUser, setMuatUser] = useState(false);
  // Tab Mesin
  const [units, setUnits] = useState<UnitPrompt[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [kategori, setKategori] = useState<KategoriPrompt[]>([]);
  const [katAktif, setKatAktif] = useState('');
  const [cariPrompt, setCariPrompt] = useState('');
  const [muatPrompt, setMuatPrompt] = useState(false);

  const beri = useCallback((teks: string, jenis: 'ok' | 'err' = 'ok') => {
    setPesan({ teks, jenis });
    setTimeout(() => setPesan(null), 5000);
  }, []);

  const muatStatus = useCallback(() => {
    apiGet('/api/admin/status').then(setStatus).catch(() => {});
  }, []);

  /* ————— muat awal ————— */
  useEffect(() => {
    apiGet('/api/credits/balance')
      .then(async (b: any) => {
        const ok = b?.plan === 'admin';
        setAdmin(ok);
        if (!ok) return;
        const [m, f] = await Promise.all([
          apiGet('/api/admin/models').catch(() => null),
          apiGet('/api/admin/flags').catch(() => null),
        ]);
        if (m?.models) setModels(m.models.map((x: any) => ({ ...x, apiKey: x.punyaKey ? '••••' : '' })));
        if (f?.flags) setFlags(f.flags);
        muatStatus();
      })
      .catch(() => {})
      .finally(() => setMemeriksa(false));
  }, [muatStatus]);

  /* ————— aksi model ————— */
  const ubah = (i: number, patch: Partial<Entri>) =>
    setModels((ls) => ls.map((x, n) => (n === i ? { ...x, ...patch } : x)));

  const tambah = () =>
    setModels((ls) => [...ls, { id: '', provider: 'gemini', aktif: true, apiKey: '' }]);

  const hapus = (i: number) => setModels((ls) => ls.filter((_, n) => n !== i));

  const geser = (i: number, arah: -1 | 1) =>
    setModels((ls) => {
      const j = i + arah;
      if (j < 0 || j >= ls.length) return ls;
      const cp = [...ls];
      [cp[i], cp[j]] = [cp[j], cp[i]];
      return cp;
    });

  const simpanModels = async () => {
    setSibuk(true);
    try {
      const r = await apiPut('/api/admin/models', { models });
      beri(`Model tersimpan — ${r.aktif}/${r.total} entri aktif. Rotasi langsung dipakai.`);
      muatStatus();
    } catch (e: any) {
      beri(e.message || 'Gagal menyimpan', 'err');
    } finally {
      setSibuk(false);
    }
  };

  const resetModels = async () => {
    if (!confirm('Kembalikan daftar model ke bawaan sistem?')) return;
    setSibuk(true);
    try {
      await apiPost('/api/admin/models/reset', {});
      const m = await apiGet('/api/admin/models');
      setModels((m.models || []).map((x: any) => ({ ...x, apiKey: x.punyaKey ? '••••' : '' })));
      beri('Daftar model dikembalikan ke bawaan.');
      muatStatus();
    } catch (e: any) {
      beri(e.message || 'Gagal reset', 'err');
    } finally {
      setSibuk(false);
    }
  };

  const uji = async (i: number) => {
    const e = models[i];
    setTes((t) => ({ ...t, [i]: { ok: true, pesan: 'Menguji…' } }));
    try {
      const r = await apiPost('/api/admin/models/test', { model: e });
      setTes((t) => ({ ...t, [i]: r }));
    } catch (err: any) {
      setTes((t) => ({ ...t, [i]: { ok: false, pesan: err.message || 'Gagal' } }));
    }
  };

  /* ————— aksi fitur ————— */
  const ubahFlag = async (slug: string, v: boolean) => {
    const baru = { ...flags, [slug]: v };
    setFlags(baru);
    try {
      await apiPut('/api/admin/flags', { flags: baru });
      perbaruiFlags(baru); // sidebar & kartu langsung ikut (tanpa reload)
      beri(`Fitur "${slug}" ${v ? 'DINYALAKAN' : 'DIMATIKAN'}.`);
    } catch (e: any) {
      beri(e.message || 'Gagal menyimpan flag', 'err');
    }
  };

  /* ————— aksi user ————— */
  const muatUsers = useCallback(async (q = '') => {
    setMuatUser(true);
    try {
      const r = await apiGet(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setUsers(r.items || []);
    } catch (e: any) {
      beri(e.message || 'Gagal memuat user', 'err');
    } finally {
      setMuatUser(false);
    }
  }, [beri]);

  const ubahUser = (id: string, patch: Partial<UserBaris>) =>
    setUsers((ls) => ls.map((u) => (u.id === id ? { ...u, ...patch } : u)));

  const simpanUser = async (u: UserBaris) => {
    try {
      await apiPut(`/api/admin/users/${u.id}`, {
        plan: u.plan, full_name: u.full_name, credits: u.credits,
      });
      beri(`User ${u.email} tersimpan.`);
    } catch (e: any) {
      beri(e.message || 'Gagal menyimpan user', 'err');
    }
  };

  const tambahKredit = async (u: UserBaris) => {
    const inp = prompt(`Tambah/kurangi kredit untuk ${u.email} (mis. 10 atau -5):`, '10');
    if (inp === null) return;
    const delta = parseInt(inp, 10);
    if (!Number.isFinite(delta) || delta === 0) { beri('Angka kredit tidak valid', 'err'); return; }
    try {
      const r = await apiPost(`/api/admin/users/${u.id}/credits`, { delta });
      ubahUser(u.id, { credits: r.sesudah });
      beri(`Kredit ${u.email}: ${r.sebelum} → ${r.sesudah}.`);
    } catch (e: any) {
      beri(e.message || 'Gagal ubah kredit', 'err');
    }
  };

  const resetSandi = async (u: UserBaris) => {
    if (!confirm(`Buat tautan reset password untuk ${u.email}?`)) return;
    try {
      const r = await apiPost(`/api/admin/users/${u.id}/reset-password`, {});
      if (r.link) {
        try { await navigator.clipboard.writeText(r.link); } catch { /* abaikan */ }
        prompt(`Tautan reset (sudah disalin ke clipboard). Kirim ke ${u.email}:`, r.link);
      } else {
        beri(r.pesan || 'Tautan reset dibuat.', 'ok');
      }
    } catch (e: any) {
      beri(e.message || 'Gagal reset password', 'err');
    }
  };

  const hapusUser = async (u: UserBaris) => {
    if (!confirm(`HAPUS permanen akun ${u.email}? Tindakan ini tidak bisa dibatalkan.`)) return;
    try {
      await apiDelete(`/api/admin/users/${u.id}`);
      setUsers((ls) => ls.filter((x) => x.id !== u.id));
      beri(`Akun ${u.email} dihapus.`);
    } catch (e: any) {
      beri(e.message || 'Gagal menghapus user', 'err');
    }
  };

  /* ————— aksi mesin (prompt) ————— */
  const muatPrompts = useCallback(async () => {
    setMuatPrompt(true);
    try {
      const r = await apiGet('/api/admin/prompts');
      const list: UnitPrompt[] = r.units || [];
      const kats: KategoriPrompt[] = r.kategori || [];
      setUnits(list);
      setKategori(kats);
      setDraft(Object.fromEntries(list.map((u) => [u.key, u.arahan || ''] as [string, string])));
      setKatAktif((prev) => {
        if (kats.some((k) => k.id === prev)) return prev;
        const ada = kats.find((k) => list.some((u) => (u.kategori || []).includes(k.id)));
        return ada ? ada.id : '';
      });
    } catch (e: any) {
      beri(e.message || 'Gagal memuat katalog prompt', 'err');
    } finally {
      setMuatPrompt(false);
    }
  }, [beri]);

  const simpanPrompts = async () => {
    setSibuk(true);
    try {
      const r = await apiPut('/api/admin/prompts', { prompts: draft });
      beri(`Prompt tersimpan — ${r.terisi} unit terisi.`);
      await muatPrompts();
    } catch (e: any) {
      beri(e.message || 'Gagal menyimpan prompt', 'err');
    } finally {
      setSibuk(false);
    }
  };

  const resetPrompts = async () => {
    if (!confirm('Hapus SEMUA arahan prompt tambahan dan kembali ke bawaan sistem?')) return;
    setSibuk(true);
    try {
      await apiPost('/api/admin/prompts/reset', {});
      await muatPrompts();
      beri('Arahan prompt dikembalikan ke bawaan.');
    } catch (e: any) {
      beri(e.message || 'Gagal reset prompt', 'err');
    } finally {
      setSibuk(false);
    }
  };

  /* ————— muat data saat ganti tab ————— */
  useEffect(() => {
    if (!admin) return;
    if (tab === 'user' && !users.length) void muatUsers();
    if (tab === 'mesin' && !units.length) void muatPrompts();
  }, [admin, tab, users.length, units.length, muatUsers, muatPrompts]);

  /* ————— guard ————— */
  if (memeriksa) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-sm text-text-secondary">Memeriksa akses…</div>
    );
  }
  if (!admin) {
    return (
      <div className="flex flex-1 items-center justify-center p-10">
        <div className="max-w-md rounded-xl border border-border-subtle bg-bg-surface p-6 text-center">
          <h1 className="text-lg font-bold text-text-primary">403 — Hanya untuk admin</h1>
          <p className="mt-2 text-sm text-text-secondary">
            Halaman ini butuh akun dengan plan <b>admin</b>. Proteksi utama ada di server (middleware
            <code className="mx-1 rounded bg-bg-base px-1">requireAdmin</code>).
          </p>
        </div>
      </div>
    );
  }

  // Turunan untuk tab Mesin: kategori tugas + filter pencarian + status perubahan.
  const qPrompt = cariPrompt.trim().toLowerCase();
  const katTersedia = kategori.filter((k) => units.some((u) => (u.kategori || []).includes(k.id)));
  const unitKategori = katAktif ? units.filter((u) => (u.kategori || []).includes(katAktif)) : units;
  const tampilPrompt = unitKategori.filter((u) => !qPrompt || `${u.label} ${u.grup} ${u.key}`.toLowerCase().includes(qPrompt));
  const grupPrompt = Array.from(new Set(tampilPrompt.map((u) => u.grup)));
  const adaPerubahan = units.some((u) => (draft[u.key] || '') !== (u.arahan || ''));
  const jmlTerisi = units.filter((u) => (draft[u.key] || '').trim()).length;
  const jmlKategori = unitKategori.length;
  const terisiKategori = unitKategori.filter((u) => (draft[u.key] || '').trim()).length;

  return (
    <div className="flex-1 overflow-y-auto p-3 lg:p-5">
      <div className="mx-auto max-w-5xl space-y-4 pb-12">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-text-primary">Dashboard Admin</h1>
            <p className="text-sm text-text-secondary">Kelola model AI, saklar fitur, akun user, &amp; arahan prompt (Mesin).</p>
          </div>
          {pesan && (
            <div
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                pesan.jenis === 'ok' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/10 text-red-600 dark:text-red-400'
              }`}
            >
              {pesan.teks}
            </div>
          )}
        </div>

        {/* Tab */}
        <div className="flex items-center gap-1 rounded-lg bg-bg-base p-1">
          {(['model', 'fitur', 'user', 'mesin'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
                tab === t ? 'bg-bg-surface text-brand-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {t === 'model' ? 'Model AI' : t === 'fitur' ? 'Fitur' : t === 'user' ? 'User' : 'Mesin'}
            </button>
          ))}
        </div>

        {/* ————— TAB MODEL ————— */}
        {tab === 'model' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-4 text-sm text-text-secondary">
              Setiap baris = <b>satu model pada satu router</b> (provider + endpoint + API key). Saat satu entri kena
              kuota/429 sistem otomatis pindah ke entri berikutnya sesuai urutan. Provider <b>openai</b> = gateway
              OpenAI-compatible (OpenRouter, LiteLLM, OneAPI/NewAPI, relay 9router, dsb) — isi base URL seperti
              <code className="mx-1 rounded bg-bg-base px-1">https://…/api/v1</code>.
              {status && (
                <span className="ml-1">
                  · Urutan berjalan saat ini: entri #{status.urutanAktif + 1}.
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-border-subtle bg-bg-surface">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-border-subtle text-left text-xs uppercase text-text-muted">
                    <th className="px-3 py-2.5 font-bold">Urut</th>
                    <th className="px-3 py-2.5 font-bold">Nama model (id)</th>
                    <th className="px-3 py-2.5 font-bold">Provider</th>
                    <th className="px-3 py-2.5 font-bold">Base URL</th>
                    <th className="px-3 py-2.5 font-bold">API key</th>
                    <th className="px-3 py-2.5 text-center font-bold">Aktif</th>
                    <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((e, i) => {
                    const st = status?.entri?.[i];
                    return (
                      <tr key={i} className={`border-b border-border-subtle/60 last:border-0 ${e.aktif ? '' : 'opacity-55'}`}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <span className={`w-5 text-center text-xs font-bold ${st && st.blokMenit > 0 ? 'text-red-500' : 'text-text-muted'}`}>
                              {i + 1}
                            </span>
                            <div className="flex flex-col gap-0.5">
                              <button onClick={() => geser(i, -1)} disabled={i === 0} className="text-[10px] leading-none text-text-muted hover:text-brand-primary disabled:opacity-30" aria-label="Naikkan">▲</button>
                              <button onClick={() => geser(i, 1)} disabled={i === models.length - 1} className="text-[10px] leading-none text-text-muted hover:text-brand-primary disabled:opacity-30" aria-label="Turunkan">▼</button>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <input className={inputCls} value={e.id} placeholder="mis. gemini-3.5-flash / gpt-4o-mini" onChange={(ev) => ubah(i, { id: ev.target.value })} />
                          {st && (
                            <p className="mt-1 text-[11px] text-text-muted">
                              {st.blokMenit > 0 ? <span className="text-red-500 font-semibold">kuota blok {st.blokMenit} mnt lagi</span> : `rpm: ${st.rpm}/4`}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <select className={inputCls} value={e.provider} onChange={(ev) => ubah(i, { provider: ev.target.value as Provider })}>
                            <option value="gemini">Gemini</option>
                            <option value="openai">OpenAI-compat</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            className={inputCls}
                            value={e.baseUrl || ''}
                            placeholder={e.provider === 'openai' ? 'https://…/api/v1' : 'opsional (relay Gemini)'}
                            onChange={(ev) => ubah(i, { baseUrl: ev.target.value })}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <input
                              className={inputCls}
                              type="password"
                              value={e.apiKey || ''}
                              placeholder={e.punyaKey ? '•••••••• (tersimpan)' : e.provider === 'gemini' ? 'kosong = GEMINI_API_KEY' : 'key gateway'}
                              onChange={(ev) => ubah(i, { apiKey: ev.target.value })}
                            />
                            {e.punyaKey && e.apiKey === '••••' && (
                              <button className={btnKecil} title="Hapus key tersimpan" onClick={() => ubah(i, { apiKey: '', punyaKey: false, hapusKey: true })}>✕</button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <div className="flex justify-center">
                            <Saklar nyala={e.aktif} label={`Aktifkan ${e.id}`} onChange={(v) => ubah(i, { aktif: v })} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <button className={btnKecil} onClick={() => uji(i)} disabled={sibuk}>Tes</button>
                            <button className={btnKecil} onClick={() => hapus(i)} disabled={sibuk}>Hapus</button>
                          </div>
                          {tes[i] && (
                            <p className={`mt-1 max-w-[180px] text-[11px] leading-snug ${tes[i].ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                              {tes[i].pesan}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!models.length && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-sm text-text-muted">Belum ada model dimuat.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button className={btnOutline} onClick={tambah} disabled={sibuk}>+ Tambah baris</button>
              <button className={btnPrimer} onClick={simpanModels} disabled={sibuk}>
                {sibuk ? 'Menyimpan…' : 'Simpan perubahan'}
              </button>
              <button className={btnOutline} onClick={resetModels} disabled={sibuk}>Reset ke bawaan</button>
              <button className={btnOutline} onClick={muatStatus} disabled={sibuk}>Segarkan status</button>
            </div>
          </div>
        )}

        {/* ————— TAB FITUR ————— */}
        {tab === 'fitur' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-4 text-sm text-text-secondary">
              Saklar ini mengontrol <b>tampil/tidaknya menu &amp; kartu</b> di sidebar dan dashboard untuk SEMUA
              pengguna (perubahan langsung tersimpan). Halaman tetap bisa dibuka lewat URL langsung — matikan fitur
              untuk menyembunyikannya dari tampilan.
            </div>
            {DAFTAR_FITUR.map((g) => (
              <div key={g.grup} className="overflow-hidden rounded-xl border border-border-subtle bg-bg-surface">
                <div className="border-b border-border-subtle bg-bg-base px-4 py-2.5 text-[10px] font-bold uppercase tracking-widest text-text-muted">
                  {g.grup}
                </div>
                {g.items.map((f) => {
                  const nyala = flags[f.slug] !== false;
                  return (
                    <div key={f.slug} className="flex items-center justify-between gap-3 border-b border-border-subtle/60 px-4 py-3 last:border-0">
                      <div>
                        <p className="text-sm font-semibold text-text-primary">{f.label}</p>
                        <p className="text-xs text-text-muted">
                          {f.ket || <code>/dashboard/{f.slug}</code>}
                        </p>
                      </div>
                      <Saklar nyala={nyala} label={`Fitur ${f.label}`} onChange={(v) => ubahFlag(f.slug, v)} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {/* ————— TAB USER ————— */}
        {tab === 'user' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-4 text-sm text-text-secondary">
              Daftar akun terdaftar. Ubah <b>plan</b>, <b>kredit</b>, atau <b>nama</b> lalu klik Simpan pada barisnya.
              <b> Reset sandi</b> membuat tautan pemulihan sekali-pakai untuk dikirim ke user. <b>Hapus</b> menghilangkan
              akun dari autentikasi. Semua aksi butuh service-role di server.
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${inputCls} max-w-xs`}
                placeholder="Cari email / nama..."
                value={cariUser}
                onChange={(ev) => setCariUser(ev.target.value)}
                onKeyDown={(ev) => { if (ev.key === 'Enter') void muatUsers(cariUser); }}
              />
              <button className={btnOutline} onClick={() => void muatUsers(cariUser)} disabled={muatUser}>
                {muatUser ? 'Memuat...' : 'Cari / Segarkan'}
              </button>
              {!!cariUser && (
                <button className={btnKecil} onClick={() => { setCariUser(''); void muatUsers(''); }}>Bersihkan</button>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-border-subtle bg-bg-surface">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border-subtle text-left text-xs uppercase text-text-muted">
                    <th className="px-3 py-2.5 font-bold">Email</th>
                    <th className="px-3 py-2.5 font-bold">Nama</th>
                    <th className="px-3 py-2.5 font-bold">Plan</th>
                    <th className="px-3 py-2.5 font-bold">Kredit</th>
                    <th className="px-3 py-2.5 font-bold">Terdaftar</th>
                    <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-border-subtle/60 last:border-0">
                      <td className="px-3 py-2">
                        <p className="font-medium text-text-primary">{u.email}</p>
                        <p className="text-[11px] text-text-muted">{u.id.slice(0, 8)}…</p>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          className={inputCls}
                          value={u.full_name || ''}
                          placeholder="(belum diisi)"
                          onChange={(ev) => ubahUser(u.id, { full_name: ev.target.value })}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select className={inputCls} value={u.plan || 'free'} onChange={(ev) => ubahUser(u.id, { plan: ev.target.value })}>
                          <option value="free">free</option>
                          <option value="pro">pro</option>
                          <option value="premium">premium</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <input
                            className={`${inputCls} w-20`}
                            type="number"
                            min={0}
                            value={u.credits ?? 0}
                            onChange={(ev) => ubahUser(u.id, { credits: parseInt(ev.target.value, 10) || 0 })}
                          />
                          <button className={btnKecil} title="Tambah/kurangi cepat" onClick={() => tambahKredit(u)}>±</button>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-xs text-text-muted">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString('id-ID') : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1.5">
                          <button className={btnKecil} onClick={() => simpanUser(u)}>Simpan</button>
                          <button className={btnKecil} onClick={() => resetSandi(u)}>Reset sandi</button>
                          <button className={`${btnKecil} text-red-500`} onClick={() => hapusUser(u)}>Hapus</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!users.length && (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-sm text-text-muted">
                        {muatUser ? 'Memuat...' : 'Belum ada user.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ————— TAB MESIN ————— */}
        {tab === 'mesin' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-4 text-sm text-text-secondary">
              Pilih <b>jenis tugas/karya</b> lebih dulu (mis. Skripsi S1 Kuantitatif, Tesis MM, Disertasi S3, atau Ubah
              Skripsi → Artikel), lalu atur <b>arahan tambahan</b> untuk bab, sub-bab, dan fitur AI yang dipakai tugas itu.
              Arahan <b>ditambahkan</b> ke prompt bawaan (tidak mengganti struktur, aturan sitasi, atau target panjang),
              jadi aman untuk mengarahkan gaya &amp; penekanan. Satu arahan sub-bab dipakai bersama oleh semua tugas yang
              memakai sub-bab tersebut. Kosongkan lalu simpan untuk menghapus; berlaku maksimal 60 detik setelah disimpan.
            </div>

            <div className="flex flex-wrap gap-1.5">
              {katTersedia.map((k) => {
                const n = units.filter((u) => (u.kategori || []).includes(k.id)).length;
                const aktif = k.id === katAktif;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setKatAktif(k.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      aktif
                        ? 'border-brand-primary bg-brand-primary text-white'
                        : 'border-border-strong text-text-secondary hover:bg-bg-surface-hover hover:text-text-primary'
                    }`}
                  >
                    {k.label} <span className={aktif ? 'text-white/70' : 'text-text-muted'}>({n})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${inputCls} max-w-sm`}
                placeholder="Cari bab / sub-bab / fitur di kategori ini..."
                value={cariPrompt}
                onChange={(ev) => setCariPrompt(ev.target.value)}
              />
              <span className="text-xs text-text-muted">
                {terisiKategori}/{jmlKategori} unit kategori ini terisi · total {jmlTerisi}/{units.length}
              </span>
              {adaPerubahan && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  belum disimpan
                </span>
              )}
              <div className="ml-auto flex items-center gap-2">
                <button className={btnPrimer} onClick={simpanPrompts} disabled={sibuk || !adaPerubahan}>
                  {sibuk ? 'Menyimpan...' : 'Simpan semua'}
                </button>
                <button className={btnOutline} onClick={muatPrompts} disabled={sibuk}>Muat ulang</button>
                <button className={btnOutline} onClick={resetPrompts} disabled={sibuk}>Reset ke bawaan</button>
              </div>
            </div>

            {grupPrompt.map((g) => (
              <div key={g} className="overflow-hidden rounded-xl border border-border-subtle bg-bg-surface">
                <div className="border-b border-border-subtle bg-bg-base px-4 py-2.5 text-[10px] font-bold uppercase tracking-widest text-text-muted">
                  {g}
                </div>
                <div className="divide-y divide-border-subtle/60">
                  {tampilPrompt.filter((u) => u.grup === g).map((u) => {
                    const val = draft[u.key] ?? '';
                    const berubah = val !== (u.arahan || '');
                    return (
                      <div key={u.key} className="p-3">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-text-primary">{u.label}</p>
                          <code className="rounded bg-bg-base px-1 text-[10px] text-text-muted">{u.key}</code>
                          {val.trim() && (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">terisi</span>
                          )}
                          {berubah && (
                            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">diubah</span>
                          )}
                        </div>
                        {u.ket && <p className="mb-1 text-xs text-text-muted">{u.ket}</p>}
                        <textarea
                          className={`${inputCls} min-h-[72px] resize-y font-mono text-xs`}
                          value={val}
                          placeholder="Tulis arahan tambahan untuk unit ini (boleh dikosongkan)..."
                          onChange={(ev) => setDraft((d) => ({ ...d, [u.key]: ev.target.value }))}
                        />
                        {u.bawaan && <p className="mt-1 text-[11px] text-text-muted">Perilaku bawaan: {u.bawaan}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {!tampilPrompt.length && (
              <div className="rounded-xl border border-border-subtle bg-bg-surface p-6 text-center text-sm text-text-muted">
                {muatPrompt ? 'Memuat katalog prompt...' : 'Tidak ada unit yang cocok.'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { aiGenerate, apiGet, apiUpload, isInsufficientCredits } from "@/lib/api";
import CreditBadge from "@/components/CreditBadge";

import { useEffect, useState } from "react";
import Link from "next/link";

type RiwayatItem = { id: string; judul: string; tanggal: string; hasil: string };

const KEY_RIWAYAT = 'sp_plagiasi_riwayat';

function bacaRiwayat(): RiwayatItem[] {
  try { const r = JSON.parse(window.localStorage.getItem(KEY_RIWAYAT) || '[]'); return Array.isArray(r) ? r : []; } catch { return []; }
}

function materiDariProyek(p: any, kecualiDapus: boolean, kecualiKutipan: boolean): string {
  const c = p?.content || {};
  let teks = ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'abstrak', 'abstract', 'lampiran']
    .map((k) => (c[k] ? `=== ${k.toUpperCase()} ===\n${String(c[k])}` : ''))
    .join('\n\n');
  if (kecualiDapus) teks = teks.replace(/={2,}\s*DAFTAR PUSTAKA\s*={2,}[\s\S]*$/i, '').replace(/\nDAFTAR PUSTAKA\s*\n[\s\S]*$/i, '');
  if (kecualiKutipan) teks = teks.replace(/["“][^"”]{1,400}["”]/g, ' ');
  return teks.trim().slice(0, 12000);
}

export default function CekPlagiasiPage() {
  const [materi, setMateri] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<string>("");
  const [needsTopup, setNeedsTopup] = useState(false);
  const [busyUpload, setBusyUpload] = useState(false);
  const [excludeDapus, setExcludeDapus] = useState(false);
  const [excludeKutipan, setExcludeKutipan] = useState(false);
  const [proyek, setProyek] = useState<any[]>([]);
  const [proyekId, setProyekId] = useState("");
  const [riwayat, setRiwayat] = useState<RiwayatItem[]>([]);

  useEffect(() => {
    setRiwayat(bacaRiwayat());
    apiGet('/api/projects').then((r) => {
      const items = r.items || [];
      setProyek(items);
      const pid = new URLSearchParams(window.location.search).get('proyek');
      if (pid) setProyekId(pid);
    }).catch(() => { /* abaikan */ });
  }, []);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusyUpload(true); setHasil('');
    try {
      const r = await apiUpload('/api/files/extract', f);
      setMateri((r.text || '').slice(0, 12000));
    } catch (error: any) {
      setHasil('Error: ' + error.message);
    }
    setBusyUpload(false);
  }

  function simpanRiwayat(judul: string, isi: string) {
    const item: RiwayatItem = { id: `${Date.now()}`, judul, tanggal: new Date().toISOString(), hasil: isi };
    const next = [item, ...bacaRiwayat()].slice(0, 10);
    try { window.localStorage.setItem(KEY_RIWAYAT, JSON.stringify(next)); } catch { /* abaikan */ }
    setRiwayat(next);
  }

  async function cek(teks: string, judul: string) {
    if (teks.trim().length < 50 || loading) return;
    setLoading(true); setHasil(''); setNeedsTopup(false);
    const prompt = `Analisis TEKS berikut untuk risiko kemiripan akademik (BUKAN skor Turnitin — jangan klaim persentase pasti). Tugas: 1) tandai maksimal 10 frasa generik/klise yang rawan terdeteksi (kutip verbatim), 2) untuk tiap frasa beri 1 alternatif parafrase, 3) tutup dengan catatan: hasil ini estimasi AI, verifikasi resmi tetap via Turnitin kampus. Jangan membuat persentase fiktif. Teks:\n\n${teks}\n\nMarkdown terstruktur.`;

    try {
      const data = await aiGenerate(prompt, "plagiasi");
      setHasil(data.result);
      simpanRiwayat(judul, data.result);
    } catch (error: any) {
      if (isInsufficientCredits(error)) setNeedsTopup(true);
      setHasil("Error: " + error.message + (/kredit kurang/i.test(error.message || "") ? " Buka Billing untuk top-up." : ""));
    } finally {
      setLoading(false);
    }
  }

  async function cekProyek() {
    const p = proyek.find((x) => x.id === proyekId);
    if (!p) { setHasil('Error: pilih proyek Studio terlebih dahulu.'); return; }
    const teks = materiDariProyek(p, excludeDapus, excludeKutipan);
    if (teks.length < 50) { setHasil('Error: proyek belum punya isi yang cukup untuk dicek.'); return; }
    await cek(teks, String(p.judul || 'Proyek Studio'));
  }

  const isFormValid = materi.trim().length >= 50;

  return (
    <div className="flex flex-col h-full bg-bg-base relative">

      {/* Top Header */}
      <header className="h-16 flex items-center px-8 border-b border-border-subtle bg-bg-surface sticky top-0 z-20">
        <div className="flex items-center gap-4 w-full">
          <div className="flex items-center gap-2 cursor-pointer ml-auto">
             <CreditBadge />
             <button className="text-text-secondary hover:text-text-primary">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
             </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 p-8 max-w-4xl mx-auto w-full space-y-6 overflow-y-auto">

        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded bg-brand-primary flex items-center justify-center text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
            </div>
            <h1 className="text-xl font-bold text-text-primary flex items-center gap-2">Skripsi Palembang <span className="text-text-muted font-normal text-sm">×</span> <span className="bg-purple-900/40 text-purple-400 px-2.5 py-0.5 rounded-md text-sm">Estimasi AI</span></h1>
          </div>
          <h2 className="text-2xl font-bold text-text-primary mb-2">Cek Risiko Kemiripan (Estimasi AI)</h2>
          <p className="text-text-secondary text-sm">Temukan frasa rawan + alternatif parafrase. Ini BUKAN skor Turnitin — verifikasi resmi tetap via Turnitin kampus.</p>
        </div>

        {/* Warning Box */}
        <div className="bg-bg-surface border border-brand-primary rounded-xl p-4 flex items-start gap-3">
           <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-brand-primary shrink-0 mt-0.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
           <p className="text-sm text-text-secondary">
             Estimasi AI: menandai frasa generik + saran parafrase (15 kredit/cek). Bukan pengganti Turnitin resmi.
           </p>
        </div>

        {/* Unggah Dokumen */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6 relative overflow-hidden">
           <div className="flex items-center gap-2 mb-4">
              <div className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center">
                 <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
              </div>
              <h3 className="font-bold text-text-primary text-base">Unggah Dokumen</h3>
           </div>

           <div className="flex items-center gap-6 mb-4">
              <label className="flex items-center gap-2 cursor-pointer group">
                 <input type="checkbox" checked={excludeDapus} onChange={(e) => setExcludeDapus(e.target.checked)} className="w-4 h-4 rounded border-border-strong bg-bg-base text-brand-primary focus:ring-brand-primary cursor-pointer" />
                 <span className="text-sm text-text-secondary group-hover:text-text-primary transition-colors">Kecualikan Daftar Pustaka</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer group">
                 <input type="checkbox" checked={excludeKutipan} onChange={(e) => setExcludeKutipan(e.target.checked)} className="w-4 h-4 rounded border-border-strong bg-bg-base text-brand-primary focus:ring-brand-primary cursor-pointer" />
                 <span className="text-sm text-text-secondary group-hover:text-text-primary transition-colors">Kecualikan Kutipan</span>
              </label>
           </div>

           <label className="inline-block mb-3 bg-bg-base border border-border-strong text-text-primary px-4 py-2 rounded-lg text-xs font-bold cursor-pointer hover:border-brand-primary">
              Pilih file .docx, .doc, .pdf, atau .txt
              <input type="file" accept=".pdf,.docx,.doc,.txt" onChange={onUpload} className="hidden" />
           </label>
           {busyUpload && <p className="text-xs text-text-secondary mb-2">Mengekstrak teks...</p>}

           <textarea
             rows={6}
             value={materi}
             onChange={(e) => setMateri(e.target.value)}
             placeholder="Paste bab skripsi atau paragraf di sini untuk dicek..."
             className="w-full bg-bg-base border border-border-strong rounded-lg p-4 text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none text-sm mb-4"
           ></textarea>

           <div className="flex items-center justify-between border-t border-border-subtle pt-4">
              <div className="text-sm text-text-secondary">
                 Proses Instan · <strong className="text-text-primary">Mode Testing Lokal</strong>
                 {materi.trim().length > 0 && materi.trim().length < 50 && <span className="block text-[11px] text-accent-red">Minimal 50 karakter.</span>}
              </div>
              <button
                onClick={() => cek(materi, 'Teks unggahan')}
                disabled={!isFormValid || loading}
                className={`px-6 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors shadow-lg ${isFormValid && !loading ? 'bg-brand-primary text-white hover:bg-brand-primary-hover shadow-brand-primary/20' : 'bg-brand-primary/20 text-brand-primary border border-brand-primary/50 opacity-80 cursor-not-allowed'}`}
              >
                 {loading ? (
                   <>
                     <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                     Menganalisis...
                   </>
                 ) : (
                   <>
                     <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                     Cek Sekarang
                   </>
                 )}
              </button>
           </div>
        </div>

        {/* Cek dari Proyek Studio */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <h3 className="font-bold text-text-primary text-base mb-1">Cek dari Proyek Studio</h3>
          <p className="text-xs text-text-muted mb-4">Pilih proyek yang sudah kamu buat — sistem otomatis menyusun dokumennya lalu mengeceknya (tanpa upload manual).</p>
          <div className="flex items-center gap-6 mb-3">
            <label className="flex items-center gap-2 cursor-pointer group">
               <input type="checkbox" checked={excludeDapus} onChange={(e) => setExcludeDapus(e.target.checked)} className="w-4 h-4 rounded border-border-strong bg-bg-base text-brand-primary focus:ring-brand-primary cursor-pointer" />
               <span className="text-sm text-text-secondary group-hover:text-text-primary transition-colors">Kecualikan Daftar Pustaka</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer group">
               <input type="checkbox" checked={excludeKutipan} onChange={(e) => setExcludeKutipan(e.target.checked)} className="w-4 h-4 rounded border-border-strong bg-bg-base text-brand-primary focus:ring-brand-primary cursor-pointer" />
               <span className="text-sm text-text-secondary group-hover:text-text-primary transition-colors">Kecualikan Kutipan</span>
            </label>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <select value={proyekId} onChange={(e) => setProyekId(e.target.value)} className="flex-1 bg-bg-base border border-border-strong rounded-lg p-3 text-sm text-text-primary">
              <option value="">— Pilih proyek Studio —</option>
              {proyek.map((p) => <option key={p.id} value={p.id}>{p.judul}</option>)}
            </select>
            <button onClick={cekProyek} disabled={loading || !proyekId} className="bg-brand-primary text-white px-6 py-3 rounded-lg text-sm font-bold disabled:opacity-50">Cek Proyek</button>
          </div>
        </div>

        {needsTopup && (
          <div className="bg-accent-red/10 border border-accent-red/30 rounded-lg p-4 text-sm text-text-primary flex items-center justify-between gap-3">
            <span>Kredit habis (15 kredit/cek). Top-up untuk lanjut.</span>
            <Link href="/dashboard/billing" className="bg-brand-primary text-white px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap">Pilih Paket →</Link>
          </div>
        )}

        {/* Hasil Area */}
        {hasil && (
          <div className={`bg-bg-surface-hover border rounded-xl p-6 text-sm text-text-primary shadow-sm whitespace-pre-wrap leading-relaxed ${hasil.startsWith('Error') ? 'border-accent-red/30' : 'border-brand-primary/20'}`}>
             <h3 className="font-bold text-lg mb-4 text-brand-primary border-b border-border-subtle pb-2">Laporan Risiko Kemiripan (Estimasi AI):</h3>
             {hasil}
          </div>
        )}

        {/* Riwayat */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-text-primary text-sm">Riwayat Cek Plagiasi</h3>
            <span className="text-xs text-text-muted">{riwayat.length} pengecekan</span>
          </div>
          {riwayat.length === 0 ? (
            <p className="text-xs text-text-muted">Belum ada pengecekan. Unggah dokumen di atas untuk mulai.</p>
          ) : (
            <div className="space-y-2">
              {riwayat.map((r) => (
                <div key={r.id} className="flex items-center gap-3 border border-border-strong rounded-lg p-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-text-primary truncate">{r.judul}</div>
                    <div className="text-[11px] text-text-muted">{new Date(r.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                  </div>
                  <button onClick={() => setHasil(r.hasil)} className="shrink-0 border border-brand-primary text-brand-primary px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-brand-primary/10">Lihat</button>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

    </div>
  );
}
"use client";

import { apiDownloadPptx, apiGet, apiUpload, isInsufficientCredits } from "@/lib/api";
import CreditBadge from "@/components/CreditBadge";

import { useEffect, useState } from "react";
import Link from "next/link";

type Tema = { id: string; nama: string; utama: string; aksen: string };

// Paritas referensi: 20 tema warna siap pakai + "Warna sendiri".
const TEMA: Tema[] = [
  { id: 'sempro', nama: 'Sempro Pro', utama: '#1E3A8A', aksen: '#1D4ED8' },
  { id: 'navy', nama: 'Navy Emas', utama: '#1E3A8A', aksen: '#F59E0B' },
  { id: 'birupro', nama: 'Biru Pro', utama: '#1D4ED8', aksen: '#3B82F6' },
  { id: 'birulangit', nama: 'Biru Langit', utama: '#0EA5E9', aksen: '#7DD3FC' },
  { id: 'indigo', nama: 'Indigo', utama: '#4F46E5', aksen: '#818CF8' },
  { id: 'ungu', nama: 'Ungu Royal', utama: '#6D28D9', aksen: '#A78BFA' },
  { id: 'magenta', nama: 'Magenta', utama: '#C026D3', aksen: '#F0ABFC' },
  { id: 'pink', nama: 'Pink Rose', utama: '#DB2777', aksen: '#FBCFE8' },
  { id: 'merah', nama: 'Merah', utama: '#DC2626', aksen: '#FCA5A5' },
  { id: 'maroon', nama: 'Maroon', utama: '#7F1D1D', aksen: '#DC2626' },
  { id: 'oranye', nama: 'Oranye Hangat', utama: '#EA580C', aksen: '#FDBA74' },
  { id: 'kuning', nama: 'Kuning Emas', utama: '#CA8A04', aksen: '#FDE68A' },
  { id: 'coklat', nama: 'Coklat Kopi', utama: '#78350F', aksen: '#D6B58A' },
  { id: 'hijauarmy', nama: 'Hijau Army', utama: '#3F6212', aksen: '#A3E635' },
  { id: 'hijaun', nama: 'Hijau Daun', utama: '#16A34A', aksen: '#86EFAC' },
  { id: 'hijauem', nama: 'Hijau Emerald', utama: '#059669', aksen: '#6EE7B7' },
  { id: 'teal', nama: 'Teal Modern', utama: '#0D9488', aksen: '#5EEAD4' },
  { id: 'toska', nama: 'Toska', utama: '#0891B2', aksen: '#67E8F9' },
  { id: 'abu', nama: 'Abu Slate', utama: '#475569', aksen: '#CBD5E1' },
  { id: 'hitam', nama: 'Hitam Emas', utama: '#111827', aksen: '#F59E0B' },
];

type RiwayatItem = { id: string; judul: string; jenis: string; tanggal: string; materi: string; utama: string; aksen: string };
const KEY_RIWAYAT = 'sp_ppt_riwayat';

function bacaRiwayat(): RiwayatItem[] {
  try { const r = JSON.parse(window.localStorage.getItem(KEY_RIWAYAT) || '[]'); return Array.isArray(r) ? r : []; } catch { return []; }
}

function materiDariProyek(p: any): string {
  const c = p?.content || {};
  return ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'abstrak', 'abstract', 'lampiran']
    .map((k) => (c[k] ? `=== ${k.toUpperCase()} ===\n${String(c[k]).slice(0, 1500)}` : ''))
    .join('\n').trim().slice(0, 8000);
}

export default function GeneratePPTPage() {
  const [jenisPresentasi, setJenisPresentasi] = useState("sempro");
  const [temaId, setTemaId] = useState("sempro");
  const [warnaSendiri, setWarnaSendiri] = useState({ utama: "#1E3A8A", aksen: "#F59E0B" });
  const [sumber, setSumber] = useState<"file" | "studio">("file");
  const [judul, setJudul] = useState("Presentasi Penelitian");
  const [materi, setMateri] = useState("");
  const [proyek, setProyek] = useState<any[]>([]);
  const [proyekId, setProyekId] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<string>("");
  const [needsTopup, setNeedsTopup] = useState(false);
  const [busy, setBusy] = useState('');
  const [riwayat, setRiwayat] = useState<RiwayatItem[]>([]);

  const tema: { utama: string; aksen: string } = temaId === "sendiri"
    ? warnaSendiri
    : (TEMA.find((t) => t.id === temaId) || TEMA[0]);

  useEffect(() => {
    setRiwayat(bacaRiwayat());
    apiGet('/api/projects').then((r) => {
      const items = r.items || [];
      setProyek(items);
      const pid = new URLSearchParams(window.location.search).get('proyek');
      if (pid) {
        const p = items.find((x: any) => x.id === pid);
        if (p) pilihProyek(p);
      }
    }).catch(() => { /* abaikan */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pilihProyek(p: any) {
    setSumber('studio');
    setProyekId(p.id);
    setJudul(String(p.judul || 'Presentasi Penelitian'));
    setJenisPresentasi(p.tahap === 'proposal' ? 'sempro' : 'semhas');
    setMateri(materiDariProyek(p));
    setHasil('');
  }

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy('upload'); setHasil('');
    try {
      const r = await apiUpload('/api/files/extract', f);
      setMateri((r.text || '').slice(0, 8000));
      if (f.name) setJudul(f.name.replace(/\.[^.]+$/, ''));
    } catch (error: any) {
      setHasil('Error: ' + error.message);
    }
    setBusy('');
  }

  function simpanRiwayat(item: RiwayatItem) {
    const next = [item, ...bacaRiwayat()].slice(0, 10);
    try { window.localStorage.setItem(KEY_RIWAYAT, JSON.stringify(next)); } catch { /* abaikan */ }
    setRiwayat(next);
  }

  async function downloadPptx() {
    setBusy('pptx'); setNeedsTopup(false);
    try {
      await apiDownloadPptx(jenisPresentasi, materi, judul || 'Presentasi Penelitian', tema);
      simpanRiwayat({
        id: `${Date.now()}`, judul: judul || 'Presentasi Penelitian', jenis: jenisPresentasi === 'sempro' ? 'Seminar Proposal' : 'Seminar Hasil',
        tanggal: new Date().toISOString(), materi, utama: tema.utama, aksen: tema.aksen,
      });
      setHasil('Berhasil! Berkas .pptx sedang diunduh.');
    } catch (error: any) {
      if (isInsufficientCredits(error)) setNeedsTopup(true);
      setHasil('Error: ' + error.message);
    }
    setBusy('');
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
      <div className="flex-1 p-8 max-w-4xl mx-auto w-full space-y-6 overflow-y-auto pb-32">

        <div className="flex items-start gap-4 mb-2">
          <div className="w-10 h-10 rounded-lg bg-bg-surface border border-border-subtle flex items-center justify-center shrink-0 text-brand-primary">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
          </div>
          <div>
            <h1 className="text-xl font-bold text-text-primary">Generate PPT</h1>
            <p className="text-text-secondary text-sm mt-0.5">Buat slide presentasi dari dokumen atau skripsi yang sudah kamu kerjakan di Studio.</p>
          </div>
        </div>

        {/* Jenis presentasi */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <label className="block font-bold text-text-primary text-sm mb-4">Jenis presentasi</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label onClick={() => setJenisPresentasi("sempro")} className={`flex items-start gap-3 border rounded-lg p-4 cursor-pointer transition-colors ${jenisPresentasi === 'sempro' ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
              <div className={`w-4 h-4 rounded-full shrink-0 mt-0.5 ${jenisPresentasi === 'sempro' ? 'border-4 border-brand-primary' : 'border border-text-muted'}`}></div>
              <div>
                <div className={`font-bold text-sm mb-1 ${jenisPresentasi === 'sempro' ? 'text-brand-primary' : 'text-text-primary'}`}>Seminar Proposal <span className="text-xs font-normal">10–15 slide</span></div>
                <div className="text-[11px] text-text-secondary">Fokus pada latar belakang, gap, teori, dan metode.</div>
              </div>
            </label>
            <label onClick={() => setJenisPresentasi("semhas")} className={`flex items-start gap-3 border rounded-lg p-4 cursor-pointer transition-colors ${jenisPresentasi === 'semhas' ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
              <div className={`w-4 h-4 rounded-full shrink-0 mt-0.5 ${jenisPresentasi === 'semhas' ? 'border-4 border-brand-primary' : 'border border-text-muted'}`}></div>
              <div>
                <div className={`font-bold text-sm mb-1 ${jenisPresentasi === 'semhas' ? 'text-brand-primary' : 'text-text-primary'}`}>Seminar Hasil <span className="text-xs font-normal">12–18 slide</span></div>
                <div className="text-[11px] text-text-secondary">Fokus pada hasil, pembahasan, kesimpulan, dan saran.</div>
              </div>
            </label>
          </div>
        </div>

        {/* Tema warna */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <label className="block font-bold text-text-primary text-sm mb-1">Tema warna</label>
          <p className="text-xs text-text-muted mb-4">Pilih tampilan warna untuk presentasimu.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {TEMA.map((t) => (
              <button key={t.id} onClick={() => setTemaId(t.id)} className={`flex items-center gap-3 border rounded-lg p-3 transition-colors ${temaId === t.id ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
                <div className="w-6 h-6 rounded-full overflow-hidden flex shadow-sm shrink-0">
                  <div className="w-1/2 h-full" style={{ backgroundColor: t.utama }}></div>
                  <div className="w-1/2 h-full" style={{ backgroundColor: t.aksen }}></div>
                </div>
                <span className={`text-sm font-semibold ${temaId === t.id ? 'text-brand-primary' : 'text-text-primary'}`}>{t.nama}</span>
              </button>
            ))}
          </div>
          <div className={`mt-4 rounded-lg border p-4 ${temaId === 'sendiri' ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base'}`}>
            <button onClick={() => setTemaId('sendiri')} className="text-sm font-bold text-text-primary">Warna sendiri</button>
            <p className="text-[11px] text-text-muted mb-2">Pilih warna apa pun, misalnya warna kampusmu.</p>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-text-secondary">Utama
                <input type="color" value={warnaSendiri.utama} onChange={(e) => setWarnaSendiri((w) => ({ ...w, utama: e.target.value }))} className="h-8 w-10 rounded border border-border-strong bg-bg-base" />
              </label>
              <label className="flex items-center gap-2 text-xs text-text-secondary">Aksen
                <input type="color" value={warnaSendiri.aksen} onChange={(e) => setWarnaSendiri((w) => ({ ...w, aksen: e.target.value }))} className="h-8 w-10 rounded border border-border-strong bg-bg-base" />
              </label>
            </div>
          </div>
        </div>

        {/* Pratinjau */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <label className="block font-bold text-text-primary text-sm mb-4">Pratinjau</label>
          <div className="rounded-lg overflow-hidden border border-border-strong shadow-sm" style={{ aspectRatio: '16 / 9', background: tema.utama }}>
            <div className="flex h-full flex-col justify-center px-8">
              <div className="text-[11px] font-bold tracking-widest" style={{ color: tema.aksen }}>{jenisPresentasi === 'sempro' ? 'SEMINAR PROPOSAL' : 'SEMINAR HASIL'}</div>
              <div className="mt-1 text-xl font-bold text-white">{judul || 'Judul Penelitian Kamu'}</div>
              <div className="mt-4 text-xs font-semibold" style={{ color: tema.aksen }}>BAB I · PENDAHULUAN</div>
              <div className="mt-1 text-sm font-bold text-white">Rumusan Masalah</div>
              <div className="mt-2 flex gap-2">
                {[1, 2, 3].map((n) => (
                  <span key={n} className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: tema.aksen, color: tema.utama }}>{n}</span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sumber materi */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <label className="block font-bold text-text-primary text-sm mb-1">Sumber materi</label>
          <p className="text-xs text-text-muted mb-4">Pilih dokumen yang akan dijadikan presentasi.</p>
          <div className="mb-4 flex gap-2">
            <button onClick={() => setSumber('file')} className={`px-4 py-2 rounded-lg text-sm font-bold ${sumber === 'file' ? 'bg-brand-primary text-white' : 'border border-border-strong text-text-secondary'}`}>Unggah file</button>
            <button onClick={() => setSumber('studio')} className={`px-4 py-2 rounded-lg text-sm font-bold ${sumber === 'studio' ? 'bg-brand-primary text-white' : 'border border-border-strong text-text-secondary'}`}>Dari Studio Skripsi</button>
          </div>

          {sumber === 'file' ? (
            <>
              <div className="flex items-center justify-between bg-bg-base border border-border-strong rounded-lg p-4">
                <div>
                  <div className="text-sm font-bold text-text-primary">Unggah dokumen penelitian</div>
                  <div className="text-[11px] text-text-muted">PDF atau DOCX, maksimal 10 MB</div>
                </div>
                <label className="bg-brand-primary text-white px-4 py-2 rounded-lg text-xs font-bold cursor-pointer">
                  Pilih file
                  <input type="file" accept=".pdf,.docx,.doc,.txt" onChange={onUpload} className="hidden" />
                </label>
              </div>
              {busy === 'upload' && <p className="text-xs text-text-secondary mt-2">Mengekstrak teks...</p>}
            </>
          ) : (
            <div className="space-y-2">
              {proyek.length === 0 && <p className="text-xs text-text-muted">Belum ada proyek di Studio. Buat proyek dulu, lalu kembali ke sini.</p>}
              {proyek.map((p) => (
                <button key={p.id} onClick={() => pilihProyek(p)} className={`w-full text-left border rounded-lg p-3 transition-colors ${proyekId === p.id ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
                  <div className={`text-sm font-semibold ${proyekId === p.id ? 'text-brand-primary' : 'text-text-primary'}`}>{p.judul}</div>
                  <div className="text-[11px] text-text-muted mt-0.5">{p.jenis} · {p.metode} · {Object.keys(p.content || {}).length}/5 bab</div>
                </button>
              ))}
            </div>
          )}

          <div className="mt-4">
            <label className="block text-xs font-semibold text-text-secondary mb-1">Judul presentasi</label>
            <input value={judul} onChange={(e) => setJudul(e.target.value)} className="w-full bg-bg-base border border-border-strong rounded-lg p-3 text-sm text-text-primary mb-3" />
            <textarea
               rows={5}
               value={materi}
               onChange={(e) => setMateri(e.target.value)}
               placeholder="Contoh: Penelitian ini membahas pengaruh algoritma rekomendasi pada kepuasan pengguna e-commerce..."
               className="w-full bg-bg-base border border-border-strong rounded-lg p-4 text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none text-sm"
            ></textarea>
          </div>

          <div className="mt-3 flex items-start gap-2 text-[11px] text-text-secondary bg-bg-base border border-border-strong rounded-lg p-3">
             <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-brand-primary shrink-0 mt-0.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
             <span>AI merangkum isi materi menjadi slide sesuai jenis presentasi yang dipilih. {materi.trim().length < 50 && materi.trim().length > 0 ? 'Materi minimal 50 karakter.' : ''}</span>
          </div>
        </div>

        {needsTopup && (
          <div className="bg-accent-red/10 border border-accent-red/30 rounded-lg p-4 text-sm text-text-primary flex items-center justify-between gap-3">
            <span>Kredit habis (PPT 8 kredit). Top-up untuk lanjut.</span>
            <Link href="/dashboard/billing" className="bg-brand-primary text-white px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap">Pilih Paket →</Link>
          </div>
        )}
        {hasil && (
          <div className={`rounded-xl p-6 text-sm shadow-sm whitespace-pre-wrap leading-relaxed ${hasil.startsWith('Error') ? 'border border-accent-red/30 bg-accent-red/5 text-accent-red' : 'border border-brand-primary/20 bg-bg-surface-hover text-text-primary'}`}>
             <h3 className="font-bold text-lg mb-2 text-brand-primary">Status:</h3>
             {hasil}
          </div>
        )}

        {/* Riwayat */}
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-text-primary text-sm">Riwayat PPT</h3>
            <span className="text-xs text-text-muted">{riwayat.length} presentasi</span>
          </div>
          {riwayat.length === 0 ? (
            <p className="text-xs text-text-muted">Belum ada presentasi. Buat PPT pertamamu di atas.</p>
          ) : (
            <div className="space-y-2">
              {riwayat.map((r) => (
                <div key={r.id} className="flex items-center gap-3 border border-border-strong rounded-lg p-3">
                  <div className="w-8 h-8 rounded-lg shrink-0 flex overflow-hidden">
                    <div className="w-1/2 h-full" style={{ backgroundColor: r.utama }}></div>
                    <div className="w-1/2 h-full" style={{ backgroundColor: r.aksen }}></div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-text-primary truncate">{r.jenis}: {r.judul}</div>
                    <div className="text-[11px] text-text-muted">{new Date(r.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                  </div>
                  <button
                    onClick={() => { if (confirm('Membuat ulang PPT memakai 8 kredit. Lanjut?')) { setMateri(r.materi); setJudul(r.judul); setJenisPresentasi(r.jenis === 'Seminar Hasil' ? 'semhas' : 'sempro'); setTemaId('sendiri'); setWarnaSendiri({ utama: r.utama, aksen: r.aksen }); void apiDownloadPptx(r.jenis === 'Seminar Hasil' ? 'semhas' : 'sempro', r.materi, r.judul, { utama: r.utama, aksen: r.aksen }); } }}
                    className="shrink-0 border border-brand-primary text-brand-primary px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-brand-primary/10"
                  >Unduh</button>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* Sticky Bottom Footer */}
      <div className="fixed bottom-0 left-0 md:left-64 right-0 p-4 bg-bg-surface border-t border-border-subtle z-50">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-lg bg-bg-base border border-border-strong text-text-secondary flex items-center justify-center">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
             </div>
             <div>
                <div className="font-bold text-sm text-text-primary">Hasil unduhan: PowerPoint (.pptx)</div>
                <div className="text-[11px] text-text-muted">Jumlah slide mengikuti jenis presentasi.</div>
             </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="text-[10px] text-text-muted">Biaya</div>
              <div className="text-sm font-bold text-brand-primary">8 kredit</div>
            </div>
            <div className="flex flex-col items-end">
                <div className="flex gap-2">
                <button
                 onClick={downloadPptx}
                 disabled={!isFormValid || busy !== ''}
                 className={`px-8 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors shadow-lg ${isFormValid && busy === '' ? 'bg-brand-primary text-white hover:bg-brand-primary-hover shadow-brand-primary/20' : 'bg-brand-primary/20 text-brand-primary opacity-80 cursor-not-allowed'}`}
               >
                 {busy === 'pptx' ? 'Membuat .pptx...' : 'Generate PPT'}
               </button>
                </div>
               <span className="text-[9px] text-text-muted">{!isFormValid ? 'Pilih dokumen atau proyek Studio untuk melanjutkan' : 'Siap digenerate!'}</span>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}

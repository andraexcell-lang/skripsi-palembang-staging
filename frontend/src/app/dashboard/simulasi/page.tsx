'use client';

import { aiGenerate, apiGet, apiPost, apiUpload, isInsufficientCredits } from "@/lib/api";
import CreditBadge from "@/components/CreditBadge";

import { useEffect, useState } from "react";
import Link from "next/link";

type Msg = { role: 'penguji' | 'mahasiswa' | 'sistem'; text: string };

const SUARA: Record<string, { pitch: number; rate: number }> = {
  'Dr. Sarah Wijaya': { pitch: 1.1, rate: 0.95 },
  'Dr. Bima Pratama': { pitch: 0.9, rate: 1.0 },
  'Surya Wibawa': { pitch: 0.7, rate: 1.05 },
  'Rendra Mahardika': { pitch: 0.85, rate: 0.9 },
};

const PENGUJI = [
  { nilai: 'Dr. Sarah Wijaya (Dosen metodologi, teliti & sistematis)', nama: 'Dr. Sarah Wijaya, M.Pd.', ket: 'Dosen metodologi — teliti & sistematis', suara: 'Suara wanita' },
  { nilai: 'Dr. Bima Pratama (Dosen praktisi, logika & relevansi)', nama: 'Dr. Bima Pratama, M.M.', ket: 'Dosen praktisi — logika & relevansi', suara: 'Suara pria' },
  { nilai: 'Jenderal Purn. Surya Wibawa (Gaya militer, tegas)', nama: 'Jenderal (Purn.) Surya Wibawa, M.Si.', ket: 'Gaya militer — komando, to the point ⚡', suara: 'Suara pria' },
  { nilai: 'Prof. Rendra Mahardika (Orator, menjebak)', nama: 'Prof. Rendra Mahardika, M.A.', ket: 'Sang orator — retoris & menjebak 🎙️', suara: 'Suara pria' },
];

const GAYA = [
  { nilai: 'Ramah', ket: 'Gaya pembimbing — tetap menguji, nada suportif.' },
  { nilai: 'Kritis', ket: 'Tegas, tidak mudah puas, mencari kelemahan penelitian.' },
  { nilai: 'Killer', ket: 'Galak, nada tinggi, tak ramah, membongkar tiap celah. Siap mental!' },
];

function speak(text: string, penguji: string, bahasa: string) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.slice(0, 400));
    u.lang = bahasa === 'en' ? 'en-US' : 'id-ID';
    const key = Object.keys(SUARA).find((k) => penguji.includes(k));
    if (key) { u.pitch = SUARA[key].pitch; u.rate = SUARA[key].rate; }
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(bahasa === 'en' ? 'en' : 'id'));
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
  } catch { /* abaikan */ }
}

function materiDariProyek(p: any): string {
  const c = p?.content || {};
  return ['bab1', 'bab2', 'bab3', 'bab4', 'bab5', 'abstrak', 'abstract']
    .map((k) => (c[k] ? `=== ${k.toUpperCase()} ===\n${String(c[k]).slice(0, 1600)}` : ''))
    .join('\n').trim().slice(0, 9000);
}

export default function SimulasiSidangPage() {
  const [nama, setNama] = useState("Indah Permata Sari");
  const [materi, setMateri] = useState("");
  const [jenis, setJenis] = useState("sempro");
  const [penguji, setPenguji] = useState("Dr. Sarah Wijaya (Dosen metodologi, teliti & sistematis)");
  const [gaya, setGaya] = useState("Kritis");
  const [durasi, setDurasi] = useState("15");
  const [bahasa, setBahasa] = useState("id");
  const [loading, setLoading] = useState(false);
  const [chat, setChat] = useState<Msg[]>([]);
  const [jawaban, setJawaban] = useState("");
  const [sesi, setSesi] = useState(false);
  const [suara, setSuara] = useState(true);
  const [err, setErr] = useState("");
  const [needsTopup, setNeedsTopup] = useState(false);
  const [sumber, setSumber] = useState<"studio" | "file">("studio");
  const [proyek, setProyek] = useState<any[]>([]);
  const [proyekId, setProyekId] = useState("");
  const [busyUpload, setBusyUpload] = useState(false);

  useEffect(() => {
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
    setProyekId(p.id);
    setJenis(p.tahap === 'proposal' ? 'sempro' : 'semhas');
    setMateri(materiDariProyek(p));
    const nm = p?.identitas?.nama;
    if (nm) setNama(String(nm));
  }

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusyUpload(true); setErr('');
    try {
      const r = await apiUpload('/api/files/extract', f);
      setMateri((r.text || '').slice(0, 9000));
    } catch (e: any) { setErr(e.message); }
    setBusyUpload(false);
  }

  const isFormValid = materi.trim().length >= 50 && nama.trim().length > 0;

  async function mulai() {
    if (!isFormValid || loading) return;
    setLoading(true); setErr(""); setNeedsTopup(false); setChat([]);
    try {
      await apiPost('/api/credits/consume', { feature: durasi === '30' ? 'sidang_30' : 'sidang_15', ref: 'sidang:mulai' });
      const prompt = `Berperanlah sebagai ${penguji} dengan gaya menguji ${gaya}. Mahasiswa (${jenis === 'sempro' ? 'Seminar Proposal' : 'Seminar Hasil'}) bernama ${nama}. Materi:\n\n${materi}\n\nGunakan bahasa ${bahasa === 'en' ? 'Inggris' : 'Indonesia'}. Beri sambutan 1 kalimat + PERTANYAAN PERTAMA saja (1 pertanyaan tajam). Tanpa pertanyaan lain.`;
      const data = await aiGenerate(prompt, durasi === '30' ? 'sidang_30' : 'sidang_15');
      setChat([{ role: 'penguji', text: data.result }]);
      setSesi(true);
      if (suara) speak(data.result, penguji, bahasa);
    } catch (e: any) {
      if (isInsufficientCredits(e)) setNeedsTopup(true);
      setErr(e.message);
    }
    setLoading(false);
  }

  async function jawab() {
    if (!jawaban.trim() || loading) return;
    const riwayat = [...chat, { role: 'mahasiswa' as const, text: jawaban }];
    setChat(riwayat);
    setJawaban("");
    setLoading(true);
    try {
      const prompt = `Konteks sidang (${jenis}, penguji ${penguji}, gaya ${gaya}). Materi:\n${materi}\n\nRiwayat:\n${riwayat.map((m) => `${m.role}: ${m.text}`).join('\n')}\n\nTugas: beri tanggapan singkat (maks 3 kalimat, tunjuk kelemahan jawaban bila ada), lalu ajukan PERTANYAAN BERIKUTNYA (1 saja). Bila jawaban sudah 3x dan kuat, tutup dengan nilai + saran. Gunakan bahasa ${bahasa === 'en' ? 'Inggris' : 'Indonesia'}.`;
      const data = await aiGenerate(prompt, 'bab');
      const next = [...riwayat, { role: 'penguji' as const, text: data.result }];
      setChat(next);
      if (suara) speak(data.result, penguji, bahasa);
    } catch (e: any) {
      setChat([...riwayat, { role: 'sistem' as const, text: 'Error: ' + e.message }]);
    }
    setLoading(false);
  }

  async function akhiri() {
    setLoading(true);
    try {
      const prompt = `Sidang selesai. Materi:\n${materi}\nRiwayat:\n${chat.map((m) => `${m.role}: ${m.text}`).join('\n')}\n\nBeri RAPOR: nilai 0-100, kekuatan (2), kelemahan (2), 3 saran perbaikan. Markdown ringkas. Gunakan bahasa ${bahasa === 'en' ? 'Inggris' : 'Indonesia'}.`;
      const data = await aiGenerate(prompt, 'bab');
      setChat([...chat, { role: 'penguji', text: data.result }]);
      if (suara) speak(bahasa === 'en' ? 'The session is over. Here is your assessment report.' : 'Sidang selesai. Berikut rapor penilaian Anda.', penguji, bahasa);
    } catch (e: any) {
      setChat([...chat, { role: 'sistem', text: 'Error: ' + e.message }]);
    }
    setLoading(false);
    setSesi(false);
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch { /* abaikan */ }
  }

  return (
    <div className="flex flex-col h-full bg-bg-base relative">
      <header className="h-16 flex items-center px-8 border-b border-border-subtle bg-bg-surface sticky top-0 z-20">
        <div className="font-bold text-brand-primary">Simulasi Sidang</div>
        <div className="ml-auto flex items-center gap-4">
          <label className="text-xs text-text-secondary flex items-center gap-2">
            <input type="checkbox" checked={suara} onChange={(e) => setSuara(e.target.checked)} className="accent-brand-primary" /> Suara penguji
          </label>
          <CreditBadge />
        </div>
      </header>
      <div className="flex-1 p-8 max-w-4xl mx-auto w-full space-y-6 overflow-y-auto pb-48">
        <p className="text-text-secondary text-sm">Latihan sidang lisan dengan AI dosen penguji bersuara — seperti panggilan sungguhan. Penguji membaca isi karyamu, bertanya satu per satu, mengejar jawaban yang lemah, lalu memberi rapor nilai di akhir sesi.</p>

        {!sesi && chat.length === 0 && (
          <div className="space-y-5">
            {/* 1. Nama */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">1</span>
                <label className="font-bold text-text-primary text-sm">Nama panggilanmu</label>
              </div>
              <p className="text-[11px] text-text-muted mb-3">Penguji akan menyapamu dengan nama ini.</p>
              <input value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama panggilan" className="w-full bg-bg-base border border-border-strong rounded-lg p-3 text-sm text-text-primary" />
            </section>

            {/* 2. Karya */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">2</span>
                <label className="font-bold text-text-primary text-sm">Pilih karya yang mau diujikan</label>
              </div>
              <div className="mb-4 mt-3 flex gap-2">
                <button onClick={() => setSumber('studio')} className={`px-4 py-2 rounded-lg text-sm font-bold ${sumber === 'studio' ? 'bg-brand-primary text-white' : 'border border-border-strong text-text-secondary'}`}>Dari proyek Studio</button>
                <button onClick={() => setSumber('file')} className={`px-4 py-2 rounded-lg text-sm font-bold ${sumber === 'file' ? 'bg-brand-primary text-white' : 'border border-border-strong text-text-secondary'}`}>Unggah berkas</button>
              </div>
              {sumber === 'studio' ? (
                <div className="space-y-2">
                  {proyek.length === 0 && <p className="text-xs text-text-muted">Belum ada proyek Studio. Buat proyek dulu atau unggah berkas.</p>}
                  {proyek.map((p) => (
                    <button key={p.id} onClick={() => pilihProyek(p)} className={`w-full text-left border rounded-lg p-3 transition-colors ${proyekId === p.id ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
                      <div className={`text-sm font-semibold ${proyekId === p.id ? 'text-brand-primary' : 'text-text-primary'}`}>{p.judul}</div>
                      <div className="text-[11px] text-text-muted mt-0.5">{p.jenis} · {p.metode} · {Object.keys(p.content || {}).length}/5 bab</div>
                    </button>
                  ))}
                  <p className="text-[11px] text-text-muted">Karya lain di luar aplikasi? Pilih &quot;Unggah berkas&quot;.</p>
                </div>
              ) : (
                <div>
                  <label className="inline-block bg-brand-primary text-white px-4 py-2 rounded-lg text-xs font-bold cursor-pointer">
                    Pilih berkas (PDF/DOCX/TXT)
                    <input type="file" accept=".pdf,.docx,.doc,.txt" onChange={onUpload} className="hidden" />
                  </label>
                  {busyUpload && <p className="text-xs text-text-secondary mt-2">Mengekstrak teks...</p>}
                </div>
              )}
              <textarea rows={4} value={materi} onChange={(e) => setMateri(e.target.value)} placeholder="Ringkasan/isi karya yang akan diujikan..." className="mt-4 w-full bg-bg-base border border-border-strong rounded-lg p-3 text-sm text-text-primary" />
              {materi.trim().length > 0 && materi.trim().length < 50 && <p className="text-[11px] text-accent-red mt-1">Materi minimal 50 karakter.</p>}
            </section>

            {/* 3. Jenis sidang */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">3</span>
                <label className="font-bold text-text-primary text-sm">Jenis sidang</label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { v: 'sempro', t: 'Seminar Proposal', d: 'Menguji Bab I–III: urgensi, teori, dan rancangan metodologi' },
                  { v: 'semhas', t: 'Seminar Hasil', d: 'Menguji sampai Bab IV–V: temuan, pembahasan, dan simpulan' },
                ].map((o) => (
                  <button key={o.v} onClick={() => setJenis(o.v)} className={`text-left border rounded-lg p-4 transition-colors ${jenis === o.v ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
                    <div className={`font-bold text-sm ${jenis === o.v ? 'text-brand-primary' : 'text-text-primary'}`}>{o.t}</div>
                    <div className="text-[11px] text-text-secondary mt-1">{o.d}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* 4. Bahasa */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">4</span>
                <label className="font-bold text-text-primary text-sm">Bahasa sidang</label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[{ v: 'id', t: '🇮🇩 Bahasa Indonesia' }, { v: 'en', t: '🇬🇧 English' }].map((o) => (
                  <button key={o.v} onClick={() => setBahasa(o.v)} className={`border rounded-lg p-3 text-sm font-bold ${bahasa === o.v ? 'border-brand-primary bg-brand-primary/10 text-brand-primary' : 'border-border-strong text-text-secondary'}`}>{o.t}</button>
                ))}
              </div>
            </section>

            {/* 5. Penguji */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">5</span>
                <label className="font-bold text-text-primary text-sm">Pilih dosen penguji</label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PENGUJI.map((o) => (
                  <button key={o.nilai} onClick={() => setPenguji(o.nilai)} className={`text-left border rounded-lg p-4 transition-colors ${penguji === o.nilai ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
                    <div className={`font-bold text-sm ${penguji === o.nilai ? 'text-brand-primary' : 'text-text-primary'}`}>{o.nama}</div>
                    <div className="text-[11px] text-text-secondary mt-1">{o.ket}</div>
                    <div className="text-[10px] text-text-muted mt-1">🎙️ {o.suara}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* 6. Gaya */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">6</span>
                <label className="font-bold text-text-primary text-sm">Gaya menguji</label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {GAYA.map((o) => (
                  <button key={o.nilai} onClick={() => setGaya(o.nilai)} className={`text-left border rounded-xl p-3 transition-colors ${gaya === o.nilai ? 'border-brand-primary bg-brand-primary/10' : 'border-border-strong bg-bg-base hover:border-text-secondary'}`}>
                    <div className={`text-sm font-bold ${gaya === o.nilai ? 'text-brand-primary' : 'text-text-primary'}`}>{o.nilai === 'Killer' ? '🔥 Killer' : o.nilai}</div>
                    <div className="text-[11px] text-text-secondary mt-1">{o.ket}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* 7. Durasi */}
            <section className="bg-bg-surface border border-border-subtle rounded-xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center text-[11px] font-bold">7</span>
                <label className="font-bold text-text-primary text-sm">Durasi sesi</label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[{ v: '15', t: '15 menit', k: '15 kredit' }, { v: '30', t: '30 menit', k: '25 kredit' }].map((o) => (
                  <button key={o.v} onClick={() => setDurasi(o.v)} className={`border rounded-lg p-3 text-sm font-bold ${durasi === o.v ? 'border-brand-primary bg-brand-primary/10 text-brand-primary' : 'border-border-strong text-text-secondary'}`}>{o.t} <span className="text-[11px] font-normal">· {o.k}</span></button>
                ))}
              </div>
            </section>

            {err && <p className="text-sm text-accent-red">{err}</p>}
            {needsTopup && <div className="bg-accent-red/10 border border-accent-red/30 rounded-lg p-4 text-sm flex justify-between items-center"><span>Kredit habis.</span><Link href="/dashboard/billing" className="bg-brand-primary text-white px-4 py-2 rounded-lg text-xs font-bold">Pilih Paket →</Link></div>}
          </div>
        )}

        {chat.map((m, i) => (
          <div key={i} className={`rounded-xl p-4 text-sm whitespace-pre-wrap ${m.role === 'penguji' ? 'bg-bg-surface border border-brand-primary/30 text-text-primary' : m.role === 'mahasiswa' ? 'bg-brand-primary/10 border border-brand-primary/20 text-text-primary ml-8' : 'text-accent-red'}`}>
            <div className="text-[10px] font-bold uppercase mb-1 opacity-70">{m.role === 'penguji' ? penguji : m.role}</div>
            {m.text}
          </div>
        ))}
        {sesi && (
          <div className="flex gap-2">
            <input value={jawaban} onChange={(e) => setJawaban(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && jawab()} placeholder="Ketik jawabanmu..." className="flex-1 bg-bg-surface border border-border-strong rounded-lg p-3 text-sm text-text-primary" />
            <button onClick={jawab} disabled={loading || !jawaban.trim()} className="bg-brand-primary text-white px-5 rounded-lg text-sm font-bold disabled:opacity-50">Kirim</button>
            <button onClick={akhiri} disabled={loading} className="border border-border-strong px-4 rounded-lg text-sm">Akhiri & Rapor</button>
          </div>
        )}
      </div>
      {!sesi && chat.length === 0 && (
        <div className="fixed bottom-0 left-0 md:left-64 right-0 bg-bg-base border-t border-border-subtle p-6 z-50">
          <div className="max-w-4xl mx-auto">
            <button onClick={mulai} disabled={!isFormValid || loading} className="w-full py-4 rounded-xl text-lg font-bold bg-brand-primary text-white disabled:opacity-50">{loading ? 'Memanggil penguji...' : 'Mulai Simulasi Sidang'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
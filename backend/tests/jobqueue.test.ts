/**
 * Uji unit antrean tugas in-memory (deterministik, tanpa server/AI).
 * Jalankan: `npm test` di folder backend.
 */
import { antreJob, ambilJob, batalkanJob, daftarJob, statistikJob } from '../src/services/jobqueue.service';

let gagal = 0;
const cek = (nama: string, syarat: boolean, nilai?: unknown) => {
  console.log(`${syarat ? 'OK  ' : 'GAGAL'} ${nama}${nilai !== undefined ? ' -> ' + JSON.stringify(nilai) : ''}`);
  if (!syarat) gagal++;
};
const tunggu = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function jalankan() {
  // 1) Tugas sukses: progres naik dan hasil tersimpan.
  const j1 = antreJob({ tipe: 'uji', proyekId: 'p1', userId: 'u1' }, async (ctx) => {
    ctx.set(30, 'tahap 1');
    await tunggu(20);
    ctx.set(70, 'tahap 2');
    await tunggu(10);
    return { nilai: 42 };
  });
  cek('antre: id diawali job_', j1.id.startsWith('job_'), j1.id);
  cek('antre: status awal menunggu/berjalan', j1.status === 'menunggu' || j1.status === 'berjalan', j1.status);

  // 2) Tugas gagal: status gagal + pesan error.
  const j2 = antreJob({ tipe: 'uji', proyekId: 'p1', userId: 'u1' }, async () => {
    throw new Error('sengaja gagal');
  });

  // 3) Tugas proyek lain (untuk filter).
  const j3 = antreJob({ tipe: 'lain', proyekId: 'p2', userId: 'u2' }, async () => ({ ok: true }));

  await tunggu(400);

  const a1 = ambilJob(j1.id)!;
  cek('sukses: status selesai', a1.status === 'selesai', a1.status);
  cek('sukses: progress 100', a1.progress === 100, a1.progress);
  cek('sukses: hasil tersimpan', a1.hasil?.nilai === 42, a1.hasil);

  const a2 = ambilJob(j2.id)!;
  cek('gagal: status gagal', a2.status === 'gagal', a2.status);
  cek('gagal: pesan error tersimpan', /sengaja gagal/.test(a2.error || ''), a2.error);

  const a3 = ambilJob(j3.id)!;
  cek('proyek lain selesai', a3.status === 'selesai', a3.status);

  // 4) Filter daftar.
  const p1 = daftarJob({ proyekId: 'p1', userId: 'u1' });
  cek('filter: hanya 2 tugas proyek p1', p1.length === 2, p1.length);
  const aktif = daftarJob({ proyekId: 'p1', aktif: true });
  cek('filter aktif: kosong setelah selesai', aktif.length === 0, aktif.length);
  const byTipe = daftarJob({ proyekId: 'p1', tipe: 'uji' });
  cek('filter tipe: 2 tugas uji', byTipe.length === 2, byTipe.length);

  // 5) Ambil id tak dikenal → undefined.
  cek('ambil id tak dikenal = undefined', ambilJob('job_tidak_ada') === undefined);

  // 6) Statistik antrean.
  const st = statistikJob();
  cek('statistik: total ≥ 3 & konkurensi ≥ 1', st.total >= 3 && st.konkurensi >= 1, st);

  // 7) Konkurensi: beberapa tugas panjang berjalan paralel (bukan serial).
  const mulai = Date.now();
  const idParalel = Array.from({ length: 4 }, () => antreJob({ tipe: 'par', proyekId: 'p3', userId: 'u3' }, async (ctx) => {
    ctx.set(50, 'jalan');
    await tunggu(200);
    return true;
  }));
  // Poll sampai semua benar-benar selesai, lalu ukur durasi nyata (bukan waktu tunggu tetap).
  let selesaiSemua = false;
  while (Date.now() - mulai < 3000) {
    if (idParalel.every((j) => ambilJob(j.id)!.status === 'selesai')) { selesaiSemua = true; break; }
    await tunggu(20);
  }
  const durasi = Date.now() - mulai;
  cek('paralel: 4 tugas selesai', selesaiSemua);
  cek('paralel: ada konkurensi (durasi < serial 4×200ms)', durasi < 700, durasi);

  // 8) Batal saat MENUNGGU: tak pernah dijalankan + onGagal dipanggil sekali.
  // Isi dulu semua slot konkurensi dengan 2 tugas panjang agar target pasti menunggu.
  const blok = Array.from({ length: 2 }, () => antreJob({ tipe: 'blok', proyekId: 'p4', userId: 'u4' }, async (ctx) => {
    for (let i = 0; i < 8; i++) { if (ctx.dibatal()) throw new Error('batal'); await tunggu(50); }
    return true;
  }));
  // Pastikan kedua blocker benar-benar berjalan (mengisi semua slot konkurensi)
  // sebelum menambah target, agar target dijamin 'menunggu'.
  for (let i = 0; i < 100 && blok.some((b) => ambilJob(b.id)!.status !== 'berjalan'); i++) await tunggu(10);
  let cbTunggu = 0;
  let jalanTunggu = false;
  const jTunggu = antreJob({ tipe: 'batal-tunggu', proyekId: 'p4', userId: 'u4', onGagal: () => { cbTunggu++; } }, async () => {
    jalanTunggu = true;
    return true;
  });
  const statusAwalTunggu = ambilJob(jTunggu.id)!.status;
  const b1 = batalkanJob(jTunggu.id)!;
  await tunggu(60);
  const stTunggu = ambilJob(jTunggu.id)!;
  cek('batal tunggu: awalnya menunggu', statusAwalTunggu === 'menunggu', statusAwalTunggu);
  cek('batal tunggu: langsung dibatal', b1.status === 'dibatal' && stTunggu.status === 'dibatal', stTunggu.status);
  cek('batal tunggu: tugas tak dijalankan', jalanTunggu === false);
  cek('batal tunggu: onGagal dipanggil sekali', cbTunggu === 1, cbTunggu);

  // 9) Batal saat BERJALAN: kooperatif lewat ctx.dibatal() → akhir 'dibatal' + onGagal.
  let cbJalan = 0;
  const jJalan = antreJob({ tipe: 'batal-jalan', proyekId: 'p4', userId: 'u4', onGagal: () => { cbJalan++; } }, async (ctx) => {
    for (let i = 0; i < 60; i++) {
      if (ctx.dibatal()) throw new Error('Tugas dibatalkan');
      await tunggu(15);
    }
    return true;
  });
  // Tunggu sampai tugas benar-benar berjalan (blocker mungkin masih mengisi slot).
  for (let i = 0; i < 100 && ambilJob(jJalan.id)!.status === 'menunggu'; i++) await tunggu(20);
  const b2 = batalkanJob(jJalan.id)!;
  cek('batal jalan: label membatalkan', /Membatalkan/i.test(b2.label), b2.label);
  let stJalan = ambilJob(jJalan.id)!.status;
  for (let i = 0; i < 150 && stJalan !== 'dibatal'; i++) { await tunggu(20); stJalan = ambilJob(jJalan.id)!.status; }
  cek('batal jalan: akhir dibatal', stJalan === 'dibatal', stJalan);
  cek('batal jalan: onGagal dipanggil sekali', cbJalan === 1, cbJalan);

  // 10) Batal pada tugas yang sudah terminal = no-op.
  const b3 = batalkanJob(j1.id)!;
  cek('batal selesai: no-op tetap selesai', b3.status === 'selesai', b3.status);
  cek('batal id tak dikenal = undefined', batalkanJob('job_tidak_ada') === undefined);

  // 11) Daftar tidak membawa `hasil` (cegah base64 besar) & statistik hitung dibatal.
  const listP1 = daftarJob({ proyekId: 'p1' });
  const adaHasil = listP1.some((j: any) => 'hasil' in j);
  cek('daftar: tidak membawa hasil besar', adaHasil === false);
  const st2 = statistikJob();
  cek('statistik: hitung dibatal ≥ 1', st2.dibatal >= 1, st2.dibatal);

  // Tunggu blocker selesai sebelum uji berakhir.
  for (let i = 0; i < 200; i++) {
    if (blok.every((b) => { const s = ambilJob(b.id)!.status; return s === 'selesai' || s === 'gagal' || s === 'dibatal'; })) break;
    await tunggu(20);
  }
}

jalankan().then(() => {
  console.log(`\n${gagal === 0 ? 'SEMUA UJI JOB QUEUE LULUS ✅' : `ADA ${gagal} UJI GAGAL ❌`}`);
  process.exit(gagal === 0 ? 0 : 1);
});

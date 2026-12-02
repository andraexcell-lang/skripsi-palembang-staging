# Memakai pool kunci bersama (SkripsiPlg)

Aplikasi ini **tidak menyimpan kunci AI sendiri**. Semua permintaan AI diarahkan
ke pool milik `skripsiplg.my.id`, yang merotasi kunci Gemini → 9router → NVIDIA
dan menandai kunci yang kuotanya habis.

Kunci tetap di server sana. Aplikasi ini hanya memegang satu token pool.

## Yang dibutuhkan

Tidak ada perubahan kode. `backend/src/services/ai.service.ts` sudah mendukung
provider `openai` generik (`streamOpenAI`, `teksOpenAI`, `isiDariBodyOpenAI`).

Cukup satu entri di tabel `app_settings`, key `ai_models`:

```json
[
  {
    "id": "nvidia/nemotron-3-ultra-550b-a55b",
    "provider": "openai",
    "baseUrl": "https://skripsiplg.my.id/api/pool",
    "apiKey": "<token pool>",
    "aktif": true
  }
]
```

SQL siap pakai (ganti `<TOKEN>`):

```sql
insert into public.app_settings (key, value)
values ('ai_models', '[
  {"id":"nvidia/nemotron-3-ultra-550b-a55b","provider":"openai",
   "baseUrl":"https://skripsiplg.my.id/api/pool",
   "apiKey":"<TOKEN>","aktif":true}
]'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();
```

Atau lewat Dashboard Admin aplikasi ini → **Model AI** → tambah entri → **Tes**.

## Nama model menentukan penyedia

| `id` | Yang dipakai di pool |
|---|---|
| `nvidia/<model>` | Kunci NVIDIA |
| `router/<model>` atau `9router/<model>` | 9router |
| `gemini/<model>` | Kunci Gemini |
| `auto` | Urut penyedia yang terakhir lulus uji |

Saat kunci Gemini sedang habis kuota, pakai `nvidia/...` agar tidak menunggu.
Begitu kunci Gemini baru ditambahkan di panel `skripsiplg.my.id/admin`, ganti
`id` ke `gemini-3.5-flash` (atau `auto`) tanpa mengubah hal lain.

## Batasan

- `stream: true` dibalas SSE potongan (~600 karakter), bukan token-per-token.
- Keluaran maksimum 16.000 token per permintaan.
- Tanpa Bearer token, endpoint pool membalas 401.
- Isi pool sepenuhnya ditentukan panel `skripsiplg.my.id/admin`.

## Catatan operasional

`GEMINI_API_KEY` masih wajib ada di environment backend (dicek saat boot di
`config/gemini.ts`) walaupun tidak dipakai lagi. Isi dengan nilai apa pun yang
tidak kosong, atau longgarkan pemeriksaan itu bila pool menjadi satu-satunya
sumber.

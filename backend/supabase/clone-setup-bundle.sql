-- ============================================================
-- CLONE SETUP BUNDLE — skema penuh untuk DB Supabase BARU
-- Jalankan SATU KALI di SQL Editor proyek Supabase BARU (staging).
-- JANGAN dijalankan di DB produksi (semua perintah idempotent,
-- tapi tetap jangan). Urutan sudah disusun sesuai dependensi:
--   schema.sql (profiles/credit_ledger/transactions)
--   -> projects -> projprefs 1-3 (alter projects)
--   -> keys / docs / affiliate / admin / wordpair
-- Verifikasi sesudahnya: bandingkan daftar tabel DB baru vs produksi.
-- ============================================================

-- ===== schema.sql =====
-- Skripsi Palembang SaaS â€” skema minimal Auth + Kredit + Billing
-- Jalankan di Supabase SQL Editor.
-- Auth memakai supabase.auth.users bawaan.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  university text,
  major text,
  level text default 'S1',
  plan text default 'free',
  credits integer not null default 0,
  created_at timestamptz default now()
);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  ref text default '',
  meta jsonb default '{}',
  created_at timestamptz default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  package_id text not null,
  amount integer not null,
  credits integer not null,
  status text not null default 'pending',
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own ledger" on public.credit_ledger;
create policy "own ledger" on public.credit_ledger for select using (auth.uid() = user_id);

drop policy if exists "own trx" on public.transactions;
create policy "own trx" on public.transactions for select using (auth.uid() = user_id);

-- Auto-create profile saat user register
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name) values (new.id, new.email, new.raw_user_meta_data->>'full_name');
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ===== migration_projects.sql =====
-- Tahap Core AI Writer: tabel proyek skripsi
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  judul text not null,
  jenis text not null default 'skripsi',
  metode text default 'Kualitatif',
  tahap text default 'full',
  identitas jsonb default '{}',
  content jsonb default '{}',
  status text default 'draft',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.projects enable row level security;
drop policy if exists "own projects" on public.projects;
create policy "own projects" on public.projects for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ===== migration_projprefs.sql =====
-- Preferensi proyek ala proyek-baru: tahap, sitasi, bahasa, data awal
alter table public.projects add column if not exists tahap text default 'full';
alter table public.projects add column if not exists citation_style text default 'APA 7th';
alter table public.projects add column if not exists language text default 'Indonesia';
alter table public.projects add column if not exists min_year integer;
alter table public.projects add column if not exists ref_origin text default 'semua';
alter table public.projects add column if not exists ref_scope text default 'umum';
alter table public.projects add column if not exists initial_data text default '';

-- ===== migration_projprefs2.sql =====
-- Paritas proyek-baru: outline kustom, flag fenomena, scope multi
alter table public.projects add column if not exists custom_outline text default '';
alter table public.projects add column if not exists fetch_fenomena boolean default true;

-- ===== migration_projprefs3.sql =====
-- Sumber wajib (artikel/buku pembimbing)
alter table public.projects add column if not exists custom_sources jsonb default '[]';

-- ===== migration_keys.sql =====
-- Tahap Artikel + API key
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null default 'Plugin Word',
  key_hash text not null,
  key_prefix text not null default '',
  created_at timestamptz default now()
);

alter table public.api_keys enable row level security;
drop policy if exists "own keys" on public.api_keys;
create policy "own keys" on public.api_keys for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ===== migration_docs.sql =====
-- Dokumen AI Writer (penulisan bebas tersimpan)
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Dokumen Baru',
  content text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.documents enable row level security;
drop policy if exists "own documents" on public.documents;
create policy "own documents" on public.documents for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ===== migration_affiliate.sql =====
-- Tahap Affiliate: kode referral + komisi 10%
alter table public.profiles add column if not exists referral_code text unique;
alter table public.profiles add column if not exists referred_by uuid references public.profiles(id);

create table if not exists public.referral_commissions (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  referee_id uuid not null references public.profiles(id) on delete cascade,
  transaction_id uuid references public.transactions(id),
  amount integer not null,
  status text not null default 'pending',
  created_at timestamptz default now()
);

alter table public.referral_commissions enable row level security;
drop policy if exists "own commissions" on public.referral_commissions;
create policy "own commissions" on public.referral_commissions for select using (auth.uid() = referrer_id);

-- ===== migration_admin.sql =====
-- Dashboard Admin (tahap 1): pengaturan global aplikasi
-- Jalankan di SQL Editor Supabase (sama seperti migrasi lain).

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- RLS aktif tanpa policy = client anon/pengguna TIDAK bisa baca/tulis sama sekali;
-- hanya backend (service role key) yang lewat â€” key API & flags sensitif aman.
alter table public.app_settings enable row level security;

-- Isi awal (opsional, boleh dikosongkan â€” backend punya nilai default):
--   key 'ai_models'      -> array entri model (id, provider, baseUrl, apiKey, aktif)
--   key 'feature_flags'  -> object { slug_fitur: true/false }
insert into public.app_settings (key, value)
values ('feature_flags', '{}'::jsonb)
on conflict (key) do nothing;

-- ===== migration_wordpair.sql =====
-- Pairing perangkat Word via kode pendek
create table if not exists public.word_pairings (
  code text primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  temp_key text,
  consumed boolean default false,
  status text not null default 'pending',
  created_at timestamptz default now(),
  expires_at timestamptz default now() + interval '10 minutes'
);

alter table public.word_pairings enable row level security;

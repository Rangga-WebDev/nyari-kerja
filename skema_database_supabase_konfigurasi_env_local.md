# DATABASE SCHEMA & KONFIGURASI `.env.local`: KarirPilot

## 1. Template File `.env.local`
Buat file `.env.local` di direktori utama proyek (sejajar dengan `package.json`). Kunci `GEMINI_API_KEY` dan `RESEND_API_KEY` **tidak memakai awalan `NEXT_PUBLIC_`** agar 100% rahasia di sisi server.

```env
# === WAJIB: Koneksi Supabase (Gratis di supabase.com) ===
NEXT_PUBLIC_SUPABASE_URL=https://PROYEK-ANDA.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# === WAJIB UNTUK AI: Google Gemini Free Tier (Gratis di aistudio.google.com) ===
GEMINI_API_KEY=AIzaSy...

# === OPSIONAL: Untuk Auto-Kirim Email Langsung oleh Agent 3 (Gratis di resend.com) ===
RESEND_API_KEY=
```

## 2. Ringkasan 5 Tabel Inti (Multi-User Aman dengan RLS)

| Nama Tabel | Fungsi Utama | Relasi & Isolasi |
| :--- | :--- | :--- |
| **`user_preferences`** | Menyimpan profil pengguna, preferensi kerja (WFH/Hybrid/Onsite, posisi, lokasi, gaji minimum, *blacklist*), ambang batas skor Konsultan, dan mode Agent 3. | `user_id` (Unique ke `auth.users`) |
| **`resumes`** | Menyimpan file PDF CV (tautan Supabase Storage), teks mentah hasil ekstraksi, dan profil JSON terstruktur (`skills`, `experience`, `summary`). | `user_id` $\rightarrow$ `auth.users` |
| **`jobs`** | Menyimpan seluruh lowongan hasil temuan Agent 1, hasil audit Agent 2 (`match_score`, `matched_skills`, `missing_skills`, `consultant_notes`), dan status **Kanban Tracker**. | `user_id` + Unique `(user_id, external_url)` untuk anti-duplikat |
| **`applications`** | Menyimpan *cover letter* hasil rakitan Agent 3, jawaban pertanyaan HRD, target email/URL, metode eksekusi (`auto_email` / `copilot_kit`), dan waktu kirim. | `job_id` $\rightarrow$ `jobs(id)` |
| **`agent_runs`** | Mencatat log transparansi setiap kali Agent 1, 2, atau 3 berjalan (jumlah diproses, status sukses/gagal, ringkasan hasil). | `user_id` $\rightarrow$ `auth.users` |

## 3. Skrip SQL Lengkap (`supabase_schema.sql`)
Salin dan jalankan skrip berikut di **Supabase Dashboard $\rightarrow$ SQL Editor $\rightarrow$ New Query**:

```sql
-- Aktifkan ekstensi UUID
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABEL PREFERENSI & KENDALI PENCARIAN KERJA (user_preferences)
-- ============================================================================
create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null unique,
  full_name text not null default '',
  email_contact text not null default '',
  phone_number text not null default '',
  portfolio_url text not null default '',
  target_roles text[] not null default '{}',
  work_modes text[] not null default '{"WFH / Remote"}',
  preferred_locations text[] not null default '{"Indonesia", "Remote Global"}',
  min_salary_idr numeric not null default 0,
  excluded_keywords text[] not null default '{}',
  min_match_score integer not null default 75 check (min_match_score between 0 and 100),
  max_daily_applications integer not null default 10 check (max_daily_applications between 1 and 50),
  applier_mode text not null default 'copilot_approval' check (applier_mode in ('auto_email', 'copilot_approval')),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 2. TABEL CV & HASIL PARSING PROFIL (resumes)
-- ============================================================================
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  file_name text not null,
  file_path text not null default '',
  raw_text text not null default '',
  parsed_profile jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_resumes_user_active on public.resumes(user_id, is_active);

-- ============================================================================
-- 3. TABEL LOWONGAN, AUDIT KONSULTAN & KANBAN TRACKER (jobs)
-- ============================================================================
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  source_name text not null default 'Manual',
  external_url text not null,
  title text not null,
  company text not null,
  location text not null default 'Remote',
  work_mode text not null default 'WFH / Remote',
  salary_text text not null default 'Tidak dicantumkan',
  description text not null default '',
  hr_email text not null default '',
  -- Output Agent 2 (Career Consultant)
  match_score integer default null check (match_score is null or (match_score between 0 and 100)),
  consultant_verdict text not null default 'Belum Dinilai' check (consultant_verdict in ('Belum Dinilai', 'Sangat Cocok', 'Perlu Review', 'Kurang Cocok')),
  consultant_summary text not null default '',
  matched_skills text[] not null default '{}',
  missing_skills text[] not null default '{}',
  cv_tips text not null default '',
  -- Status Kanban Job Tracker
  kanban_status text not null default 'scouted' check (kanban_status in ('scouted', 'qualified', 'queued', 'applied', 'interview', 'closed')),
  user_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, external_url)
);

create index if not exists idx_jobs_user_status on public.jobs(user_id, kanban_status);
create index if not exists idx_jobs_user_score on public.jobs(user_id, match_score desc);

-- ============================================================================
-- 4. TABEL EKSEKUSI LAMARAN AGENT 3 (applications)
-- ============================================================================
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  job_id uuid references public.jobs(id) on delete cascade not null unique,
  cover_letter text not null default '',
  email_subject text not null default '',
  hr_answers jsonb not null default '[]'::jsonb,
  execution_method text not null default 'copilot_kit' check (execution_method in ('auto_email', 'copilot_kit')),
  delivery_status text not null default 'ready' check (delivery_status in ('ready', 'sent', 'needs_captcha', 'failed')),
  error_message text not null default '',
  applied_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_applications_user_status on public.applications(user_id, delivery_status);

-- ============================================================================
-- 5. TABEL LOG AKTIVITAS 3 AGEN AI (agent_runs)
-- ============================================================================
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  agent_name text not null check (agent_name in ('scout', 'consultant', 'applier')),
  status text not null default 'completed' check (status in ('running', 'completed', 'partial', 'failed')),
  items_processed integer not null default 0,
  summary_message text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_agent_runs_user_created on public.agent_runs(user_id, created_at desc);

-- ============================================================================
-- KEBIJAKAN KEAMANAN ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.user_preferences enable row level security;
alter table public.resumes enable row level security;
alter table public.jobs enable row level security;
alter table public.applications enable row level security;
alter table public.agent_runs enable row level security;

create policy "Pengguna kelola preferensi sendiri"
  on public.user_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Pengguna kelola CV sendiri"
  on public.resumes for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Pengguna kelola lowongan sendiri"
  on public.jobs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Pengguna kelola lamaran sendiri"
  on public.applications for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Pengguna lihat log agen sendiri"
  on public.agent_runs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- STORAGE BUCKET UNTUK FILE PDF CV (cv-files)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('cv-files', 'cv-files', false)
on conflict (id) do nothing;

create policy "Pengguna unggah & baca CV sendiri"
  on storage.objects for all
  using (bucket_id = 'cv-files' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'cv-files' and auth.uid()::text = (storage.foldername(name))[1]);
```
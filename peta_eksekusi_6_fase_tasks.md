# TASKS & PETA EKSEKUSI 6 FASE: KarirPilot

> **Aturan Eksekusi Kritis:** Bangun seluruh file aplikasi secara utuh dalam satu kali pengerjaan tanpa *placeholder*, lalu **BERHENTI RAPI** tepat pada **Fase 6 (Tahap Setup `.env.local` dan Supabase)** sambil menampilkan panduan langkah demi langkah bagi pengguna.

## Fase 1: Fondasi Proyek Next.js & Sistem Desain *Technology Editorial Craft*
- [ ] Inisialisasi struktur Next.js App Router + TypeScript + Tailwind CSS.
- [ ] Muat font **`Poppins`** (`400, 500, 600, 700`) via `next/font/google` di `src/app/layout.tsx` dengan atribut `lang="id"`.
- [ ] Terapkan token warna WCAG AAA (`#F7F6F2`, `#FFFFFF`, `#141413`, `#1D3557`), aturan wajib *anti-aliasing*, `:focus-visible`, dan `.tabular-metrics` di `src/app/globals.css`.
- [ ] Definisikan seluruh kontrak tipe data (`UserPreferences`, `ResumeProfile`, `JobListing`, `JobApplication`, `AgentRunLog`) di `src/types/career.ts`.

## Fase 2: Koneksi Supabase, Gerbang Setup `.env.local` & Autentikasi
- [ ] Buat `src/lib/supabaseClient.ts` dan `src/lib/supabaseServer.ts` dengan pengecekan validitas `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- [ ] Buat file `supabase_schema.sql` dan `.env.example` di direktori utama proyek sesuai `DATABASE_SCHEMA.md`.
- [ ] Bangun `src/components/SetupGuideScreen.tsx` yang otomatis tampil jika `.env.local` belum diisi—dilengkapi tombol **Salin Template `.env.local`**, **Salin `supabase_schema.sql`**, serta tombol **"Coba Mode Pratinjau Lokal Sementara"** agar UI & simulasi 3 agen dapat langsung dicoba sebelum setup database selesai.
- [ ] Bangun `src/components/AuthScreen.tsx` (Login/Daftar ramah pengguna senior, input tinggi `52px`, tombol tampilkan kata sandi).

## Fase 3: Mesin Deterministik, Parser CV & Wrapper Gemini Hemat Kuota
- [ ] Implementasikan `src/lib/matchingEngine.ts` (`0 token AI`): prefilter mode kerja (WFH/Hybrid/Onsite), filter kata kunci *blacklist*, anti-duplikat URL, serta kalkulator skor kecocokan cadangan berbasis *skill overlap*.
- [ ] Implementasikan `src/lib/geminiClient.ts`: membaca `process.env.GEMINI_API_KEY` di sisi server, memanggil `gemini-2.5-flash-lite` dengan *auto-fallback* ke `gemini-2.5-flash` dan *graceful fallback* lokal jika API key belum terisi.
- [ ] Bangun API Route `src/app/api/parse-cv/route.ts` untuk mengekstrak teks CV (PDF atau teks tempel) menjadi JSON profil terstruktur (`skills`, `experience`, `education`, `summary`).

## Fase 4: Backend Pipeline 3 AI Agent (`/api/agents/*`)
- [ ] **Agent 1 (`src/app/api/agents/scout/route.ts`):** Mengambil lowongan dari API publik gratis (`Remotive` & `Arbeitnow`), menjalankan prefilter lokal sesuai preferensi pengguna, dan menyimpan lowongan baru ke tabel `jobs` + mencatat log ke `agent_runs`.
- [ ] **Agent 2 (`src/app/api/agents/consultant/route.ts`):** Membandingkan profil CV aktif dengan lowongan berstatus `scouted`, menghasilkan **Match Score ($0\text{--}100\%$)**, *matched skills*, *missing skills*, dan saran CV, lalu otomatis menaikkan status lowongan yang lolos ambang batas ke `qualified`.
- [ ] **Agent 3 (`src/app/api/agents/applier/route.ts`):** Merakit *cover letter* personalisasi dan jawaban HRD untuk lowongan `qualified`, mengirim via Resend API jika `RESEND_API_KEY` dan `hr_email` tersedia, atau menyiapkan paket **Co-Pilot 1-Klik** + memperbarui status ke tabel `applications` dan `jobs`.

## Fase 5: Antarmuka 5 Modul Utama (Standar Awwwards & Ramah Senior)
- [ ] **`AppShell.tsx`:** Sidebar `256px` (desktop) & Bottom Bar `70px` (mobile) dengan 5 menu berlabel Bahasa Indonesia jelas.
- [ ] **`CommandCenterView.tsx`:** *Asymmetric Bento Grid* berisi 3 kartu status agen, tombol **"Jalankan 3 Agen Sekarang"** dengan indikator progres per langkah, tombol **"Tambah Lowongan Manual"**, dan daftar lowongan skor tertinggi.
- [ ] **`KanbanTrackerView.tsx`:** Papan pelacakan 6 kolom status (`Ditemukan`, `Lolos Konsultan`, `Antrean Lamar`, `Sudah Dilamar`, `Interview`, `Offer / Ditolak`), tombol pindah status 1-klik, pencarian, dan ekspor CSV.
- [ ] **`ConsultantReviewModal.tsx`:** Modal *Split-Pane* `55% : 45%` membedah kecocokan CV vs deskripsi lowongan.
- [ ] **`AutoApplierView.tsx`:** Antrean lamaran Agent 3 dengan editor *cover letter*, tombol kirim email / `mailto:`, tombol salin paket lamaran + buka situs lowongan.
- [ ] **`ProfilePreferencesView.tsx`:** Unggah PDF CV (atau tempel teks), pratinjau hasil ekstraksi CV, dan formulir preferensi kerja (WFH/Hybrid/Onsite, posisi, gaji, ambang batas skor, mode Agent 3).

## Fase 6: Verifikasi Build & Berhenti Rapi di Setup `.env.local` + Supabase
- [ ] Jalankan verifikasi `npm run build` / pengecekan TypeScript agar dipastikan 0 error kompilasi.
- [ ] **BERHENTI OTOMATIS** pada tahap ini (jangan memaksa menghubungkan ke kredensial palsu).
- [ ] Sajikan panduan akhir yang terstruktur dalam Bahasa Indonesia kepada pengguna untuk:
  1. Membuat proyek gratis di Supabase & menjalankan `supabase_schema.sql`.
  2. Mengambil `GEMINI_API_KEY` gratis di Google AI Studio.
  3. Mengisi file `.env.local` dan menjalankan `npm run dev`.
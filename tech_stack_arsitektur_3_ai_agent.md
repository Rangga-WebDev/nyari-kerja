# TECH STACK & ARSITEKTUR SISTEM: KarirPilot (100% Free-Tier Friendly)

## 1. Keputusan Arsitektur Inti
Aplikasi dibangun menggunakan **Next.js (App Router) + TypeScript + Supabase + Google Gemini Free Tier**. Pemilihan **Next.js App Router** memungkinkan seluruh pemanggilan API rahasia (`GEMINI_API_KEY` dan kredensial email opsional) dieksekusi di **Next.js Route Handlers (`/api/agents/...`)** sehingga:
1. Kunci API 100% aman di server dalam satu file `.env.local` (tidak pernah bocor ke *browser*).
2. **Nol konfigurasi Supabase Edge Functions / Deno CLI** — jauh lebih cepat di-setup dan gratis saat di-*deploy* ke Vercel.
3. Biaya operasional untuk penggunaan pribadi maupun skala awal adalah **Rp 0/bulan**.

## 2. Daftar Teknologi Utama

| Lapisan | Teknologi | Peran & Alasan Efisiensi |
| :--- | :--- | :--- |
| **Framework Full-Stack** | **Next.js 15+ (App Router) & TypeScript** | Menyatukan UI frontend dan API backend 3 Agen AI dalam satu repositori rapi dan *type-safe*. |
| **Styling & Ikon** | **Tailwind CSS + `lucide-react`** | Ringan, konsisten dengan sistem desain *Technology Editorial Craft* $\times$ `Poppins`. |
| **Database, Auth & File** | **Supabase (PostgreSQL + Auth + Storage)** | Free tier memberi 500 MB database, 1 GB penyimpanan file PDF CV, dan isolasi data multi-pengguna via **Row Level Security (RLS)**. |
| **Parser PDF CV** | **`pdf-parse` / ekstraksi teks klien** | Mengekstrak teks dari file PDF CV secara deterministik (`0 token AI` untuk pembacaan file mentah). |
| **Sumber Data Agent 1** | **API Lowongan Publik Gratis** (`Remotive`, `Arbeitnow`, `Jobicy`, `RemoteOK`) + Input Manual | 100% legal, gratis tanpa biaya *scraping proxy*, stabil dalam format JSON standar. |
| **Otak AI (Agent 2 & 3)** | **Google Gemini API Free Tier** (`gemini-2.5-flash` & `gemini-2.5-flash-lite`) | Model cepat, mendukung *JSON Structured Output* untuk penilaian skor dan pembuatan *cover letter*. |
| **Pengiriman Email (Agent 3)** | **Resend Free Tier** (opsional) + **Smart `mailto:` / Copy Kit Fallback** | Mengirim lamaran email otomatis secara gratis (hingga 3.000 email/bulan di Resend) atau langsung membuka klien email pengguna jika kunci email belum diisi. |

## 3. Diagram Alur Data 3 Agen AI

```text
+-------------------------------------------------------------------------+
|                        BROWSER PENGGUNA (NEXT.JS)                       |
|  • Upload CV (PDF) & Panel Preferensi (WFH / Hybrid / Onsite / Gaji)    |
|  • Pusat Kendali 3 Agen • Audit Konsultan • Kanban Job Tracker          |
+------------------------------------+------------------------------------+
                                     | HTTPS (Terautentikasi Supabase)
                                     v
+-------------------------------------------------------------------------+
|                  NEXT.JS SERVER API ROUTES (.env.local)                 |
|                                                                         |
|  [1] /api/agents/scout                                                  |
|      • Fetch API lowongan gratis (Remotive, Arbeitnow, Jobicy)          |
|      • Filter lokal: WFH/Onsite, kata kunci, blacklist, anti-duplikat   |
|                                                                         |
|  [2] /api/agents/consultant                                             |
|      • Bandingkan JSON Profil CV vs Deskripsi Lowongan                  |
|      • Panggil Gemini 2.5 Flash-Lite (JSON Schema) -> Match Score 0-100 |
|      • Fallback algoritmik lokal (TF-IDF / keyword overlap) jika limit  |
|                                                                         |
|  [3] /api/agents/applier                                                |
|      • Panggil Gemini 2.5 Flash-Lite -> Cover Letter & Jawaban HRD      |
|      • Jalur Email (Resend API) ATAU Paket 1-Klik Co-Pilot untuk Web    |
+-------------------+---------------------------------+-------------------+
                    | Query RLS                       | Server Secret
                    v                                 v
+-----------------------------------+   +---------------------------------+
|   SUPABASE (POSTGRES + STORAGE)   |   |    GOOGLE GEMINI API (FREE)     |
| • user_profiles, resumes          |   | • GEMINI_API_KEY di .env.local  |
| • jobs, applications, agent_runs  |   | • Auto-fallback Flash <-> Lite  |
+-----------------------------------+   +---------------------------------+
```

## 4. Strategi Hemat Kuota Gemini Free Tier (5 Lapis Perlindungan)
1. **Prefilter Deterministik di Agent 1 (`0 Token AI`):** Lowongan yang tidak sesuai mode kerja (misal pengguna minta WFH tapi lowongan Onsite), melanggar kata kunci *blacklist*, atau sudah ada di database langsung dibuang oleh kode sebelum menyentuh Gemini.
2. **Pemangkasan Teks Job Description:** Deskripsi lowongan dibersihkan dari tag HTML dan dibatasi maksimal $2.500$ karakter inti sebelum dikirim ke Agent 2.
3. **Batching & Batas Harian Terukur:** Setiap klik jalankan agen memproses maksimal $5\text{--}10$ lowongan baru secara terkendali agar tidak terkena *rate limit* (429).
4. **Tiered Model + Auto-Fallback:** Menggunakan `gemini-2.5-flash-lite` sebagai model utama (kuota RPM/RPD gratis paling tinggi) dengan *fallback* otomatis ke `gemini-2.5-flash`.
5. **Graceful Local Fallback:** Jika `GEMINI_API_KEY` belum diisi atau kuota harian habis, Agent 2 tetap menghitung skor menggunakan algoritma pencocokan kata kunci lokal dan Agent 3 tetap merakit templat *cover letter* dinamis sehingga aplikasi **tidak pernah crash**.

## 5. Struktur Direktori Proyek
```text
karirpilot-app/
├── .env.example                          # Template kunci Supabase & Gemini
├── supabase_schema.sql                   # Skrip SQL 5 tabel + RLS + Storage Bucket
├── src/
│   ├── app/
│   │   ├── layout.tsx                    # Load font Poppins + metadata Bahasa Indonesia
│   │   ├── globals.css                   # Design tokens, wajib anti-aliasing, tabular-nums
│   │   ├── page.tsx                      # Entry point (cek .env -> SetupGuide atau App)
│   │   └── api/
│   │       ├── parse-cv/route.ts         # Ekstraksi teks CV PDF -> JSON profil
│   │       └── agents/
│   │           ├── scout/route.ts        # Agent 1: Pencari lowongan & prefilter
│   │           ├── consultant/route.ts   # Agent 2: Penilai kecocokan CV vs Job
│   │           └── applier/route.ts      # Agent 3: Pembuat Cover Letter & Eksekutor
│   ├── lib/
│   │   ├── supabaseClient.ts             # Koneksi browser + deteksi status .env.local
│   │   ├── supabaseServer.ts             # Koneksi server-side API route
│   │   ├── geminiClient.ts               # Wrapper Gemini + fallback lokal deterministik
│   │   └── matchingEngine.ts             # Kalkulasi skor hibrida & filter lokal (0 token)
│   ├── types/
│   │   └── career.ts                     # Kontrak tipe data TypeScript seluruh modul
│   └── components/
│       ├── SetupGuideScreen.tsx          # Layar panduan setup .env.local & Supabase
│       ├── AuthScreen.tsx                # Login/Daftar ramah pengguna senior
│       ├── AppShell.tsx                  # Navigasi 5 menu utama (Sidebar + Bottom Bar)
│       ├── CommandCenterView.tsx         # Dashboard KPI & tombol jalankan 3 Agen AI
│       ├── KanbanTrackerView.tsx         # Papan pelacakan 6 status + filter + ekspor CSV
│       ├── ConsultantReviewModal.tsx     # Audit detail kecocokan CV vs Job (Split-Pane)
│       ├── AutoApplierView.tsx           # Antrean Cover Letter, Kirim Email & 1-Klik Kit
│       └── ProfilePreferencesView.tsx    # Upload CV PDF + Pengaturan Preferensi Kerja
```
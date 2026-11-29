# DESIGN SYSTEM: "Technology Editorial Craft" x `Poppins` (Awwwards Standard, Anti-AI-Slop, WCAG AAA)

## 1. Filosofi Visual: Anti-AI-Slop & Standar Awwwards yang Ramah Mata Senior
Sebagian besar aplikasi AI terjebak pada pola klise *AI Slop*: latar hitam pekat menyilaukan, gradasi ungu-cyan neon, animasi berputar tanpa makna, kartu kaca buram yang sulit dibaca, dan teks mini berukuran `11px–12px`.

**KarirPilot** mengambil arah berlawanan yang jauh lebih berkelas—**Technology Editorial Craft**—terinspirasi dari kejernihan tipografi *Linear (Light)*, *Stripe Press*, *Wise*, dan kurasi editorial *Awwwards*:
* **Permukaan Kertas Teknis Hangat (*Warm Alabaster Paper*):** Menghilangkan silau layar saat pengguna memantau puluhan lowongan kerja berjam-jam.
* **Presisi Arsitektural:** Garis batas `1px` tajam, grid asimetris terukur, hierarki ruang bernapas (*deliberate whitespace*), dan mikro-interaksi tenang (transisi `150ms–200ms ease-out`, tanpa *bounce* berlebihan).
* **Ramah Pengguna Senior (Usia 45–65+ Tahun):** Seluruh rasio kontras teks memenuhi standar **WCAG AAA ($\ge 7:1$)**, ukuran teks isi minimum `16px`, target sentuh/klik minimum `48px–52px`, dan setiap tombol wajib menampilkan **Ikon + Teks Bahasa Indonesia yang lugas** (*zero icon-only ambiguity*).

## 2. Tipografi Wajib: `Poppins` & Aturan Anti-Aliasing Global
Memilih **`Poppins`** (`400`, `500`, `600`, `700`) memberikan karakter geometris-teknologis yang bersih, modern, dan memiliki bukaan huruf (*open counters*) luas sehingga angka skor (`88%`, `75%`) dan huruf (`O`/`0`, `I`/`l`) selalu terbaca tegas tanpa lelah mata.

### Aturan Rendering & Anti-Aliasing Wajib (`src/app/globals.css`)
```css
@layer base {
  html, body {
    font-family: var(--font-poppins), 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif;
    background-color: #F7F6F2;
    color: #141413;
    font-size: 16px;
    line-height: 1.6;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: optimizeLegibility;
    font-kerning: normal;
  }

  /* Fokus keyboard yang sangat jelas untuk aksesibilitas WCAG AAA */
  *:focus-visible {
    outline: 3px solid #1E3A8A;
    outline-offset: 2px;
  }
}

.tabular-metrics {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
}
```

### Skala Tipografi Editorial (`Poppins`)
| Peran Tipografi | Ukuran & Bobot | Tracking / Line-Height | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Hero Metric & Match Score** | `32px – 40px` • **Bold (700)** | `-0.03em` / `1.1` | Angka KPI utama dan skor kecocokan Agent Konsultan (`88%`) dengan `.tabular-metrics`. |
| **Judul Halaman & Seksi** | `22px – 26px` • **SemiBold (600)** | `-0.02em` / `1.25` | Header halaman dan judul panel utama. |
| **Editorial Eyebrow** | `13px` • **SemiBold (600)** | `+0.09em` / `1.2` | Label penanda agen/kategori huruf kapital di atas judul (`AGENT 01 • JOB SCOUT`). |
| **Isi Teks, Deskripsi & Input** | **Minimum `16px`** • Regular (`400`) / Medium (`500`) | `0` / `1.6` | Deskripsi lowongan, analisis konsultan, baris tabel, dan kolom formulir. |
| **Tombol Aksi Utama** | `16px` • **SemiBold (600)** | `-0.01em` / `1.2` | Tinggi tombol minimum `48px – 52px`, sudut `rounded-xl` (`12px`). |

## 3. Palet Warna (*Color Tokens* — Kontras WCAG AAA)

| Token | Kode Hex | Peran Visual & Aksesibilitas |
| :--- | :--- | :--- |
| `bg-canvas` | `#F7F6F2` | Latar utama aplikasi (*Warm Alabaster Paper*) — bebas silau. |
| `bg-surface` | `#FFFFFF` | Kartu lowongan, panel audit, dan formulir dengan garis batas `1px solid #DFDDD5`. |
| `bg-subtle` | `#EEECE4` | Latar kolom Kanban, blok kode/prompt, dan sorotan aktif. |
| `border-crisp` | `#DFDDD5` | Garis pemisah struktural yang tajam tanpa bayangan hitam berat. |
| `text-primary` | `#141413` | Hitam tinta editorial (*Ink Charcoal*) — kontras $>15:1$ di atas `#F7F6F2`. |
| `text-secondary` | `#4A4A46` | Abu-abu grafit hangat untuk metadata — kontras $>8:1$ (lulus AAA). |
| `brand-cobalt` | `#1D3557` | Biru teknik arsitektural (*Deep Precision Cobalt*) untuk identitas utama & tombol primer. |
| `brand-cobalt-hover` | `#132640` | Warna *hover* tombol primer yang tegas. |
| `agent-scout` | `#0F4C81` / `#EFF6FF` | Identitas **Agent 1 (Job Scout)** — biru navigasi. |
| `agent-consultant` | `#14532D` / `#ECFDF5` | Identitas **Agent 2 (Career Consultant)** & lencana skor tinggi ($\ge 75\%$). |
| `agent-applier` | `#7C2D12` / `#FFF7ED` | Identitas **Agent 3 (Auto-Applier)** & status butuh konfirmasi 1-klik. |
| `status-danger` | `#991B1B` / `#FEF2F2` | Status gagal / skor rendah / *blacklist* (selalu berpasangan dengan ikon + teks). |

## 4. Tata Letak Modular Efisien (*Above-the-Fold & Zero-Friction*)
1. **Navigasi 5 Menu Utama yang Konsisten:**
   * **Desktop ($\ge 1024\text{px}$):** Sidebar kiri tetap lebar `256px` berisi 5 menu besar (Ikon `22px` + Label `16px`):
     1. **Pusat 3 Agen** *(Dashboard KPI & Tombol Jalankan Pipeline)*
     2. **Pelacak Kerja (Kanban)** *(Seluruh Lowongan Lintas 6 Status)*
     3. **Antrean Lamar** *(Cover Letter & Eksekusi Agent 3)*
     4. **CV & Preferensi** *(Upload PDF CV + Filter WFH/Gaji/Posisi)*
     5. **Log Aktivitas** *(Riwayat Kerja 3 Agen Transparan)*
   * **Mobile / Tablet ($< 1024\text{px}$):** Bilah bawah (*Bottom Bar*) setinggi `70px` agar mudah dijangkau ibu jari.
2. **Asymmetric Bento Grid di Pusat 3 Agen:**
   * **Baris 1 (3 Kartu Status Agen Sejajar):** Menampilkan indikator langsung *Agent 1 (Scout)*, *Agent 2 (Consultant)*, dan *Agent 3 (Auto-Applier)* lengkap dengan penghitung metrik besar.
   * **Baris 2 (Split `7 : 5`):** Kolom kiri menampilkan **Lowongan Terbaik Hari Ini** (skor $\ge 75\%$ siap lamar); Kolom kanan menampilkan **Ringkasan Profil CV & Preferensi Aktif** agar pengguna langsung tahu setelan apa yang sedang dipakai agen.
3. **Split-Pane Audit Konsultan (`55% : 45%`):**
   * Sisi kiri: Deskripsi lowongan bersih + metadata (WFH/Onsite, lokasi, gaji, link sumber).
   * Sisi kanan (*sticky*): Lingkaran/angka **Match Score**, daftar *Matched Skills* (hijau), *Missing Skills* (kuning/merah), saran penyesuaian CV, dan tombol aksi besar **"Siapkan Lamaran dengan Agent 3"**.
4. **Kanban Ramah Senior (Tanpa Wajib Drag-and-Drop):**
   * Setiap kartu lowongan di papan Kanban memiliki tombol pemindah status 1-klik (`Pindah ke Interview`, `Tandai Sudah Dilamar`) sehingga pengguna yang kesulitan melakukan *drag-and-drop* tetap dapat mengelola seluruh pekerjaan dengan mudah.
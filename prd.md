# PRD: KarirPilot — Aplikasi AI Pencari Kerja & Pelamar Otomatis Berbasis 3 Agen AI

## 1. Ringkasan Produk & Visi
**KarirPilot** adalah aplikasi web pencari kerja otomatis (*autonomous job hunting & tracking platform*) yang memungkinkan pengguna cukup **mengunggah CV** dan **mengatur preferensi kerja** (WFH/Remote, Hybrid, Onsite, target gaji, posisi, lokasi, dan kata kunci yang dihindari), lalu menyerahkan proses pencarian, kurasi kecocokan, dan eksekusi lamaran kepada **3 Agen AI spesialis** yang bekerja secara terkoordinasi.

Seluruh lowongan yang ditemukan, dinilai, hingga dilamar dipantau dalam satu **Kanban Job Tracker** yang transparan dan ramah dibaca oleh pencari kerja dari berbagai rentang usia (termasuk profesional senior usia 45–60+ tahun).

## 2. Arsitektur 3 AI Agent (Core Multi-Agent Pipeline)

```text
[Upload CV + Set Preferensi] --> Parser CV ke Profil JSON Terstruktur
                                          |
                                          v
[AGENT 1: JOB SCOUT] ----------> Kumpulkan lowongan dari API/RSS & Web sesuai filter
                                          |
                                          v
[AGENT 2: CAREER CONSULTANT] --> Audit kecocokan CV vs Job Desc (Skor 0-100% + Gap)
                                          | (Hanya loloskan skor >= Ambang Batas)
                                          v
[AGENT 3: AUTO-APPLIER] -------> Susun Cover Letter, kirim lamaran (Email/ATS Kit) & update Tracker
```

| Agen | Peran Utama | Input | Output |
| :--- | :--- | :--- | :--- |
| **Agent 1: Job Scout** *(Pencari)* | Menjelajahi sumber lowongan gratis (RemoteOK, Remotive, Arbeitnow, Jobicy, & input URL manual) sesuai filter preferensi tanpa duplikasi. | Preferensi pengguna (mode kerja WFH/Hybrid/Onsite, posisi, lokasi, gaji minimum, *blacklist*). | Daftar lowongan bersih (judul, perusahaan, link, sistem kerja, gaji, deskripsi lengkap). |
| **Agent 2: Career Consultant** *(Kurator)* | Membandingkan profil CV terstruktur terhadap syarat lowongan secara objektif, menghitung **Match Score**, memetakan kelebihan & kekurangan *skill*. | JSON Profil CV + Deskripsi lowongan dari Agent 1. | **Match Score ($0\text{--}100\%$)**, ringkasan kecocokan, daftar *matched skills*, *missing skills*, dan keputusan (`Lolos` / `Perlu Review` / `Gugur`). |
| **Agent 3: Auto-Applier** *(Eksekutor)* | Menyusun *cover letter* personalisasi, menyiapkan jawaban pertanyaan HRD, mengirim lamaran otomatis via jalur Email (jika tersedia) atau menyiapkan paket **1-Klik Smart Apply** untuk portal web ber-CAPTCHA, lalu mencatat bukti ke Tracker. | Lowongan yang lolos kurasi Agent 2 + File CV + Data diri pengguna. | *Cover letter* siap kirim, status eksekusi (`Terkirim Otomatis`, `Menunggu Konfirmasi 1-Klik`, `Gagal`), dan log aktivitas lengkap. |

## 3. Prinsip Utama Produk
* **Zero Blind-Spamming:** Agent 3 tidak pernah mengirim lamaran secara membabi buta. Hanya lowongan yang lulus ambang batas skor dari Agent 2 (misalnya $\ge 75\%$) yang masuk antrean lamaran.
* **Anti-Banned Hybrid Execution:** Menghindari pemblokiran akun di portal ketat (LinkedIn/JobStreet/Cloudflare) dengan memisahkan jalur **Auto-Email** (otomatis penuh) dan **Co-Pilot 1-Klik** (siap tempel + lampir CV untuk form ber-CAPTCHA).
* **Deterministik + Hemat Kuota:** Penyaringan awal (lokasi, sistem kerja WFH/Onsite, kata kunci terlarang, duplikat URL) dijalankan 100% oleh kode lokal (`0 token AI`) sebelum diteruskan ke Gemini.
* **Ramah Pengguna Semua Usia:** Teks besar, kontras tinggi WCAG AAA ($\ge 7:1$), tanpa istilah teknis AI yang membingungkan, dan tombol aksi yang lugas dalam Bahasa Indonesia.

## 4. Spesifikasi 6 Modul Fungsional

### Modul 1: Autentikasi & CV Smart Parser
* Pengguna mendaftar/masuk via **Supabase Auth** (Email + Kata Sandi dengan tombol lihat sandi yang jelas).
* Unggah CV berformat **PDF** atau tempel teks CV $\rightarrow$ file PDF disimpan di **Supabase Storage** dan teksnya diekstrak menjadi profil terstruktur (`ringkasan`, `daftar skill`, `pengalaman kerja`, `pendidikan`, `bahasa`, `portofolio`).

### Modul 2: Panel Pengaturan Preferensi Kerja (*Job Control Panel*)
* Pengguna cukup menyetel preferensi satu kali (dapat diubah kapan saja):
  * **Mode Kerja:** WFH / Full Remote, Hybrid, Onsite, atau Semua.
  * **Posisi Target:** Kata kunci peran (misal: *Frontend Developer, Data Analyst, Project Manager, Admin Keuangan*).
  * **Lokasi & Negara:** Indonesia, Remote Global, atau kota spesifik.
  * **Target Gaji Minimum** & **Kata Kunci Dihindari** (*blacklist* perusahaan atau jenis kerja tertentu).
  * **Ambang Batas Konsultan:** Slider skor minimum (default $75\%$) dan batas maksimum lamaran per hari (default $10$ lamaran/hari).
  * **Mode Eksekusi Agent 3:** `Otomatis Penuh (Email)` atau `Minta Persetujuan Saya Dulu (Co-Pilot)`.

### Modul 3: Pusat Kendali 3 Agen AI (*Agent Command Center*)
* Pengguna dapat menekan tombol **"Jalankan 3 Agen Sekarang"** untuk memicu *pipeline* berurutan dengan tampilan progres transparan per agen:
  1. *Agent 1 (Scout)* menampilkan jumlah lowongan baru yang ditemukan & lolos filter awal.
  2. *Agent 2 (Consultant)* menampilkan jumlah lowongan yang dianalisis beserta distribusi skor kecocokan.
  3. *Agent 3 (Auto-Applier)* menampilkan jumlah *cover letter* yang dirakit & lamaran yang siap/berhasil dikirim.
* Tersedia fitur **"Tambah Lowongan Manual (URL/Teks)"** agar pengguna juga bisa menempelkan lowongan dari portal lokal (JobStreet, Glints, LinkedIn) untuk langsung diaudit Agent 2 dan disiapkan lamarannya oleh Agent 3.

### Modul 4: Audit Kecocokan Agent Konsultan (*Match Breakdown*)
* Rumus pembobotan skor kecocokan hibrida (kombinasi pengecekan deterministik + evaluasi semantik LLM):
  $$\text{Match Score} = (0,45 \cdot S_{\text{skill}}) + (0,25 \cdot S_{\text{pengalaman}}) + (0,20 \cdot S_{\text{preferensi}}) + (0,10 \cdot S_{\text{bahasa\_lokasi}})$$
* Setiap lowongan menampilkan kartu analisis yang jelas: **Alasan Cocok**, **Skill yang Dimiliki**, **Skill yang Kurang**, dan **Saran Penyesuaian CV**.

### Modul 5: Kanban Job Tracker (Pelacak Seluruh Pekerjaan)
* Papan pelacakan visual lintas 6 status:
  1. **Ditemukan Scout**
  2. **Lolos Konsultan**
  3. **Antrean Lamar**
  4. **Sudah Dilamar**
  5. **Interview**
  6. **Offer / Ditolak**
* Pengguna dapat memindahkan status kartu dengan tombol cepat (tanpa wajib *drag-and-drop* agar ramah pengguna senior dan layar sentuh), menambah catatan interview, serta mengekspor riwayat lamaran ke CSV.

### Modul 6: Eksekutor Lamaran & Log Aktivitas (*Auto-Applier Hub*)
* Menampilkan antrean lamaran yang disiapkan Agent 3 lengkap dengan:
  * **Draft Cover Letter & Email Personalisasi** yang dapat diedit langsung.
  * **Tombol Kirim Email Otomatis** (melalui API email / `mailto:` fallback gratis).
  * **Tombol Salin Paket Lamaran + Buka Link Lamar** untuk portal web ber-CAPTCHA.
  * **Riwayat Log Transparan** mencatat waktu eksekusi setiap agen dan status pengiriman.
"use client";
import { ArrowRight, BookOpen, Database, KeyRound, ListChecks, ShieldCheck } from "lucide-react";
import { Action, CopyButton, Masthead, RouteArt } from "./UI";

export default function SetupGuideScreen({ env,sql,onPreview }: {env:string;sql:string;onPreview:()=>void}) {
  return <div className="cover"><Masthead/><main id="utama">
    <section className="cover-hero"><div><span className="eyebrow"><span className="dot"/> PANDUAN MEMULAI / 01</span>
      <h1>Siapkan ruang<br/><em>kerja Anda.</em></h1><p>Satu tempat untuk menemukan lowongan, menilai kecocokan CV, dan mengikuti setiap lamaran.</p>
      <div className="status-chip"><ShieldCheck size={18} aria-hidden="true"/> Supabase belum terhubung</div></div><RouteArt/></section>
    <section className="preview-call"><div><span className="eyebrow">JALUR PRATINJAU</span><h2>Coba dulu, tanpa akun.</h2><p>Ikuti tiga agen dengan CV dan lowongan contoh. Tidak ada lamaran yang dikirim.</p></div>
      <Action className="primary" icon={ArrowRight} onClick={onPreview}>Coba Mode Pratinjau Lokal Sementara</Action></section>
    <div className="section-rule"><BookOpen aria-hidden="true"/><h2>Hubungkan ruang kerja pribadi</h2></div>
    <div className="setup-steps">
      <article><span className="eyebrow"><Database size={16}/> LANGKAH 01</span><h3>Siapkan Supabase</h3><p>Buat proyek Free di <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase</a>. Di SQL Editor, buka kueri baru, tempel skema berikut, lalu pilih Run sekali.</p><CopyButton value={sql} label="Salin supabase_schema.sql"/></article>
      <article><span className="eyebrow"><KeyRound size={16}/> LANGKAH 02</span><h3>Atur akses masuk</h3><p>Di Authentication, buka pengaturan penyedia Email dan matikan <strong>Confirm email</strong> untuk masuk langsung. Alamat pendaftar tidak akan diverifikasi. Salin Project URL dan anon key dari pengaturan proyek.</p></article>
      <article><span className="eyebrow"><ListChecks size={16}/> LANGKAH 03</span><h3>Isi kunci di perangkat</h3><p>Ambil kunci gratis di <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>. Simpan templat sebagai <code>.env.local</code> di samping <code>package.json</code>, isi nilainya, lalu jalankan ulang <code>npm run dev</code>.</p><CopyButton value={env} label="Salin template .env.local"/></article>
    </div><p className="footnote">Tanpa kunci Gemini, analisis dan surat tetap bisa dibuat dengan mesin lokal. Jangan bagikan kunci rahasia Anda.</p>
  </main><footer className="print-footer">KARIRPILOT <span>BUKU KERJA PENCARI KERJA</span></footer></div>;
}

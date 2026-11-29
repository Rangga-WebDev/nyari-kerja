"use client";
import { useState, type FormEvent } from "react";
import { FileText, Save, Upload } from "lucide-react";
import { trimList } from "@/lib/matchingEngine";
import type { UserPreferences } from "@/types/career";
import { Action, Heading } from "./UI";
import type { Workbench } from "./useWorkbench";

export default function ProfilePreferencesView({w}:{w:Workbench}) {
  const {prefs:p,resume} = w.state;
  const [mode,setMode] = useState<"pdf"|"text">("pdf"),[text,setText] = useState(""),[file,setFile] = useState<File|null>(null),[threshold,setThreshold] = useState(p.min_match_score);
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();const f = new FormData(e.currentTarget), field = (name:string) => String(f.get(name) ?? "").trim();
    const prefs:UserPreferences = {full_name:field("name"),email_contact:field("email"),phone_number:field("phone"),portfolio_url:field("portfolio"),work_modes:f.getAll("mode").map(String),target_roles:trimList(field("roles")),preferred_locations:trimList(field("locations")),min_salary_idr:Number(field("salary")),excluded_keywords:trimList(field("blacklist")),min_match_score:threshold,max_daily_applications:Number(field("cap")),applier_mode:field("execution") === "auto_email" ? "auto_email" : "copilot_approval"};
    void w.savePrefs(prefs);
  }
  return <><Heading kicker="BUKU KERJA / 04" title="CV & Preferensi">Tentukan bukti pengalaman dan batas pencarian yang boleh digunakan agen.</Heading>
    <div className="profile-grid"><section className="panel stack"><span className="eyebrow">DOKUMEN / 01</span><h2>CV aktif</h2>
      <div className="action-group"><Action icon={Upload} aria-pressed={mode === "pdf"} onClick={() => setMode("pdf")}>Unggah PDF</Action><Action icon={FileText} aria-pressed={mode === "text"} onClick={() => setMode("text")}>Tempel teks</Action></div>
      <form className="stack" onSubmit={async e => {e.preventDefault();if (await w.saveCV(mode === "pdf" ? file : null,text)) {setText("");setFile(null);}}}>
        {mode === "pdf" ? <div><label htmlFor="cv-pdf">Pilih PDF CV</label><input id="cv-pdf" key={resume?.id} type="file" accept=".pdf,application/pdf" aria-describedby="pdf-hint" required onChange={e => setFile(e.target.files?.[0] ?? null)}/><small id="pdf-hint">Maksimal 3 MB. Teks diambil dari 20 halaman pertama; untuk hasil pindai, pilih Tempel teks.</small></div> :
        <label>Teks CV<textarea value={text} onChange={e => setText(e.target.value)} required minLength={20} maxLength={60000} rows={6}/></label>}
        <Action type="submit" className="primary" icon={Save} disabled={w.busy || (mode === "pdf" ? !file : text.trim().length < 20)}>Baca dan simpan CV</Action></form>
      {resume && <div className="profile-details"><span className="eyebrow">HASIL EKSTRAKSI</span><h3>{resume.file_name}</h3><p>{resume.parsed_profile.summary}</p><dl>{([["Keahlian","skills"],["Pengalaman","experience"],["Pendidikan","education"],["Bahasa","languages"],["Portofolio","portfolio"]] as const).map(([label,key]) => <div key={key}><dt>{label}</dt><dd>{resume.parsed_profile[key].join(" · ") || "Tidak teridentifikasi"}</dd></div>)}</dl></div>}
      <p className="footnote">{w.preview ? "Dalam pratinjau, PDF hanya dibaca dan tidak disimpan. Gunakan CV contoh pada perangkat bersama." : "PDF disimpan privat. Jika Gemini aktif, agen memakai cuplikan persyaratan, keahlian, dan pengalaman untuk audit dan draf; bukan berkas PDF."}</p></section>
    <form className="panel stack" onSubmit={submit}><span className="eyebrow">PANEL KENDALI / 02</span><h2>Preferensi kerja</h2>
      <div className="pair"><label>Nama lengkap<input name="name" maxLength={150} defaultValue={p.full_name}/></label><label>Email kontak<input type="email" name="email" maxLength={254} defaultValue={p.email_contact}/></label></div>
      <div className="pair"><label>Nomor telepon<input type="tel" name="phone" maxLength={40} defaultValue={p.phone_number}/></label><label>URL portofolio<input type="url" name="portfolio" maxLength={1000} defaultValue={p.portfolio_url}/></label></div>
      <fieldset><legend>Mode kerja</legend><div className="checks">{["WFH / Remote","Hybrid","Onsite"].map(v => <label key={v}><input type="checkbox" name="mode" value={v} defaultChecked={p.work_modes.includes(v)}/>{v}</label>)}</div><small>Kosongkan untuk mencari semua mode kerja.</small></fieldset>
      <label>Posisi target<input name="roles" maxLength={1000} defaultValue={p.target_roles.join(", ")} placeholder="Frontend Developer, Data Analyst"/></label>
      <label>Lokasi atau negara<input name="locations" maxLength={1000} defaultValue={p.preferred_locations.join(", ")}/></label>
      <label>Gaji minimum per bulan (Rp)<input name="salary" type="number" step="1" min="0" max="100000000000" defaultValue={p.min_salary_idr}/><small>Jika diisi, hanya gaji rupiah yang bisa dibandingkan yang lolos.</small></label>
      <label>Kata kunci yang dihindari<input name="blacklist" maxLength={1000} defaultValue={p.excluded_keywords.join(", ")}/><small>Pisahkan beberapa pilihan dengan koma.</small></label>
      <label>Ambang skor konsultan: {threshold}%<input type="range" min="0" max="100" value={threshold} onChange={e => setThreshold(Number(e.target.value))}/></label>
      <label>Batas lamaran per hari (UTC)<input type="number" name="cap" required min={1} max={50} defaultValue={p.max_daily_applications}/></label>
      <label>Mode eksekusi Agen 3<select name="execution" defaultValue={p.applier_mode}><option value="copilot_approval">Minta persetujuan saya dulu (Co-Pilot)</option><option value="auto_email">Otomatis penuh (email)</option></select><small>Mode otomatis mengizinkan pengiriman CV dan surat ke email HR pada lowongan yang lolos. Tanpa pengirim terverifikasi, hasilnya tetap draf.</small></label>
      <Action icon={Save} type="submit" className="primary" disabled={w.busy}>Simpan preferensi</Action></form></div></>;
}

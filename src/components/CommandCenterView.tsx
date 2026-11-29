"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight, BookOpen, CheckCheck, Compass, FileText, ListFilter, Play, Plus, ScanSearch, Send } from "lucide-react";
import type { Agent, JobListing } from "@/types/career";
import type { ManualInput } from "@/lib/manual";
import { qualified } from "@/lib/matchingEngine";
import { Action, Dialog, Heading } from "./UI";
import type { Workbench } from "./useWorkbench";

export const agents = [
  {id:"scout",name:"Job Scout",verb:"lowongan ditemukan",icon:Compass},
  {id:"consultant",name:"Career Consultant",verb:"lowongan diaudit",icon:ScanSearch},
  {id:"applier",name:"Auto-Applier",verb:"paket lamaran",icon:Send},
] as const;
function Manual({w,close}:{w:Workbench;close:()=>void}) {
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();const f = new FormData(e.currentTarget);
    const field = (name:string) => String(f.get(name) ?? "");
    const data:ManualInput = {title:field("title"),company:field("company"),url:field("url"),description:field("description"),work_mode:field("mode"),location:field("location"),salary_text:field("salary"),hr_email:field("email")};
    if (await w.pipeline(data)) close();
  }
  return <Dialog title="Tambah Lowongan Manual" onClose={close}><form className="dialog-body stack" onSubmit={submit}>
    <p>Tempel isi iklan, termasuk jika tautannya memerlukan login. Filter preferensi Anda tetap berlaku.</p>
    <div className="pair"><label>Posisi<input required name="title" maxLength={200}/></label><label>Perusahaan<input required name="company" maxLength={200}/></label></div>
    <label>Tautan lowongan (opsional)<input name="url" type="url" maxLength={2000}/></label>
    <label>Deskripsi dan persyaratan<textarea required name="description" minLength={20} maxLength={16000} rows={4}/></label>
    <div className="pair"><label>Mode kerja<select name="mode"><option>WFH / Remote</option><option>Hybrid</option><option>Onsite</option></select></label><label>Lokasi<input required name="location" maxLength={200} placeholder="Contoh: Jakarta, Indonesia"/></label></div>
    <label>Gaji sesuai iklan (opsional)<input name="salary" maxLength={150}/></label><label>Email HR sesuai iklan (opsional)<input type="email" name="email" maxLength={254}/></label>
    {w.error && <p role="alert" className="error">{w.error}</p>}<Action type="submit" className="primary" icon={Plus} disabled={w.busy}>Simpan dan audit lowongan</Action>
  </form></Dialog>;
}
export default function CommandCenterView({w,openAudit,goProfile}:{w:Workbench;openAudit:(j:JobListing)=>void;goProfile:()=>void}) {
  const [manual,setManual] = useState(false);
  const {jobs,prefs,resume,applications,logs} = w.state;
  const best = jobs.filter(j => qualified(j,prefs) && ["qualified","queued"].includes(j.kanban_status)).sort((a,b) => b.match_score!-a.match_score!).slice(0,5);
  const metrics:Record<Agent,number> = {scout:jobs.length,consultant:jobs.filter(j => j.match_score !== null).length,applier:applications.length};
  return <><Heading kicker="BUKU KERJA / 01" title="Pusat 3 Agen">Temukan peluang, baca alasan kecocokannya, lalu tentukan langkah berikutnya.</Heading>
    <section className="command-strip"><div><span className="eyebrow"><span className="dot"/> KENDALI PENCARIAN</span><h2>Satu putaran, tiga langkah.</h2><p>{resume ? `CV aktif: ${resume.file_name}` : "Mulai dengan menyimpan CV di menu CV & Preferensi."}</p></div>
      <div className="stack"><Action icon={Play} className="primary" disabled={w.busy || !resume} onClick={() => void w.pipeline()}>{w.busy && w.active ? "Agen sedang bekerja…" : "Jalankan 3 Agen Sekarang"}</Action>
      <Action icon={Plus} disabled={w.busy} onClick={() => setManual(true)}>Tambah Lowongan Manual</Action></div></section>
    <div className="agent-grid" aria-live="polite">{agents.map(({id,name,verb,icon:Icon},i) => {
      const last = logs.find(l => l.agent_name === id);
      return <article className={`agent-card ${id}`} key={id}><div className="row-between"><span className="eyebrow">AGEN 0{i+1}</span><Icon size={25} aria-hidden="true"/></div><h2>{name}</h2><div className="metric tabular-metrics">{String(metrics[id]).padStart(2,"0")}</div><p>{verb}</p><div className="agent-note">{w.active === id ? "Sedang bekerja…" : last?.summary_message ?? "Siap untuk putaran pertama."}</div></article>;
    })}</div>
    <div className="bento"><section className="panel"><span className="eyebrow"><CheckCheck size={17}/> PILIHAN KONSULTAN</span><h2>Lowongan terbaik hari ini</h2>
      {best.length ? best.map(j => <div className="job-row" key={j.id}><span className="score-pill tabular-metrics">{j.match_score}%</span><div><h3>{j.title}</h3><p>{j.company} · {j.work_mode}</p></div><Action icon={ArrowRight} onClick={() => openAudit(j)}>Lihat audit</Action></div>) : <p className="empty">Belum ada lowongan di atas ambang {prefs.min_match_score}%. Jalankan agen atau tambahkan iklan manual.</p>}</section>
      <section className="panel profile-snapshot"><span className="eyebrow"><FileText size={17}/> PROFIL AKTIF</span><h2>{prefs.full_name || "Profil Anda"}</h2><p>{resume?.parsed_profile.summary || "Lengkapi profil agar konsultan dapat menilai kecocokan."}</p>
      <dl><dt>Mode kerja</dt><dd>{prefs.work_modes.join(", ") || "Semua"}</dd><dt>Ambang cocok</dt><dd className="tabular-metrics">{prefs.min_match_score}%</dd><dt>Batas harian</dt><dd>{prefs.max_daily_applications} lamaran</dd></dl><Action icon={ListFilter} onClick={goProfile}>Ubah preferensi</Action></section></div>
    <p className="footnote"><BookOpen size={17} aria-hidden="true"/> {w.preview ? "Edisi pratinjau · Seluruh lowongan di sini adalah contoh lokal." : "Sumber publik: Remotive dan Arbeitnow. Lowongan manual ditandai terpisah."}</p>
    {manual && <Manual w={w} close={() => setManual(false)}/>}</>;
}

"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, Check, ClipboardList, FileSearch, Info, Mail, NotebookPen } from "lucide-react";
import type { JobListing } from "@/types/career";
import { listingLink } from "@/lib/jobSources";
import { auditFingerprint, expired, isApplied } from "@/lib/radar";
import type { Workbench } from "./useWorkbench";
import { Action, Dialog } from "./UI";

const parts = [["Skill","skill",45],["Pengalaman","experience",25],["Preferensi","preferences",20],["Bahasa & lokasi","language_location",10]] as const;
export default function ConsultantReviewModal({j,w,close,prepare}:{j:JobListing;w:Workbench;close:()=>void;prepare:()=>void}) {
  const link = listingLink(j);
  const [signature,setSignature]=useState("");
  const {resume,prefs}=w.state;
  useEffect(()=>{
    let active=true;
    if(resume&&j.audit_key)auditFingerprint(j,resume,prefs).then(key=>{if(active)setSignature(key);}).catch(()=>{if(active)setSignature("");});
    return ()=>{active=false;};
  },[j,resume,prefs]);
  return <Dialog title="Audit kecocokan konsultan" onClose={close} wide><div className="audit-grid"><article className="stack">
    <span className="eyebrow"><ClipboardList size={17}/> DOSSIER LOWONGAN</span><h2>{j.title}</h2><p><strong>{j.company}</strong> · {j.location}</p>
    <dl><dt>Mode kerja</dt><dd>{j.work_mode}</dd><dt>Gaji</dt><dd>{j.salary_text}</dd><dt>Sumber</dt><dd>{j.source_name}</dd></dl>
    <h3>Deskripsi lowongan</h3><p className="prose">{j.description}</p>{link && !w.preview && !expired(j,Date.now(),prefs.time_zone) && <a className="btn" href={link} target="_blank" rel="noreferrer"><ArrowUpRight/>Buka lowongan di {j.source_name}</a>}
    </article><aside className="audit-result stack"><span className="eyebrow"><FileSearch size={17}/> HASIL AUDIT</span>
    <div><span className="metric tabular-metrics">{j.match_score === null ? "—" : `${j.match_score}%`}</span><p>{j.consultant_verdict} · Ambang {w.state.prefs.min_match_score}%</p></div>
    {j.match_parts&&<div><h3>Rincian skor</h3><dl className="parts">{parts.map(([label,key,weight])=><div key={key}><dt>{label} <span className="weight">bobot {weight}%</span></dt>
      <dd><span className="bar" aria-hidden="true"><span style={{width:`${j.match_parts![key]}%`}}/></span><strong className="tabular-metrics">{j.match_parts![key]}</strong></dd></div>)}</dl></div>}
    <div><h3>Alasan cocok</h3><p>{j.consultant_summary || "Lowongan ini belum diaudit."}</p></div>
    <div><h3><Check size={18}/> Skill yang dimiliki</h3><p>{j.matched_skills.join(", ") || "Belum teridentifikasi."}</p></div>
    <div><h3><Info size={18}/> Skill yang belum terbukti di CV</h3><p>{j.missing_skills.join(", ") || "Tidak ada yang teridentifikasi."}</p></div>
    <div><h3><NotebookPen size={18}/> Saran penyesuaian CV</h3><p>{j.cv_tips || "Tunggu hasil audit konsultan."}</p></div>
    <small>Skor = skill 45% + pengalaman 25% + preferensi 20% + bahasa dan lokasi 10%.</small>
    <p>{!resume?"CV opsional: simpan CV di menu CV & Preferensi hanya jika ingin membandingkan.":j.match_score!==null&&!j.audit_key&&j.audit_engine==="mesin lokal"?"Dinilai otomatis oleh mesin lokal saat tiga agen berjalan. Pilih Bandingkan untuk audit Gemini pada lowongan ini.":j.match_score!==null && (!j.audit_key||signature&&signature!==j.audit_key)?"Ini hasil audit sebelumnya. CV, iklan, atau preferensi bisa sudah berubah.":"Audit hanya untuk lowongan ini. Hasil yang sama dibaca dari simpanan tanpa kuota baru."}</p>
    {j.audit_engine&&<p>Mesin audit terakhir: {j.audit_engine}</p>}
    <Action icon={FileSearch} disabled={w.busy||!w.state.resume} onClick={()=>void w.doAgent("consultant",{jobId:j.id})}>Bandingkan dengan CV saya</Action>
    {(w.state.applications.some(a=>a.job_id===j.id)||!isApplied(j)&&j.decision!=="skipped"&&!expired(j,Date.now(),prefs.time_zone))&&
      <Action icon={Mail} className="primary" disabled={w.busy||!resume} onClick={prepare}>{w.state.applications.some(a=>a.job_id===j.id)?"Buka paket di Antrean Lamar":"Siapkan Lamaran dengan Agent 3"}</Action>}
    {w.notice&&<p role="status" className="notice">{w.notice}</p>}
    {w.error && <p role="alert" className="error">{w.error}</p>}</aside></div></Dialog>;
}

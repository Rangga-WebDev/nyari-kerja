"use client";
import { ArrowUpRight, Check, ClipboardList, FileSearch, Info, NotebookPen, Send } from "lucide-react";
import type { JobListing } from "@/types/career";
import { qualified, webUrl } from "@/lib/matchingEngine";
import type { Workbench } from "./useWorkbench";
import { Action, Dialog } from "./UI";

export default function ConsultantReviewModal({j,w,close}:{j:JobListing;w:Workbench;close:()=>void}) {
  const link = webUrl(j.external_url), ok = qualified(j,w.state.prefs);
  return <Dialog title="Audit kecocokan konsultan" onClose={close} wide><div className="audit-grid"><article className="stack">
    <span className="eyebrow"><ClipboardList size={17}/> DOSSIER LOWONGAN</span><h2>{j.title}</h2><p><strong>{j.company}</strong> · {j.location}</p>
    <dl><dt>Mode kerja</dt><dd>{j.work_mode}</dd><dt>Gaji</dt><dd>{j.salary_text}</dd><dt>Sumber</dt><dd>{j.source_name}</dd></dl>
    <h3>Deskripsi lowongan</h3><p className="prose">{j.description}</p>{link && !w.preview && <a className="btn" href={link} target="_blank" rel="noreferrer"><ArrowUpRight/>Buka sumber lowongan</a>}
    </article><aside className="audit-result stack"><span className="eyebrow"><FileSearch size={17}/> HASIL AUDIT</span>
    <div><span className="metric tabular-metrics">{j.match_score === null ? "—" : `${j.match_score}%`}</span><p>{j.consultant_verdict} · Ambang {w.state.prefs.min_match_score}%</p></div>
    <div><h3>Alasan cocok</h3><p>{j.consultant_summary || "Lowongan ini belum diaudit."}</p></div>
    <div><h3><Check size={18}/> Skill yang dimiliki</h3><p>{j.matched_skills.join(", ") || "Belum teridentifikasi."}</p></div>
    <div><h3><Info size={18}/> Skill yang kurang</h3><p>{j.missing_skills.join(", ") || "Tidak ada yang teridentifikasi."}</p></div>
    <div><h3><NotebookPen size={18}/> Saran penyesuaian CV</h3><p>{j.cv_tips || "Tunggu hasil audit konsultan."}</p></div>
    <small>Bobot: skill 45%, pengalaman 25%, preferensi 20%, bahasa dan lokasi 10%.</small>
    {["scouted","qualified","queued"].includes(j.kanban_status) && <Action icon={FileSearch} disabled={w.busy || !w.state.resume} onClick={() => void w.doAgent("consultant",{jobId:j.id})}>{j.match_score === null ? "Audit dengan Konsultan" : "Nilai ulang dengan CV aktif"}</Action>}
    {j.match_score !== null &&
      <Action icon={Send} className="primary" disabled={!ok || w.busy || j.kanban_status !== "qualified"} onClick={async () => {if (await w.doAgent("applier",{action:"prepare",jobId:j.id})) close();}}>Siapkan Lamaran dengan Agent 3</Action>}
    {w.error && <p role="alert" className="error">{w.error}</p>}</aside></div></Dialog>;
}

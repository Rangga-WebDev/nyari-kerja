"use client";
import { useState } from "react";
import { ArrowRight, Download, FileSearch, NotebookPen, Save, Search } from "lucide-react";
import { stages, type JobListing, type Stage } from "@/types/career";
import { csv, utcDay } from "@/lib/matchingEngine";
import { Action, Dialog, Heading } from "./UI";
import type { Workbench } from "./useWorkbench";

function Notes({j,w,close}:{j:JobListing;w:Workbench;close:()=>void}) {
  const [text,setText] = useState(j.user_notes);
  return <Dialog title="Catatan interview" onClose={close}><div className="dialog-body stack"><label>Catatan untuk {j.company}<textarea rows={6} maxLength={5000} value={text} onChange={e => setText(e.target.value)}/></label>
    <Action icon={Save} className="primary" disabled={w.busy} onClick={async () => {if (await w.changeJob(j,{user_notes:text})) close();}}>Simpan catatan</Action>{w.error && <p role="alert">{w.error}</p>}</div></Dialog>;
}
export default function KanbanTrackerView({w,openAudit}:{w:Workbench;openAudit:(j:JobListing)=>void}) {
  const [query,setQuery] = useState(""), [only,setOnly] = useState(""),[note,setNote] = useState<JobListing|null>(null);
  const jobs = w.state.jobs.filter(j => `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(query.toLowerCase()) && (!only || j.kanban_status === only));
  function download() {
    const text = csv([["Posisi","Perusahaan","Sumber","Tautan","Status","Skor","Waktu dilamar","Catatan"],...jobs.map(j => [j.title,j.company,j.source_name,j.external_url,stages[j.kanban_status],String(j.match_score ?? ""),w.state.applications.find(a => a.job_id === j.id)?.applied_at ?? "",j.user_notes])]);
    const url = URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a");a.href=url;a.download=`karirpilot-${utcDay()}.csv`;a.click();setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  const transitions:Record<Stage,[string,Stage|null]> = {scouted:["Tutup lowongan","closed"],qualified:["Siapkan lamaran",null],queued:["Tandai sudah dilamar",null],applied:["Pindah ke Interview","interview"],interview:["Tutup: Offer / Ditolak","closed"],closed:["Kembali ke Interview","interview"]};
  return <><Heading kicker="BUKU KERJA / 02" title="Pelacak Kerja">Ikuti setiap peluang. Pindahkan kartu dengan satu tombol, tanpa menyeretnya.</Heading>
    <div className="toolbar"><label><span><Search size={17}/> Cari lowongan</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Posisi, perusahaan, atau lokasi"/></label>
      <label>Tampilkan status<select value={only} onChange={e => setOnly(e.target.value)}><option value="">Semua status</option>{Object.entries(stages).map(([v,n]) => <option key={v} value={v}>{n}</option>)}</select></label><Action icon={Download} onClick={download}>Ekspor CSV</Action></div>
    <div className="board" aria-label="Papan enam status" tabIndex={0}>{(Object.keys(stages) as Stage[]).filter(s => !only || s === only).map((s,i) => {
      const cards = jobs.filter(j => j.kanban_status === s);const [label,next] = transitions[s];
      return <section className="lane" key={s}><span className="eyebrow">TAHAP 0{Object.keys(stages).indexOf(s)+1}</span><div className="lane-title"><h2>{stages[s]}</h2><span className="count">{cards.length}</span></div>
        {cards.length ? cards.map(j => <article className="ticket" key={j.id}><span className="eyebrow">{j.source_name}</span><h3>{j.title}</h3><p>{j.company}</p><p>{j.work_mode}</p><span className="score-pill">{j.match_score === null ? "Belum dinilai" : `Skor ${j.match_score}%`}</span>
          {j.user_notes && <p className="prose">{j.user_notes}</p>}<Action icon={FileSearch} onClick={() => openAudit(j)}>Lihat audit</Action>
          <Action icon={ArrowRight} className="primary" disabled={w.busy} onClick={() => void (next ? w.changeJob(j,{kanban_status:next}) : w.doAgent("applier",{action:s === "queued" ? "confirm" : "prepare",jobId:j.id}))}>{label}</Action>
          <Action icon={NotebookPen} className="quiet" onClick={() => setNote(j)}>Catatan interview</Action></article>) : <p className="empty">Belum ada kartu di tahap ini.</p>}
        <span className="lane-rule" aria-hidden="true">{String(i+1).padStart(2,"0")}</span></section>;
    })}</div>{note && <Notes j={note} w={w} close={() => setNote(null)}/>}</>;
}

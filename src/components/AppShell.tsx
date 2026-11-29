"use client";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Activity, BookOpen, ClipboardList, Compass, FileText, FlaskConical, LogOut, PanelLeft, RefreshCw, Send, ShieldCheck, Trash2 } from "lucide-react";
import type { WorkState } from "@/types/career";
import { Action, Brand, CopyButton, Dialog, Heading, stamp } from "./UI";
import CommandCenterView, { agents } from "./CommandCenterView";
import KanbanTrackerView from "./KanbanTrackerView";
import ConsultantReviewModal from "./ConsultantReviewModal";
import ProfilePreferencesView from "./ProfilePreferencesView";
import AutoApplierView from "./AutoApplierView";
import { useWorkbench } from "./useWorkbench";

const menus = [
  ["Pusat 3 Agen","Agen",Compass],["Pelacak Kerja (Kanban)","Pelacak",PanelLeft],["Antrean Lamar","Lamar",Send],
  ["CV & Preferensi","Profil",FileText],["Log Aktivitas","Log",Activity],
] as const;
const logStatus = {running:"Berjalan",completed:"Selesai",partial:"Sebagian",failed:"Gagal"};
export default function AppShell({session,sample,emailReady,migration,leave}:{session:Session|null;sample:WorkState|null;emailReady:boolean;migration:string;leave:()=>Promise<void>}) {
  const w = useWorkbench(session,sample), [page,setPage] = useState(0),[audit,setAudit] = useState(""),[exit,setExit] = useState(false);
  const [anchor,setAnchor] = useState(""),[focus,setFocus] = useState("");
  const main = useRef<HTMLElement>(null);
  const j = w.state.jobs.find(j => j.id === audit);
  useEffect(() => { if (anchor) { document.getElementById(anchor)?.scrollIntoView({block:"start"});setAnchor(""); } },[anchor,page]);
  function go(index:number,target="",keepNotice=false) {
    setPage(index);setAudit("");if (!keepNotice) w.setNotice("");main.current?.focus();window.scrollTo(0,0);setAnchor(target);
  }
  const goQueue = (id:string,keep=false) => { setFocus(id);go(2,id ? `kit-${id}` : "",keep); };
  async function prepareFor(id:string) { if (await w.prepare(id)) goQueue(id,true); }
  return <div className="shell"><aside className="sidebar"><Brand/><div className="sidebar-cap eyebrow">DAFTAR ISI</div>
    <nav aria-label="Navigasi utama">{menus.map(([name,,Icon],i) => <button key={name} onClick={() => go(i)} aria-current={page === i ? "page" : undefined}><Icon aria-hidden="true"/>{name}</button>)}</nav>
    <div className="sidebar-foot"><BookOpen size={23}/><span className="eyebrow">KARIRPILOT / EDISI 01</span><p>Buku kerja pencari kerja.</p></div></aside>
    <div className="desk"><header className="desk-head"><span className="eyebrow"><ClipboardList size={18}/> RUANG KERJA</span><span className="status-chip">{w.preview ? <FlaskConical size={17}/> : <ShieldCheck size={17}/>} {w.preview ? "Pratinjau lokal" : "Akun pribadi"}</span>
      <Action icon={w.preview ? Trash2 : LogOut} disabled={w.busy} onClick={() => setExit(true)}>{w.preview ? "Hapus pratinjau" : "Keluar"}</Action></header>
    <main id="utama" ref={main} tabIndex={-1} className="desk-body">
      {w.error && <div className="error" role="alert">{w.error}</div>}{w.notice && <div className="notice" role="status">{w.notice}</div>}
      {w.error.includes("supabase_daily.sql")&&<div className="panel stack mb"><h2>Perbarui database Anda</h2><p>Salin migrasi, tempel di Supabase → SQL Editor → New query, lalu jalankan. CV, lowongan, dan riwayat tetap tersimpan.</p><CopyButton value={migration} label="Salin supabase_daily.sql"/></div>}
      {w.loading ? <p role="status">Memuat ruang kerja…</p> : !w.loaded ? <Action icon={RefreshCw} onClick={() => void w.execute(w.refresh)}>Coba muat data kembali</Action> : <>
      {page === 0 && <CommandCenterView w={w} openAudit={j => setAudit(j.id)} goWatches={()=>go(3,"pantauan")} goCV={()=>go(3)} goQueue={id=>goQueue(id)}/>}
      {page === 1 && <KanbanTrackerView w={w} openAudit={j => setAudit(j.id)} prepare={prepareFor}/>}
      {page === 2 && <AutoApplierView w={w} focus={focus} goCV={()=>go(3)}/>}
      {page === 3 && <ProfilePreferencesView w={w} emailReady={emailReady}/>}
      {page === 4 && <><Heading kicker="BUKU KERJA / 05" title="Log Aktivitas">Waktu, jumlah, dan hasil tiap langkah agen. Menampilkan aktivitas terbaru.</Heading>
        <section className="panel">{w.state.logs.length ? <ol className="log-list">{w.state.logs.map(l => <li key={l.id}><div><span className="eyebrow">{agents.find(a => a.id === l.agent_name)?.name}</span><p>{l.summary_message}</p><span>{l.items_processed} diproses · {logStatus[l.status]}</span></div><time dateTime={l.created_at}>{stamp(l.created_at)}</time></li>)}</ol> : <p>Belum ada aktivitas. Buka Pusat 3 Agen untuk mulai mencari.</p>}</section></>}</>}
    </main></div>
    <nav className="bottom-nav" aria-label="Navigasi seluler">{menus.map(([name,short,Icon],i) => <button key={name} aria-label={name} aria-current={page === i ? "page" : undefined} onClick={() => go(i)}><Icon aria-hidden="true"/>{short}</button>)}</nav>
    {j && <ConsultantReviewModal j={j} w={w} close={() => setAudit("")} prepare={() => void prepareFor(j.id)}/>}
    {exit && <Dialog title={w.preview ? "Hapus sesi pratinjau?" : "Keluar dari ruang kerja?"} onClose={() => setExit(false)}><div className="dialog-body stack"><p>{w.preview ? "Draf dan kartu contoh di tab ini akan dihapus. Data akun nyata tidak terpengaruh." : "Data yang telah disimpan tetap tersedia saat Anda masuk kembali."}</p><Action className="primary" icon={w.preview ? Trash2 : LogOut} onClick={async () => {setExit(false);await w.execute(leave);}}>{w.preview ? "Hapus dan kembali ke setup" : "Ya, keluar"}</Action></div></Dialog>}</div>;
}

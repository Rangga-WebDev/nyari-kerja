"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Bell, Bookmark, BookOpen, CheckCheck, CircleCheck, CircleDashed, CircleExclamationPoint, CircleSlash, Compass, ExternalLink, Eye, FileSearch, ListFilter, LoaderCircle, Play, Plus, ScanSearch, Send, SlidersHorizontal, Undo2, X } from "lucide-react";
import type { JobApplication, JobListing } from "@/types/career";
import type { ManualInput } from "@/lib/manual";
import { dayAt, dueSoon, expired, feedPreferences, isApplied, keyRequirements, linksOf, ranked, reminderDate } from "@/lib/radar";
import { listingLink, portalSearch, sourceSites } from "@/lib/jobSources";
import { validEmail } from "@/lib/matchingEngine";
import { bands, bandText } from "@/lib/pipeline";
import { Action, Dialog, Heading, SourceCredit, stamp } from "./UI";
import type { StepStatus, Workbench } from "./useWorkbench";

export const agents = [
  {id:"scout",name:"Job Scout",description:"Mencari lowongan dari tujuh sumber sesuai pantauan, menyaring, dan menyatukan iklan ganda. Tanpa AI.",icon:Compass},
  {id:"consultant",name:"Career Consultant",description:"Menilai lowongan baru terhadap CV Anda (skor 0–100%) dan meloloskan yang mencapai ambang.",icon:ScanSearch},
  {id:"applier",name:"Auto-Applier",description:"Menyusun surat dan jawaban HR untuk lowongan yang lolos, lalu mengirim email atau menyiapkan Lamar 1-Klik.",icon:Send},
] as const;
const statuses={running:"Sedang bekerja",completed:"Selesai",partial:"Sebagian selesai",failed:"Perlu diperiksa"};
const stepNames:Record<StepStatus,string>={waiting:"Menunggu",running:"Sedang bekerja",done:"Selesai",failed:"Perlu diperiksa",skipped:"Dilewati"};
const stepIcons={waiting:CircleDashed,running:LoaderCircle,done:CircleCheck,failed:CircleExclamationPoint,skipped:CircleSlash};
type Kit={a:JobApplication;j:JobListing};
function openKits(w:Workbench) {
  return w.state.applications.map(a=>({a,j:w.state.jobs.find(j=>j.id===a.job_id)}))
    .filter((r):r is Kit=>!!r.j&&r.a.delivery_status!=="sent"&&!isApplied(r.j)&&r.j.decision!=="skipped")
    .sort((x,y)=>(y.j.match_score??-1)-(x.j.match_score??-1));
}
function Autopilot({w,kits,goQueue}:{w:Workbench;kits:number;goQueue:(id:string)=>void}) {
  const {prefs:p,resume}=w.state,running=w.busy&&!!w.steps&&Object.values(w.steps).some(s=>s.status==="running");
  return <section className="autopilot mb" aria-labelledby="autopilot-title"><div className="stack">
      <span className="eyebrow"><span className="dot"/> AUTOPILOT SATU KLIK</span><h2 id="autopilot-title">Jalankan 3 Agen Sekarang</h2>
      <p>Job Scout mencari → Career Consultant menilai dengan CV{p.ai_budget?` (Gemini untuk maksimal ${p.ai_budget} lowongan teratas)`:" memakai mesin lokal"} → Auto-Applier menyiapkan hingga {p.max_daily_applications} paket per hari{p.ai_budget?` (Gemini untuk maksimal ${p.ai_budget} surat)`:""}{p.applier_mode==="auto_email"?" dan langsung mengirim email bila alamat HR tersedia":", lalu menunggu persetujuan Anda"}.</p>
      {!resume&&<p><strong>Belum ada CV:</strong> hanya Job Scout yang dapat bekerja sampai CV disimpan.</p>}</div>
    <div className="stack autopilot-actions"><Action icon={running?LoaderCircle:Play} className="primary" disabled={w.busy} onClick={()=>void w.autopilot()}>{running?"Agen sedang bekerja…":"Jalankan 3 Agen Sekarang"}</Action>
      {kits>0&&<Action icon={Send} onClick={()=>goQueue("")}>Buka Antrean Lamar ({kits} siap)</Action>}</div>
    {w.steps&&<ol className="stepper" aria-live="polite" aria-label="Kemajuan tiga agen">{agents.map(({id,name})=>{
      const step=w.steps![id],Icon=stepIcons[step.status];
      return <li key={id} data-status={step.status}><Icon aria-hidden="true" size={24}/><div><strong>{name} · {stepNames[step.status]}</strong><p>{step.text}</p></div></li>;
    })}</ol>}</section>;
}
function AgentTeam({w,kits,goCV,goQueue}:{w:Workbench;kits:number;goCV:()=>void;goQueue:(id:string)=>void}) {
  const {jobs,applications,prefs:p,resume,logs}=w.state,today=dayAt(Date.now(),p.time_zone);
  const b=bands(jobs.filter(j=>j.match_score!==null).map(j=>j.match_score!),p.min_match_score);
  const used=applications.filter(a=>a.agent_day===today&&a.agent_slot!=null).length;
  const metrics={scout:[jobs.filter(j=>dayAt(j.created_at,p.time_zone)===today).length,"lowongan baru hari ini"],consultant:[b.top,`lolos ambang ${p.min_match_score}%`],applier:[kits,"paket siap dilamar"]} as const;
  const notes={scout:`${jobs.length} lowongan di pelacak.`,consultant:b.top+b.mid+b.low?bandText(b):"Belum ada lowongan yang dinilai.",
    applier:`Kuota agen hari ini ${used}/${p.max_daily_applications} · ${p.applier_mode==="auto_email"?"Otomatis penuh (email)":"Co-Pilot (minta persetujuan)"}`};
  return <section className="agent-team mb" aria-labelledby="team-title"><h2 id="team-title">Tiga agen pendamping Anda</h2>
    <div className="agent-grid">{agents.map(({id,name,description,icon:Icon},i)=>{
      const last=logs.find(l=>l.agent_name===id);
      return <article className={`agent-card ${id}`} key={id}><div className="row-between"><span className="eyebrow">AGEN 0{i+1}</span><Icon size={24} aria-hidden="true"/></div>
        <h3>{name}</h3><p>{description}</p><p className="metric tabular-metrics">{metrics[id][0]}<span className="metric-label">{metrics[id][1]}</span></p>
        <div className="agent-note"><strong>{notes[id]}</strong><p>{w.active===id?"Sedang bekerja…":last?`${statuses[last.status]} · ${stamp(last.created_at)}`:"Belum dijalankan"}</p></div>
        <div className="action-group">
          {id==="scout"&&<Action icon={Compass} disabled={w.busy} onClick={()=>void w.scan()}>Perbarui lowongan</Action>}
          {id==="consultant"&&<>{resume&&<Action icon={ScanSearch} disabled={w.busy} onClick={()=>void w.doAgent("consultant",{action:"batch"})}>Nilai lowongan baru</Action>}
            <Action icon={FileSearch} onClick={goCV}>Buka meja konsultasi CV</Action></>}
          {id==="applier"&&<>{resume&&<Action icon={Send} disabled={w.busy} onClick={()=>void w.doAgent("applier",{action:"run"})}>Siapkan paket lamaran</Action>}
            <Action icon={ArrowRight} onClick={()=>goQueue("")}>Buka Antrean Lamar</Action></>}</div></article>;
    })}</div></section>;
}
function Bento({w,kits,goQueue,goCV}:{w:Workbench;kits:Kit[];goQueue:(id:string)=>void;goCV:()=>void}) {
  const {prefs:p,resume}=w.state,watch=feedPreferences(p);
  return <div className="bento mb"><section className="panel" aria-labelledby="ready-title"><span className="eyebrow">SIAP DILAMAR</span><h2 id="ready-title">Lowongan terbaik untuk dilamar</h2>
      {kits.length?<ul>{kits.slice(0,5).map(({a,j})=><li key={a.id} className="job-row"><div><strong>{j.title}</strong><p>{j.company} · {validEmail(j.hr_email)?"email HR tersedia":"lewat portal"}</p></div>
        <span className="score-pill">{j.match_score===null?"Belum dinilai":`Skor ${j.match_score}%`}</span><Action icon={Send} onClick={()=>goQueue(j.id)}>Lamar di Antrean</Action></li>)}</ul>:
        <p>Belum ada paket lamaran. Tekan Jalankan 3 Agen Sekarang, atau pilih Siapkan Lamaran dengan Agent 3 pada detail lowongan.</p>}</section>
    <section className="panel" aria-labelledby="active-title"><span className="eyebrow">PROFIL & PREFERENSI AKTIF</span><h2 id="active-title">Setelan yang dipakai agen</h2>
      <dl><dt>CV</dt><dd>{resume?.file_name??"Belum ada CV aktif"}</dd><dt>Posisi</dt><dd>{watch.target_roles.join(", ")||"Semua posisi"}</dd>
        <dt>Wilayah</dt><dd>{watch.preferred_locations.join(", ")||"Semua wilayah"} · {p.work_modes.join(", ")||"semua mode kerja"}</dd>
        <dt>Ambang</dt><dd>Skor minimal {p.min_match_score}%</dd><dt>Agen 3</dt><dd>{p.applier_mode==="auto_email"?"Otomatis penuh (email)":"Co-Pilot"} · maksimal {p.max_daily_applications} per hari</dd>
        <dt>Gemini</dt><dd>{p.ai_budget?`Maksimal ${p.ai_budget} per agen per jalan`:"Nonaktif, mesin lokal"}</dd>
        <dt>Email</dt><dd>{w.channel.ready?(w.preview?"Simulasi pratinjau":`Gmail ${w.channel.address}`):"Belum aktif; Lamar 1-Klik tetap tersedia"}</dd></dl>
      <Action icon={SlidersHorizontal} onClick={goCV}>Ubah CV & Preferensi</Action></section></div>;
}
function Manual({w,close,onSaved}:{w:Workbench;close:()=>void;onSaved:()=>void}) {
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();const f = new FormData(e.currentTarget);
    const field = (name:string) => String(f.get(name) ?? "");
    const data:ManualInput = {title:field("title"),company:field("company"),url:field("url"),description:field("description"),work_mode:field("mode"),location:field("location"),salary_text:field("salary"),hr_email:field("hr").trim(),deadline_at:field("deadline")?new Date(field("deadline")).toISOString():""};
    if (await w.addManual(data)) onSaved();
  }
  return <Dialog title="Tambah Lowongan Manual" onClose={close}><form className="dialog-body stack" onSubmit={submit}>
    <p>Tempel iklan dari JobStreet, Glints, LinkedIn, atau job alert Anda. Agen menyimpannya, menilai dengan CV, lalu menyiapkan paket lamaran bila lolos ambang. Tidak ada yang dikirim dari formulir ini.</p>
    <div className="pair"><label>Posisi<input required name="title" maxLength={200}/></label><label>Perusahaan<input required name="company" maxLength={200}/></label></div>
    <label>Tautan lowongan (opsional)<input name="url" type="url" maxLength={2000}/></label>
    <label>Deskripsi dan persyaratan<textarea required name="description" minLength={20} maxLength={16000} rows={4}/></label>
    <label>Email HR untuk lamaran (opsional)<input name="hr" type="email" maxLength={254} placeholder="Contoh: rekrutmen@perusahaan.co.id"/><small>Jika kosong, alamat yang diminta iklan (misalnya “kirim CV ke …”) dibaca otomatis.</small></label>
    <div className="pair"><label>Mode kerja<select name="mode"><option>WFH / Remote</option><option>Hybrid</option><option>Onsite</option></select></label><label>Lokasi<input required name="location" maxLength={200} placeholder="Contoh: Jakarta, Indonesia"/></label></div>
    <label>Gaji sesuai iklan (opsional)<input name="salary" maxLength={150}/></label><label>Tenggat menurut iklan (opsional, waktu perangkat)<input type="datetime-local" name="deadline"/></label>
    {w.error && <p role="alert" className="error">{w.error}</p>}<Action type="submit" className="primary" icon={Plus} disabled={w.busy}>Simpan, nilai & siapkan</Action>
  </form></Dialog>;
}
const freshNames={published:"Terbit hari ini",discovered:"Baru ditemukan hari ini",older:"Ditemukan sebelumnya"};
type Row=ReturnType<typeof ranked>[number];
function RadarCard({row,w,openAudit}:{row:Row;w:Workbench;openAudit:(j:JobListing)=>void}) {
  const {j,analysis,fresh}=row,zone=w.state.prefs.time_zone,link=listingLink(j);
  const seen=()=>{if(!j.seen_at)void w.markSeen([j.id]);};
  const date=(v:string)=>new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeZone:zone}).format(new Date(v));
  const [reminder,setReminder]=useState(j.reminder_on??"");
  const requirements=keyRequirements(j.description);
  return <article className="radar-card panel stack"><div className="row-between"><span className="eyebrow">{freshNames[fresh]}</span><span className="folio">{j.seen_at?"Dibaca":"Belum dibaca"}</span></div>
    <div><h2 data-radar-id={j.id}>{j.title}</h2><p><strong>{j.company}</strong> · {j.work_mode} · {j.location}</p></div>
    {j.match_score!==null&&<span className="score-pill self-start">Skor konsultan {j.match_score}% · {j.consultant_verdict}</span>}
    <p><strong>Gaji:</strong> {j.salary_text}. <strong>Terbit:</strong> {j.published_at?date(j.published_at):j.published_on?`${j.published_on} menurut sumber (zona tidak dicantumkan)`:"tanggal tidak tersedia"}. <strong>Ditemukan:</strong> {date(j.created_at)}.</p>
    <p className="radar-reason"><strong>{analysis.geo.kind==="eligible"?"Wilayah sesuai":analysis.geo.kind==="restricted"?"Wilayah dibatasi":"Periksa lokasi"}</strong> · {analysis.reasons.join(" · ")}</p>
    <div><strong>Syarat dari iklan</strong>{requirements.length?<ul className="list-disc pl-5">{requirements.map(line=><li key={line}>{line}</li>)}</ul>:<p>Syarat khusus tidak teridentifikasi; baca deskripsi lengkap di detail.</p>}</div>
    <p>Sumber: {linksOf(j).map((l,i)=><span key={`${l.source_name}:${l.external_url}`}>{i>0?" · ":""}<SourceCredit job={l} preview={w.preview}/></span>)}{j.deadline_at||j.deadline_on?` · Tenggat: ${j.deadline_at?date(j.deadline_at):j.deadline_on}`:""}{expired(j,Date.now(),zone)?" · Lowongan kedaluwarsa":""}</p>
    <div className="action-group">
      {link && !expired(j,Date.now(),zone) && (w.preview?<Action icon={ExternalLink} className="primary" onClick={()=>{seen();w.setNotice("Pratinjau: iklan asli tidak dibuka. Status lamaran tidak berubah.");}}>Buka & Lamar Sendiri</Action>:<a className="btn primary" href={link} target="_blank" rel="noreferrer" onClick={seen}><ExternalLink aria-hidden="true"/>Buka & Lamar Sendiri</a>)}
      {j.decision!=="saved" && <Action icon={Bookmark} disabled={w.busy} onClick={()=>void w.changeJob(j,{decision:"saved",seen_at:new Date().toISOString()})}>Simpan</Action>}
      {j.decision!=="skipped" ? <Action icon={X} disabled={w.busy} onClick={()=>void w.changeJob(j,{decision:"skipped",seen_at:new Date().toISOString()})}>Lewati</Action>:<Action icon={Undo2} disabled={w.busy} onClick={()=>void w.changeJob(j,{decision:"new"})}>Pulihkan</Action>}
      <Action icon={FileSearch} onClick={()=>{seen();openAudit(j);}}>Lihat detail & CV</Action></div>
    {j.decision==="saved" && <div className="reminder-bar"><label>Pengingat pribadi<input type="date" value={reminder} onChange={e=>setReminder(e.target.value)}/></label><Action icon={Bell} disabled={w.busy||reminder===(j.reminder_on??"")} onClick={()=>void w.changeJob(j,{reminder_on:reminder||null})}>Simpan pengingat</Action>
      {!isApplied(j)&&<Action icon={CheckCheck} disabled={w.busy} onClick={()=>void w.changeJob(j,{kanban_status:"applied"})}>Saya sudah melamar</Action>}</div>}
  </article>;
}
export default function CommandCenterView({w,openAudit,goWatches,goCV,goQueue}:{w:Workbench;openAudit:(j:JobListing)=>void;goWatches:()=>void;goCV:()=>void;goQueue:(id:string)=>void}) {
  const [manual,setManual]=useState(false),[tab,setTab]=useState("today"),[area,setArea]=useState("main"),[limit,setLimit]=useState(5),[unread,setUnread]=useState(false),[now,setNow]=useState(()=>Date.now());
  const {jobs,prefs,logs}=w.state,latest=logs.find(l=>l.run_kind==="scan"),latestGood=logs.find(l=>l.run_kind==="scan"&&["completed","partial"].includes(l.status));
  const current=useRef(w);current.current=w;
  const tried=useRef(0);
  useEffect(()=>{
    const tick=()=>{const t=Date.now();setNow(t);const v=current.current;if(document.hidden||v.busy||t-tried.current<600000)return;
      const last=v.state.logs.find(l=>l.run_kind==="scan"&&["completed","partial"].includes(l.status));
      if(!last||t-Date.parse(last.created_at)>=6*3600000||dayAt(t,v.state.prefs.time_zone)!==dayAt(last.created_at,v.state.prefs.time_zone)){tried.current=t;void v.scan();}};
    tick();const timer=setInterval(tick,60000);document.addEventListener("visibilitychange",tick);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[]);
  const ordered=useMemo(()=>ranked(jobs,prefs,now),[jobs,prefs,now]);
  const active=ordered.filter(({j,analysis})=>!analysis.reject&&!isApplied(j)&&(j.decision??"new")==="new");
  const due=jobs.filter(j=>dueSoon(j,prefs.time_zone,now));
  const inbox=tab!=="saved"&&tab!=="skipped";
  const selected=(tab==="saved"?ordered.filter(({j})=>j.decision==="saved"):tab==="skipped"?ordered.filter(({j})=>j.decision==="skipped"):
    active.filter(r=>(tab==="all"||(tab==="today"?r.fresh!=="older":r.fresh===tab))&&(area==="any"||(area==="main"?r.analysis.geo.kind!=="restricted":r.analysis.geo.kind===area))))
    .filter(({j})=>!unread||!j.seen_at);
  const visible=selected.slice(0,limit);
  const grid=useRef<HTMLDivElement>(null),unseenIds=visible.filter(r=>!r.j.seen_at).map(r=>r.j.id).join(",");
  useEffect(()=>{
    if(unread||!unseenIds||!grid.current||typeof IntersectionObserver==="undefined")return;
    const ids=new Set(unseenIds.split(",")),inView=new Map<string,number>(),since=Date.now();
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){const id=(entry.target as HTMLElement).dataset.radarId!;
        if(entry.isIntersecting&&entry.intersectionRatio>=0.5)inView.set(id,Date.now());else inView.delete(id);}
    },{threshold:0.5});
    grid.current.querySelectorAll<HTMLElement>("[data-radar-id]").forEach(el=>{if(ids.has(el.dataset.radarId!))observer.observe(el);});
    const timer=setInterval(()=>{
      if(document.hidden||document.querySelector("dialog[open]")){for(const id of inView.keys())inView.set(id,Date.now());return;}
      const read=[...inView].filter(([,at])=>Date.now()-Math.max(since,at)>=1500).map(([id])=>id);
      if(read.length){for(const id of read)inView.delete(id);void w.markSeen(read);}
    },1000);
    return ()=>{observer.disconnect();clearInterval(timer);};
  },[unread,unseenIds,w.markSeen]);
  const role=feedPreferences(prefs).target_roles[0]??"",kits=openKits(w);
  return <><Heading kicker={`PUSAT KENDALI / ${dayAt(now,prefs.time_zone)} · ${prefs.time_zone}`} title="Pusat 3 Agen">Satu tombol menjalankan pencarian, penilaian CV, dan persiapan lamaran secara berurutan. Pencarian dan penyaringan tidak memakai kuota AI.</Heading>
    <Autopilot w={w} kits={kits.length} goQueue={goQueue}/>
    <AgentTeam w={w} kits={kits.length} goCV={goCV} goQueue={goQueue}/>
    <Bento w={w} kits={kits} goQueue={goQueue} goCV={goCV}/>
    <div className="section-rule"><h2>Temuan Job Scout hari ini</h2></div>
    <section className="command-strip"><div><span className="eyebrow"><span className="dot"/> {w.preview?"EDISI CONTOH":"PANTAUAN PRIBADI"}</span><h3>{active.filter(r=>r.fresh==="published"&&r.analysis.geo.kind!=="restricted").length} terbit hari ini</h3>
      <p>{active.filter(r=>r.fresh==="discovered"&&r.analysis.geo.kind!=="restricted").length} lainnya baru ditemukan hari ini, bukan berarti baru diterbitkan.</p>
      <p>{latestGood?`Terakhir diperiksa: ${new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeStyle:"short",timeZone:prefs.time_zone}).format(new Date(latestGood.created_at))}.`:"Belum ada hasil pemantauan."} Tanpa CV pun bisa mencari.</p></div>
      <Action icon={ListFilter} onClick={goWatches}>Atur pantauan</Action></section>
    {!!due.length && <section className="notice mt-4"><h2>Pengingat tenggat</h2>{due.map(j=><p key={j.id}>{j.title} · {j.company} · {reminderDate(j,prefs.time_zone)}</p>)}<Action icon={Bell} onClick={()=>{setTab("saved");setUnread(false);}}>Lihat simpanan</Action></section>}
    <div className="toolbar radar-toolbar"><label>Daftar peluang<select value={tab} onChange={e=>{setTab(e.target.value);setLimit(5);}}><option value="today">Hari ini</option><option value="published">Hanya terbit hari ini</option><option value="discovered">Baru ditemukan hari ini (lainnya)</option><option value="all">Semua tanggal</option><option value="saved">Disimpan</option><option value="skipped">Dilewati</option></select></label>
    {inbox&&<label>Kelayakan wilayah<select value={area} onChange={e=>{setArea(e.target.value);setLimit(5);}}><option value="main">Sesuai atau perlu diperiksa</option><option value="eligible">Wilayah sesuai</option><option value="unknown">Lokasi belum jelas</option><option value="restricted">Wilayah dibatasi</option><option value="any">Semua wilayah</option></select></label>}
    <Action icon={Eye} aria-pressed={unread} onClick={()=>setUnread(!unread)}>Hanya belum dibaca</Action><Action icon={Plus} disabled={w.busy} onClick={()=>setManual(true)}>Tambah Lowongan Manual</Action></div>
    <div className="row-between mb"><span className="eyebrow">PILIHAN UNTUK ANDA · {visible.length} DARI {selected.length}</span>{visible.some(r=>!r.j.seen_at)&&<Action icon={CheckCheck} onClick={()=>void w.markSeen(visible.map(r=>r.j.id))}>Tandai daftar ini dibaca</Action>}</div>
    <div ref={grid} className="radar-grid">{visible.map(r=><RadarCard key={r.j.id} row={r} w={w} openAudit={openAudit}/>)}</div>
    {!visible.length&&<div className="panel empty"><h2>Belum ada peluang dalam pilihan ini</h2><p>{latest?.summary_message??"Radar belum memeriksa sumber. Perbarui lowongan atau tambahkan iklan sendiri."}</p><p>Coba Semua tanggal, periksa filter wilayah, atau ubah pantauan. Iklan lama tidak ditampilkan sebagai terbit hari ini.</p></div>}
    {selected.length>limit&&<Action icon={ArrowRight} onClick={()=>setLimit(limit+20)}>Tampilkan lebih banyak</Action>}
    <details className="panel mt-4"><summary className="min-h-12 cursor-pointer content-center font-semibold">Jangkauan Job Scout dan portal lain</summary>
      <div className="stack mt-3"><p><strong>Sumber otomatis:</strong> {Object.entries(sourceSites).map(([name,href],i) => <span key={name}>{i > 0 && ", "}{w.preview ? name : <a href={href} target="_blank" rel="noreferrer">{name}</a>}</span>)}. Lever membaca papan GoTo Group dan Greenhouse membaca papan Xendit secara bawaan. Lihat jumlah yang sesuai dari tiap sumber di Log Aktivitas.</p>
      <p><strong>Portal manual:</strong> aktifkan job alert resmi pada portal pilihan, lalu gunakan <strong>Tambah Lowongan Manual</strong>. Agen menilai dan menyiapkan paketnya; Anda melamar dengan Lamar 1-Klik. KarirPilot tidak membaca kotak masuk Anda dan tidak melewati login atau CAPTCHA.</p>
      <div className="action-group">{portalSearch(role).map(({name,href}) => w.preview ?
        <Action key={name} icon={ExternalLink} disabled>Buka {name}</Action> :
        <a key={name} className="btn" href={href} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true"/>Buka {name}</a>)}</div>
      {w.preview && <p className="footnote"><BookOpen size={17} aria-hidden="true"/>Pratinjau hanya memakai lowongan contoh; tidak menghubungi portal.</p>}</div></details>
    {manual && <Manual w={w} close={() => setManual(false)} onSaved={()=>{setManual(false);setTab("saved");setUnread(false);setLimit(5);}}/>}</>;
}

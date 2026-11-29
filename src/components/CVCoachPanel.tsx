"use client";
import { useState, type FormEvent } from "react";
import { CheckCheck, NotebookPen, RotateCw, Save, ScanSearch } from "lucide-react";
import { profileFacts, profileLabels, profileLists } from "@/lib/cvCoach";
import type { CVAdvice, Resume, ResumeProfile } from "@/types/career";
import { Action, Dialog } from "./UI";
import type { Workbench } from "./useWorkbench";

type Edit = { profile:ResumeProfile; proposed:boolean; revision:string|null };
function ProfileEditor({edit,cv,w,close}:{edit:Edit;cv:Resume;w:Workbench;close:()=>void}) {
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget),value=(k:keyof ResumeProfile)=>String(form.get(k)??"");
    const profile={...edit.profile,summary:value("summary")};
    for(const key of profileLists)profile[key]=value(key).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(await w.correctProfile(cv.id,edit.revision,profile))close();
  }
  return <Dialog title={edit.proposed?"Periksa usulan sebelum menyimpan":"Koreksi profil CV"} onClose={close}>
    <form className="dialog-body stack" onSubmit={submit}><p>Periksa keenam bagian. Hanya profil KarirPilot yang berubah setelah disimpan, bukan PDF atau teks asli.</p>
    <label>Ringkasan profil<textarea name="summary" defaultValue={edit.profile.summary} rows={3} maxLength={500}/></label>
    {profileLists.map(k=><label key={k}>{profileLabels[k]} (satu per baris)<textarea name={k} defaultValue={edit.profile[k].join("\n")} rows={k==="experience"?4:2}/></label>)}
    {w.error&&<p role="alert" className="error">{w.error}</p>}
    <Action icon={Save} type="submit" className="primary" disabled={w.busy}>Simpan koreksi profil</Action></form></Dialog>;
}
function AdviceList({items}:{items:CVAdvice[]}) {
  return <ol className="coach-notes">{items.map((item,i)=><li key={`${item.field}-${i}`}><strong>{profileLabels[item.field]}</strong>
    {item.quote?<blockquote>“{item.quote}”</blockquote>:<p className="footnote">Belum ada kutipan untuk bagian ini.</p>}<p>{item.advice}</p></li>)}</ol>;
}
export default function CVCoachPanel({cv,w}:{cv:Resume;w:Workbench}) {
  const review=cv.parsed_profile._review;
  const [target,setTarget]=useState(review?.target??w.state.prefs.target_roles[0]??""),[edit,setEdit]=useState<Edit|null>(null);
  const run=(retryLocal=false)=>w.doAgent("consultant",{action:"review-cv",resumeId:cv.id,target,consent:true,retryLocal});
  const startEdit=(proposed:boolean)=>setEdit({proposed,revision:cv.parsed_profile._rev??null,profile:proposed&&review?review.suggested:profileFacts(cv.parsed_profile)});
  return <section className="panel stack mb" aria-label="Konsultasi CV"><div><span className="eyebrow"><ScanSearch size={17}/> AGEN 02 / CAREER CONSULTANT</span><h2>Meja konsultasi CV</h2><p>{cv.file_name} · Periksa kekuatan, bagian yang belum jelas, dan usulan ringkasan berdasarkan isi CV Anda.</p></div>
    <label>Fokus posisi untuk ulasan (opsional)<input maxLength={100} value={target} onChange={e=>setTarget(e.target.value)} placeholder="Contoh: Staf administrasi"/></label>
    <p>{w.preview?"Pratinjau memakai mesin lokal, tanpa menghubungi Gemini.":"Dengan memilih Tinjau CV saya, Anda mengizinkan cuplikan ringkasan, keahlian, pengalaman, pendidikan dan bahasa diproses oleh Gemini bila tersedia. PDF, daftar portofolio dan teks mentah tidak dikirim."} Ulasan terakhir untuk CV dan fokus yang sama bisa dibuka tanpa panggilan baru.</p>
    <div className="action-group"><Action icon={ScanSearch} className="primary" disabled={w.busy} onClick={()=>void run()}>{w.active==="consultant"?"Konsultan sedang membaca…":"Tinjau CV saya"}</Action>
    <Action icon={NotebookPen} disabled={w.busy} onClick={()=>startEdit(false)}>Koreksi profil sendiri</Action></div>
    {review&&<><div className="section-rule"><h3>Ulasan: {review.target||"CV umum"}</h3><span className="score-pill">{review.engine}</span></div>
      <div className="coach-columns"><div><h3>Kekuatan dengan bukti</h3>{review.highlights.length?<AdviceList items={review.highlights}/>:<p>Belum cukup bukti untuk menyimpulkan kekuatan.</p>}</div>
      <div><h3>Prioritas perbaikan</h3><AdviceList items={review.priorities}/></div></div>
      <div className="radar-reason"><h3>Usulan ringkasan</h3><p>{review.suggested.summary||"Belum ada fakta yang cukup. Isi ringkasan sendiri melalui editor."}</p></div>
      {review.suggested.skills.some(s=>!cv.parsed_profile.skills.includes(s))&&<p><strong>Keahlian tambahan yang terbaca: </strong>{review.suggested.skills.filter(s=>!cv.parsed_profile.skills.includes(s)).join(", ")}. Periksa sebelum menyimpan.</p>}
      {!!review.skillProofs?.length&&<details><summary className="min-h-12 cursor-pointer content-center">Lihat kutipan untuk usulan keahlian</summary>{review.skillProofs.map(({term,quote})=><p key={term}><strong>{term}:</strong> “{quote}”</p>)}</details>}
      <Action icon={CheckCheck} disabled={w.busy} onClick={()=>startEdit(true)}>Periksa usulan sebelum menyimpan</Action>
      {review.note&&<p className="footnote">{review.note}</p>}
      {!w.preview&&review.engine==="mesin lokal"&&target.trim()===review.target&&<Action icon={RotateCw} disabled={w.busy} onClick={()=>void run(true)}>Coba Gemini lagi untuk CV ini</Action>}</>}
    {edit&&<ProfileEditor cv={cv} edit={edit} w={w} close={()=>setEdit(null)}/>}</section>;
}

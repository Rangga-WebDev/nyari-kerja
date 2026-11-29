"use client";
import { useState } from "react";
import { CheckCheck, ClipboardCopy, Download, ExternalLink, Mail, Save, Send } from "lucide-react";
import type { JobApplication, JobListing } from "@/types/career";
import { validEmail, webUrl } from "@/lib/matchingEngine";
import { receiptPending } from "@/lib/deliveryState";
import { browserDB } from "@/lib/supabaseClient";
import { unwrap } from "@/lib/workspace";
import { Action, CopyButton, Heading, stamp } from "./UI";
import type { Workbench } from "./useWorkbench";

const labels = {ready:"Siap ditinjau",sent:"Sudah dilamar",needs_captcha:"Menunggu konfirmasi portal",failed:"Pengiriman bermasalah"};
function Editor({a,j,w,emailReady}:{a:JobApplication;j:JobListing;w:Workbench;emailReady:boolean}) {
  const [subject,setSubject] = useState(a.email_subject),[letter,setLetter] = useState(a.cover_letter),[answers,setAnswers] = useState(a.hr_answers.join("\n"));
  const sent = a.delivery_status === "sent", locked = sent || receiptPending(a.error_message), dirty = subject !== a.email_subject || letter !== a.cover_letter || answers !== a.hr_answers.join("\n");
  const kit = `Subjek: ${subject}\n\n${letter}\n\nJawaban HR:\n${answers}`;
  const link = webUrl(j.external_url), hasEmail = validEmail(j.hr_email);
  const mailto = `mailto:${encodeURIComponent(j.hr_email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(letter)}`;
  async function cvDownload() {
    const r = w.state.resume;if (!r) throw new Error("Belum ada CV aktif.");
    let file:Blob, name:string;
    if (!w.preview && r.file_path) {
      const {data,error} = await browserDB().storage.from("cv-files").download(r.file_path);
      if (!data || error) throw new Error("Gagal mengambil CV privat.");file = data;name="CV.pdf";
    } else {
      const text = w.preview ? Object.values(r.parsed_profile).flat().join("\n") : unwrap(await browserDB().from("resumes").select("raw_text").eq("id",r.id).single())?.raw_text;
      if (!text) throw new Error("Teks CV tidak ditemukan.");file = new Blob([text],{type:"text/plain;charset=utf-8"});name="CV.txt";
    }
    const url = URL.createObjectURL(file), el = document.createElement("a");el.href=url;el.download=name;el.click();setTimeout(() => URL.revokeObjectURL(url),1000);
    return "CV siap diunduh. Lampirkan sendiri jika memakai email atau portal.";
  }
  return <article className="panel stack"><div className="row-between"><span className="eyebrow">PAKET LAMARAN</span><span className="score-pill">{labels[a.delivery_status]}</span></div><div><h2>{j.title}</h2><p>{j.company} · {j.work_mode}</p></div>
    <label>Subjek email<input readOnly={locked} value={subject} maxLength={200} onChange={e => setSubject(e.target.value)}/></label>
    <label>Surat lamaran<textarea readOnly={locked} rows={7} maxLength={8000} value={letter} onChange={e => setLetter(e.target.value)}/></label>
    <label>Jawaban untuk HR (satu per baris)<textarea readOnly={locked} rows={3} maxLength={6000} value={answers} onChange={e => setAnswers(e.target.value)}/></label>
    {!locked && <Action icon={Save} disabled={!dirty || w.busy} onClick={() => void w.saveDraft(a,{email_subject:subject,cover_letter:letter,hr_answers:answers.split("\n").filter(Boolean)})}>Simpan draf</Action>}
    {a.error_message && <p className="error">{a.error_message}</p>}
    <div className="action-group"><CopyButton value={kit} label="Salin paket lamaran"/>
      {link && (w.preview ? <Action icon={ExternalLink} onClick={() => w.setNotice("Simulasi portal: tautan contoh tidak dibuka dan lamaran tidak dikirim.")}>Coba buka portal</Action> :
        <a className="btn" href={link} target="_blank" rel="noreferrer" onClick={() => {navigator.clipboard?.writeText(kit).then(() => w.setNotice("Paket tersalin. Tempel di portal dan lampirkan CV."),() => w.setError("Portal dibuka; gunakan Salin paket lamaran untuk menyalin secara manual."));}}><ClipboardCopy/>Salin paket dan buka portal</a>)}
      <Action icon={Download} disabled={w.busy || !w.state.resume} onClick={() => void w.execute(cvDownload)}>Unduh CV untuk dilampirkan</Action></div>
    {!sent ? <><div className="action-group">
      {hasEmail && (emailReady || w.preview) && <Action icon={Send} className="primary" disabled={locked || dirty || w.busy} onClick={() => void w.doAgent("applier",{action:"send",jobId:j.id})}>{w.preview ? "Simulasikan kirim email" : "Kirim email dan CV sekarang"}</Action>}
      {hasEmail && !w.preview && <a className="btn" href={mailto}><Mail/>Buka draf di aplikasi email</a>}
      <Action icon={CheckCheck} disabled={dirty || w.busy} onClick={() => void w.doAgent("applier",{action:"confirm",jobId:j.id})}>Konfirmasi sudah saya kirim</Action></div>
      <p className="footnote">{dirty ? "Simpan perubahan sebelum mengirim atau mengonfirmasi." : hasEmail ? `Tujuan: ${j.hr_email}.` : "Tidak ada email HR. Gunakan paket salin untuk portal."} Draf email tidak melampirkan CV secara otomatis.</p></> :
      <p className="notice">Tercatat {a.applied_at ? stamp(a.applied_at) : "pada pelacak kerja"}{w.preview ? " · simulasi lokal" : ""}.</p>}</article>;
}
export default function AutoApplierView({w,emailReady}:{w:Workbench;emailReady:boolean}) {
  const [history,setHistory] = useState(false);
  const applications = w.state.applications.filter(a => history ? a.delivery_status === "sent" : a.delivery_status !== "sent");
  return <><Heading kicker="BUKU KERJA / 03" title="Antrean Lamar">Periksa sasaran, baca surat, dan setujui sebelum mengirim. Batas harian: {w.state.prefs.max_daily_applications} lamaran (UTC).</Heading>
    <div className="action-group mb"><Action icon={Mail} aria-pressed={!history} onClick={() => setHistory(false)}>Siap diproses</Action><Action icon={CheckCheck} aria-pressed={history} onClick={() => setHistory(true)}>Riwayat lamaran</Action></div>
    <div className="stack">{applications.length ? applications.map(a => { const j = w.state.jobs.find(j => j.id === a.job_id);return j ? <Editor key={a.id} a={a} j={j} w={w} emailReady={emailReady}/> : null; }) : <p className="panel empty">{history ? "Belum ada lamaran terkirim." : "Antrean kosong. Jalankan agen atau siapkan lamaran dari audit lowongan yang lolos."}</p>}</div></>;
}

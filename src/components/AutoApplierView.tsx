"use client";
import { useState } from "react";
import { CheckCheck, Download, ExternalLink, FlaskConical, ListChecks, Mail, Play, RotateCw, Save, Send, SkipForward, X } from "lucide-react";
import type { JobApplication, JobListing } from "@/types/career";
import { validEmail } from "@/lib/matchingEngine";
import { listingLink } from "@/lib/jobSources";
import { canReconcile, isUncertain, processing, receiptPending } from "@/lib/deliveryState";
import { expired, isApplied } from "@/lib/radar";
import { profileFacts } from "@/lib/cvCoach";
import { browserDB } from "@/lib/supabaseClient";
import { unwrap } from "@/lib/workspace";
import { Action, CopyButton, Dialog, Heading, SourceCredit, stamp } from "./UI";
import type { Workbench } from "./useWorkbench";

type Row = { a: JobApplication; j: JobListing };
const kitText = (d: Pick<JobApplication,"email_subject"|"cover_letter"|"hr_answers">) => `Subjek: ${d.email_subject}\n\n${d.cover_letter}\n\nJawaban HR:\n${d.hr_answers.join("\n")}`;
function statusOf(a: JobApplication, j: JobListing) {
  if (a.delivery_status === "sent") return a.execution_method === "auto_email" ? "Terkirim lewat email" : "Sudah dilamar";
  if (isApplied(j)) return "Sudah dilamar";
  if (isUncertain(a.error_message)) return "Perlu dicek";
  if (a.error_message.startsWith(processing)) return "Sedang dikirim";
  if (a.delivery_status === "failed") return "Pengiriman gagal";
  return a.delivery_status === "needs_captcha" ? "Menunggu Lamar 1-Klik" : "Siap dikirim";
}
const downloadCV = (w: Workbench) => w.execute(async () => {
  const r = w.state.resume;if (!r) throw new Error("Belum ada CV aktif.");
  let file: Blob, name: string;
  if (!w.preview && r.file_path) {
    const {data,error} = await browserDB().storage.from("cv-files").download(r.file_path);
    if (!data || error) throw new Error("Gagal mengambil CV privat.");file = data;name = "CV.pdf";
  } else {
    const text = w.preview ? Object.values(profileFacts(r.parsed_profile)).flat().join("\n") : unwrap(await browserDB().from("resumes").select("raw_text").eq("id",r.id).single())?.raw_text;
    if (!text) throw new Error("Teks CV tidak ditemukan.");file = new Blob([text],{type:"text/plain;charset=utf-8"});name = "CV.txt";
  }
  const url = URL.createObjectURL(file), el = document.createElement("a");el.href = url;el.download = name;el.click();setTimeout(() => URL.revokeObjectURL(url),1000);
  return "CV siap diunduh. Lampirkan file yang sama di portal atau email.";
});
/** Lamar 1-Klik: copy the kit, then open the portal, within the same click (popup and clipboard need the gesture). */
function oneClick(w: Workbench, r: Row) {
  if (w.preview) { w.setNotice("Pratinjau: portal contoh tidak dibuka. Di akun nyata, portal terbuka di tab baru dan paket tersalin.");return; }
  // Copy first: the new tab takes focus, and the clipboard refuses writes from an unfocused page.
  const copied = navigator.clipboard?.writeText(kitText(r.a)) ?? Promise.reject();
  const link = listingLink(r.j);
  if (link) window.open(link,"_blank","noopener,noreferrer");
  copied.then(() => w.setNotice("Paket lamaran tersalin. Tempel di formulir portal, lampirkan CV, lalu kirim."),
    () => w.setError("Portal dibuka, tetapi paket belum tersalin. Tekan Salin paket lamaran."));
}
function Sequential({rows,w,close}:{rows:Row[];w:Workbench;close:()=>void}) {
  const [ids] = useState(() => rows.map(r => r.a.id)), [pos,setPos] = useState(0), [opened,setOpened] = useState(false);
  const live = (id: string): Row|null => {
    const a = w.state.applications.find(x => x.id === id), j = a && w.state.jobs.find(x => x.id === a.job_id);
    return a && j && a.delivery_status !== "sent" && !isApplied(j) && j.decision !== "skipped" ? {a,j} : null;
  };
  let index = pos;
  while (index < ids.length && !live(ids[index])) index++;
  const r = index < ids.length ? live(ids[index]) : null, next = () => { setOpened(false);setPos(index + 1); };
  return <Dialog title="Mode Lamar Beruntun" onClose={close} wide><div className="dialog-body stack">
    {r ? <><span className="eyebrow">LOWONGAN {index + 1} DARI {ids.length}</span>
      <div><h3>{r.j.title}</h3><p>{r.j.company} · {r.j.location}{r.j.match_score !== null ? ` · Skor ${r.j.match_score}%` : ""}</p></div>
      <ol className="list-decimal pl-5"><li>Tekan Lamar 1-Klik: portal terbuka di tab baru dan paket lamaran tersalin.</li><li>Tempel surat dan jawaban, lampirkan CV, lalu kirim di portal.</li><li>Kembali ke sini dan pilih jawabannya.</li></ol>
      <div className="action-group"><Action icon={ExternalLink} className="primary" onClick={() => { oneClick(w,r);setOpened(true); }}>Lamar 1-Klik</Action>
        <CopyButton value={kitText(r.a)} label="Salin paket lamaran"/>
        <Action icon={Download} disabled={w.busy} onClick={() => void downloadCV(w)}>Unduh CV</Action></div>
      {opened && <div className="notice stack"><p><strong>Sudah mengirim lamaran ini di portal?</strong></p><div className="action-group">
        <Action icon={CheckCheck} className="primary" disabled={w.busy} onClick={async () => { if (await w.confirmApplied(r.a)) next(); }}>Ya, sudah terkirim</Action>
        <Action icon={SkipForward} onClick={next}>Nanti saja</Action>
        <Action icon={X} disabled={w.busy} onClick={async () => { if (await w.changeJob(r.j,{decision:"skipped"})) next(); }}>Lewati lowongan ini</Action></div></div>}
      <details><summary className="min-h-12 cursor-pointer content-center">Lihat paket yang disalin</summary><p className="prose">{kitText(r.a)}</p></details></> :
      <><h3>Antrean portal selesai</h3><p>Semua lowongan dalam sesi ini sudah dibuka atau dilewati. Yang Anda tunda tetap ada di Antrean Lamar.</p><Action icon={CheckCheck} className="primary" onClick={close}>Selesai</Action></>}
    {w.notice && <p role="status" className="notice">{w.notice}</p>}{w.error && <p role="alert" className="error">{w.error}</p>}
  </div></Dialog>;
}
function Editor({r,w,focus}:{r:Row;w:Workbench;focus:boolean}) {
  const {a,j} = r;
  const [subject,setSubject] = useState(a.email_subject),[letter,setLetter] = useState(a.cover_letter),[answers,setAnswers] = useState(a.hr_answers.join("\n"));
  const sent = a.delivery_status === "sent" || isApplied(j), pending = receiptPending(a.error_message), locked = sent || pending;
  const dirty = subject !== a.email_subject || letter !== a.cover_letter || answers !== a.hr_answers.join("\n");
  const draft = {email_subject:subject,cover_letter:letter,hr_answers:answers.split("\n").filter(Boolean)};
  const link = expired(j,Date.now(),w.state.prefs.time_zone) ? "" : listingLink(j), email = validEmail(j.hr_email);
  const mailto = `mailto:${encodeURIComponent(j.hr_email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(letter)}`;
  return <article id={`kit-${j.id}`} className={`panel stack${focus ? " kit-focus" : ""}`} aria-labelledby={`kit-title-${a.id}`}>
    <div className="row-between"><span className="eyebrow">{a.agent_slot ? "DISIAPKAN AGEN 3" : "PAKET LAMARAN"}</span><span className="score-pill">{statusOf(a,j)}</span></div>
    <div><h2 id={`kit-title-${a.id}`}>{j.title}</h2><p>{j.company} · {j.work_mode} · <SourceCredit job={j} preview={w.preview}/>{j.match_score !== null ? ` · Skor ${j.match_score}%` : ""}</p>
      <p>{email ? `Email HR: ${j.hr_email}` : "Tanpa email HR: lamar lewat portal."}</p></div>
    {!sent && <><label>Subjek email<input readOnly={locked} value={subject} maxLength={200} onChange={e => setSubject(e.target.value)}/></label>
      <label>Surat lamaran<textarea readOnly={locked} rows={8} maxLength={8000} value={letter} onChange={e => setLetter(e.target.value)}/></label>
      <label>Jawaban untuk HR (satu per baris)<textarea readOnly={locked} rows={3} maxLength={6000} value={answers} onChange={e => setAnswers(e.target.value)}/></label>
      {!locked && dirty && <Action icon={Save} disabled={w.busy} onClick={() => void w.saveDraft(a,draft)}>Simpan draf</Action>}</>}
    {a.error_message && <p className="error">{a.error_message}</p>}
    {sent ? <p className="notice">Tercatat {a.applied_at ? stamp(a.applied_at) : j.manual_applied_at ? stamp(j.manual_applied_at) : "di pelacak kerja"}{a.delivery_status === "sent" && a.execution_method === "auto_email" ? " · dikirim lewat email" : ""}{w.preview ? " · simulasi lokal" : ""}.</p> :
      <div className="action-group">
        {email && !pending && (w.channel.ready ? <Action icon={Send} className="primary" disabled={w.busy || dirty} onClick={() => void w.doAgent("applier",{action:"send",jobId:j.id})}>{a.delivery_status === "failed" ? "Coba kirim lagi" : "Kirim email sekarang"}</Action> :
          !w.preview && <a className="btn" href={mailto}><Mail aria-hidden="true"/>Buka di aplikasi email</a>)}
        {link && <Action icon={ExternalLink} className={email ? "" : "primary"} onClick={() => oneClick(w,r)}>Lamar 1-Klik di portal</Action>}
        <CopyButton value={kitText(draft)} label="Salin paket lamaran"/>
        <Action icon={Download} disabled={w.busy || !w.state.resume} onClick={() => void downloadCV(w)}>Unduh CV</Action>
        {(!pending || canReconcile(a.error_message)) && <Action icon={CheckCheck} disabled={w.busy} onClick={() => void w.confirmApplied(a)}>{pending ? "Sudah terkirim" : "Tandai sudah dilamar"}</Action>}
        {canReconcile(a.error_message) && <Action icon={RotateCw} disabled={w.busy} onClick={() => void w.releaseSend(a)}>Belum terkirim, izinkan kirim ulang</Action>}
      </div>}
    {!sent && dirty && <p className="footnote">Simpan perubahan sebelum mengirim email.</p>}</article>;
}
export default function AutoApplierView({w,focus,goCV}:{w:Workbench;focus:string;goCV:()=>void}) {
  const [tab,setTab] = useState<"open"|"done">("open"),[sequence,setSequence] = useState(false);
  const {applications,jobs,prefs:p,resume} = w.state;
  const rows = applications.map(a => ({a,j:jobs.find(j => j.id === a.job_id)})).filter((r): r is Row => !!r.j);
  const open = rows.filter(r => r.a.delivery_status !== "sent" && !isApplied(r.j) && r.j.decision !== "skipped").sort((x,y) => (y.j.match_score ?? -1) - (x.j.match_score ?? -1));
  const done = rows.filter(r => r.a.delivery_status === "sent" || isApplied(r.j));
  const portal = open.filter(r => !validEmail(r.j.hr_email) && !!listingLink(r.j) && !expired(r.j,Date.now(),p.time_zone));
  const mail = open.filter(r => validEmail(r.j.hr_email) && r.a.delivery_status === "ready" && !r.a.error_message);
  const list = tab === "open" ? open : done;
  return <><Heading kicker="BUKU KERJA / 03" title="Antrean Lamar">Paket dari Agen 3. Lowongan dengan email HR dikirim beserta CV; lowongan portal dilamar satu per satu dengan Lamar 1-Klik.</Heading>
    <div className="bento mb"><section className="panel stack" aria-labelledby="portal-title"><span className="eyebrow">CO-PILOT 1-KLIK</span><h2 id="portal-title">{portal.length} lowongan lewat portal</h2>
        <p>Setiap klik membuka portal dan menyalin paket. Anda menempel, melampirkan CV, dan menekan kirim di portal, lalu konfirmasi di sini. KarirPilot tidak melewati login atau CAPTCHA.</p>
        <Action icon={Play} className="primary" disabled={!portal.length} onClick={() => setSequence(true)}>Mulai Lamar Beruntun</Action></section>
      <section className="panel stack" aria-labelledby="mail-title"><span className="eyebrow">KIRIM EMAIL</span><h2 id="mail-title">{mail.length} paket dengan email HR</h2>
        <p>{w.channel.ready ? (w.preview ? "Pratinjau mensimulasikan pengiriman; tidak ada email sungguhan." : `Dikirim dari ${w.channel.address} dengan CV PDF terlampir.`) : w.channel.reason}</p>
        <p>{p.applier_mode === "auto_email" ? "Otomatis penuh: paket agen hari ini langsung dikirim saat tiga agen berjalan." : "Co-Pilot: email baru dikirim setelah Anda menekan tombol."}</p>
        <div className="action-group"><Action icon={Send} className="primary" disabled={w.busy || !w.channel.ready || !mail.length} onClick={() => void w.doAgent("applier",{action:"send-all"})}>Kirim semua ({mail.length})</Action>
          <Action icon={FlaskConical} disabled={w.busy || !w.channel.ready || !resume} onClick={() => void w.doAgent("applier",{action:"test"})}>Kirim email uji ke saya</Action></div></section></div>
    <div className="action-group mb"><Action icon={ListChecks} aria-pressed={tab === "open"} onClick={() => setTab("open")}>Perlu dilamar ({open.length})</Action>
      <Action icon={CheckCheck} aria-pressed={tab === "done"} onClick={() => setTab("done")}>Riwayat lamaran ({done.length})</Action></div>
    <div className="stack">{list.length ? list.map(r => <Editor key={r.a.id} r={r} w={w} focus={focus === r.j.id}/>) :
      <div className="panel empty"><h2>{tab === "open" ? "Antrean kosong" : "Belum ada riwayat"}</h2>
        <p>{tab === "done" ? "Lamaran terkirim dan yang Anda tandai sudah dilamar muncul di sini." : resume ? "Jalankan 3 Agen di Pusat 3 Agen, atau pilih Siapkan Lamaran dengan Agent 3 pada detail lowongan." : "Simpan CV dahulu agar Agen 3 bisa menyusun surat."}</p>
        {!resume && tab === "open" && <Action icon={Save} onClick={goCV}>Buka CV & Preferensi</Action>}</div>}</div>
    {sequence && <Sequential rows={portal} w={w} close={() => setSequence(false)}/>}</>;
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { emptyState, type Agent, type Channel, type Decision, type Draft, type JobApplication, type JobListing, type Report, type Resume, type ResumeProfile, type Stage, type UserPreferences, type WorkState } from "@/types/career";
import { api, jsonRequest, loadState, RequestError, unwrap } from "@/lib/workspace";
import { previewAgent, previewKey } from "@/lib/preview";
import { browserDB } from "@/lib/supabaseClient";
import type { ManualInput } from "@/lib/manual";
import { canReconcile, processing, receiptPending } from "@/lib/deliveryState";
import { activeWatches, checkRadarPrefs, isApplied } from "@/lib/radar";
import { editedFacts } from "@/lib/cvCoach";

export type StepStatus = "waiting" | "running" | "done" | "failed" | "skipped";
export type Steps = Record<Agent, { status: StepStatus; text: string }>;
const reason = (e: unknown) => e instanceof Error ? e.message : "Langkah ini gagal.";
export function useWorkbench(session: Session|null,sample:WorkState|null) {
  const [state,setState] = useState<WorkState>(() => sample ?? emptyState());
  const current = useRef(state), locked = useRef(false);
  const [busy,setBusy] = useState(false),[loading,setLoading] = useState(!sample),[loaded,setLoaded] = useState(!!sample);
  const [notice,setNotice] = useState(""), [error,setError] = useState(""), [active,setActive] = useState<Agent|null>(null);
  const [steps,setSteps] = useState<Steps|null>(null);
  const preview = !!sample;
  const [channel,setChannel] = useState<Channel>(preview ? {kind:"simulasi",ready:true,address:"email Anda",reason:""} : {kind:"none",ready:false,address:"",reason:"Memeriksa kanal email…"});
  const commit = useCallback((s:WorkState) => {
    current.current = s;setState(s);
    if (preview) { try { sessionStorage.setItem(previewKey,JSON.stringify(s)); } catch { setError("Perubahan ada di tab ini, tetapi tidak dapat disimpan untuk muat ulang."); } }
  },[preview]);
  const sessionRef = useRef(session);sessionRef.current = session;
  const refresh = useCallback(async () => { if (sessionRef.current) { const s = await loadState(sessionRef.current);commit(s);setLoaded(true); } },[commit]);
  useEffect(() => {
    if (!sessionRef.current) return;
    let alive = true;
    loadState(sessionRef.current).then(s => { if (alive) { commit(s);setLoaded(true); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : "Data belum bisa dibaca."); })
      .finally(() => { if (alive) setLoading(false); });
    api<Channel>("/api/agents/applier",{method:"GET"}).then(c => { if (alive) setChannel(c); })
      .catch(e => { if (alive) setChannel({kind:"none",ready:false,address:"",reason:reason(e)}); });
    return () => { alive = false; };
  },[commit]);
  async function execute(fn:()=>Promise<string|void>) {
    if (locked.current) return false;
    locked.current = true;setBusy(true);setError("");setNotice("");
    try { const message = await fn();if (message) setNotice(message);return true; }
    catch(e) {setError(e instanceof Error ? e.message : "Perubahan belum tersimpan.");return false;}
    finally {locked.current = false;setBusy(false);setActive(null);}
  }
  async function runAgent(agent:Agent,data:Record<string,unknown> = {}):Promise<Report> {
    setActive(agent);
    if (preview) {
      try {const result = await previewAgent(current.current,agent,data);commit(result.state);return result.report;}
      catch(e) {
        const s = current.current;
        commit({...s,logs:[{id:crypto.randomUUID(),agent_name:agent,status:"failed",items_processed:0,summary_message:e instanceof Error ? e.message : "Simulasi gagal.",created_at:new Date().toISOString()},...s.logs]});throw e;
      }
    }
    try { return await api<Report>(`/api/agents/${agent}`,jsonRequest(data)); }
    finally { await refresh(); }
  }
  const scan = () => execute(async () => (await runAgent("scout")).summary);
  const doAgent = (agent:Agent, data:Record<string,unknown>) => execute(async () => (await runAgent(agent,data)).summary);
  const prepare = (jobId:string) => doAgent("applier",{action:"prepare",jobId});
  /** PRD Module 3: Scout → Consultant → Auto-Applier in order, each step visible, later steps still run on saved data. */
  function autopilot() {
    return execute(async () => {
      const s:Steps = {scout:{status:"running",text:"Mencari lowongan sesuai pantauan…"},consultant:{status:"waiting",text:"Menunggu Job Scout."},applier:{status:"waiting",text:"Menunggu Career Consultant."}};
      const mark = (a:Agent,status:StepStatus,text:string) => { s[a] = {status,text};setSteps({...s}); };
      setSteps({...s});
      try { mark("scout","done",(await runAgent("scout")).summary); } catch(e) { mark("scout","failed",`${reason(e)} Melanjutkan dengan lowongan tersimpan.`); }
      if (!current.current.resume) {
        mark("consultant","skipped","Simpan CV di CV & Preferensi agar lowongan bisa dinilai.");mark("applier","skipped","Paket lamaran memerlukan CV.");
        return "Job Scout selesai. Simpan CV agar Career Consultant dan Auto-Applier ikut bekerja.";
      }
      mark("consultant","running","Menilai lowongan baru dengan CV Anda…");
      try { mark("consultant","done",(await runAgent("consultant",{action:"batch"})).summary); } catch(e) { mark("consultant","failed",reason(e)); }
      mark("applier","running","Menyusun paket lamaran untuk lowongan yang lolos…");
      try { mark("applier","done",(await runAgent("applier",{action:"run"})).summary); } catch(e) { mark("applier","failed",reason(e)); }
      const failures = (Object.keys(s) as Agent[]).filter(a => s[a].status === "failed").map(a => s[a].text);
      if (failures.length) throw new Error(failures.join(" "));
      return "Tiga agen selesai. Buka Antrean Lamar untuk melamar.";
    });
  }
  /** Manual ad: save → audit → prepare when it passes the threshold. */
  function addManual(manual:ManualInput) {
    return execute(async () => {
      const found = await runAgent("scout",{manual}), notes = [found.summary], p = current.current.prefs;
      if (!found.jobId) return notes.join(" ");
      if (!current.current.resume) return `${found.summary} Simpan CV agar lowongan ini bisa dinilai dan disiapkan lamarannya.`;
      notes.push((await runAgent("consultant",{jobId:found.jobId})).summary);
      const j = current.current.jobs.find(x => x.id === found.jobId);
      if (j && j.match_score !== null && j.match_score >= p.min_match_score && !isApplied(j)) notes.push((await runAgent("applier",{action:"prepare",jobId:j.id})).summary);
      else notes.push(`Skor di bawah ambang ${p.min_match_score}%, jadi paket tidak dibuat otomatis. Anda tetap bisa menyiapkannya dari detail lowongan.`);
      return notes.join(" ");
    });
  }
  async function savePrefs(prefs:UserPreferences) {
    return execute(async () => {
      checkRadarPrefs(prefs);
      const signature=(p:UserPreferences)=>JSON.stringify([activeWatches(p),p.work_modes,p.excluded_keywords,p.home_country,p.min_salary_idr,p.strict_salary]);
      const changed=signature(prefs)!==signature(current.current.prefs);
      if (session) unwrap(await browserDB().from("user_preferences").upsert({...prefs,user_id:session.user.id,updated_at:new Date().toISOString()},{onConflict:"user_id"}));
      commit({...current.current,prefs});
      if(changed) {
        try { const scan=await runAgent("scout");return `Preferensi disimpan. ${scan.summary}`; }
        catch(e){throw new Error(`Preferensi disimpan, tetapi radar belum diperbarui: ${e instanceof Error?e.message:"koneksi gagal"}`);}
      }
      return "Preferensi kerja disimpan.";
    });
  }
  function saveCV(file:File|null,text:string) {
    return execute(async () => {
      if (file && file.size > 3*1024*1024) throw new Error("Gunakan PDF maksimal 3 MB.");
      const resume = await api<Resume>("/api/parse-cv",file ? {method:"POST",headers:{"Content-Type":"application/pdf","x-file-name":encodeURIComponent(file.name)},body:file} : jsonRequest({text}),preview);
      commit({...current.current,resume});return "CV aktif sudah diperbarui.";
    });
  }
  function correctProfile(id:string,revision:string|null,profile:ResumeProfile) {
    return execute(async()=>{
      const cv=current.current.resume;
      if(!cv||cv.id!==id||(cv.parsed_profile._rev??null)!==revision)throw new Error("Versi CV berubah; buka kembali editor sebelum menyimpan.");
      const facts=editedFacts(profile);
      let resume:Resume;
      if(preview)resume={...cv,parsed_profile:{...facts,_rev:crypto.randomUUID(),_edited:true}};
      else try {resume=await api<Resume>("/api/parse-cv",{...jsonRequest({resumeId:id,revision,profile:facts}),method:"PATCH"});}
      catch(e){if(e instanceof RequestError&&e.status===409)await refresh();throw e;}
      commit({...current.current,resume});return "Koreksi profil disimpan. PDF dan teks CV asli tetap utuh.";
    });
  }
  function changeJob(j:JobListing,patch:{kanban_status?:Stage;user_notes?:string;decision?:Decision;reminder_on?:string|null;seen_at?:string;manual_applied_at?:string}) {
    return execute(async () => {
      if(patch.kanban_status==="applied" && !j.manual_applied_at) patch={...patch,manual_applied_at:new Date().toISOString()};
      if (session) {
        const updated = unwrap(await browserDB().from("jobs").update({...patch,updated_at:new Date().toISOString()}).eq("user_id",session.user.id).eq("id",j.id).eq("kanban_status",j.kanban_status).select("id"));
        if (!updated?.length) throw new Error("Kartu sudah berubah. Muat ulang sebelum mencoba lagi.");
      }
      commit({...current.current,jobs:current.current.jobs.map(v => v.id === j.id ? {...v,...patch} : v)});
      return patch.kanban_status ? "Status kartu diperbarui." : "Pilihan disimpan.";
    });
  }
  const markSeen=useCallback(async (ids:string[])=>{
    const fresh=ids.filter(id=>current.current.jobs.some(j=>j.id===id&&!j.seen_at));
    if(!fresh.length)return;
    const now=new Date().toISOString();
    try {
      if(sessionRef.current)unwrap(await browserDB().from("jobs").update({seen_at:now}).eq("user_id",sessionRef.current.user.id).in("id",fresh).is("seen_at",null));
      commit({...current.current,jobs:current.current.jobs.map(j=>fresh.includes(j.id)&&!j.seen_at?{...j,seen_at:now}:j)});
    } catch(e){setError(e instanceof Error?e.message:"Status baca gagal disimpan.");}
  },[commit]);
  function saveDraft(a:JobApplication,draft:Draft) {
    return execute(async () => {
      if (a.delivery_status === "sent" || receiptPending(a.error_message) || !draft.cover_letter.trim() || !draft.email_subject.trim()) throw new Error("Draf harus memiliki subjek dan isi serta belum dalam proses pengiriman.");
      if (session) {
        const updated = unwrap(await browserDB().from("applications").update(draft).eq("id",a.id).eq("user_id",session.user.id).eq("error_message",a.error_message).neq("delivery_status","sent").select("id"));
        if (!updated?.length) throw new Error("Draf sudah berubah. Muat ulang antrean.");
      }
      commit({...current.current,applications:current.current.applications.map(v => v.id === a.id ? {...v,...draft} : v)});return "Draf lamaran disimpan.";
    });
  }
  /** "Sudah terkirim": the user applied on the portal, or checked their Sent folder after an uncertain email. */
  function confirmApplied(a:JobApplication) {
    return execute(async () => {
      if (a.delivery_status === "sent") return "Lamaran ini sudah tercatat.";
      if (a.error_message.startsWith(processing) && !canReconcile(a.error_message)) throw new Error("Email masih diproses. Tunggu lima menit, lalu periksa folder Terkirim.");
      const now = new Date().toISOString(), j = current.current.jobs.find(x => x.id === a.job_id);
      const stage = j && !isApplied(j) ? {kanban_status:"applied" as Stage,manual_applied_at:j.manual_applied_at ?? now} : null;
      if (session) {
        const updated = unwrap(await browserDB().from("applications").update({delivery_status:"sent",applied_at:now,error_message:""}).eq("id",a.id).eq("user_id",session.user.id).eq("error_message",a.error_message).neq("delivery_status","sent").select("id"));
        if (!updated?.length) throw new Error("Status lamaran sudah berubah. Muat ulang antrean.");
        if (stage) unwrap(await browserDB().from("jobs").update({...stage,updated_at:now}).eq("user_id",session.user.id).eq("id",a.job_id).in("kanban_status",["scouted","qualified","queued"]));
      }
      const s = current.current;
      commit({...s,applications:s.applications.map(v => v.id === a.id ? {...v,delivery_status:"sent",applied_at:now,error_message:""} : v),jobs:s.jobs.map(v => v.id === a.job_id && stage ? {...v,...stage} : v)});
      return "Ditandai sudah dilamar. Kartu pindah ke Sudah Dilamar.";
    });
  }
  /** After checking the Sent folder: the email did not go out, so a manual resend becomes possible. */
  function releaseSend(a:JobApplication) {
    return execute(async () => {
      if (!canReconcile(a.error_message)) throw new Error("Status kirim belum bisa dilepas.");
      const patch = {delivery_status:"failed" as const,error_message:"Dilepas setelah Anda memeriksa folder Terkirim. Kirim ulang hanya jika memang belum terkirim."};
      if (session) {
        const updated = unwrap(await browserDB().from("applications").update(patch).eq("id",a.id).eq("user_id",session.user.id).eq("error_message",a.error_message).neq("delivery_status","sent").select("id"));
        if (!updated?.length) throw new Error("Status lamaran sudah berubah. Muat ulang antrean.");
      }
      commit({...current.current,applications:current.current.applications.map(v => v.id === a.id ? {...v,...patch} : v)});
      return "Paket dapat dikirim ulang secara manual.";
    });
  }
  return {state,preview,busy,loading,loaded,notice,error,active,steps,channel,execute,refresh,scan,autopilot,addManual,prepare,doAgent,savePrefs,saveCV,correctProfile,changeJob,markSeen,saveDraft,confirmApplied,releaseSend,setNotice,setError};
}
export type Workbench = ReturnType<typeof useWorkbench>;

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { emptyState, type Agent, type Draft, type JobApplication, type JobListing, type Report, type Resume, type Stage, type UserPreferences, type WorkState } from "@/types/career";
import { api, jsonRequest, loadState, unwrap } from "@/lib/workspace";
import { previewAgent, previewKey } from "@/lib/preview";
import { browserDB } from "@/lib/supabaseClient";
import type { ManualInput } from "@/lib/manual";
import { receiptPending } from "@/lib/deliveryState";

export function useWorkbench(session: Session|null,sample:WorkState|null) {
  const [state,setState] = useState<WorkState>(() => sample ?? emptyState());
  const current = useRef(state), locked = useRef(false);
  const [busy,setBusy] = useState(false),[loading,setLoading] = useState(!sample),[loaded,setLoaded] = useState(!!sample);
  const [notice,setNotice] = useState(""), [error,setError] = useState(""), [active,setActive] = useState<Agent|null>(null);
  const preview = !!sample;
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
  function pipeline(manual?:ManualInput) {
    return execute(async () => {
      if (!current.current.resume && !manual) throw new Error("Simpan CV di menu CV & Preferensi terlebih dahulu.");
      const scout = await runAgent("scout",manual ? {manual} : {});
      if ((manual && !scout.jobId) || !current.current.resume) return scout.summary;
      const data = manual ? {jobId:scout.jobId} : {};
      const consultant = await runAgent("consultant",data);
      if (manual && !current.current.jobs.some(j => j.id === scout.jobId && j.kanban_status === "qualified")) return `${scout.summary} ${consultant.summary}`;
      const applier = await runAgent("applier",data);
      return `${scout.summary} ${consultant.summary} ${applier.summary}`;
    });
  }
  const doAgent = (agent:Agent, data:Record<string,unknown>) => execute(async () => (await runAgent(agent,data)).summary);
  async function savePrefs(prefs:UserPreferences) {
    return execute(async () => {
      if (session) unwrap(await browserDB().from("user_preferences").upsert({...prefs,user_id:session.user.id,updated_at:new Date().toISOString()},{onConflict:"user_id"}));
      commit({...current.current,prefs});return "Preferensi kerja disimpan.";
    });
  }
  function saveCV(file:File|null,text:string) {
    return execute(async () => {
      if (file && file.size > 3*1024*1024) throw new Error("Gunakan PDF maksimal 3 MB.");
      const resume = await api<Resume>("/api/parse-cv",file ? {method:"POST",headers:{"Content-Type":"application/pdf","x-file-name":encodeURIComponent(file.name)},body:file} : jsonRequest({text}),preview);
      commit({...current.current,resume});return "CV aktif sudah diperbarui.";
    });
  }
  function changeJob(j:JobListing,patch:{kanban_status?:Stage;user_notes?:string}) {
    return execute(async () => {
      if (session) {
        const updated = unwrap(await browserDB().from("jobs").update({...patch,updated_at:new Date().toISOString()}).eq("user_id",session.user.id).eq("id",j.id).eq("kanban_status",j.kanban_status).select("id"));
        if (!updated?.length) throw new Error("Kartu sudah berubah. Muat ulang sebelum mencoba lagi.");
      }
      commit({...current.current,jobs:current.current.jobs.map(v => v.id === j.id ? {...v,...patch} : v)});
      return patch.kanban_status ? "Status kartu diperbarui." : "Catatan disimpan.";
    });
  }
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
  return {state,preview,busy,loading,loaded,notice,error,active,execute,refresh,pipeline,doAgent,savePrefs,saveCV,changeJob,saveDraft,setNotice,setError};
}
export type Workbench = ReturnType<typeof useWorkbench>;

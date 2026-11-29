"use client";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { RefreshCw } from "lucide-react";
import { defaultPrefs, type WorkState } from "@/types/career";
import { newPreview, previewKey } from "@/lib/preview";
import { browserDB } from "@/lib/supabaseClient";
import { checkRadarPrefs } from "@/lib/radar";
import SetupGuideScreen from "./SetupGuideScreen";
import AuthScreen from "./AuthScreen";
import AppShell from "./AppShell";
import { Action, Masthead } from "./UI";

export default function Entry({configured,env,sql,daily,emailReady}:{configured:boolean;env:string;sql:string;daily:string;emailReady:boolean}) {
  const [sample,setSample] = useState<WorkState|null>(null), [session,setSession] = useState<Session|null>(null);
  const [loading,setLoading] = useState(configured), [problem,setProblem] = useState("");
  useEffect(() => {
    if (!configured) {
      try {
        const saved = sessionStorage.getItem(previewKey);
        if (saved) {
          const s = JSON.parse(saved);
          if (!s?.prefs || !Array.isArray(s.jobs) || !Array.isArray(s.applications) || !Array.isArray(s.logs)) throw new Error();
          setSample({...s,prefs:checkRadarPrefs({...defaultPrefs,...s.prefs})});
        }
      } catch { setProblem("Pratinjau sebelumnya tidak dapat dipulihkan. Mulai sesi contoh baru."); }
      return;
    }
    let active = true;
    const auth = browserDB().auth;
    const { data } = auth.onAuthStateChange((_event,s) => { if (active) {setSession(s);setLoading(false);} });
    auth.getSession().then(({data,error}) => {
      if (active) {if (error) setProblem("Sesi belum dapat dibaca. Silakan muat ulang.");setSession(data.session);setLoading(false);}
    }).catch(() => { if (active) {setProblem("Sesi tidak dapat dibaca.");setLoading(false);} });
    return () => {active = false;data.subscription.unsubscribe();};
  },[configured]);
  function startPreview() {
    const s = newPreview();
    try {sessionStorage.setItem(previewKey,JSON.stringify(s));setProblem("");} catch {setProblem("Penyimpanan tab tidak tersedia. Pratinjau hanya bertahan hingga muat ulang.");}
    setSample(s);
  }
  async function leave() {
    if (sample) { sessionStorage.removeItem(previewKey);setSample(null);setProblem(""); }
    else { const {error} = await browserDB().auth.signOut({scope:"local"});if (error) throw new Error("Belum berhasil keluar.");setSession(null); }
  }
  let content;
  if (loading) content = <><Masthead/><main id="utama" className="panel" role="status">Memeriksa sesi Anda…</main></>;
  else if (sample || session) content = <AppShell key={session?.user.id ?? "preview"} session={session} sample={sample} emailReady={emailReady} migration={daily} leave={leave}/>;
  else if (configured) content = <AuthScreen/>;
  else content = <SetupGuideScreen env={env} sql={sql} daily={daily} onPreview={startPreview}/>;
  return <>{problem && <div role="alert" className="notice">{problem} <Action icon={RefreshCw} onClick={() => location.reload()}>Muat ulang</Action></div>}{content}</>;
}

"use client";
import type { Session } from "@supabase/supabase-js";
import { defaultPrefs, type AgentRunLog, type JobApplication, type JobListing, type Resume, type UserPreferences, type WorkState } from "@/types/career";
import { browserDB } from "./supabaseClient";
import { checkRadarPrefs } from "./radar";

export function unwrap<T>(r: { data:T; error: { message:string;code?:string } | null }) {
  if (r.error && ["42703","PGRST204","42P01"].includes(r.error.code??"")) throw new Error("Skema radar belum lengkap. Jalankan supabase_daily.sql di SQL Editor, lalu coba muat kembali.");
  if (r.error) throw new Error("Supabase tidak dapat menyelesaikan permintaan. Periksa koneksi, skema SQL, dan akses akun.");
  return r.data;
}
export async function loadState(session: Session): Promise<WorkState> {
  const db = browserDB(), uid = session.user.id;
  async function rows<T>(table: string) {
    const list: T[] = [];
    for (let from = 0;; from += 250) {
      const batch = unwrap(await db.from(table).select("*").eq("user_id",uid).order("created_at",{ascending:false}).order("id").range(from,from+249).returns<T[]>()) ?? [];
      list.push(...batch); if (batch.length < 250) return list;
    }
  }
  const [prefs,resume,jobs,applications,logs] = await Promise.all([
    db.from("user_preferences").select("*,time_zone").eq("user_id",uid).maybeSingle<UserPreferences>().then(unwrap),
    db.from("resumes").select("id,file_name,file_path,parsed_profile").eq("user_id",uid).eq("is_active",true).order("created_at",{ascending:false}).limit(1).maybeSingle<Resume>().then(unwrap),
    rows<JobListing>("jobs"),rows<JobApplication>("applications"),
    db.from("agent_runs").select("*").eq("user_id",uid).order("created_at",{ascending:false}).limit(100).returns<AgentRunLog[]>().then(unwrap),
  ]);
  return { prefs:checkRadarPrefs({...defaultPrefs,email_contact:session.user.email??"",...prefs}),resume,jobs,applications,logs:logs ?? [] };
}
export class RequestError extends Error {constructor(message:string,readonly status:number){super(message);}}
export async function api<T>(path:string, init:RequestInit, preview = false): Promise<T> {
  const headers = new Headers(init.headers);
  if (preview) headers.set("x-karirpilot-preview","1");
  else {
    const { data,error } = await browserDB().auth.getSession();
    if (error || !data.session) throw new Error("Sesi berakhir. Silakan masuk kembali.");
    headers.set("Authorization",`Bearer ${data.session.access_token}`);
  }
  const response = await fetch(path,{ ...init, headers, cache:"no-store" });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new RequestError(result?.error || "Jawaban server tidak tersedia. Periksa koneksi dan coba lagi.",response.status);
  return result as T;
}
export const jsonRequest = (value: object): RequestInit => ({ method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(value) });

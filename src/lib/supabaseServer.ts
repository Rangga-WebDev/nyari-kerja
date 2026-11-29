import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { defaultPrefs, type Agent, type Report, type Resume, type UserPreferences } from "@/types/career";
import { isConfigured, publicKey, publicUrl } from "./config";
import { record } from "./manual";
import { checkRadarPrefs } from "./radar";

export class Problem extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export type Context = { db: SupabaseClient; uid: string; email?: string };
export async function auth(req: Request): Promise<Context> {
  if (!isConfigured || !publicKey || !publicUrl) throw new Problem("Supabase belum dikonfigurasi. Gunakan mode pratinjau.", 503);
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new Problem("Silakan masuk terlebih dahulu.", 401);
  const db = createClient(publicUrl, publicKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new Problem("Sesi tidak berlaku. Silakan masuk kembali.", 401);
  return { db, uid: data.user.id, email: data.user.email };
}
export async function bounded(req: Request, max: number) {
  const tooLarge = () => new Problem("Berkas atau teks terlalu besar.", 413);
  if (Number(req.headers.get("content-length")) > max) throw tooLarge();
  const reader = req.body?.getReader();
  const pieces: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > max) { await reader.cancel(); throw tooLarge(); }
        pieces.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  return Buffer.concat(pieces);
}
export async function body(req: Request) {
  const bytes = await bounded(req, 192_000);
  let value: unknown;
  try { value = JSON.parse(bytes.toString("utf8")); } catch { throw new Problem("Kirim data formulir yang valid."); }
  if (!record(value)) throw new Problem("Data formulir tidak valid.");
  return value;
}
export function idOf(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) throw new Problem("ID lowongan tidak valid.");
  return value;
}
export function checked<T>(r: { data: T; error: { code?: string } | null }): T {
  if (r.error && ["PGRST202","PGRST204","42703","42P01"].includes(r.error.code??"")) throw new Problem("Skema radar belum lengkap. Jalankan supabase_daily.sql di SQL Editor Supabase.",503);
  if (r.error) throw new Problem("Data Supabase tidak dapat dibaca atau disimpan. Periksa koneksi, skema SQL, dan izin akun.", 503);
  return r.data;
}
export async function preferences({ db, uid }: Context): Promise<UserPreferences> {
  const p={...defaultPrefs,...checked(await db.from("user_preferences").select("*").eq("user_id", uid).maybeSingle<UserPreferences>())};
  try{return checkRadarPrefs(p);}catch(e){throw new Problem(e instanceof Error?e.message:"Pengaturan radar tidak valid.",422);}
}
export async function activeResume({ db, uid }: Context): Promise<Resume> {
  const cv = checked(await db.from("resumes").select("id,file_name,file_path,parsed_profile").eq("user_id", uid).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle<Resume>());
  if (!cv) throw new Problem("Simpan CV di menu CV & Preferensi terlebih dahulu.", 409);
  return cv;
}
export function failure(e: unknown) {
  const p = e instanceof Problem ? e : new Problem("Permintaan tidak dapat diselesaikan. Periksa koneksi dan coba lagi.", 500);
  return Response.json({ error: p.message }, { status: p.status, headers: { "Cache-Control": "no-store" } });
}
export function agentRoute(agent: Agent, fn: (ctx: Context, data: Record<string, unknown>) => Promise<Report>) {
  return async (req: Request) => {
    try {
      const ctx = await auth(req);
      const data = await body(req);
      const log = crypto.randomUUID();
      const run_kind=agent==="scout"?(data.manual?"manual":"scan"):agent==="consultant"&&data.action!=="review-cv"?"audit":null;
      checked(await ctx.db.from("agent_runs").insert({ id: log, user_id: ctx.uid, agent_name: agent, run_kind,status: "running", summary_message: "Agen sedang bekerja." }));
      try {
        const report = await fn(ctx, data);
        checked(await ctx.db.from("agent_runs").update({ status: report.partial ? "partial" : "completed", items_processed: report.count, summary_message: report.summary }).eq("user_id", ctx.uid).eq("id", log));
        return Response.json(report);
      } catch (e) {
        checked(await ctx.db.from("agent_runs").update({ status: "failed", summary_message: e instanceof Problem ? e.message : "Agen tidak dapat menyelesaikan langkah ini." }).eq("user_id", ctx.uid).eq("id", log));
        throw e;
      }
    } catch (e) { return failure(e); }
  };
}

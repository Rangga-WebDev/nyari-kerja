import type { Audit, JobApplication, JobListing, Listing, Resume, UserPreferences } from "@/types/career";
import { validEmail, verdictFor, type Semantic } from "./matchingEngine";
import { assess, compareCV, isApplied } from "./radar";

export type SemanticResult = { value?: Semantic; engine: string; note: string; unavailable?: boolean };
// Agent 3 never prepares kits for listings first seen more than three weeks ago.
const recentMs = 21 * 86400000;

/** Zero blind-spamming gate shared by the Consultant promotion and Agent 3. */
export function qualifies(j: JobListing, p: UserPreferences, now = Date.now()) {
  if (j.match_score === null || j.match_score < p.min_match_score || j.decision === "skipped" || isApplied(j)) return false;
  const a = assess(j, p, now);
  return !a.reject && a.geo.kind !== "restricted";
}
export const auditable = (j: JobListing, cv: Resume, p: UserPreferences, now = Date.now()) =>
  j.kanban_status === "scouted" && j.decision !== "skipped" && (j.match_score === null || j.audit_resume_id !== cv.id) && !assess(j, p, now).reject;
const storedAudit = (j: JobListing, p: UserPreferences): Audit => ({
  match_score: j.match_score, consultant_verdict: verdictFor(j.match_score ?? 0, p.min_match_score), consultant_summary: j.consultant_summary,
  matched_skills: j.matched_skills, missing_skills: j.missing_skills, cv_tips: j.cv_tips, match_parts: j.match_parts ?? null,
});
export type PlannedAudit = { job: JobListing; audit: Audit; engine: string; qualified: boolean; fresh: boolean };
export async function planAudits(jobs: JobListing[], cv: Resume, p: UserPreferences, budget: number,
  semantic?: (j: JobListing) => Promise<SemanticResult>, now = Date.now()) {
  const fresh = jobs.filter(j => auditable(j, cv, p, now)).map(job => ({ job, audit: compareCV(job, cv.parsed_profile, p), engine: "mesin lokal", fresh: true }))
    .sort((a, b) => b.audit.match_score! - a.audit.match_score! || b.job.created_at.localeCompare(a.job.created_at));
  let left = semantic ? budget : 0, used = 0;
  const notes: string[] = [];
  // Gemini only refines the strongest recent candidates (older ones are never auto-prepared); a quota/network failure stops further calls.
  for (const row of fresh) {
    if (left <= 0) break;
    if (row.audit.match_score! < p.min_match_score - 20 || now - Date.parse(row.job.created_at) > recentMs || assess(row.job, p, now).geo.kind === "restricted") continue;
    left--; used++;
    const r = await semantic!(row.job);
    if (r.value) { row.audit = compareCV(row.job, cv.parsed_profile, p, r.value); row.engine = r.engine; }
    else if (r.unavailable) { notes.push(r.note); left = 0; }
  }
  const stored = jobs.filter(j => j.kanban_status === "scouted" && j.audit_resume_id === cv.id && qualifies(j, p, now))
    .map(job => ({ job, audit: storedAudit(job, p), engine: job.audit_engine || "mesin lokal", fresh: false }));
  const rows: PlannedAudit[] = [...fresh, ...stored].map(r => ({ ...r, qualified: qualifies({ ...r.job, ...r.audit }, p, now) }));
  return { rows, used, note: notes.join(" ") };
}
export function bands(scores: number[], threshold: number) {
  const low = Math.max(0, threshold - 15);
  return { top: scores.filter(s => s >= threshold).length, mid: scores.filter(s => s < threshold && s >= low).length, low: scores.filter(s => s < low).length };
}
export const bandText = (b: ReturnType<typeof bands>) => `Sangat Cocok ${b.top} · Perlu Review ${b.mid} · Kurang Cocok ${b.low}`;
export function applyCandidates(jobs: JobListing[], taken: Set<string>, p: UserPreferences, now = Date.now()) {
  return jobs.filter(j => j.kanban_status === "qualified" && !taken.has(j.id) && now - Date.parse(j.created_at) <= recentMs && qualifies(j, p, now))
    .sort((a, b) => b.match_score! - a.match_score! || b.created_at.localeCompare(a.created_at));
}
export const kitStatus = (j: Pick<Listing, "hr_email">): JobApplication["delivery_status"] => validEmail(j.hr_email) ? "ready" : "needs_captcha";
export const freeSlots = (used: (number | null | undefined)[], cap: number) => Array.from({ length: cap }, (_, i) => i + 1).filter(n => !used.includes(n));
/** Auto mode sends only today's agent-prepared kits, so the daily cap also bounds emails. */
export const autoSendable = (a: JobApplication, j: JobListing | undefined, p: UserPreferences, day: string, now = Date.now()) =>
  !!j && a.agent_slot != null && a.agent_day === day && a.delivery_status === "ready" && !a.error_message && validEmail(j.hr_email) && qualifies(j, p, now);

export const stages = {
  scouted: "Ditemukan Scout", qualified: "Lolos Konsultan", queued: "Antrean Lamar",
  applied: "Sudah Dilamar", interview: "Interview", closed: "Offer / Ditolak",
} as const;
export type Stage = keyof typeof stages;
export type Agent = "scout" | "consultant" | "applier";
export type Watch = { id:string; name:string; roles:string[]; locations:string[]; companies:string[] };
export type Decision = "new" | "saved" | "skipped";
export type UserPreferences = {
  full_name: string; email_contact: string; phone_number: string; portfolio_url: string;
  target_roles: string[]; work_modes: string[]; preferred_locations: string[];
  min_salary_idr: number; excluded_keywords: string[]; min_match_score: number;
  max_daily_applications: number; applier_mode: "auto_email" | "copilot_approval";
  watches: Watch[]; home_country:string; time_zone:string; strict_salary:boolean;
  daily_email:boolean; deadline_email:boolean; digest_hour:number; ai_budget:number; autopilot_daily:boolean;
};
export type MatchParts = { skill:number; experience:number; preferences:number; language_location:number };
export type Channel = { kind:"gmail"|"none"|"simulasi"; ready:boolean; address:string; reason:string };
export type ResumeProfile = {
  summary: string; skills: string[]; experience: string[]; education: string[];
  languages: string[]; portfolio: string[];
};
export type CVAdvice = { field:keyof ResumeProfile; quote:string|null; advice:string };
export type CVReview = {
  key:string; target:string; engine:string; note:string; highlights:CVAdvice[]; priorities:CVAdvice[]; suggested:ResumeProfile;
  skillProofs?:{term:string;quote:string}[];
};
export type StoredProfile = ResumeProfile & { _rev?:string; _edited?:boolean; _review?:CVReview; _reviewUntil?:number };
export type Resume = { id: string; file_name: string; file_path: string; parsed_profile: StoredProfile };
export type Listing = {
  source_name: string; external_url: string; title: string; company: string; location: string;
  work_mode: string; salary_text: string; description: string; hr_email: string;
  published_at?:string|null; published_on?:string|null; deadline_at?:string|null; deadline_on?:string|null; expires_at?:string|null;
  source_links?: {source_name:string; external_url:string}[];
};
export type Audit = {
  match_score: number | null; consultant_verdict: "Belum Dinilai" | "Sangat Cocok" | "Perlu Review" | "Kurang Cocok";
  consultant_summary: string; matched_skills: string[]; missing_skills: string[]; cv_tips: string; match_parts: MatchParts | null;
};
export type JobListing = Listing & Audit & { id: string; kanban_status: Stage; user_notes: string; created_at: string;
  decision?:Decision; seen_at?:string|null; reminder_on?:string|null; manual_applied_at?:string|null;
  audit_key?:string|null; audit_engine?:string; audit_resume_id?:string|null; digest_at?:string|null; reminded_for?:string|null };
export type Draft = { cover_letter: string; email_subject: string; hr_answers: string[] };
export type JobApplication = Draft & {
  id: string; job_id: string; execution_method: "auto_email" | "copilot_kit";
  delivery_status: "ready" | "sent" | "needs_captcha" | "failed"; applied_at: string | null;
  error_message: string; created_at: string; agent_day?: string | null; agent_slot?: number | null; provider_ref?: string;
};
export type AgentRunLog = {
  id: string; agent_name: Agent; status: "running" | "completed" | "partial" | "failed";
  items_processed: number; summary_message: string; created_at: string; run_kind?:"scan"|"manual"|"audit"|null;
};
export type WorkState = {
  prefs: UserPreferences; resume: Resume | null; jobs: JobListing[]; applications: JobApplication[]; logs: AgentRunLog[];
};
export type Report = { count: number; summary: string; partial?: boolean; jobId?: string; stats?: Record<string, number> };
export const defaultPrefs: UserPreferences = {
  full_name: "", email_contact: "", phone_number: "", portfolio_url: "",
  target_roles: [], work_modes: ["WFH / Remote"], preferred_locations: ["Indonesia", "Remote Global"],
  min_salary_idr: 0, excluded_keywords: [], min_match_score: 75, max_daily_applications: 10, applier_mode: "copilot_approval",
  watches:[],home_country:"Indonesia",time_zone:"Asia/Jakarta",strict_salary:false,daily_email:false,deadline_email:false,digest_hour:8,
  ai_budget:5,autopilot_daily:false,
};
export const emptyAudit: Audit = {
  match_score: null, consultant_verdict: "Belum Dinilai", consultant_summary: "", matched_skills: [], missing_skills: [], cv_tips: "", match_parts: null,
};
export const emptyState = (): WorkState => ({ prefs: { ...defaultPrefs }, resume: null, jobs: [], applications: [], logs: [] });

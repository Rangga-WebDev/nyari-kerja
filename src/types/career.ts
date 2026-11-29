export const stages = {
  scouted: "Ditemukan Scout", qualified: "Lolos Konsultan", queued: "Antrean Lamar",
  applied: "Sudah Dilamar", interview: "Interview", closed: "Offer / Ditolak",
} as const;
export type Stage = keyof typeof stages;
export type Agent = "scout" | "consultant" | "applier";
export type UserPreferences = {
  full_name: string; email_contact: string; phone_number: string; portfolio_url: string;
  target_roles: string[]; work_modes: string[]; preferred_locations: string[];
  min_salary_idr: number; excluded_keywords: string[]; min_match_score: number;
  max_daily_applications: number; applier_mode: "auto_email" | "copilot_approval";
};
export type ResumeProfile = {
  summary: string; skills: string[]; experience: string[]; education: string[];
  languages: string[]; portfolio: string[];
};
export type Resume = { id: string; file_name: string; file_path: string; parsed_profile: ResumeProfile };
export type Listing = {
  source_name: string; external_url: string; title: string; company: string; location: string;
  work_mode: string; salary_text: string; description: string; hr_email: string;
};
export type Audit = {
  match_score: number | null; consultant_verdict: "Belum Dinilai" | "Sangat Cocok" | "Perlu Review" | "Kurang Cocok";
  consultant_summary: string; matched_skills: string[]; missing_skills: string[]; cv_tips: string;
};
export type JobListing = Listing & Audit & { id: string; kanban_status: Stage; user_notes: string; created_at: string };
export type Draft = { cover_letter: string; email_subject: string; hr_answers: string[] };
export type JobApplication = Draft & {
  id: string; job_id: string; execution_method: "auto_email" | "copilot_kit";
  delivery_status: "ready" | "sent" | "needs_captcha" | "failed"; applied_at: string | null;
  error_message: string; created_at: string;
};
export type AgentRunLog = {
  id: string; agent_name: Agent; status: "running" | "completed" | "partial" | "failed";
  items_processed: number; summary_message: string; created_at: string;
};
export type WorkState = {
  prefs: UserPreferences; resume: Resume | null; jobs: JobListing[]; applications: JobApplication[]; logs: AgentRunLog[];
};
export type Report = { count: number; summary: string; partial?: boolean; jobId?: string };
export const defaultPrefs: UserPreferences = {
  full_name: "", email_contact: "", phone_number: "", portfolio_url: "",
  target_roles: [], work_modes: ["WFH / Remote"], preferred_locations: ["Indonesia", "Remote Global"],
  min_salary_idr: 0, excluded_keywords: [], min_match_score: 75, max_daily_applications: 10, applier_mode: "copilot_approval",
};
export const emptyAudit: Audit = {
  match_score: null, consultant_verdict: "Belum Dinilai", consultant_summary: "", matched_skills: [], missing_skills: [], cv_tips: "",
};
export const BATCH = 5;
export const emptyState = (): WorkState => ({ prefs: { ...defaultPrefs }, resume: null, jobs: [], applications: [], logs: [] });

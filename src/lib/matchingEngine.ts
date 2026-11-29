import { emptyAudit, type Audit, type Draft, type JobListing, type Listing, type ResumeProfile, type UserPreferences } from "@/types/career";

export const uniq = (items: string[]) => [...new Set(items.map(x => x.trim()).filter(Boolean))];
export const trimList = (value: string) => uniq(value.split(/[,;\n]/)).slice(0, 40);
const norm = (value: string) => value.normalize("NFKC").toLowerCase();
const words = (value: string) => norm(value).match(/[\p{L}\d+#.]+/gu) ?? [];
export function plain(value: string) {
  return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<\/?(?:br|p|div|li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/[ \t]+/g, " ").replace(/\n\s*\n/g, "\n").trim();
}
export function webUrl(value: string): string {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return url.toString().replace(/\/$/, "");
  } catch { return ""; }
}
export const validEmail = (s: string) => s.length <= 254 && /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(s);
const catalog = "TypeScript,JavaScript,React,Next.js,Vue,Angular,HTML,CSS,Tailwind CSS,Node.js,Python,Java,Go,PHP,C++,C#,SQL,PostgreSQL,Excel,Power BI,Tableau,PowerPoint,Word,Figma,UI/UX,Design System,User Research,Prototyping,Accessibility,Git,Docker,AWS,Agile,Scrum,Project Management,Akuntansi,Pembukuan,Pajak,Administrasi,Komunikasi,Customer Service,SEO,Copywriting,Analisis Data,Marketing,Sales".split(",");
function contains(text: string, term: string) {
  const escaped = norm(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return !!escaped && new RegExp(`(?:^|[^\\p{L}\\d])${escaped}(?=$|[^\\p{L}\\d])`, "u").test(norm(text));
}
function languages(text: string, explicit = "") {
  const patterns: [string, RegExp][] = [["Indonesia", /bahasa indonesia|indonesian/i], ["Inggris", /inggris|english/i], ["Jerman", /jerman|german|deutsch/i], ["Mandarin", /mandarin|chinese/i], ["Jepang", /jepang|japanese/i], ["Prancis", /prancis|french/i]];
  return patterns.filter(([label,pattern]) => pattern.test(text) || contains(explicit,label)).map(([label]) => label);
}
export function parseProfile(raw: string): ResumeProfile {
  const lines = raw.replace(/\r/g, "").split("\n").map(x => x.trim()).filter(Boolean);
  const sections: Record<string, string[]> = { skills: [], experience: [], education: [], summary: [], languages: [] };
  let section = "summary";
  for (const line of lines) {
    const header = line.match(/^(skills?|keahlian|keterampilan|pengalaman(?: kerja)?|(?:work )?experience|pendidikan|education|profil|ringkasan|summary|bahasa|languages?|portofolio|portfolio)(?:\s*:\s*(.*)|\s*)$/i);
    if (header) {
      section = /^(skill|keahlian|keterampilan)/i.test(header[1]) ? "skills" : /pengalaman|experience/i.test(header[1]) ? "experience" : /pendidikan|education/i.test(header[1]) ? "education" : /bahasa|languages?/i.test(header[1]) ? "languages" : /port[of]/i.test(header[1]) ? "other" : "summary";
      if (header[2]) sections[section]?.push(header[2]);
    } else sections[section]?.push(line);
  }
  const cleanLine = (s: string) => s.replace(/^[•*-]\s*/, "").slice(0, 400);
  return {
    summary: (sections.summary.find(x => x.length >= 30 && !x.includes("@")) ?? lines.find(x => x.length >= 25) ?? lines[0] ?? "").slice(0, 500),
    skills: uniq([...catalog.filter(s => contains(raw, s)), ...sections.skills.flatMap(s => trimList(cleanLine(s))).filter(s => s.length <= 50)]).slice(0, 60),
    experience: uniq((sections.experience.length ? sections.experience : lines.filter(x => /\b\d+\+?\s*(tahun|years?)\b/i.test(x))).map(cleanLine)).slice(0, 12),
    education: uniq((sections.education.length ? sections.education : lines.filter(x => /\b(s[123]|sarjana|universit\w+|bachelor|diploma|sm[ak])\b/i.test(x))).map(cleanLine)).slice(0, 8),
    languages: languages(raw,sections.languages.join(" ")), portfolio: uniq((raw.match(/https?:\/\/[^\s<>()]+/g) ?? []).map(webUrl)).slice(0, 8),
  };
}
function locationOK(job: Listing, p: UserPreferences) {
  return !p.preferred_locations.length || p.preferred_locations.some(l => /^(remote global|worldwide|global)$/i.test(l)
    ? job.work_mode === "WFH / Remote" && /worldwide|anywhere|global|seluruh dunia/i.test(job.location)
    : contains(job.location, l));
}
function salaryIDR(text: string) {
  const match = text.match(/(?:Rp\.?|IDR)\s*([\d.,]+)\s*(juta|jt|ribu|rb)?/i);
  if (!match) return null;
  const amount = match[2] ? Number(match[1].replace(",", ".")) * (/juta|jt/i.test(match[2]) ? 1e6 : 1e3) : Number(match[1].replace(/[.,]/g, ""));
  return /per tahun|\/tahun|annual|year/i.test(text) ? amount / 12 : amount;
}
function flags(job: Listing, p: UserPreferences) {
  return [
    !p.work_modes.length || p.work_modes.includes("Semua") || p.work_modes.includes(job.work_mode),
    !p.target_roles.length || p.target_roles.some(r => norm(job.title).includes(norm(r))),
    locationOK(job, p),
    !p.min_salary_idr || (salaryIDR(job.salary_text) ?? -1) >= p.min_salary_idr,
  ];
}
export function prefilter(jobs: Listing[], p: UserPreferences, existing: Iterable<string> = []) {
  const seen = new Set(existing);
  return jobs.filter(j => {
    if (seen.has(j.external_url) || !flags(j, p).every(Boolean) || p.excluded_keywords.some(k => norm(`${j.title} ${j.company} ${j.description}`).includes(norm(k)))) return false;
    seen.add(j.external_url);
    return true;
  });
}
export function weightScore(skill: number, experience: number, preferences: number, languageLocation: number) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return Math.round((45 * clamp(skill) + 25 * clamp(experience) + 20 * clamp(preferences) + 10 * clamp(languageLocation)) / 100);
}
const years = (s: string) => Math.max(0, ...Array.from(s.matchAll(/\b(\d{1,2})\+?\s*(?:tahun|years?)/gi), m => Number(m[1])));
export type Semantic = { skill: number; experience: number; reason: string; tip: string };
export function auditJob(job: Listing, cv: ResumeProfile, p: UserPreferences, semantic?: Semantic): Audit {
  const jd = `${job.title}\n${job.description}`;
  const required = uniq([...catalog, ...cv.skills]).filter(s => contains(jd, s));
  const matched = required.filter(s => cv.skills.some(v => norm(v) === norm(s)));
  const missing = required.filter(s => !matched.includes(s));
  const exp = cv.experience.join(" ");
  const needed = years(job.description);
  const overlap = words(job.title).filter(w => w.length > 2 && contains(`${exp} ${cv.summary}`, w)).length;
  let skill = required.length ? 100 * matched.length / required.length : 30;
  let experience = needed ? Math.min(100, years(exp) / needed * 100) : overlap && exp ? 90 : exp ? 55 : 20;
  if (semantic) { skill = (skill + semantic.skill) / 2; experience = (experience + semantic.experience) / 2; }
  const requiredLang = languages(job.description);
  const lang = requiredLang.length ? requiredLang.filter(l => cv.languages.includes(l)).length / requiredLang.length : 1;
  const score = weightScore(skill, experience, flags(job, p).filter(Boolean).length * 25, (lang + Number(locationOK(job, p))) * 50);
  return { match_score: score, consultant_verdict: score >= p.min_match_score ? "Sangat Cocok" : score >= Math.max(0, p.min_match_score - 15) ? "Perlu Review" : "Kurang Cocok",
    consultant_summary: semantic?.reason ?? `${matched.length} dari ${required.length} keterampilan yang teridentifikasi sesuai CV. ${needed ? `Lowongan meminta ${needed} tahun pengalaman; CV mencantumkan ${years(exp)} tahun.` : "Masa pengalaman minimum tidak disebutkan."}`,
    matched_skills: matched, missing_skills: missing,
    cv_tips: semantic?.tip ?? (missing.length ? `Jika memang dikuasai, tambahkan contoh pekerjaan yang menunjukkan ${missing.slice(0, 3).join(", ")}.` : "Cantumkan satu hasil kerja terukur yang relevan dengan posisi ini."),
  };
}
export const qualified = (j: JobListing, p: UserPreferences) => j.match_score !== null && j.match_score >= p.min_match_score;
export function draftFor(job: JobListing, cv: ResumeProfile, p: UserPreferences): Draft {
  const skills = job.matched_skills.slice(0, 4).join(", ");
  const name = p.full_name || "Pelamar";
  return { email_subject: `Lamaran ${job.title} — ${name}`,
    cover_letter: `Yth. Tim Rekrutmen ${job.company},\n\nSaya ${name}, berminat melamar posisi ${job.title}. ${skills ? `Keterampilan saya dalam ${skills} relevan dengan kebutuhan posisi ini.` : "Profil dan pengalaman yang relevan saya cantumkan dalam CV."}${cv.experience[0] ? ` Pengalaman saya: ${cv.experience[0]}.` : ""}\n\nSaya bersedia mendiskusikan bagaimana saya dapat berkontribusi pada tim Anda. Terima kasih atas pertimbangannya.\n\nHormat saya,\n${name}`,
    hr_answers: [`Mengapa posisi ini? Saya tertarik menerapkan ${skills || "pengalaman yang tercantum di CV"} sebagai ${job.title}.`, `Pengalaman terkait: ${cv.experience[0] || "Lihat riwayat saya pada CV terlampir."}`] };
}
export const makeJob = (j: Listing): JobListing => ({ ...j, ...emptyAudit, id: crypto.randomUUID(), created_at: new Date().toISOString(), kanban_status: "scouted", user_notes: "" });
export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
export function csv(rows: string[][]) {
  return "\uFEFF" + rows.map(row => row.map(cell => `"${(/^\s*[=+@\-\t\r]/.test(cell) ? "'" : "") + cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
}

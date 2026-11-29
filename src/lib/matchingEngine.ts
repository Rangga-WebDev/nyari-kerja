import { emptyAudit, type Audit, type JobListing, type Listing, type ResumeProfile, type UserPreferences } from "@/types/career";
import { distinctSkills, mentionedSkills, professionalText, skillMatch, workMonths } from "./cvEvidence";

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
// Only an address the ad itself names as the application channel, never any address in the text.
export function applyEmail(text: string) {
  const found = text.match(/(?:apply|applications?|lamaran|bewerbung|recruitment|rekrutmen|kirim(?:kan)?\s+(?:cv|lamaran|berkas|resume)|send\s+(?:your\s+)?(?:cv|resume|application))[^@\n]{0,80}?\s([\w.+-]+@[\w.-]+\.[a-z]{2,})/i)?.[1] ?? "";
  return validEmail(found) ? found : "";
}
function contains(text: string, term: string) {
  const escaped = norm(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return !!escaped && new RegExp(`(?:^|[^\\p{L}\\d])${escaped}(?=$|[^\\p{L}\\d])`, "u").test(norm(text));
}
function languages(text: string, explicit = "") {
  const patterns: [string, RegExp][] = [["Indonesia", /bahasa indonesia|indonesian/i], ["Inggris", /inggris|english/i], ["Jerman", /jerman|german|deutsch/i], ["Mandarin", /mandarin|chinese/i], ["Jepang", /jepang|japanese/i], ["Prancis", /prancis|french/i]];
  return patterns.filter(([label,pattern]) => pattern.test(text) || contains(explicit,label)).map(([label]) => label);
}
const headings = {
  summary:/^(?:(?:professional|career|personal) (?:summary|profile)|summary|profile|profil(?: singkat| profesional)?|ringkasan(?: diri| profil| profesional)?|tentang saya|about me)$/i,
  skills:/^(?:(?:technical|key|core|hard|soft|professional) )?(?:skills?|competenc(?:ies|es)|keahlian(?: teknis| utama)?|keterampilan(?: teknis| utama)?|kompetensi(?: utama)?|tools(?: & technologies)?)$/i,
  experience:/^(?:(?:professional|relevant|work|internship|employment|volunteer) experience|experience|employment history|work history|pengalaman(?: kerja| profesional| magang| organisasi)?|riwayat (?:kerja|pekerjaan)|magang)$/i,
  education:/^(?:education(?:al background)?|academic background|riwayat pendidikan|pendidikan(?: (?:formal|terakhir))?)$/i,
  projects:/^(?:selected projects|personal projects|projects?|proyek(?: pilihan| pribadi)?|projek|pengalaman proyek)$/i,
  languages:/^(?:languages?(?: proficiency)?|bahasa(?: yang dikuasai)?|kemampuan bahasa)$/i,
  portfolio:/^(?:portfolio|portofolio|tautan karya)$/i,
  other:/^(?:certifications?|sertifikasi|penghargaan|awards?|interests?|hobi|references?|referensi|kontak|contact(?: details| information)?|data pribadi|biodata)$/i,
};
type Section=keyof typeof headings|"intro";
const contact=/@|https?:\/\/|www\.|(?:^|\s)(?:\+62|08)[\d ()-]{7,}|^(?:nama|name|email|telepon|alamat|address|phone|nik|tanggal lahir|usia|agama|gender|nationality)\s*:/i;
const degree=/\b(?:s[- ]?[123]|sarjana|universit\w+|bachelor|master of|diploma|sm[ak])\b/i;
export function parseProfile(raw:string):ResumeProfile {
  const lines=raw.normalize("NFKC").replace(/[ \t|;]+(?=(?:pengalaman(?: kerja)?|work experience|pendidikan|education|technical skills|skills|keahlian|bahasa|languages|portofolio|portfolio)\s*:)/gi,"\n")
    .split(/\r\n?|\n|\f/).map(x=>x.replace(/^[\s•●▪*-]+/,"").replace(/[ \t]+/g," ").trim()).filter(Boolean);
  const sections:Record<Section,string[]>={intro:[],summary:[],skills:[],experience:[],education:[],languages:[],portfolio:[],projects:[],other:[]};
  let section:Section="intro";
  for(const line of lines){
    const parts=line.match(/^(.{1,55}?)\s*(?::|\s[–—-]\s)\s*(.*)$/);
    const label=(parts?.[1]??line).replace(/[:.]+$/,"").trim();
    const key=(Object.keys(headings) as (keyof typeof headings)[]).find(k=>headings[k].test(label));
    if(key){section=key;if(parts?.[2])sections[key].push(parts[2]);}else sections[section].push(line);
  }
  const professional=(s:string)=>s.length>0&&!contact.test(s)&&(!/^[-–\d\s/]+$/.test(s)||workMonths([s])!==null);
  const source=sections.summary.length?sections.summary:sections.intro.filter(s=>s.length>=25&&s.split(/\s+/).length>=4&&!degree.test(s));
  const summary=source.map(s=>professionalText(s)).filter(professional).slice(0,3).join(" ").slice(0,500);
  const explicit=sections.skills.flatMap(s=>s.replace(/^(?:tools|frameworks?|teknologi|programming languages|bahasa pemrograman)\s*:\s*/i,"").split(/[,;|•●▪]|\s\/\s/))
    .map(s=>s.trim()).filter(s=>s.length>0&&s.length<=60&&professional(s));
  const exp=sections.experience.length?sections.experience:sections.intro.filter(s=>!degree.test(s)&&!/\b(?:usia|umur|years old)\b/i.test(s)&&
    (/\b\d+\+?\s*(?:tahun|years?)\b/i.test(s)||workMonths([s])!==null||/^(?:mengelola|merancang|membangun|menganalisis|menangani|menyusun|developed|implemented|designed|managed|processed)\b/i.test(s)));
  const work=uniq([...exp.map(s=>professionalText(s)).filter(professional),...sections.projects.map(s=>professionalText(s)).filter(s=>s&&professional(s)).map(s=>`Proyek: ${s}`)]).map(s=>s.slice(0,400)).slice(0,24);
  const education=uniq((sections.education.length?sections.education:sections.intro.filter(s=>degree.test(s))).filter(professional)).map(s=>s.slice(0,400)).slice(0,12);
  const lang=sections.languages.join(" ");
  const languageLines=sections.languages.flatMap(s=>s.split(/[,;|]|\s+(?:dan|and)\s+/i)).map(s=>s.trim()).filter(s=>s&&s.length<=60&&professional(s));
  const known=languages(lang,lang);
  const languageList=known.map(l=>languageLines.find(s=>languages(s,s).includes(l)&&/\b(?:[abc][12]|native|fluent|fasih|advanced|intermediate|basic|dasar|aktif|pasif|ibu)\b/i.test(s))??l);
  const claims=[summary,...work,...sections.skills].join("\n").split(/[;\n]|(?<=[.!?])\s+/).map(s=>s.replace(/\b(?:belum (?:pernah |menguasai|menggunakan)|tidak (?:pernah|menguasai)|no experience (?:with|in)|want to learn|ingin (?:belajar|mempelajari))\b.*$/i,""));
  return {summary,skills:distinctSkills([...explicit.filter(s=>!/\b(?:belum|ingin|tidak|want to learn|no experience)\b/i.test(s)),...mentionedSkills(claims.join("\n"))]).slice(0,60),
    experience:work,education,languages:uniq([...languageList,...languageLines.filter(s=>!languages(s,s).length),...(!lang?languages(summary):[])]).slice(0,15),
    portfolio:uniq((raw.match(/https?:\/\/[^\s<>()]+/gi)??[]).map(s=>webUrl(s.replace(/[.,;]+$/,"")))).slice(0,8)};
}
export function salaryIDR(text: string) {
  if (/maksimal|up to|hourly|daily|weekly|fortnightly|per[- ](?:hour|day|week|jam|hari|minggu)|\/(?:jam|hari|minggu)|periode tidak dicantumkan/i.test(text)) return null;
  const match = text.match(/(?:Rp\.?|IDR)\s*([\d.,]+)\s*(juta|jt|ribu|rb)?/i);
  if (!match) return null;
  const amount = match[2] ? Number(match[1].replace(",", ".")) * (/juta|jt/i.test(match[2]) ? 1e6 : 1e3) : Number(match[1].replace(/[.,]/g, ""));
  return /per tahun|\/tahun|annual|year/i.test(text) ? amount / 12 : amount;
}
export function weightScore(skill: number, experience: number, preferences: number, languageLocation: number) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return Math.round((45 * clamp(skill) + 25 * clamp(experience) + 20 * clamp(preferences) + 10 * clamp(languageLocation)) / 100);
}
const duration=/\b(\d{1,2})(?:\s*[-–—]\s*\d{1,2})?\+?\s*(?:tahun|years?)\b/gi;
function years(s:string,role:"cv"|"job"):number|null {
  const values:number[]=[];
  for(const line of s.split(/[\n.;]/)){
    if(/\b(?:usia|umur|years? old|age|berdiri|founded|sejak perusahaan)\b/i.test(line))continue;
    for(const m of line.matchAll(duration))if(role==="cv"||/\b(?:pengalaman|experience|minimal|minimum|at least|required)\b/i.test(line))values.push(Number(m[1]));
  }
  return values.length?Math.max(...values):null;
}
export const verdictFor = (score: number, threshold: number): Audit["consultant_verdict"] =>
  score >= threshold ? "Sangat Cocok" : score >= Math.max(0, threshold - 15) ? "Perlu Review" : "Kurang Cocok";
export type Semantic = { skill: number; experience: number; reason: string; tip: string };
export function auditJob(job: Listing, cv: ResumeProfile, p: UserPreferences, fit:{preferences:number;location:number}, semantic?: Semantic): Audit {
  const jd = `${job.title}\n${job.description}`;
  const {required,matched,missing}=skillMatch(jd,cv.skills);
  const exp = cv.experience.join("\n");
  const needed = years(job.description,"job"), explicit = years(`${exp}\n${cv.summary}`,"cv"), months=workMonths(cv.experience);
  const documented=explicit??(months!==null?months/12:null);
  const overlap = words(job.title).filter(w => w.length > 2 && contains(`${exp} ${cv.summary}`, w)).length;
  let skill = required.length ? 100 * matched.length / required.length : 50;
  let experience = needed && documented!==null ? Math.min(100, documented / needed * 100) : overlap && exp ? (needed?60:90) : exp ? 50 : 20;
  if (semantic) { skill = (skill + semantic.skill) / 2; experience = (experience + semantic.experience) / 2; }
  const requiredLang = languages(job.description);
  const channel=languages(cv.languages.join(", "),cv.languages.join(", "));
  const lang = requiredLang.length ? requiredLang.filter(l => channel.includes(l)).length / requiredLang.length : 1;
  const languageLocation = (lang*100 + fit.location)/2, part = (n:number) => Math.round(Math.max(0, Math.min(100, n)));
  const score = weightScore(skill, experience, fit.preferences, languageLocation);
  return { match_score: score, consultant_verdict: verdictFor(score, p.min_match_score),
    consultant_summary: semantic?.reason ?? `${required.length?`${matched.length} dari ${required.length} keahlian yang terbaca pada iklan tercantum di CV${matched.length?`: ${matched.slice(0,4).join(", ")}`:""}.`:"Syarat keahlian spesifik belum terbaca dari iklan."} ${needed?`Iklan menyebut ${needed} tahun; ${explicit!==null?`CV menyebut ${explicit} tahun. Periksa relevansi bidangnya.`:months!==null?`rentang tanggal pengalaman mencakup sekitar ${months} bulan tanpa menghitung periode tumpang tindih dua kali. Periksa relevansi bidangnya.`:"durasi pengalaman belum bisa dipastikan dari CV."}`:"Masa pengalaman minimum tidak disebutkan."}`,
    matched_skills: matched, missing_skills: missing,
    cv_tips: semantic?.tip ?? (missing.length ? `Jika memang dikuasai, tambahkan contoh pekerjaan yang menunjukkan ${missing.slice(0, 3).join(", ")}.` : "Cantumkan satu hasil kerja terukur yang relevan dengan posisi ini."),
    match_parts: { skill: part(skill), experience: part(experience), preferences: part(fit.preferences), language_location: part(languageLocation) },
  };
}
export const makeJob = (j: Listing): JobListing => ({ ...j, ...emptyAudit, id: crypto.randomUUID(), created_at: new Date().toISOString(), kanban_status: "scouted", user_notes: "" });
export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
export function csv(rows: string[][]) {
  return "\uFEFF" + rows.map(row => row.map(cell => `"${(/^\s*[=+@\-\t\r]/.test(cell) ? "'" : "") + cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
}

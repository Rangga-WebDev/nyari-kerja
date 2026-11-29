import type { Draft, Listing, ResumeProfile, UserPreferences } from "@/types/career";
import { keyRequirements } from "./radar";
import { canonicalSkill, mentionedSkills, professionalText, skillMatch } from "./cvEvidence";
import { positiveEvidence, relevantLines } from "./cvCoach";
import { record } from "./manual";

export type Lang = "id" | "en";
export type Contact = Pick<UserPreferences, "full_name" | "email_contact" | "phone_number" | "portfolio_url">;
export type Letter = { paragraphs: string[]; refs: string[] };
const idWords = new Set(["dan","yang","dengan","untuk","kami","anda","dalam","atau","akan","pengalaman","di","ke","dari","ini","sebagai","mampu","minimal","tahun"]);
const enWords = new Set(["and","the","with","for","you","our","we","will","of","experience","to","in","as","is","are","this","years","required"]);
export function letterLanguage(j: Pick<Listing, "title" | "description">): Lang {
  let id = 0, en = 0;
  for (const w of `${j.title} ${j.description}`.slice(0, 5000).toLowerCase().match(/\p{L}+/gu) ?? []) { if (idWords.has(w)) id++; else if (enWords.has(w)) en++; }
  return id > en ? "id" : "en";
}
const words = {
  id: { greet:(c:string)=>`Yth. Tim Rekrutmen ${c},`, intro:(t:string)=>`Saya ingin melamar posisi ${t}.`,
    skills:(s:string)=>`Keahlian yang saya cantumkan di CV dan relevan dengan iklan ini adalah ${s}.`, fact:(f:string)=>`Salah satu contoh dari riwayat saya: ${f}.`,
    close:"Saya bersedia membahas pengalaman saya lebih lanjut. CV saya terlampir. Terima kasih atas pertimbangannya.", sign:"Hormat saya,",
    subject:(t:string)=>`Lamaran ${t}`, qSkill:(t:string,s:string)=>`Keahlian apa yang relevan untuk ${t}? Di CV saya tercantum ${s}.`, qFact:(f:string)=>`Apa contoh pengalaman atau proyek Anda? ${f}` },
  en: { greet:(c:string)=>`Dear ${c} Hiring Team,`, intro:(t:string)=>`I am applying for the ${t} position.`,
    skills:(s:string)=>`The skills listed on my CV that match this role include ${s}.`, fact:(f:string)=>`One example from my background: ${f}.`,
    close:"I would welcome the chance to discuss my experience further. My CV is attached. Thank you for your consideration.", sign:"Kind regards,",
    subject:(t:string)=>`Application: ${t}`, qSkill:(t:string,s:string)=>`Which skills are relevant to ${t}? My CV lists ${s}.`, qFact:(f:string)=>`Describe a relevant experience or project. ${f}` },
};
export function prepareKit(job: Listing, cv: ResumeProfile, who: Contact, written?: string[]): Draft {
  const lang = letterLanguage(job), t = words[lang], name = who.full_name.trim();
  const requirements = keyRequirements(job.description), brief = `${job.title} ${requirements.join(" ")} ${job.description.slice(0, 2000)}`;
  const {matched} = skillMatch(brief, cv.skills), skills = matched.slice(0, 4).join(", ");
  const experience = relevantLines(cv.experience.map(s => professionalText(s, name)).filter(s => s && positiveEvidence(s)), `${job.title} ${skills} ${requirements.join(" ")}`)[0];
  const fact = (experience || professionalText(cv.summary, name)).replace(/[.;]+$/, "");
  const contact = [who.email_contact, who.phone_number, who.portfolio_url].map(s => s.trim()).filter(Boolean).join(" · ");
  const body = written ?? [t.intro(job.title), skills ? t.skills(skills) : "", fact ? t.fact(fact) : "", t.close];
  return {email_subject: `${t.subject(job.title)}${name ? ` — ${name}` : ""}`.replace(/[\r\n]+/g, " ").slice(0, 200),
    cover_letter: [t.greet(job.company), ...body, [t.sign, name, contact].filter(Boolean).join("\n")].filter(Boolean).join("\n\n"),
    hr_answers: [...(skills ? [t.qSkill(job.title, skills)] : []), ...(fact ? [t.qFact(`${fact}.`)] : [])]};
}
const numbers = (s: string) => s.match(/\d+(?:[.,]\d+)?%?/g) ?? [];
// A model letter is used only if every claim can be traced to the CV: cited excerpts, CV skills, CV numbers.
// The position and company names may be quoted, but skills inside them do not count as the applicant's.
export function groundedLetter(x: unknown, evidence: {id: string; text: string}[], allowedSkills: string[], names: string[] = []): x is Letter {
  if (!record(x) || !Array.isArray(x.paragraphs) || !Array.isArray(x.refs) || x.paragraphs.length < 2 || x.paragraphs.length > 4) return false;
  if (!x.paragraphs.every(p => typeof p === "string" && p.trim().length >= 30 && p.length <= 700)) return false;
  const ids = new Set(evidence.map(e => e.id));
  if (!x.refs.length || !x.refs.every(r => typeof r === "string" && ids.has(r))) return false;
  const body = (x.paragraphs as string[]).join("\n"), allowed = new Set([...evidence.map(e => e.text), ...names].flatMap(numbers));
  const claims = names.filter(n => n.trim()).reduce((t, n) => t.replace(new RegExp(n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), " "), body);
  const mine = new Set(allowedSkills.map(s => canonicalSkill(s).toLowerCase()));
  return !/https?:|www\.|@|[[\]{}<>]|\+?\d[\d ()-]{8,}\d/.test(body) && numbers(body).every(n => allowed.has(n)) &&
    mentionedSkills(claims).every(s => mine.has(s.toLowerCase()));
}

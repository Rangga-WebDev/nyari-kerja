import "server-only";
import { plain, validEmail, webUrl } from "./matchingEngine";
import { record } from "./manual";
import type { Listing } from "@/types/career";

export async function source(name: "Remotive" | "Arbeitnow"): Promise<Listing[]> {
  const rem = name === "Remotive";
  const response = await fetch(rem ? "https://remotive.com/api/remote-jobs?limit=80" : "https://www.arbeitnow.com/api/job-board-api", { next: { revalidate: 21600 }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("Sumber tidak tersedia.");
  const json = await response.json();
  const rows: unknown = rem ? json.jobs : json.data;
  if (!Array.isArray(rows)) throw new Error("Format sumber berubah.");
  return rows.filter(record).slice(0, 1000).flatMap(r => {
    const field = (k: string, max = 200) => typeof r[k] === "string" ? plain(r[k].slice(0, max * 3)).slice(0,max) : "";
    const external_url = webUrl(field("url", 2000)), title = field("title"), company = field("company_name");
    if (!external_url || !title || !company) return [];
    const description = field("description",16000);
    const email = description.match(/(?:apply|applications?|lamaran|bewerbung|recruitment)[^@\n]{0,80}?\s([\w.+-]+@[\w.-]+\.[a-z]{2,})/i)?.[1] ?? "";
    return [{ source_name: name, external_url, title, company, description,
      location: field(rem ? "candidate_required_location" : "location") || "Tidak dicantumkan",
      work_mode: rem || r.remote === true ? "WFH / Remote" : /\bhybrid\b/i.test(`${title} ${description}`) ? "Hybrid" : "Onsite",
      salary_text: field("salary") || "Tidak dicantumkan", hr_email: validEmail(email) ? email : "" }];
  });
}

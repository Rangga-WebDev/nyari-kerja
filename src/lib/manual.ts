import { plain, validEmail, webUrl } from "./matchingEngine";
import type { Listing } from "@/types/career";

export type ManualInput = { title: string; company: string; url: string; description: string; location: string; work_mode: string; salary_text: string; hr_email: string };
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export async function manualListing(input: unknown): Promise<Listing> {
  if (!record(input)) throw new Error("Periksa formulir lowongan manual.");
  const str = (key: string, max: number) => {
    const value = input[key];
    if (value != null && (typeof value !== "string" || value.length > max)) throw new Error("Isi lowongan tidak valid atau terlalu panjang.");
    return typeof value === "string" ? value.trim() : "";
  };
  const title = str("title", 200), company = str("company", 200), url = str("url", 2000), description = plain(str("description", 16000));
  if (!title || !company || description.length < 20) throw new Error("Isi posisi, perusahaan, dan sedikitnya 20 karakter deskripsi dari iklan untuk diaudit.");
  const hr_email = str("hr_email", 254);
  if (hr_email && !validEmail(hr_email)) throw new Error("Periksa alamat email rekrutmen.");
  const work_mode = str("work_mode", 30);
  if (!["WFH / Remote","Hybrid","Onsite"].includes(work_mode)) throw new Error("Pilih mode kerja yang tersedia.");
  let external_url = webUrl(url);
  if (url && !external_url) throw new Error("Gunakan tautan lowongan http atau https yang valid.");
  if (!url) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode([company,title,description].join("\n").toLowerCase()));
    external_url = "manual:" + Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
  }
  return { source_name: "Manual", title, company, description, external_url, hr_email, work_mode,
    salary_text: str("salary_text", 150) || "Tidak dicantumkan", location: str("location", 200) || "Tidak dicantumkan" };
}

import { PDFParse } from "pdf-parse";
import { getData } from "pdf-parse/worker";
import { parseProfile } from "@/lib/matchingEngine";
import { isConfigured } from "@/lib/config";
import { auth, body, bounded, checked, failure, Problem } from "@/lib/supabaseServer";
import type { Resume } from "@/types/career";
import { saveCorrection } from "@/lib/resumeStore";

export const runtime = "nodejs";
export async function PATCH(req:Request) {
  try {
    const ctx=await auth(req);
    return Response.json(await saveCorrection(ctx,await body(req)),{headers:{"Cache-Control":"no-store"}});
  } catch(e){return failure(e);}
}
const MAX_FILE = 3 * 1024 * 1024;
export async function POST(req: Request) {
  try {
    const preview = !isConfigured && req.headers.get("x-karirpilot-preview") === "1";
    const ctx = preview ? null : await auth(req);
    let raw = "", file_name = "CV teks", file_path = "", pdf: Buffer | undefined;
    if (req.headers.get("content-type")?.split(";")[0] === "application/pdf") {
      pdf = await bounded(req, MAX_FILE);
      if (pdf.subarray(0,5).toString() !== "%PDF-") throw new Problem("Berkas bukan PDF yang dapat dibaca.");
      try { file_name = decodeURIComponent(req.headers.get("x-file-name") ?? "CV.pdf").split(/[\\/]/).pop()!.replace(/[\u0000-\u001f]/g,"").slice(0,180) || "CV.pdf"; } catch { throw new Problem("Nama berkas tidak valid."); }
      PDFParse.setWorker(getData());
      const parser = new PDFParse({ data: new Uint8Array(pdf), useSystemFonts: false, isEvalSupported: false });
      try { raw = (await parser.getText({ first: 20, pageJoiner: "\n" })).text; }
      catch { throw new Problem("PDF terkunci atau tidak terbaca. Gunakan pilihan tempel teks CV."); }
      finally { await parser.destroy(); }
    } else {
      const data = await body(req);
      if (typeof data.text !== "string") throw new Problem("Pilih PDF atau tempel teks CV.");
      raw = data.text;
    }
    raw = raw.trim();
    if (raw.length < 20) throw new Problem("Tidak ada cukup teks pada CV. Untuk PDF hasil pindai, tempel teks CV (minimal 20 karakter).", 422);
    if (raw.length > 60000) throw new Problem("Gunakan maksimal 60.000 karakter teks CV.", 413);
    const parsed_profile = parseProfile(raw);
    const id = crypto.randomUUID();
    if (ctx) {
      const { db, uid } = ctx;
      const old = checked(await db.from("resumes").select("id").eq("user_id",uid).eq("is_active",true));
      if (pdf) {
        file_path = `${uid}/${id}.pdf`;
        const { error } = await db.storage.from("cv-files").upload(file_path, pdf, { contentType: "application/pdf" });
        if (error) throw new Problem("PDF gagal disimpan. Periksa bucket privat cv-files; CV sebelumnya tetap tersedia.", 503);
      }
      const inserted = await db.from("resumes").insert({ id, user_id: uid, file_name, file_path, raw_text: raw, parsed_profile });
      if (inserted.error) {
        if (file_path) await db.storage.from("cv-files").remove([file_path]);
        checked(inserted);
      }
      if (old?.length) checked(await db.from("resumes").update({ is_active: false }).eq("user_id",uid).in("id",old.map(r => r.id)));
    }
    return Response.json({ id, file_name, file_path, parsed_profile } satisfies Resume, { headers: { "Cache-Control":"no-store" } });
  } catch (e) { return failure(e); }
}

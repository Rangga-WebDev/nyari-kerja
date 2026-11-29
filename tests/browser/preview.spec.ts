import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function checkDesign(page:Page) {
  const issues = await page.evaluate(() => {
    const errors:string[] = [];
    if (document.documentElement.scrollWidth > innerWidth+1) errors.push("Halaman meluber horizontal");
    const rgb = (s:string) => s.match(/[\d.]+/g)?.map(Number) ?? [];
    const lum = (c:number[]) => c.slice(0,3).map(v => {const n=v/255;return n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4;}).reduce((a,v,i) => a+v*[.2126,.7152,.0722][i],0);
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      if (!(el instanceof HTMLElement) || !el.offsetWidth || !el.offsetHeight || el.closest("[aria-hidden=true],nextjs-portal")) continue;
      const style = getComputedStyle(el);
      if (el.matches("button,a.btn") && (el.getBoundingClientRect().height < 48 || !el.innerText.trim() || !el.querySelector("svg"))) errors.push(`Tombol ${el.innerText}`);
      if (el.matches("p,input,textarea,select") && parseFloat(style.fontSize) < 16) errors.push(`Teks kecil ${el.tagName}`);
      if (!Array.from(el.childNodes).some(n => n.nodeType===Node.TEXT_NODE && n.textContent?.trim())) continue;
      let bg=[255,255,255], parent:HTMLElement|null=el;
      while (parent) {const c=rgb(getComputedStyle(parent).backgroundColor);if(c.length===3 || c[3]===1){bg=c;break;}parent=parent.parentElement;}
      const [a,b]=[lum(rgb(style.color)),lum(bg)].sort((a,b)=>a-b);
      if ((b+.05)/(a+.05)<7) errors.push(`Kontras ${el.innerText.slice(0,32)}: ${((b+.05)/(a+.05)).toFixed(2)}`);
    }
    return errors;
  });
  expect(issues).toEqual([]);
}
test("setup, pipeline, audit, draf, catatan, CSV dan reset tanpa layanan eksternal",async ({page,context}) => {
  const errors:string[]=[], external:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(/^https?:/.test(r.url()) && new URL(r.url()).hostname!=="127.0.0.1") external.push(r.url());});
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Siapkan ruang kerja Anda."})).toBeVisible();
  await checkDesign(page);
  for (const [label,path] of [["Salin supabase_schema.sql","supabase_schema.sql"],["Salin template .env.local",".env.example"]]) {
    await page.getByRole("button",{name:label}).click();
    const normalize=(s:string)=>s.replaceAll("\r\n","\n");
    await expect.poll(async()=>normalize(await page.evaluate(()=>navigator.clipboard.readText()))).toBe(normalize(await readFile(path,"utf8")));
  }
  await page.getByRole("button",{name:"Coba Mode Pratinjau Lokal Sementara"}).click();
  await page.getByRole("button",{name:"Jalankan 3 Agen Sekarang"}).click();
  await expect(page.getByRole("status")).toContainText("paket lamaran");
  await checkDesign(page);
  await page.getByRole("button",{name:"Lihat audit"}).first().click();
  await expect(page.getByRole("dialog")).toContainText("Skill yang kurang");
  await checkDesign(page);await page.keyboard.press("Escape");await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button",{name:"Antrean Lamar",exact:true}).click();
  const editor=page.getByRole("article").filter({has:page.getByRole("heading",{name:"Frontend Developer",exact:true})}).filter({hasText:"Studio Lajur"});
  await editor.getByLabel("Surat lamaran").fill("Surat yang telah saya sesuaikan sendiri.");
  await editor.getByRole("button",{name:"Simpan draf"}).click();
  await editor.getByRole("button",{name:"Konfirmasi sudah saya kirim"}).click();await expect(editor).toHaveCount(0);
  await page.getByRole("button",{name:"Pelacak Kerja (Kanban)",exact:true}).click();
  const card=page.getByRole("article").filter({hasText:"Studio Lajur"});
  await card.getByRole("button",{name:"Pindah ke Interview"}).click();
  await card.getByRole("button",{name:"Catatan interview"}).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Siapkan contoh proyek.");
  await page.getByRole("button",{name:"Simpan catatan"}).click();
  await page.reload();await page.getByRole("button",{name:"Pelacak Kerja (Kanban)",exact:true}).click();
  await page.getByLabel("Tampilkan status").selectOption("interview");await expect(card).toContainText("Siapkan contoh proyek.");
  const download=page.waitForEvent("download");await page.getByRole("button",{name:"Ekspor CSV"}).click();expect((await download).suggestedFilename()).toMatch(/karirpilot.*\.csv$/);
  await page.getByRole("button",{name:"Antrean Lamar",exact:true}).click();await page.getByRole("button",{name:"Riwayat lamaran"}).click();
  await expect(editor.getByLabel("Surat lamaran")).toHaveValue("Surat yang telah saya sesuaikan sendiri.");
  await page.getByRole("button",{name:"Log Aktivitas",exact:true}).click();await expect(page.getByRole("list")).toContainText("mesin lokal");
  await page.getByRole("button",{name:"Hapus pratinjau"}).click();await page.getByRole("button",{name:"Hapus dan kembali ke setup"}).click();
  await page.reload();await expect(page.getByRole("button",{name:"Coba Mode Pratinjau Lokal Sementara"})).toBeVisible();
  expect(errors).toEqual([]);expect(external).toEqual([]);
});
test("ponsel: CV teks, preferensi, tambah iklan manual dan audit",async ({page}) => {
  await page.setViewportSize({width:375,height:812});await page.goto("/");
  await page.getByRole("button",{name:"Coba Mode Pratinjau Lokal Sementara"}).click();
  const nav=page.getByRole("navigation",{name:"Navigasi seluler"});await expect(nav).toBeVisible();await checkDesign(page);
  await nav.getByRole("button",{name:"CV & Preferensi"}).click();await page.getByRole("button",{name:"Tempel teks",exact:true}).click();
  await page.getByLabel("Teks CV",{exact:true}).fill("Frontend Developer untuk aplikasi pendidikan.\nKeahlian: React, SQL\nPengalaman: 4 tahun sebagai Frontend Developer\nBahasa: Indonesia");
  await page.getByRole("button",{name:"Baca dan simpan CV"}).click();await expect(page.getByRole("status")).toContainText("CV aktif sudah diperbarui");
  await page.getByLabel("Nama lengkap").fill("Rani Contoh");await page.getByRole("button",{name:"Simpan preferensi"}).click();
  await nav.getByRole("button",{name:"Pusat 3 Agen"}).click();await expect(page.getByRole("heading",{name:"Rani Contoh"})).toBeVisible();
  await page.getByRole("button",{name:"Tambah Lowongan Manual"}).click();const modal=page.getByRole("dialog");
  await modal.getByLabel("Posisi",{exact:true}).fill("Frontend Developer");await modal.getByLabel("Perusahaan",{exact:true}).fill("Kelas Contoh");
  await modal.getByLabel("Deskripsi dan persyaratan").fill("Kembangkan aplikasi dengan React dan SQL; minimal 2 tahun pengalaman.");
  await modal.getByLabel("Lokasi",{exact:true}).fill("Indonesia");await modal.getByRole("button",{name:"Simpan dan audit lowongan"}).click();
  await nav.getByRole("button",{name:"Pelacak Kerja (Kanban)"}).click();await page.getByRole("searchbox").fill("Kelas Contoh");
  await page.getByRole("button",{name:"Lihat audit"}).click();await expect(page.getByRole("dialog")).toContainText("Kelas Contoh");await checkDesign(page);
});
function samplePDF() {
  const text="BT /F1 14 Tf 50 700 Td (Frontend Developer with React and TypeScript.) Tj ET";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",`<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let doc="%PDF-1.4\n";const offsets=[0];
  objects.forEach((s,i)=>{offsets.push(doc.length);doc+=`${i+1} 0 obj\n${s}\nendobj\n`;});const start=doc.length;
  doc+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(x=>`${String(x).padStart(10,"0")} 00000 n \n`).join("")+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(doc,"ascii");
}
test("route PDF membaca PDF asli tanpa menyimpan; agen nyata tidak aktif tanpa Supabase",async ({request})=>{
  const endpoint="/api/parse-cv",headers={"content-type":"application/pdf","x-karirpilot-preview":"1","x-file-name":"contoh.pdf"};
  const r=await request.post(endpoint,{headers,data:samplePDF()});expect(r.status(),await r.text()).toBe(200);
  const result=await r.json();expect(result.parsed_profile.skills).toContain("TypeScript");expect(result.file_path).toBe("");
  expect((await request.post(endpoint,{headers,data:Buffer.from("Bukan dokumen PDF")})).status()).toBe(400);
  for (const agent of ["scout","consultant","applier"]) expect((await request.post(`/api/agents/${agent}`,{data:{}})).status()).toBe(503);
});

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const spec = await readFile("skema_database_supabase_konfigurasi_env_local.md", "utf8");
for (const [file, language] of [[".env.example", "env"], ["supabase_schema.sql", "sql"]]) {
  const contents = spec.match(new RegExp("^```" + language + "\\r?\\n([\\s\\S]*?\\r?\\n)```", "m"))?.[1];
  assert.ok(contents, `Blok ${language} tidak ditemukan`);
  if (process.argv.includes("--write")) await writeFile(file, contents);
  assert.equal((await readFile(file, "utf8")).replaceAll("\r\n", "\n"), contents.replaceAll("\r\n", "\n"), file);
}
console.log("Template env dan skema SQL cocok dengan spesifikasi.");

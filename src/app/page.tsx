import { readFile } from "node:fs/promises";
import path from "node:path";
import { isConfigured } from "@/lib/config";
import { senderReady } from "@/lib/delivery";
import Entry from "@/components/Entry";

export const dynamic = "force-dynamic";
export default async function Page() {
  const [env,sql] = isConfigured ? ["",""] : await Promise.all([".env.example","supabase_schema.sql"].map(name => readFile(path.join(process.cwd(),name),"utf8")));
  return <Entry configured={isConfigured} env={env} sql={sql} emailReady={senderReady()}/>;
}

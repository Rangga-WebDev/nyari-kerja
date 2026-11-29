import { readFile } from "node:fs/promises";
import path from "node:path";
import { isConfigured } from "@/lib/config";
import { senderReady } from "@/lib/delivery";
import Entry from "@/components/Entry";

export const dynamic = "force-dynamic";
export default async function Page() {
  const [env,sql,daily] = await Promise.all([
    isConfigured?"":readFile(path.join(process.cwd(),".env.example"),"utf8"),isConfigured?"":readFile(path.join(process.cwd(),"supabase_schema.sql"),"utf8"),
    readFile(path.join(process.cwd(),"supabase_daily.sql"),"utf8")]);
  return <Entry configured={isConfigured} env={env} sql={sql} daily={daily} emailReady={senderReady()}/>;
}

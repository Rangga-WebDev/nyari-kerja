import { collectDaily } from "@/lib/scoutRun";
import { agentRoute, preferences } from "@/lib/supabaseServer";

export const POST = agentRoute("scout", async (ctx,data)=>collectDaily(ctx,await preferences(ctx),data.manual));

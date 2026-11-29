import { activeResume, agentRoute, auth, failure, idOf, preferences, Problem, type Context } from "@/lib/supabaseServer";
import { applierRun, prepareOne, sendAll, sendOne, sendTest, type MailSetup } from "@/lib/agents";
import { channelFor, gmailTransport } from "@/lib/mailer";

function mailFor(ctx: Context): MailSetup {
  const channel = channelFor(ctx.email);
  return { channel, transport: channel.ready ? gmailTransport() : null };
}
export async function GET(req: Request) {
  try { return Response.json(channelFor((await auth(req)).email), { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { return failure(e); }
}
export const POST = agentRoute("applier", async (ctx, data) => {
  const actions = ["prepare", "run", "send", "send-all", "test"];
  if (typeof data.action !== "string" || !actions.includes(data.action)) throw new Problem("Aksi Auto-Applier tidak dikenal.");
  const [p, cv] = await Promise.all([preferences(ctx), activeResume(ctx)]);
  switch (data.action) {
    case "prepare": return prepareOne(ctx, idOf(data.jobId), p, cv);
    case "run": return applierRun(ctx, p, cv, mailFor(ctx));
    case "send": return sendOne(ctx, idOf(data.jobId), p, cv, mailFor(ctx));
    case "send-all": return sendAll(ctx, p, cv, mailFor(ctx));
    default: return sendTest(ctx, p, cv, mailFor(ctx));
  }
});

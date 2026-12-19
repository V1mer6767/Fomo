import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMessage, sendTyping } from "../telegram";
import { HELP_TEXT, commandToTask } from "./format";
import { rulesDigest, runAgent } from "./run";

const DAILY_LIMIT = () => Math.max(1, Number(process.env.AGENT_DAILY_LIMIT) || 40);

/** Handles one Telegram message from an allowed chat. Every run is logged in monitoring_jobs (job = "telegram_agent"), which also enforces the daily limit. */
export async function handleTelegramMessage(db: SupabaseClient, chatId: string, text: string) {
  const cmd = commandToTask(text);
  if (cmd.reply === "help" || !cmd.task) return sendMessage(chatId, HELP_TEXT);

  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  const { count } = await db.from("monitoring_jobs").select("id", { count: "exact", head: true }).eq("job", "telegram_agent").gte("started_at", since.toISOString());
  if ((count ?? 0) >= DAILY_LIMIT()) return sendMessage(chatId, `На сьогодні ліміт ${DAILY_LIMIT()} запитів вичерпано, продовжимо завтра 🙂`);

  const job = await db.from("monitoring_jobs").insert({ job: "telegram_agent" }).select("id").single();
  await sendTyping(chatId);
  const typing = setInterval(() => sendTyping(chatId), 4500);
  try {
    const r = await runAgent(db, cmd.task);
    clearInterval(typing);
    await sendMessage(chatId, r.text);
    if (job.data) await db.from("monitoring_jobs").update({ finished_at: new Date().toISOString(), status: "ok", stats: { mode: r.mode, model: r.model, steps: r.steps, tools: r.tools, usage: r.usage } }).eq("id", job.data.id);
  } catch (e: any) {
    clearInterval(typing);
    console.error("[agent]", e.message);
    // only the owner talks to the bot, so a short technical reason is useful for debugging
    const why = String(e.message).replace(/https?:\/\/\S+/g, "").slice(0, 160);
    const fallback = await rulesDigest(db, false).catch(() => "");
    await sendMessage(chatId, `AI не зміг відповісти 😕 (<code>${why}</code>)${fallback ? "\n\nПоки що топ за правилами:\n\n" + fallback : ""}`).catch(() => null);
    if (job.data) await db.from("monitoring_jobs").update({ finished_at: new Date().toISOString(), status: "error", error: String(e.message).slice(0, 500) }).eq("id", job.data.id);
  }
}

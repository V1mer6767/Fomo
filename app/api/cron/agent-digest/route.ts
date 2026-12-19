import { NextRequest, NextResponse } from "next/server";
import { cronAuth } from "@/lib/cron-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { TELEGRAM_CONFIGURED, allowedChats, sendMessage } from "@/lib/telegram";
import { runAgent } from "@/lib/agent/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Hobby + Fluid compute allows up to 300s

const DIGEST_TASK = "Зроби ранковий дайджест: 3 найважливіші новини для ринку за останні 24 години (чому саме вони і які активи зачіпають) і 1–3 важливі події з календаря на сьогодні-завтра. Почни з рядка «☀️ Ранковий дайджест».";

/** Morning digest pushed to Telegram. Called by GitHub Actions (monitor.yml) with the CRON_SECRET. */
async function handle(req: NextRequest) {
  const denied = cronAuth(req); if (denied) return denied;
  const chats = [...allowedChats()];
  if (!TELEGRAM_CONFIGURED() || !chats.length) return NextResponse.json({ ok: false, error: "TELEGRAM_BOT_TOKEN / TELEGRAM_ALLOWED_CHAT_IDS not set" }, { status: 503 });
  try {
    const r = await runAgent(supabaseAdmin(), DIGEST_TASK);
    for (const c of chats) await sendMessage(c, r.text);
    return NextResponse.json({ ok: true, mode: r.mode, steps: r.steps, tools: r.tools, usage: r.usage, chats: chats.length });
  } catch (e: any) { console.error("[cron/agent-digest]", e.message); return NextResponse.json({ ok: false, error: String(e.message).slice(0, 200) }, { status: 500 }); }
}
export const GET = handle; export const POST = handle;

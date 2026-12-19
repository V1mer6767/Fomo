import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { TELEGRAM_CONFIGURED, allowedChats, sendMessage } from "@/lib/telegram";
import { handleTelegramMessage } from "@/lib/agent/handle";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Hobby + Fluid compute allows up to 300s

/**
 * Telegram webhook. Security:
 *  - only Telegram knows TELEGRAM_WEBHOOK_SECRET (sent in the X-Telegram-Bot-Api-Secret-Token header);
 *  - only chats listed in TELEGRAM_ALLOWED_CHAT_IDS get answers, everyone else is silently ignored.
 * We answer 200 immediately and do the work in after(), so Telegram never retries a slow request.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!TELEGRAM_CONFIGURED() || !secret || secret.length < 16) return NextResponse.json({ error: "Telegram is not configured." }, { status: 503 });
  const a = Buffer.from(req.headers.get("x-telegram-bot-api-secret-token") ?? ""), b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const update = await req.json().catch(() => null) as any;
  const msg = update?.message;
  const chatId = msg?.chat?.id != null ? String(msg.chat.id) : null;
  if (!chatId) return NextResponse.json({ ok: true });

  const allowed = allowedChats();
  if (!allowed.size) {
    // setup mode: tell the owner which id to put into TELEGRAM_ALLOWED_CHAT_IDS
    if (msg.chat.type === "private") after(() => sendMessage(chatId, `Твій chat id: <code>${chatId}</code>\nДодай його у Vercel як TELEGRAM_ALLOWED_CHAT_IDS і зроби redeploy.`).catch(() => null));
    return NextResponse.json({ ok: true });
  }
  if (!allowed.has(chatId)) return NextResponse.json({ ok: true });

  const text = typeof msg.text === "string" ? msg.text : "";
  if (!text.trim()) {
    after(() => sendMessage(chatId, msg.voice ? "Голосові поки не вмію, напиши текстом 🙏" : "Я розумію тільки текст.").catch(() => null));
    return NextResponse.json({ ok: true });
  }
  after(() => handleTelegramMessage(supabaseAdmin(), chatId, text));
  return NextResponse.json({ ok: true });
}

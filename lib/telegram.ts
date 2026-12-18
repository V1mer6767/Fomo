import "server-only";
import { parseAllowedChats, sanitizeTelegramHtml, splitMessage, stripTags } from "./agent/format";

export const TELEGRAM_CONFIGURED = () => !!process.env.TELEGRAM_BOT_TOKEN;
export const allowedChats = () => parseAllowedChats(process.env.TELEGRAM_ALLOWED_CHAT_IDS);

async function api(method: string, body: object) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
  return j as { ok: boolean; description?: string };
}

export const sendTyping = (chatId: string | number) => api("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => null);

/** Sends model/agent output as Telegram HTML (sanitized), split into ≤4096-char messages; falls back to plain text if Telegram can't parse it. */
export async function sendMessage(chatId: string | number, text: string) {
  for (const part of splitMessage(sanitizeTelegramHtml(text))) {
    const r = await api("sendMessage", { chat_id: chatId, text: part, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    if (!r.ok) {
      console.error("[telegram] HTML send failed, retrying as plain text:", r.description);
      const p = await api("sendMessage", { chat_id: chatId, text: stripTags(part).slice(0, 4096), link_preview_options: { is_disabled: true } });
      if (!p.ok) throw new Error(`Telegram sendMessage failed: ${p.description}`);
    }
  }
}

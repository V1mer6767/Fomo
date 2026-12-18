// Pure helpers for the Telegram agent (no server-only imports, so they are unit-testable).

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The model is asked to answer in Telegram's HTML subset. Anything it writes is escaped first, then only
 * <b> <i> <u> <s> <code> and <a href="http(s)://…"> are turned back into tags — so a tool result or model output
 * can never inject other markup.
 */
export function sanitizeTelegramHtml(raw: string): string {
  let s = escapeHtml(raw.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"));
  s = s.replace(/&lt;(\/?)(b|i|u|s|code)&gt;/g, "<$1$2>");
  s = s.replace(/&lt;a href=(?:"|&quot;)(https?:\/\/[^"<>\s]+?)(?:"|&quot;)&gt;/g, (_m, url: string) => `<a href="${url.replace(/"/g, "%22")}">`);
  s = s.replace(/&lt;\/a&gt;/g, "</a>");
  return s;
}

/** Plain-text fallback if Telegram rejects the HTML. */
export const stripTags = (html: string) =>
  html.replace(/<a href="([^"]+)">(.*?)<\/a>/g, "$2 ($1)").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Telegram allows 4096 chars per message; split on paragraph, then line boundaries. */
export function splitMessage(text: string, max = 3900): string[] {
  const out: string[] = []; let cur = "";
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ""; };
  const add = (piece: string, sep: string) => {
    while (piece.length > max) { push(); out.push(piece.slice(0, max)); piece = piece.slice(max); }
    if (cur && cur.length + sep.length + piece.length > max) push();
    cur = cur ? cur + sep + piece : piece;
  };
  for (const para of text.split(/\n{2,}/)) {
    if (para.length <= max) add(para, "\n\n");
    else para.split("\n").forEach((line, i) => add(line, i === 0 ? "\n\n" : "\n"));
  }
  push();
  return out.length ? out : [""];
}

/** TELEGRAM_ALLOWED_CHAT_IDS="123,456" → Set of chat ids allowed to talk to the bot. */
export const parseAllowedChats = (v: string | undefined) =>
  new Set((v ?? "").split(/[,\s]+/).map(x => x.trim()).filter(x => /^-?\d+$/.test(x)));

/** Slash-commands → tasks for the agent. Free text is passed through as is. */
export function commandToTask(text: string): { task?: string; reply?: "help" } {
  const t = text.trim(); const cmd = t.split(/[\s@]/)[0].toLowerCase();
  switch (cmd) {
    case "/start": case "/help": return { reply: "help" };
    case "/top": return { task: "Які 3 найважливіші новини для ринку за останні 24 години і чому саме вони? Які активи вони зачіпають?" };
    case "/crypto": return { task: "Що зараз найважливіше для крипти (BTC, ETH та інші) за останні 24 години? Додай поточні ціни." };
    case "/forex": return { task: "Що зараз найважливіше для форексу і центробанків за останні 24 години? Додай поточні курси основних пар." };
    case "/week": return { task: "Які важливі події в економічному календарі на найближчі 7 днів і на що вони можуть вплинути?" };
    default: return { task: t.slice(0, 1500) };
  }
}

export const HELP_TEXT = [
  "<b>Trade Info агент</b> 🤖",
  "Пиши питання своїми словами, наприклад: <i>яка новина сьогодні найважливіша?</i> або <i>що там по біткоїну?</i>",
  "",
  "Команди:",
  "/top: топ-3 новини за добу",
  "/crypto: що важливо для крипти",
  "/forex: форекс і центробанки",
  "/week: календар на тиждень",
  "",
  "<i>Це аналіз новин, а не торгові сигнали.</i>",
].join("\n");

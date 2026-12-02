import type { CalEvent, Category, EventGroup, Importance } from "../types";

/** One shared shape for everything that "happens" in the app: news clusters and scheduled/released macro events. */
export type EventType = "rates" | "cpi" | "ppi" | "employment" | "unemployment" | "gdp" | "retail" | "pmi" | "speech" | "other";
export type EventKind = "news" | "calendar";
export type Verification = "official" | "confirmed" | "developing" | "unverified" | "scheduled";
export interface MarketEvent {
  id: string; kind: EventKind; title: string; category: Category | "macro"; type: EventType | null;
  at: string; timeKnown: boolean; country: string | null; description: string;
  sources: { name: string; url: string; publishedAt?: string }[]; assets: string[]; importance: Importance; verification: Verification;
  related: string[];                // ids of linked events (same group / same day+country+type)
  analysis?: string;                // short rule-based or AI note, never invented numbers
  chartHref: string | null;         // asset page for the first related asset
  macro?: { status: CalEvent["status"] | "postponed"; forecast?: string; previous?: string; actual?: string };
}

/* ---------- normalisation ---------- */
const TYPE_RULES: [EventType, RegExp][] = [
  ["rates", /\b(interest rate|rate decision|policy (rate|decision)|fomc|main refinancing|bank rate|cash rate|monetary policy|federal funds)\b/i],
  ["cpi", /\b(cpi|consumer price|inflation rate|core inflation|hicp)\b/i],
  ["ppi", /\b(ppi|producer price)\b/i],
  ["unemployment", /\b(unemployment|jobless|claimant)\b/i],
  ["employment", /\b(non-?farm|nfp|payrolls?|employment change|adp|jolts|job openings|average hourly earnings)\b/i],
  ["gdp", /\bgdp\b/i], ["retail", /\bretail sales\b/i], ["pmi", /\b(pmi|purchasing managers)\b/i],
  ["speech", /\b(speaks?|speech|testifies|testimony|press conference|meeting minutes|minutes)\b/i],
];
export const classifyType = (title: string): EventType => { for (const [t, re] of TYPE_RULES) if (re.test(title)) return t; return "other"; };
export const normTitle = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/\b(m\/m|q\/q|y\/y|mom|yoy|qoq|prelim(inary)?|final|flash|revised)\b/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export const TYPE_LABEL: Record<EventType, string> = { rates: "Interest rates", cpi: "Inflation (CPI)", ppi: "Producer prices (PPI)", employment: "Employment", unemployment: "Unemployment", gdp: "GDP", retail: "Retail sales", pmi: "PMI", speech: "Central-bank speech", other: "Other" };
/** Plain-language explainers: general economics, no data claims. */
export const TYPE_EXPLAIN: Record<EventType, string> = {
  rates: "The central bank sets its policy interest rate. Higher rates usually strengthen the currency and weigh on stocks, gold and crypto; cuts tend to do the opposite. Markets mostly react to the surprise versus expectations, and to the tone of the statement.",
  cpi: "Consumer prices measure how fast the cost of living rises. Hotter-than-expected inflation raises the odds of higher rates (often supporting the currency, pressuring stocks and gold); cooler data does the opposite.",
  ppi: "Producer prices track costs for businesses and often lead consumer inflation. A surprise can shift expectations for future CPI and rate policy.",
  employment: "Job-market data show how strong the economy is. Strong jobs can mean fewer rate cuts (supporting the currency); weak jobs raise recession and rate-cut expectations.",
  unemployment: "The share of people looking for work. A falling rate signals a tight labour market; a rising rate signals cooling and can move rate expectations.",
  gdp: "GDP measures the size and growth of the economy — the broadest gauge of economic health. Big surprises can move currencies and stock indices.",
  retail: "Retail sales reflect consumer spending, the main driver of many economies. Strong sales support growth and the currency; weak sales hint at slowdown.",
  pmi: "PMI surveys of purchasing managers are an early signal of business conditions. Readings above 50 indicate expansion, below 50 contraction.",
  speech: "Central-bank officials can hint at future policy. Markets look for changes in tone on inflation, growth and rates.",
  other: "A scheduled macro event. Its market effect depends on how the result compares with expectations.",
};

/* ---------- surprise ---------- */
export const parseNum = (s?: string | null): number | null => {
  if (!s) return null; const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/); if (!m) return null; let v = parseFloat(m[0]);
  if (/k\b/i.test(s)) v *= 1e3; else if (/m\b/i.test(s)) v *= 1e6; else if (/b\b/i.test(s)) v *= 1e9; return Number.isFinite(v) ? v : null;
};
/** "above"/"below" forecast when both numbers are known and differ; otherwise null (never guessed). */
export function surprise(forecast?: string, actual?: string): "above" | "below" | "inline" | null {
  const f = parseNum(forecast), a = parseNum(actual); if (f == null || a == null) return null;
  return Math.abs(a - f) < 1e-9 ? "inline" : a > f ? "above" : "below";
}

/* ---------- converters ---------- */
const hasTime = (iso: string) => !iso.includes("T00:00:00");
export function fromCalendar(e: CalEvent): MarketEvent {
  const type = e.kind === "central-bank" ? classifyType(e.title) === "other" ? "rates" : classifyType(e.title) : classifyType(e.title);
  return { id: e.id, kind: "calendar", title: e.title, category: e.kind === "central-bank" ? "central-banks" : "macro", type, at: e.date, timeKnown: hasTime(e.date), country: e.country, description: e.note ?? TYPE_EXPLAIN[type],
    sources: [{ name: e.source, url: e.sourceUrl }], assets: e.assets ?? [], importance: e.impact === "high" ? "high" : e.impact, verification: e.kind === "central-bank" ? "official" : "scheduled", related: [], chartHref: (e.assets ?? [])[0] ? `/assets/${e.assets![0]}` : null,
    macro: { status: e.status, forecast: e.forecast, previous: e.previous, actual: e.actual } };
}
export function fromGroup(g: EventGroup): MarketEvent {
  const first = g.articles.reduce((m, a) => (a.publishedAt < m ? a.publishedAt : m), g.articles[0]?.publishedAt ?? g.latest);
  return { id: g.id, kind: "news", title: g.title, category: g.category, type: null, at: first, timeKnown: true, country: g.country, description: g.articles[0]?.summary ?? "",
    sources: g.articles.map(a => ({ name: a.source, url: a.url, publishedAt: a.publishedAt })), assets: g.assets, importance: g.importance, verification: g.status === "confirmed" ? "confirmed" : g.status, related: [], chartHref: g.assets[0] ? `/assets/${g.assets[0]}` : null };
}

/* ---------- dedup + linking ---------- */
const rank: Record<Verification, number> = { official: 4, confirmed: 3, scheduled: 2, developing: 1, unverified: 0 };
const impRank: Record<Importance, number> = { low: 0, medium: 1, high: 2, critical: 3 };
const dayKey = (iso: string) => iso.slice(0, 10);
/** Calendar events describing the same release (same country, day, type) collapse into one; the richer record wins and sources are merged. */
export function dedupe(list: MarketEvent[]): MarketEvent[] {
  const out = new Map<string, MarketEvent>();
  for (const e of list) {
    const key = e.kind === "calendar" && e.type && e.type !== "other" ? `c|${e.country}|${dayKey(e.at)}|${e.type}|${e.type === "speech" || e.type === "pmi" || e.type === "gdp" || e.type === "cpi" || e.type === "ppi" || e.type === "retail" ? normTitle(e.title) : ""}` : `${e.kind}|${e.country}|${dayKey(e.at)}|${normTitle(e.title)}`;
    const cur = out.get(key); if (!cur) { out.set(key, { ...e, sources: [...e.sources] }); continue; }
    const [a, b] = (rank[e.verification] > rank[cur.verification] || (rank[e.verification] === rank[cur.verification] && Object.values(e.macro ?? {}).filter(Boolean).length > Object.values(cur.macro ?? {}).filter(Boolean).length)) ? [e, cur] : [cur, e];
    const urls = new Set(a.sources.map(s => s.url)); const merged: MarketEvent = { ...a, sources: [...a.sources, ...b.sources.filter(s => !urls.has(s.url))], assets: [...new Set([...a.assets, ...b.assets])],
      importance: impRank[a.importance] >= impRank[b.importance] ? a.importance : b.importance, timeKnown: a.timeKnown || b.timeKnown, at: a.timeKnown ? a.at : b.timeKnown ? b.at : a.at,
      macro: a.macro ? { ...b.macro, ...Object.fromEntries(Object.entries(a.macro).filter(([, v]) => v !== undefined)) } as MarketEvent["macro"] : b.macro };
    out.set(key, merged);
  }
  const arr = [...out.values()]; link(arr); return arr.sort((x, y) => +new Date(x.at) - +new Date(y.at));
}
/** related = events sharing an asset within ±2 days (cap 5). No claim of causation. */
export function link(arr: MarketEvent[]) {
  for (const e of arr) e.related = arr.filter(o => o !== e && o.assets.some(a => e.assets.includes(a)) && Math.abs(+new Date(o.at) - +new Date(e.at)) <= 2 * 864e5).slice(0, 5).map(o => o.id);
}

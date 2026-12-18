import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSET_IDS } from "../assets";
import { getAllQuotes } from "../providers/quotes";
import { getCalendar } from "../providers/calendar";
import { LEVELS, levelRank } from "../monitor/importance";
import type { Importance } from "../types";
import type { ToolDef } from "./llm";

const CATEGORIES = ["politics", "elections", "wars", "central-banks", "crypto", "stocks", "trade", "regulation", "economy", "energy", "technology", "other"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clip = (s: unknown, n: number) => (typeof s === "string" ? (s.length > n ? s.slice(0, n - 1) + "…" : s) : undefined);
const num = (v: unknown, d: number, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };

export const TOOLS: ToolDef[] = [
  {
    name: "get_top_events",
    description: "Most important market news events stored by the Trade Info monitor, ranked by importance and impact score. Each event groups several articles about the same story. Returns id, title, importance, status, sources count, affected assets, a short AI/rules summary and a link.",
    input_schema: { type: "object", properties: {
      hours: { type: "integer", description: "Look-back window in hours (1–168). Default 24." },
      min_importance: { type: "string", enum: LEVELS, description: "Minimum importance. Default medium." },
      category: { type: "string", enum: CATEGORIES, description: "Optional category filter." },
      asset: { type: "string", enum: ASSET_IDS, description: "Optional: only events linked to this asset id." },
      limit: { type: "integer", description: "Max events (1–15). Default 8." },
    } },
  },
  {
    name: "get_event_details",
    description: "Full analysis of one event by id: what happened, confirmed vs unconfirmed facts, per-asset impact with reasoning and confidence, scenarios, what to monitor, and source links.",
    input_schema: { type: "object", properties: { event_id: { type: "string", description: "Event id from get_top_events." } }, required: ["event_id"] },
  },
  {
    name: "get_quotes",
    description: "Current prices and 24h/7d change for assets (crypto, forex, gold, oil, indices). Some sources are delayed; the result says so.",
    input_schema: { type: "object", properties: { assets: { type: "array", items: { type: "string", enum: ASSET_IDS }, description: "Asset ids, max 10." } }, required: ["assets"] },
  },
  {
    name: "get_calendar",
    description: "Upcoming medium/high-impact economic calendar events and central-bank meetings.",
    input_schema: { type: "object", properties: { days: { type: "integer", description: "Days ahead (1–14). Default 7." } } },
  },
];

export async function topEvents(db: SupabaseClient, a: any = {}) {
  const hours = num(a.hours, 24, 1, 168), limit = num(a.limit, 8, 1, 15);
  const min = (LEVELS.includes(a.min_importance) ? a.min_importance : "medium") as Importance;
  let q = db.from("news_events").select("id,title,category,country,importance,status,impact_score,assets,source_count,latest_published,analysis_origin")
    .gte("last_seen", new Date(Date.now() - hours * 36e5).toISOString())
    .in("importance", LEVELS.filter(l => levelRank(l) >= levelRank(min)))
    .order("impact_score", { ascending: false }).limit(60);
  if (CATEGORIES.includes(a.category)) q = q.eq("category", a.category);
  if (ASSET_IDS.includes(a.asset)) q = q.contains("assets", [a.asset]);
  const r = await q; if (r.error) throw new Error(r.error.message);
  const rows = (r.data ?? []).sort((x, y) => levelRank(y.importance) - levelRank(x.importance) || y.impact_score - x.impact_score).slice(0, limit);
  const ids = rows.map(x => x.id);
  const [an, src] = ids.length ? await Promise.all([
    db.from("ai_event_analyses").select("event_id,analysis").in("event_id", ids),
    db.from("event_sources").select("event_id,source,url,published_at").in("event_id", ids).order("published_at", { ascending: false }),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];
  const what = new Map((an.data ?? []).map((x: any) => [x.event_id, x.analysis?.what]));
  const link = new Map<string, { source: string; url: string }>(); (src.data ?? []).forEach((s: any) => link.has(s.event_id) || link.set(s.event_id, { source: s.source, url: s.url }));
  return { window_hours: hours, count: rows.length, events: rows.map(x => ({
    id: x.id, title: x.title, importance: x.importance, status: x.status, category: x.category, country: x.country,
    impact_score: x.impact_score, sources: x.source_count, assets: x.assets, published: x.latest_published,
    summary: clip(what.get(x.id), 400) ?? null, summary_by: x.analysis_origin ?? null, link: link.get(x.id) ?? null,
  })) };
}

async function eventDetails(db: SupabaseClient, a: any) {
  const id = String(a?.event_id ?? ""); if (!UUID.test(id)) return { error: "invalid event_id" };
  const [ev, an, rel, src] = await Promise.all([
    db.from("news_events").select("id,title,category,country,importance,status,impact_score,assets,source_count,first_seen,latest_published").eq("id", id).maybeSingle(),
    db.from("ai_event_analyses").select("model,analysis").eq("event_id", id).maybeSingle(),
    db.from("event_asset_relationships").select("asset_id,directness,impact,reasoning,confidence,origin").eq("event_id", id).order("confidence", { ascending: false }).limit(10),
    db.from("event_sources").select("source,url,title,published_at").eq("event_id", id).order("published_at", { ascending: false }).limit(6),
  ]);
  if (!ev.data) return { error: "event not found" };
  const x: any = an.data?.analysis ?? {};
  return { event: ev.data, analysis_by: an.data?.model ?? null,
    what: clip(x.what, 800), confirmed: x.confirmed ?? [], unconfirmed: x.unconfirmed ?? [], scenarios: x.scenarios ?? [], monitor: x.monitor ?? [],
    asset_impacts: (rel.data ?? []).map(r => ({ ...r, reasoning: clip(r.reasoning, 300) })),
    sources: (src.data ?? []).map(s => ({ ...s, title: clip(s.title, 200) })) };
}

async function quotes(a: any) {
  const want = (Array.isArray(a?.assets) ? a.assets : []).filter((x: string) => ASSET_IDS.includes(x)).slice(0, 10);
  if (!want.length) return { error: "no valid assets" };
  const q = await getAllQuotes();
  return { stale: q.stale, quotes: q.quotes.filter(x => want.includes(x.id)).map(x => ({ id: x.id, name: x.name, price: x.price, change24h: x.change24h, change7d: x.change7d, source: x.source, as_of: x.asOf, delayed: !!x.delayed, demo: !!x.demo })) };
}

async function calendar(a: any) {
  const days = num(a?.days, 7, 1, 14); const now = Date.now();
  const c = await getCalendar();
  return { events: c.events.filter(e => { const t = +new Date(e.date); return t >= now - 36e5 && t <= now + days * 864e5 && e.impact !== "low"; }).slice(0, 15)
    .map(e => ({ date: e.date, title: e.title, country: e.country, impact: e.impact, status: e.status, forecast: e.forecast, previous: e.previous, actual: e.actual, assets: e.assets, source: e.source })) };
}

/** Runs a tool by name. Always returns a JSON string (errors included) so the model can recover. */
export async function runTool(db: SupabaseClient, name: string, input: any): Promise<{ content: string; isError: boolean }> {
  try {
    const out = name === "get_top_events" ? await topEvents(db, input)
      : name === "get_event_details" ? await eventDetails(db, input)
      : name === "get_quotes" ? await quotes(input)
      : name === "get_calendar" ? await calendar(input)
      : { error: `unknown tool ${name}` };
    const s = JSON.stringify(out);
    return { content: s.length > 14000 ? s.slice(0, 14000) + "…(truncated)" : s, isError: "error" in out };
  } catch (e: any) { return { content: JSON.stringify({ error: String(e.message).slice(0, 200) }), isError: true }; }
}

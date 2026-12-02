import { NextRequest } from "next/server";
import { getCalendar } from "@/lib/providers/calendar";
import { getNewsEvents } from "@/lib/providers/newsFeed";
import { dedupe, fromCalendar, fromGroup } from "@/lib/events/model";
import { env, fail } from "@/lib/server";
export const dynamic = "force-dynamic";
const OK_KIND = new Set(["news", "calendar"]);
/** Unified Market Events (news clusters + macro calendar), normalised and de-duplicated. ?kind=news|calendar&asset=BTC&from=ISO&to=ISO */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams; const kind = q.get("kind"); const asset = q.get("asset"); const from = q.get("from"), to = q.get("to");
  if (kind && !OK_KIND.has(kind)) return fail("bad kind", 400);
  if (asset && !/^[A-Za-z0-9._-]{1,20}$/.test(asset)) return fail("bad asset", 400);
  for (const d of [from, to]) if (d && !Number.isFinite(Date.parse(d))) return fail("bad date", 400);
  const errors: string[] = []; const all = [];
  if (kind !== "news") { const c = await getCalendar(); errors.push(...c.errors); all.push(...c.events.map(fromCalendar)); }
  if (kind !== "calendar") { try { const n = await getNewsEvents(14); errors.push(...n.errors); all.push(...n.events.map(fromGroup)); } catch (e: any) { errors.push("News: " + e.message); } }
  let list = dedupe(all);
  if (asset) list = list.filter(e => e.assets.includes(asset.toUpperCase()));
  if (from) list = list.filter(e => e.at >= new Date(from).toISOString()); if (to) list = list.filter(e => e.at <= new Date(to).toISOString());
  return env(list.slice(0, 500), "Unified from calendar (official CB schedules + Forex Factory feed) and RSS/GDELT news clusters", { errors });
}

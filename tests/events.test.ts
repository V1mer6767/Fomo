import { test } from "node:test"; import assert from "node:assert/strict";
import { classifyType, dedupe, fromCalendar, normTitle, parseNum, surprise } from "../lib/events/model";
import type { CalEvent } from "../lib/types";
import { mapFactory } from "../lib/providers/calendar";
const cal = (o: Partial<CalEvent>): CalEvent => ({ id: "x", date: "2026-12-09T19:00:00Z", title: "FOMC Statement", country: "US", kind: "economic", impact: "high", status: "scheduled", source: "FF", sourceUrl: "https://ff", ...o });
test("classifyType", () => {
  assert.equal(classifyType("Federal Funds Rate"), "rates"); assert.equal(classifyType("CPI m/m"), "cpi"); assert.equal(classifyType("Core PPI m/m"), "ppi");
  assert.equal(classifyType("Non-Farm Employment Change"), "employment"); assert.equal(classifyType("Unemployment Rate"), "unemployment"); assert.equal(classifyType("Flash Manufacturing PMI"), "pmi");
  assert.equal(classifyType("Retail Sales m/m"), "retail"); assert.equal(classifyType("Prelim GDP q/q"), "gdp"); assert.equal(classifyType("Fed Chair Powell Speaks"), "speech"); assert.equal(classifyType("Bank Holiday"), "other");
});
test("parseNum and surprise", () => {
  assert.equal(parseNum("2.4%"), 2.4); assert.equal(parseNum("-0.3%"), -0.3); assert.equal(parseNum("151K"), 151000); assert.equal(parseNum("1,200"), 1200); assert.equal(parseNum(""), null); assert.equal(parseNum("n/a"), null);
  assert.equal(surprise("2.4%", "2.6%"), "above"); assert.equal(surprise("2.4%", "2.1%"), "below"); assert.equal(surprise("2.4%", "2.4%"), "inline");
  assert.equal(surprise(undefined, "2.4%"), null); assert.equal(surprise("2.4%", undefined), null);
});
test("normTitle strips periods and qualifiers", () => assert.equal(normTitle("CPI m/m (Prelim)"), "cpi"));
test("dedupe merges the same rate decision from two sources and keeps official verification + all sources", () => {
  const a = fromCalendar(cal({ id: "cb-US-2026-12-09", date: "2026-12-09T00:00:00Z", title: "FOMC (Federal Reserve) — policy decision", kind: "central-bank", source: "Official", sourceUrl: "https://fed", assets: ["XAU"] }));
  const b = fromCalendar(cal({ id: "ff-1", title: "Federal Funds Rate", forecast: "3.75%", previous: "4.00%", sourceUrl: "https://ff" }));
  const out = dedupe([a, b]); assert.equal(out.length, 1); const e = out[0];
  assert.equal(e.verification, "official"); assert.equal(e.sources.length, 2); assert.equal(e.macro?.forecast, "3.75%"); assert.equal(e.timeKnown, true); assert.ok(e.at.includes("19:00"));
});
test("dedupe keeps different releases apart (CPI vs Core CPI differ by title; different days stay separate)", () => {
  const out = dedupe([fromCalendar(cal({ id: "1", title: "CPI m/m" })), fromCalendar(cal({ id: "2", title: "Core CPI m/m" })), fromCalendar(cal({ id: "3", title: "CPI m/m", date: "2026-12-10T13:30:00Z" }))]);
  assert.equal(out.length, 3);
});
test("dedupe collapses exact duplicates", () => assert.equal(dedupe([fromCalendar(cal({ id: "1" })), fromCalendar(cal({ id: "2" }))]).length, 1));
test("mapFactory marks postponed and never invents actual values", () => {
  const rows = [{ title: "Retail Sales m/m", country: "USD", date: "2026-12-01T13:30:00-05:00", impact: "High", forecast: "0.4%", previous: "0.2%" }, { title: "ECB Speech (postponed)", country: "EUR", date: "2026-12-20T10:00:00Z", impact: "Medium" }];
  const ev = mapFactory(rows, Date.parse("2026-12-02T00:00:00Z")); assert.equal(ev[0].status, "released"); assert.equal(ev[0].actual, undefined); assert.equal(ev[1].status, "postponed");
});

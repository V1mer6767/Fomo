import { test } from "node:test";
import assert from "node:assert/strict";
import { clearCache } from "../lib/cache";
import { clean, getCandles, parseBinance, parseQuery, parseYahooCandles, resample, SimDataError } from "../lib/sim/data";

const NOW = 1_700_000_000; // fixed "now" for determinism
const bnRow = (t: number, o: number, h: number, l: number, c: number, v = 1) => [t * 1000, String(o), String(h), String(l), String(c), String(v), 0, "0", 0, "0", "0", "0"];

test("binance rows are normalised to UNIX seconds and bad rows dropped", () => {
  const out = parseBinance([bnRow(1000, 1, 2, 0.5, 1.5, 7), bnRow(1060, 1, 0.5, 2, 1)]); // 2nd has high<low
  assert.equal(out.length, 1); assert.deepEqual(out[0], { t: 1000, o: 1, h: 2, l: 0.5, c: 1.5, v: 7 });
  assert.deepEqual(parseBinance("nope"), []);
});
test("yahoo parser skips null candles and floors daily timestamps to the UTC day", () => {
  const j = { chart: { result: [{ timestamp: [86400 + 3600, 2 * 86400, 3 * 86400], indicators: { quote: [{ open: [1, null, 3], high: [2, null, 4], low: [0.5, null, 2.5], close: [1.5, null, 3.5], volume: [10, null, 0] }] } }] } };
  const d = parseYahooCandles(j, "1D"); assert.equal(d.length, 2); assert.equal(d[0].t, 86400); assert.equal(d[1].v, 0);
  assert.equal(parseYahooCandles(j, "1h")[0].t, 86400 + 3600);
});
test("resample 1h → 4h aggregates OHLCV correctly", () => {
  const h = [0, 1, 2, 3, 4].map(i => ({ t: i * 3600, o: 10 + i, h: 20 + i, l: 5 - i, c: 11 + i, v: 1 }));
  const r = resample(h, 14400); assert.equal(r.length, 2);
  assert.deepEqual(r[0], { t: 0, o: 10, h: 23, l: 2, c: 14, v: 4 }); assert.equal(r[1].t, 14400);
});
test("clean() sorts, dedupes and drops the forming candle", () => {
  const c = (t: number) => ({ t, o: 1, h: 1, l: 1, c: 1, v: 0 });
  const out = clean([c(120), c(0), c(60), c(60), c(NOW - 30)], "1m", NOW);
  assert.deepEqual(out.map(x => x.t), [0, 60, 120]);
});
test("query validation", () => {
  const p = (s: string) => () => parseQuery(new URLSearchParams(s));
  assert.throws(p("id=NOPE&tf=1h&start=1"), (e: any) => e instanceof SimDataError && e.status === 400);
  assert.throws(p("id=BTC&tf=2h&start=1"), SimDataError);
  assert.throws(p("id=BTC&tf=1h"), SimDataError);
  assert.throws(p("id=BTC&tf=1h&start=1&end=2"), SimDataError);
  assert.throws(p("id=BTC&tf=1h&start=abc"), SimDataError);
  assert.equal(parseQuery(new URLSearchParams("id=BTC&tf=1h&start=5&limit=99999")).limit, 1000);
});
test("binance forward query: complete candles only, deterministic", async () => {
  clearCache(); const calls: string[] = [];
  const f = async (u: string) => { calls.push(u); if (u.includes("startTime=0")) return [bnRow(1_500_000_000, 1, 1, 1, 1)];
    return [bnRow(NOW - 7200, 1, 2, 0.5, 1.5), bnRow(NOW - 3600, 1.5, 3, 1, 2), bnRow(NOW - 1800, 2, 2, 2, 2)]; }; // last one still forming for 1h tf
  const r = await getCandles({ id: "BTC", tf: "1h", start: NOW - 7200, limit: 10 }, NOW, f);
  assert.deepEqual(r.candles.map(c => c.t), [NOW - 7200, NOW - 3600]); assert.equal(r.atEnd, true); assert.equal(r.earliest, 1_500_000_000);
  assert.ok(calls.some(u => u.startsWith("https://data-api.binance.vision/api/v3/klines")));
  const r2 = await getCandles({ id: "BTC", tf: "1h", start: NOW - 7200, limit: 10 }, NOW, f); assert.deepEqual(r2.candles, r.candles);
});
test("binance backward query never returns candles at/after `end`", async () => {
  clearCache();
  const f = async (u: string) => u.includes("startTime=0") ? [bnRow(1_500_000_000, 1, 1, 1, 1)] : [bnRow(1000, 1, 1, 1, 1), bnRow(1060, 1, 1, 1, 1), bnRow(1120, 1, 1, 1, 1)];
  const r = await getCandles({ id: "ETH", tf: "1m", end: 1120, limit: 5 }, NOW, f); assert.deepEqual(r.candles.map(c => c.t), [1000, 1060]);
});
test("provider failure is reported honestly, never fabricated", async () => {
  clearCache();
  await assert.rejects(getCandles({ id: "SOL", tf: "1h", start: 1_600_000_000, limit: 10 }, NOW, async () => { throw new Error("boom"); }), /unavailable/);
  clearCache();
  await assert.rejects(getCandles({ id: "EURUSD", tf: "1h", end: NOW, limit: 10 }, NOW, async () => { throw new Error("429"); }), SimDataError);
});
test("yahoo 4h is built from hourly data and aligned to 00:00 UTC", async () => {
  clearCache(); const base = 1_690_000_000 - (1_690_000_000 % 14400); // aligned
  const mk = (i: number) => ({ t: base + i * 3600, o: 100 + i, h: 110 + i, l: 90 - i, c: 101 + i });
  const rows = Array.from({ length: 12 }, (_, i) => mk(i));
  const f = async () => ({ chart: { result: [{ timestamp: rows.map(r => r.t), indicators: { quote: [{ open: rows.map(r => r.o), high: rows.map(r => r.h), low: rows.map(r => r.l), close: rows.map(r => r.c), volume: rows.map(() => 0) }] } }] } });
  const r = await getCandles({ id: "EURUSD", tf: "4h", start: base, limit: 3 }, base + 99 * 3600, f);
  assert.equal(r.candles.length, 3); assert.equal(r.candles[0].t, base); assert.equal(r.candles[0].h, 113); assert.equal(r.candles[1].o, 104);
});

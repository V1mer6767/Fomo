import { test } from "node:test";
import assert from "node:assert/strict";
import { ReplayController, type FetchFn } from "../lib/sim/replay";
import { newSession } from "../lib/sim/session";
import type { Candle } from "../lib/sim/types";

const T0 = 1_600_000_000 - (1_600_000_000 % 60); const N = 1500;
const all: Candle[] = Array.from({ length: N }, (_, i) => { const p = 100 + Math.sin(i / 20) * 10 + i * 0.01; return { t: T0 + i * 60, o: p, h: p + 1, l: p - 1, c: p + 0.2, v: 5 }; });
const mkFetch = (calls?: any[]): FetchFn => async a => {
  calls?.push(a);
  if (a.start != null) { const cs = all.filter(c => c.t >= a.start!).slice(0, a.limit); return { candles: cs, atEnd: cs.length < a.limit }; }
  return { candles: all.filter(c => c.t < a.end!).slice(-a.limit), atEnd: false };
};
const start = T0 + 400 * 60;
const mk = (o: any = {}, f = mkFetch()) => new ReplayController(newSession({ mode: "replay", assetId: "BTC", tf: "1m", startTs: start, ...o }, 0), f);

test("start: only candles BEFORE the chosen moment are visible", async () => {
  const r = mk(); await r.init(); assert.equal(r.error, null);
  assert.ok(r.visible.length > 0 && r.visible.every(c => c.t < start)); assert.equal(r.visible.at(-1)!.t, start - 60);
});
test("each step reveals exactly the next candle, in order; the visible list never contains the future", async () => {
  const r = mk(); await r.init(); let last = r.visible.at(-1)!.t;
  for (let i = 0; i < 50; i++) { assert.equal(await r.stepAsync(), true); assert.equal(r.visible.at(-1)!.t, last + 60); last += 60; assert.equal(r.session.cursorTs, last); assert.ok(r.visible.every(c => c.t <= last)); }
});
test("deterministic: same data + same actions ⇒ identical session", async () => {
  const run = async () => { const r = mk(); await r.init(); await r.jump(20); r.place({ type: "market", side: "long", price: null, notional: 1000, sl: 90, tp: 120, leverage: 1 }); await r.jump(200); return JSON.parse(JSON.stringify({ a: r.session.account, e: r.session.equity, c: r.session.cursorTs })); };
  assert.deepEqual(await run(), await run());
});
test("prefetch loads more chunks and replay continues across chunk borders", async () => {
  const calls: any[] = []; const r = mk({}, mkFetch(calls)); await r.init(); await r.jump(700); assert.equal(r.visible.at(-1)!.t, start - 60 + 700 * 60);
  assert.ok(calls.filter(c => c.start != null).length >= 2);
});
test("end of data stops playback cleanly", async () => {
  const r = mk(); await r.init(); await r.jump(5000); assert.equal(r.ended, true); assert.equal(r.visible.at(-1)!.t, all.at(-1)!.t); assert.equal(await r.stepAsync(), false);
});
test("practice mode never goes past its end date", async () => {
  const end = start + 100 * 60; const r = mk({ mode: "practice", endTs: end }); await r.init(); await r.jump(1000);
  assert.equal(r.visible.at(-1)!.t, end - 60); assert.equal(r.ended, true);
});
test("Previous Candle: allowed when nothing happened, blocked after a trade or a fill", async () => {
  const r = mk(); await r.init(); await r.jump(3); assert.equal(r.canPrev(), true);
  const t = r.visible.at(-1)!.t; assert.equal(r.prev(), true); assert.equal(r.visible.at(-1)!.t, t - 60);
  assert.equal(await r.stepAsync(), true); assert.equal(r.visible.at(-1)!.t, t); // buffer got the candle back unchanged
  r.place({ type: "market", side: "long", price: null, notional: 500, sl: null, tp: null, leverage: 1 }); assert.equal(r.canPrev(), false); // user acted
  await r.stepAsync(); assert.equal(r.canPrev(), true);
  const r2 = mk(); await r2.init(); r2.place({ type: "market", side: "long", price: null, notional: 500, sl: r2.price()! - 0.01, tp: null, leverage: 1 });
  await r2.stepAsync(); assert.equal(r2.session.account.trades.length, 1); assert.equal(r2.canPrev(), false); // stop was hit by that candle
});
test("prev restores the exact account of the earlier moment", async () => {
  const r = mk(); await r.init(); await r.jump(2); r.place({ type: "market", side: "short", price: null, notional: 300, sl: null, tp: null, leverage: 1 }); await r.stepAsync(); const snap = JSON.stringify(r.session.account);
  await r.stepAsync(); assert.equal(r.prev(), true); assert.equal(JSON.stringify(r.session.account), snap);
});
test("orders are executed at the last visible close, never at a future price", async () => {
  const r = mk(); await r.init(); const px = r.price()!; r.place({ type: "market", side: "long", price: null, notional: 1000, sl: null, tp: null, leverage: 1 });
  assert.equal(r.session.account.positions[0].entry, px); assert.equal(r.session.account.positions[0].openedAt, r.time());
});
test("provider failure surfaces an error instead of inventing candles", async () => {
  const r = mk({}, async () => { throw new Error("provider down"); }); await r.init(); assert.match(r.error!, /provider down|No historical/); assert.equal(r.visible.length, 0);
});
test("toStart rewinds and resets the account", async () => {
  const r = mk(); await r.init(); r.place({ type: "market", side: "long", price: null, notional: 500, sl: null, tp: null, leverage: 1 }); await r.jump(30); await r.toStart();
  assert.equal(r.session.account.positions.length, 0); assert.equal(r.session.account.balance, 10000); assert.equal(r.visible.at(-1)!.t, start - 60);
});

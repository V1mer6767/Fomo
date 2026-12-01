import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelOrder, checkAccount, checkTrade, closePositionManual, editPosition, exitInCandle, grossPnl, metrics, newAccount, onCandle, orderFill, placeOrder, previewOrder, statsFromTrades, validateOrder, type OrderInput } from "../lib/sim/engine";
import type { Candle } from "../lib/sim/types";

const C = (t: number, o: number, h: number, l: number, c: number): Candle => ({ t, o, h, l, c, v: 0 });
const mk = (o: Partial<OrderInput> = {}): OrderInput => ({ type: "market", side: "long", price: null, notional: 1000, sl: null, tp: null, leverage: 1, ...o });
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} !≈ ${b}`);
const open = (o: Partial<OrderInput>, price = 100, acc = newAccount()) => { const r = placeOrder(acc, mk(o), { price, time: 1 }); assert.equal(r.error, undefined); return r.acc; };

test("PnL and fees: long and short, hand-calculated", () => {
  near(grossPnl("long", 100, 110, 10), 100); near(grossPnl("short", 100, 90, 10), 100); near(grossPnl("short", 100, 110, 10), -100);
  let a = open({}); assert.equal(a.positions[0].qty, 10); near(a.positions[0].entryFee, 0.5); near(a.balance, 9999.5);
  a = closePositionManual(a, a.positions[0].id, { price: 110, time: 2 }).acc;
  const t = a.trades[0]; near(t.gross, 100); near(t.exitFee, 0.55); near(t.pnl, 98.95); near(a.balance, 10098.95); assert.equal(checkAccount(a), null);
  let s = open({ side: "short" }); s = closePositionManual(s, s.positions[0].id, { price: 90, time: 2 }).acc;
  near(s.trades[0].pnl, 100 - 0.5 - 0.45); near(s.balance, 10000 + 99.05);
});
test("metrics: equity, used margin, available, totals", () => {
  const a = open({ leverage: 5 }); const m = metrics(a, 110);
  near(m.unrealized, 100); near(m.equity, 9999.5 + 100); near(m.usedMargin, 200); near(m.available, 9999.5 + 100 - 200); near(m.total, 99.5); near(m.fees, 0.5);
});
test("order validation: sides, SL/TP, size, margin, leverage", () => {
  const a = newAccount(); const v = (o: Partial<OrderInput>, p = 100) => validateOrder(a, mk(o), p);
  assert.equal(v({}), null);
  assert.match(v({ notional: 5 })!, /Minimum/); assert.match(v({ notional: 0 })!, /size/); assert.match(v({ leverage: 0 })!, /Leverage/); assert.match(v({ leverage: 1.5 })!, /Leverage/);
  assert.match(v({ sl: 101 })!, /below the entry/); assert.match(v({ tp: 99 })!, /above the entry/);
  assert.match(v({ side: "short", sl: 99 })!, /above the entry/); assert.match(v({ side: "short", tp: 101 })!, /below the entry/);
  assert.match(v({ type: "limit", price: 101 })!, /below the current/); assert.match(v({ type: "stop", price: 99 })!, /above the current/);
  assert.match(v({ type: "limit", side: "short", price: 99 })!, /above the current/); assert.match(v({ type: "stop", side: "short", price: 101 })!, /below the current/);
  assert.match(v({ notional: 10_000 })!, /Not enough/); assert.equal(v({ notional: 10_000, leverage: 2 }), null);
  assert.match(v({ notional: 9999 })!, /Not enough/); // margin 9999 + fee exceeds 10000? 9999+4.9995 > 10000
  assert.equal(v({ notional: 9900 }), null);
  assert.match(validateOrder(a, mk(), NaN)!, /price/);
});
test("balance can never go negative: second position limited by available", () => {
  let a = open({ notional: 5000 }); const r = placeOrder(a, mk({ notional: 5000 }), { price: 100, time: 2 }); assert.match(r.error!, /Not enough/);
  a = open({ notional: 4000 }, 100, a); assert.equal(a.positions.length, 2);
});
test("SL and TP in the same candle → STOP LOSS assumed (never the favourable outcome)", () => {
  const a = open({ sl: 95, tp: 105 }); const r = onCandle(a, C(2, 100, 106, 94, 100));
  assert.equal(r.acc.trades[0].closeReason, "sl"); near(r.acc.trades[0].exit, 95); assert.match(r.events[0], /stop assumed/);
  const s = open({ side: "short", sl: 105, tp: 95 }); const rs = onCandle(s, C(2, 100, 106, 94, 100)); assert.equal(rs.acc.trades[0].closeReason, "sl");
});
test("only TP touched → TP; only SL touched → SL; neither → still open", () => {
  const a = open({ sl: 95, tp: 105 });
  assert.equal(onCandle(a, C(2, 100, 106, 99, 104)).acc.trades[0].closeReason, "tp");
  assert.equal(onCandle(a, C(2, 100, 101, 94.5, 96)).acc.trades[0].closeReason, "sl");
  assert.equal(onCandle(a, C(2, 100, 104, 96, 100)).acc.positions.length, 1);
});
test("gaps fill at the OPEN, not at the level", () => {
  const a = open({ sl: 95, tp: 105 });
  const down = onCandle(a, C(2, 90, 92, 88, 91)).acc.trades[0]; assert.equal(down.closeReason, "sl"); near(down.exit, 90);
  const up = onCandle(a, C(2, 110, 112, 108, 111)).acc.trades[0]; assert.equal(up.closeReason, "tp"); near(up.exit, 110);
});
test("limit orders: fill at limit, or at the open if gapped through", () => {
  const o: any = { type: "limit", side: "long", price: 95 };
  near(orderFill(o, C(2, 100, 101, 94, 99))!, 95); near(orderFill(o, C(2, 93, 96, 92, 95))!, 93); assert.equal(orderFill(o, C(2, 100, 101, 96, 99)), null);
  const so: any = { type: "limit", side: "short", price: 105 }; near(orderFill(so, C(2, 100, 106, 99, 100))!, 105); near(orderFill(so, C(2, 107, 108, 100, 101))!, 107);
});
test("stop orders trigger on the way up/down; gaps fill at open", () => {
  const b: any = { type: "stop", side: "long", price: 105 };
  near(orderFill(b, C(2, 100, 106, 99, 104))!, 105); near(orderFill(b, C(2, 108, 109, 107, 108))!, 108); assert.equal(orderFill(b, C(2, 100, 104, 99, 100)), null);
  const s: any = { type: "stop", side: "short", price: 95 }; near(orderFill(s, C(2, 100, 101, 94, 96))!, 95); near(orderFill(s, C(2, 92, 93, 90, 91))!, 92);
});
test("pending order lifecycle: placed, reserved, filled on a LATER candle, cancel", () => {
  let a = placeOrder(newAccount(), mk({ type: "limit", price: 95, tp: 105, sl: 90 }), { price: 100, time: 1 }).acc;
  assert.equal(a.orders.length, 1); assert.equal(a.positions.length, 0); assert.ok(metrics(a, 100).reserved > 1000);
  const r = onCandle(a, C(2, 99, 100, 94, 97)); assert.equal(r.acc.orders.length, 0); assert.equal(r.acc.positions.length, 1); near(r.acc.positions[0].entry, 95);
  assert.equal(cancelOrder(a, a.orders[0].id).acc.orders.length, 0); assert.match(cancelOrder(a, "nope").error!, /not found/);
});
test("filled in this candle: TP is ignored (unknown order of events), SL is honoured", () => {
  const a = placeOrder(newAccount(), mk({ type: "limit", price: 95, tp: 98, sl: 90 }), { price: 100, time: 1 }).acc;
  const tpOnly = onCandle(a, C(2, 99, 100, 94, 99)); assert.equal(tpOnly.acc.positions.length, 1); assert.equal(tpOnly.acc.trades.length, 0);
  const slHit = onCandle(a, C(2, 99, 100, 89, 99)); assert.equal(slHit.acc.trades[0].closeReason, "sl"); assert.equal(slHit.acc.positions.length, 0);
});
test("a position opened at the current close is NOT touched by the candle it was opened on (no look-ahead)", () => {
  const a = open({ sl: 95, tp: 105 }); assert.equal(a.positions.length, 1); // candle that was visible: nothing happens until the NEXT one
  assert.equal(a.trades.length, 0);
});
test("leverage: isolated margin, liquidation loses the margin only and never goes negative", () => {
  const a = open({ leverage: 10 }); near(a.positions[0].margin, 100);
  const r = onCandle(a, C(2, 100, 100, 80, 85)); const t = r.acc.trades[0];
  assert.equal(t.closeReason, "liquidation"); near(t.exit, 90); near(t.gross, -100); near(r.acc.balance, 10000 - 0.5 - 100); assert.ok(r.acc.balance >= 0); assert.equal(checkAccount(r.acc), null);
  const withSl = open({ leverage: 10, sl: 85 }); assert.equal(onCandle(withSl, C(2, 100, 100, 80, 85)).acc.trades[0].closeReason, "liquidation"); // liq (90) is hit before SL (85)
  const tight = open({ leverage: 10, sl: 95 }); assert.equal(onCandle(tight, C(2, 100, 100, 94, 96)).acc.trades[0].closeReason, "sl");
  const sh = open({ leverage: 4, side: "short" }); const shT = onCandle(sh, C(2, 100, 130, 99, 120)).acc.trades[0]; near(shT.exit, 125); assert.equal(shT.closeReason, "liquidation");
});
test("edit SL/TP validates against the current price", () => {
  const a = open({});
  assert.match(editPosition(a, a.positions[0].id, 101, null, { price: 100, time: 2 }).error!, /below/);
  const ok = editPosition(a, a.positions[0].id, 97, 110, { price: 100, time: 2 }); assert.equal(ok.error, undefined); assert.equal(ok.acc.positions[0].sl, 97);
});
test("preview: loss at SL, gain at TP (net of fees), risk/reward", () => {
  const p = previewOrder(newAccount(), mk({ sl: 95, tp: 110 }), 100);
  near(p.qty, 10); near(p.margin, 1000); near(p.entryFee, 0.5); near(p.lossAtSL!, -50 - 0.5 - 0.475); near(p.gainAtTP!, 100 - 0.5 - 0.55); near(p.rr!, p.gainAtTP! / -p.lossAtSL!);
  assert.equal(previewOrder(newAccount(), mk(), 100).rr, null);
});
test("determinism: same candles + same orders ⇒ identical account", () => {
  const candles = [C(2, 100, 103, 99, 102), C(3, 102, 106, 101, 105), C(4, 105, 106, 96, 97), C(5, 97, 98, 90, 92)];
  const run = () => { let a = placeOrder(newAccount(), mk({ type: "stop", price: 104, sl: 98, tp: 112 }), { price: 100, time: 1 }).acc; for (const c of candles) a = onCandle(a, c).acc; return a; };
  assert.deepEqual(run(), run()); assert.equal(run().trades.length, 1);
});
test("checkTrade rejects tampered numbers (server-side verification)", () => {
  const a = closePositionManual(open({}), "P1", { price: 110, time: 2 }).acc; const t = a.trades[0];
  assert.equal(checkTrade(t, a.feeRate), null);
  assert.match(checkTrade({ ...t, pnl: t.pnl + 50 }, a.feeRate)!, /pnl/); assert.match(checkTrade({ ...t, exit: 120 }, a.feeRate)!, /gross|fee|pnl/); assert.match(checkTrade({ ...t, fees: 0 }, a.feeRate)!, /fee/);
  assert.match(checkAccount({ ...a, balance: a.balance + 1000 })!, /balance/); assert.match(checkAccount({ ...a, balance: -5 })!, /negative/);
});
test("statistics: win rate, profit factor, drawdown, losers are included", () => {
  let a = newAccount(10000, 0);
  const trade = (exit: number, time: number) => { a = placeOrder(a, mk({ notional: 1000 }), { price: 100, time }).acc; a = closePositionManual(a, a.positions[0].id, { price: exit, time: time + 1 }).acc; };
  trade(110, 1); trade(95, 10); trade(90, 20); trade(120, 30); // +100, -50, -100, +200
  const s = statsFromTrades(a.trades, 10000);
  assert.equal(s.n, 4); assert.equal(s.wins, 2); assert.equal(s.losses, 2); near(s.winRate!, 0.5); near(s.avgWin!, 150); near(s.avgLoss!, -75); near(s.profitFactor!, 300 / 150);
  near(s.total, 150); near(s.maxDrawdown, 150); near(s.best!.pnl, 200); near(s.worst!.pnl, -100); assert.equal(s.curve.at(-1)!.v, 10150);
  assert.equal(statsFromTrades([], 10000).winRate, null);
});

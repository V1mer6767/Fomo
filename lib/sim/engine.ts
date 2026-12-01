import type { Account, Candle, OrderType, Side, SimOrder, SimPosition, SimTrade } from "./types";

/* =====================================================================================================
   Trading-simulator engine. Pure functions only (no I/O, no clock): the same code runs in the browser for
   instant feedback and on the server to re-verify every trade before it is stored.

   Model: isolated margin per position. Notional is in account currency (USD). qty = notional / price.
   Fees: feeRate * price * qty charged on every leg (entry and exit), deducted from balance when it happens.
   Invariant:  balance = initial + Σ closedTrade.pnl − Σ openPosition.entryFee      (pnl is NET of both fees)
   Never optimistic: if a candle's OHLC cannot tell whether SL or TP came first, the STOP LOSS is assumed.
   ===================================================================================================== */
export const MIN_NOTIONAL = 10;
export const MAX_LEVERAGE = 100;
export const DEFAULT_FEE = 0.0005; // 0.05 % per side
export const EPS = 1e-6;
const r8 = (x: number) => Math.round(x * 1e8) / 1e8;
const r2 = (x: number) => Math.round(x * 100) / 100;
export { r8 as round8, r2 as round2 };

export const newAccount = (initial = 10_000, feeRate = DEFAULT_FEE): Account => ({ initial, balance: initial, feeRate, positions: [], orders: [], trades: [], seq: 0, realizedFees: 0 });
export const dir = (s: Side) => (s === "long" ? 1 : -1);
export const grossPnl = (side: Side, entry: number, exit: number, qty: number) => r8(dir(side) * (exit - entry) * qty);
export const feeOf = (rate: number, price: number, qty: number) => r8(Math.abs(price * qty * rate));
export const liqPrice = (side: Side, entry: number, lev: number) => (side === "long" ? entry * (1 - 1 / lev) : entry * (1 + 1 / lev));

export interface Metrics { balance: number; unrealized: number; equity: number; usedMargin: number; reserved: number; available: number; realized: number; fees: number; total: number; initial: number }
export function orderMargin(o: SimOrder) { return o.notional / o.leverage; }
export function metrics(a: Account, price: number | null): Metrics {
  const unrealized = price == null ? 0 : r8(a.positions.reduce((s, p) => s + grossPnl(p.side, p.entry, price, p.qty), 0));
  const used = r8(a.positions.reduce((s, p) => s + p.margin, 0));
  const reserved = r8(a.orders.reduce((s, o) => s + orderMargin(o) + o.notional * a.feeRate, 0));
  const equity = r8(a.balance + unrealized);
  const realized = r8(a.trades.reduce((s, t) => s + t.pnl, 0));
  const fees = r8(a.trades.reduce((s, t) => s + t.fees, 0) + a.positions.reduce((s, p) => s + p.entryFee, 0));
  return { balance: r8(a.balance), unrealized, equity, usedMargin: used, reserved, available: r8(equity - used - reserved), realized, fees, total: r8(equity - a.initial), initial: a.initial };
}

/* ---------- validation + preview ---------- */
export interface OrderInput { type: OrderType; side: Side; price: number | null; notional: number; sl: number | null; tp: number | null; leverage: number; reason?: string }
export interface Preview { entry: number; qty: number; margin: number; entryFee: number; exitFeeSL: number | null; exitFeeTP: number | null; lossAtSL: number | null; gainAtTP: number | null; rr: number | null; liq: number }
const pos = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/** Returns an error message or null. `price` is the current (last visible) close. */
export function validateOrder(a: Account, o: OrderInput, price: number): string | null {
  if (!pos(price)) return "No price available yet.";
  if (!pos(o.notional)) return "Enter a position size.";
  if (o.notional < MIN_NOTIONAL) return `Minimum position size is ${MIN_NOTIONAL} USD.`;
  if (!Number.isInteger(o.leverage) || o.leverage < 1 || o.leverage > MAX_LEVERAGE) return `Leverage must be a whole number from 1 to ${MAX_LEVERAGE}.`;
  let entry = price;
  if (o.type !== "market") {
    if (!pos(o.price)) return "Enter a trigger price.";
    entry = o.price;
    if (o.type === "limit" && o.side === "long" && entry >= price) return "A buy limit must be below the current price.";
    if (o.type === "limit" && o.side === "short" && entry <= price) return "A sell limit must be above the current price.";
    if (o.type === "stop" && o.side === "long" && entry <= price) return "A buy stop must be above the current price.";
    if (o.type === "stop" && o.side === "short" && entry >= price) return "A sell stop must be below the current price.";
  }
  if (o.sl != null) { if (!pos(o.sl)) return "Stop loss must be a positive number."; if (o.side === "long" ? o.sl >= entry : o.sl <= entry) return o.side === "long" ? "For a long, stop loss must be below the entry." : "For a short, stop loss must be above the entry."; }
  if (o.tp != null) { if (!pos(o.tp)) return "Take profit must be a positive number."; if (o.side === "long" ? o.tp <= entry : o.tp >= entry) return o.side === "long" ? "For a long, take profit must be above the entry." : "For a short, take profit must be below the entry."; }
  const need = o.notional / o.leverage + o.notional * a.feeRate;
  const m = metrics(a, price);
  if (need > m.available + EPS) return `Not enough available balance: need ${r2(need)} USD (margin + fee), available ${r2(Math.max(0, m.available))} USD.`;
  return null;
}
export function previewOrder(a: Account, o: OrderInput, price: number): Preview {
  const entry = o.type === "market" ? price : (o.price ?? price); const qty = o.notional / entry;
  const eFee = feeOf(a.feeRate, entry, qty);
  const side = o.side;
  const lossAtSL = o.sl != null ? r8(grossPnl(side, entry, o.sl, qty) - eFee - feeOf(a.feeRate, o.sl, qty)) : null;
  const gainAtTP = o.tp != null ? r8(grossPnl(side, entry, o.tp, qty) - eFee - feeOf(a.feeRate, o.tp, qty)) : null;
  const rr = lossAtSL != null && gainAtTP != null && lossAtSL < 0 ? r8(gainAtTP / -lossAtSL) : null;
  return { entry, qty: r8(qty), margin: r8(o.notional / o.leverage), entryFee: eFee, exitFeeSL: o.sl != null ? feeOf(a.feeRate, o.sl, qty) : null, exitFeeTP: o.tp != null ? feeOf(a.feeRate, o.tp, qty) : null, lossAtSL, gainAtTP, rr, liq: r8(liqPrice(side, entry, o.leverage)) };
}

/* ---------- state transitions (each returns a NEW account) ---------- */
const clone = (a: Account): Account => structuredClone(a);
const nextId = (a: Account, p: string) => `${p}${++a.seq}`;
export interface Ctx { price: number; time: number }
export interface Result { acc: Account; error?: string; events: string[] }

function openPosition(a: Account, o: { side: Side; notional: number; leverage: number; sl: number | null; tp: number | null; reason?: string }, fill: number, time: number): SimPosition {
  const qty = r8(o.notional / fill); const entryFee = feeOf(a.feeRate, fill, qty);
  a.balance = r8(a.balance - entryFee);
  const p: SimPosition = { id: nextId(a, "P"), side: o.side, entry: fill, qty, notional: r8(qty * fill), leverage: o.leverage, margin: r8((qty * fill) / o.leverage), sl: o.sl, tp: o.tp, openedAt: time, entryFee, reason: o.reason };
  a.positions.push(p); return p;
}
function closeAt(a: Account, p: SimPosition, exit: number, time: number, why: SimTrade["closeReason"], assetId = ""): SimTrade {
  const gross = grossPnl(p.side, p.entry, exit, p.qty);
  const exitFee = why === "liquidation" ? 0 : feeOf(a.feeRate, exit, p.qty);
  const t: SimTrade = { id: nextId(a, "T"), assetId, side: p.side, entry: p.entry, exit, qty: p.qty, notional: p.notional, leverage: p.leverage, sl: p.sl, tp: p.tp, openedAt: p.openedAt, closedAt: time,
    entryFee: p.entryFee, exitFee, fees: r8(p.entryFee + exitFee), gross, pnl: r8(gross - p.entryFee - exitFee), closeReason: why, reason: p.reason };
  a.balance = r8(a.balance + gross - exitFee); a.positions = a.positions.filter(x => x.id !== p.id); a.trades.push(t);
  if (a.balance < 0 && a.balance > -EPS) a.balance = 0;
  return t;
}

export function placeOrder(acc: Account, o: OrderInput, ctx: Ctx, assetId = ""): Result {
  const err = validateOrder(acc, o, ctx.price); if (err) return { acc, error: err, events: [] };
  const a = clone(acc);
  if (o.type === "market") { const p = openPosition(a, o, ctx.price, ctx.time); a.positions = a.positions.map(x => (x.id === p.id ? { ...x } : x)); return { acc: a, events: [`${o.side} opened @ ${ctx.price}`] }; }
  a.orders.push({ id: nextId(a, "O"), type: o.type, side: o.side, price: o.price, notional: o.notional, sl: o.sl, tp: o.tp, leverage: o.leverage, createdAt: ctx.time, reason: o.reason });
  void assetId; return { acc: a, events: [`${o.type} order placed`] };
}
export function cancelOrder(acc: Account, id: string): Result { const a = clone(acc); const n = a.orders.length; a.orders = a.orders.filter(o => o.id !== id); return n === a.orders.length ? { acc, error: "Order not found.", events: [] } : { acc: a, events: ["order cancelled"] }; }
export function closePositionManual(acc: Account, id: string, ctx: Ctx, assetId = ""): Result {
  const p = acc.positions.find(x => x.id === id); if (!p) return { acc, error: "Position not found.", events: [] };
  const a = clone(acc); closeAt(a, a.positions.find(x => x.id === id)!, ctx.price, ctx.time, "manual", assetId); return { acc: a, events: ["position closed"] };
}
export function editPosition(acc: Account, id: string, sl: number | null, tp: number | null, ctx: Ctx): Result {
  const p = acc.positions.find(x => x.id === id); if (!p) return { acc, error: "Position not found.", events: [] };
  if (sl != null && (!pos(sl) || (p.side === "long" ? sl >= ctx.price : sl <= ctx.price))) return { acc, error: p.side === "long" ? "Stop loss must be below the current price." : "Stop loss must be above the current price.", events: [] };
  if (tp != null && (!pos(tp) || (p.side === "long" ? tp <= ctx.price : tp >= ctx.price))) return { acc, error: p.side === "long" ? "Take profit must be above the current price." : "Take profit must be below the current price.", events: [] };
  const a = clone(acc); const q = a.positions.find(x => x.id === id)!; q.sl = sl; q.tp = tp; return { acc: a, events: ["position updated"] };
}
export function editOrder(acc: Account, id: string, sl: number | null, tp: number | null): Result {
  const o = acc.orders.find(x => x.id === id); if (!o) return { acc, error: "Order not found.", events: [] };
  const entry = o.price ?? 0;
  if (sl != null && (!pos(sl) || (o.side === "long" ? sl >= entry : sl <= entry))) return { acc, error: "Stop loss is on the wrong side of the entry.", events: [] };
  if (tp != null && (!pos(tp) || (o.side === "long" ? tp <= entry : tp >= entry))) return { acc, error: "Take profit is on the wrong side of the entry.", events: [] };
  const a = clone(acc); const q = a.orders.find(x => x.id === id)!; q.sl = sl; q.tp = tp; return { acc: a, events: ["order updated"] };
}

/** Where would a pending order fill inside this candle? null = not triggered. A gap through the level fills at the OPEN (no price improvement). */
export function orderFill(o: SimOrder, c: Candle): number | null {
  const p = o.price!;
  if (o.type === "limit") { if (o.side === "long") return c.o <= p ? c.o : c.l <= p ? p : null; return c.o >= p ? c.o : c.h >= p ? p : null; }
  if (o.side === "long") return c.o >= p ? c.o : c.h >= p ? p : null; return c.o <= p ? c.o : c.l <= p ? p : null;
}
export interface Exit { price: number; why: SimTrade["closeReason"]; ambiguous: boolean }
/** Exit decision for a position during one candle. `slOnly` is used for the candle in which the position was just filled. */
export function exitInCandle(p: SimPosition, c: Candle, slOnly = false): Exit | null {
  const long = p.side === "long";
  const liq = liqPrice(p.side, p.entry, p.leverage);
  const slBeyondLiq = p.sl != null && (long ? p.sl < liq : p.sl > liq); // liquidation happens before the stop would
  const stop = p.sl == null ? (p.leverage > 1 ? liq : null) : slBeyondLiq ? liq : p.sl; const stopWhy: Exit["why"] = p.sl == null || slBeyondLiq ? "liquidation" : "sl";
  const tp = slOnly ? null : p.tp;
  const stopGap = stop != null && (long ? c.o <= stop : c.o >= stop);
  if (stop != null && stopGap) return { price: stopWhy === "liquidation" ? stop : c.o, why: stopWhy, ambiguous: false };
  const tpGap = tp != null && (long ? c.o >= tp : c.o <= tp);
  if (tp != null && tpGap) return { price: c.o, why: "tp", ambiguous: false };
  const stopHit = stop != null && (long ? c.l <= stop : c.h >= stop);
  const tpHit = tp != null && (long ? c.h >= tp : c.l <= tp);
  if (stopHit && tpHit) return { price: stop!, why: stopWhy, ambiguous: true }; // conservative: stop first
  if (stopHit) return { price: stop!, why: stopWhy, ambiguous: false };
  if (tpHit) return { price: tp!, why: "tp", ambiguous: false };
  return null;
}

/** Feed ONE newly revealed candle into the account. Never sees any later candle. */
export function onCandle(acc: Account, c: Candle, assetId = ""): Result {
  const a = clone(acc); const events: string[] = []; const before = new Set(a.positions.map(p => p.id));
  // 1) existing positions: stops / targets
  for (const p of [...a.positions]) {
    if (!before.has(p.id)) continue;
    const ex = exitInCandle(p, c); if (!ex) continue;
    closeAt(a, p, ex.price, c.t, ex.why, assetId); events.push(`${ex.why.toUpperCase()} @ ${ex.price}${ex.ambiguous ? " (SL and TP in one candle → stop assumed)" : ""}`);
  }
  // 2) pending orders (those placed earlier than this candle)
  for (const o of [...a.orders]) {
    const fill = orderFill(o, c); if (fill == null) continue;
    const qty = o.notional / fill; const need = o.notional / o.leverage + feeOf(a.feeRate, fill, qty);
    a.orders = a.orders.filter(x => x.id !== o.id);
    const m = metrics(a, c.o);
    if (need > m.available + EPS) { events.push(`${o.type} order cancelled: not enough available balance`); continue; }
    // order SL/TP may already be on the wrong side after a gap fill → drop the invalid level instead of insta-closing
    const sl = o.sl != null && (o.side === "long" ? o.sl < fill : o.sl > fill) ? o.sl : null;
    const tp = o.tp != null && (o.side === "long" ? o.tp > fill : o.tp < fill) ? o.tp : null;
    const p = openPosition(a, { side: o.side, notional: o.notional, leverage: o.leverage, sl, tp, reason: o.reason }, fill, c.t);
    events.push(`${o.type} order filled @ ${fill}`);
    const ex = exitInCandle(p, c, true); // same candle: only the stop is considered (conservative)
    if (ex) { closeAt(a, p, ex.price, c.t, ex.why, assetId); events.push(`${ex.why.toUpperCase()} @ ${ex.price} (same candle as entry)`); }
  }
  return { acc: a, events };
}

/* ---------- invariants (used by the server before storing anything) ---------- */
export function checkTrade(t: SimTrade, feeRate: number): string | null {
  if (!pos(t.entry) || !pos(t.exit) || !pos(t.qty)) return "bad prices";
  const gross = grossPnl(t.side, t.entry, t.exit, t.qty);
  const entryFee = feeOf(feeRate, t.entry, t.qty); const exitFee = t.closeReason === "liquidation" ? 0 : feeOf(feeRate, t.exit, t.qty);
  const tol = (x: number) => Math.max(1e-4, Math.abs(x) * 1e-6);
  if (Math.abs(gross - t.gross) > tol(gross)) return "gross mismatch";
  if (Math.abs(entryFee - t.entryFee) > tol(entryFee) || Math.abs(exitFee - t.exitFee) > tol(exitFee)) return "fee mismatch";
  if (Math.abs(t.fees - (entryFee + exitFee)) > tol(t.fees)) return "fee total mismatch";
  if (Math.abs(t.pnl - (gross - entryFee - exitFee)) > tol(t.pnl)) return "pnl mismatch";
  if (t.closedAt < t.openedAt) return "time order";
  if (!pos(t.leverage) || t.leverage > MAX_LEVERAGE) return "bad leverage";
  return null;
}
export function checkAccount(a: Account): string | null {
  if (!(a.initial > 0) || !(a.feeRate >= 0 && a.feeRate <= 0.01)) return "bad account parameters";
  if (a.balance < -EPS) return "negative balance";
  for (const t of a.trades) { const e = checkTrade(t, a.feeRate); if (e) return `trade ${t.id}: ${e}`; }
  const expect = a.initial + a.trades.reduce((s, t) => s + t.pnl, 0) - a.positions.reduce((s, p) => s + p.entryFee, 0);
  if (Math.abs(expect - a.balance) > Math.max(0.01, Math.abs(expect) * 1e-6)) return "balance does not match trade history";
  return null;
}

/* ---------- statistics ---------- */
export interface Stats { n: number; wins: number; losses: number; breakeven: number; winRate: number | null; avgWin: number | null; avgLoss: number | null; profitFactor: number | null; best: SimTrade | null; worst: SimTrade | null; total: number; fees: number; maxDrawdown: number; maxDrawdownPct: number; curve: { t: number; v: number }[] }
export function statsFromTrades(trades: SimTrade[], initial: number): Stats {
  const ts = [...trades].sort((x, y) => x.closedAt - y.closedAt);
  const wins = ts.filter(t => t.pnl > EPS), losses = ts.filter(t => t.pnl < -EPS);
  const gw = wins.reduce((s, t) => s + t.pnl, 0), gl = -losses.reduce((s, t) => s + t.pnl, 0);
  let bal = initial, peak = initial, dd = 0, ddPct = 0; const curve = [{ t: ts[0]?.openedAt ?? 0, v: initial }];
  for (const t of ts) { bal += t.pnl; curve.push({ t: t.closedAt, v: r8(bal) }); peak = Math.max(peak, bal); dd = Math.max(dd, peak - bal); ddPct = Math.max(ddPct, peak > 0 ? (peak - bal) / peak : 0); }
  return { n: ts.length, wins: wins.length, losses: losses.length, breakeven: ts.length - wins.length - losses.length, winRate: ts.length ? wins.length / ts.length : null,
    avgWin: wins.length ? gw / wins.length : null, avgLoss: losses.length ? -gl / losses.length : null, profitFactor: gl > 0 ? gw / gl : gw > 0 ? Infinity : null,
    best: ts.length ? ts.reduce((b, t) => (t.pnl > b.pnl ? t : b)) : null, worst: ts.length ? ts.reduce((b, t) => (t.pnl < b.pnl ? t : b)) : null,
    total: r8(ts.reduce((s, t) => s + t.pnl, 0)), fees: r8(ts.reduce((s, t) => s + t.fees, 0)), maxDrawdown: r8(dd), maxDrawdownPct: ddPct, curve };
}

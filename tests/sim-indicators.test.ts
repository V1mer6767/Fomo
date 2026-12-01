import { test } from "node:test";
import assert from "node:assert/strict";
import { bollinger, ema, macd, rsi, sma, vwap, type Pt } from "../lib/sim/indicators";
import type { Candle } from "../lib/sim/types";

let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const series = (n: number): Candle[] => { let p = 100; return Array.from({ length: n }, (_, i) => { const o = p; p = Math.max(1, p + (rnd() - 0.5) * 4); const h = Math.max(o, p) + rnd(), l = Math.min(o, p) - rnd(); return { t: 1_600_000_000 + i * 3600, o, h, l, c: p, v: 10 + rnd() * 90 }; }); };
const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test("SMA / EMA known values", () => {
  const cs = [1, 2, 3, 4, 5].map((c, i) => ({ t: i, o: c, h: c, l: c, c, v: 1 }));
  assert.deepEqual(sma(cs, 3).map(p => p.v), [2, 3, 4]);
  const e = ema(cs, 3).map(p => p.v); assert.deepEqual(e, [2, 3, 4]); // seed = SMA(3)=2, k=0.5 → 3, 4
});
test("RSI stays in [0,100]; all-up series = 100", () => {
  for (const p of rsi(series(300), 14)) assert.ok(p.v >= 0 && p.v <= 100);
  const up = Array.from({ length: 30 }, (_, i) => ({ t: i, o: i, h: i, l: i, c: i + 1, v: 1 }));
  assert.equal(rsi(up, 14).at(-1)!.v, 100);
});
test("Bollinger bands bracket the mean and use population std-dev", () => {
  const cs = [2, 4, 4, 4, 5, 5, 7, 9].map((c, i) => ({ t: i, o: c, h: c, l: c, c, v: 1 }));
  const b = bollinger(cs, 8, 2); near(b.mid[0].v, 5); near(b.upper[0].v, 9); near(b.lower[0].v, 1); // σ = 2
});
test("MACD histogram = macd − signal", () => {
  const m = macd(series(200)); const sig = new Map(m.signal.map(p => [p.t, p.v]));
  for (const h of m.hist) near(h.v, m.macd.find(p => p.t === h.t)!.v - sig.get(h.t)!);
});
test("VWAP resets daily and is empty without volume", () => {
  const cs = series(60); const v = vwap(cs); assert.ok(v.length > 0);
  assert.equal(vwap(cs.map(c => ({ ...c, v: 0 }))).length, 0);
  const first = cs.find(c => Math.floor(c.t / 86400) !== Math.floor(cs[0].t / 86400))!; const pt = v.find(p => p.t === first.t)!; near(pt.v, (first.h + first.l + first.c) / 3);
});
test("NO LOOK-AHEAD: value at bar i is identical whether or not later bars exist", () => {
  const all = series(220); const fns: [string, (c: Candle[]) => Pt[]][] = [
    ["sma", c => sma(c, 20)], ["ema", c => ema(c, 21)], ["rsi", c => rsi(c, 14)], ["macd", c => macd(c).macd], ["signal", c => macd(c).signal], ["bbU", c => bollinger(c).upper], ["bbL", c => bollinger(c).lower], ["vwap", c => vwap(c)]];
  const full = new Map(fns.map(([k, f]) => [k, new Map(f(all).map(p => [p.t, p.v]))]));
  for (const cut of [60, 100, 150, 219]) for (const [k, f] of fns) { const part = f(all.slice(0, cut)); for (const p of part) near(p.v, full.get(k)!.get(p.t)!, 1e-7); }
});

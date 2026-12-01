import type { Candle } from "./types";
/* Indicators are pure functions of the candles passed in. The UI only ever passes candles up to the replay cursor,
   and each value depends solely on the current and earlier bars (verified by a property test), so nothing can leak the future. */
export type Pt = { t: number; v: number };
const nn = (a: (number | null)[], cs: Candle[]): Pt[] => { const o: Pt[] = []; a.forEach((v, i) => { if (v != null && Number.isFinite(v)) o.push({ t: cs[i].t, v }); }); return o; };

export function sma(cs: Candle[], n: number): Pt[] {
  const out: (number | null)[] = []; let s = 0;
  cs.forEach((c, i) => { s += c.c; if (i >= n) s -= cs[i - n].c; out.push(i >= n - 1 ? s / n : null); }); return nn(out, cs);
}
export function emaArr(vals: number[], n: number): (number | null)[] {
  const k = 2 / (n + 1); const out: (number | null)[] = []; let e: number | null = null;
  vals.forEach((v, i) => { if (i < n - 1) { out.push(null); return; } if (e == null) { e = vals.slice(0, n).reduce((a, b) => a + b, 0) / n; } else e = v * k + e * (1 - k); out.push(e); });
  return out;
}
export const ema = (cs: Candle[], n: number): Pt[] => nn(emaArr(cs.map(c => c.c), n), cs);
/** Wilder's RSI. */
export function rsi(cs: Candle[], n = 14): Pt[] {
  const out: (number | null)[] = cs.map(() => null); if (cs.length <= n) return [];
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = cs[i].c - cs[i - 1].c; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n; out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < cs.length; i++) { const d = cs[i].c - cs[i - 1].c; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  return nn(out, cs);
}
export function macd(cs: Candle[], fast = 12, slow = 26, sig = 9): { macd: Pt[]; signal: Pt[]; hist: Pt[] } {
  const closes = cs.map(c => c.c); const f = emaArr(closes, fast), s = emaArr(closes, slow);
  const line: (number | null)[] = closes.map((_, i) => (f[i] != null && s[i] != null ? f[i]! - s[i]! : null));
  const idx = line.map((v, i) => (v != null ? i : -1)).filter(i => i >= 0); const sg: (number | null)[] = closes.map(() => null);
  if (idx.length >= sig) { const e = emaArr(idx.map(i => line[i]!), sig); idx.forEach((i, k) => { sg[i] = e[k]; }); }
  const hist = closes.map((_, i) => (line[i] != null && sg[i] != null ? line[i]! - sg[i]! : null));
  return { macd: nn(line, cs), signal: nn(sg, cs), hist: nn(hist, cs) };
}
export function bollinger(cs: Candle[], n = 20, mult = 2): { mid: Pt[]; upper: Pt[]; lower: Pt[] } {
  const mid: (number | null)[] = [], up: (number | null)[] = [], lo: (number | null)[] = [];
  cs.forEach((_, i) => { if (i < n - 1) { mid.push(null); up.push(null); lo.push(null); return; }
    const w = cs.slice(i - n + 1, i + 1).map(c => c.c); const m = w.reduce((a, b) => a + b, 0) / n; const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / n);
    mid.push(m); up.push(m + mult * sd); lo.push(m - mult * sd); });
  return { mid: nn(mid, cs), upper: nn(up, cs), lower: nn(lo, cs) };
}
/** Session VWAP, reset at 00:00 UTC. Needs volume; returns [] when the instrument has none. */
export function vwap(cs: Candle[]): Pt[] {
  if (!cs.some(c => c.v > 0)) return [];
  const out: (number | null)[] = []; let day = -1, pv = 0, vv = 0;
  for (const c of cs) { const d = Math.floor(c.t / 86400); if (d !== day) { day = d; pv = 0; vv = 0; } const tp = (c.h + c.l + c.c) / 3; pv += tp * c.v; vv += c.v; out.push(vv > 0 ? pv / vv : null); }
  return nn(out, cs);
}

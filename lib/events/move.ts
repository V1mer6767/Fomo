import type { Candle } from "../sim/types";
/** Price movement AFTER an event: from the close of the last candle that ended before `atSec` to the close `days` calendar days later.
 *  This is descriptive only — it says nothing about causation. Returns null when candles don't cover the window. */
export function moveAfter(daily: Candle[], atSec: number, days: number, nowSec = Date.now() / 1000): { pct: number; from: number; to: number } | null {
  let i = -1; for (let k = 0; k < daily.length; k++) { if (daily[k].t + 86400 <= atSec) i = k; else break; }
  if (i < 0) return null;
  const end = atSec + days * 86400; let j = -1; for (let k = i + 1; k < daily.length; k++) { if (daily[k].t <= end) j = k; else break; }
  if (j < 0 || daily[j].t + 86400 <= end) return null;          // series ends before the window does
  if (daily[j].t + 86400 > nowSec) return null;                 // candle still forming: not final
  const from = daily[i].c, to = daily[j].c; return from > 0 ? { pct: ((to - from) / from) * 100, from, to } : null;
}
/** Candle time (UTC day start) containing the event, for placing markers. */
export const snapDay = (sec: number) => Math.floor(sec / 86400) * 86400;
export const practiceHref = (assetId: string, atIso: string, tf = "1h") => `/simulator?asset=${encodeURIComponent(assetId)}&date=${atIso.slice(0, 10)}&tf=${tf}`;

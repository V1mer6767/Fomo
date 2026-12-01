import { cached, throttle } from "../cache";
import { getJson } from "../http";
import { simAsset, SIM_ASSETS, YAHOO_DAILY_FLOOR, YAHOO_DEPTH_DAYS, YAHOO_MAX_SPAN_DAYS } from "./assets";
import { TF_SEC, isTF, type AssetAvailability, type Candle, type CandlesResult, type SimAsset, type TF } from "./types";

/* =============== Unified OHLCV layer: providers are swappable, the simulator only sees Candle[] =============== */
export const BINANCE_BASE = "https://data-api.binance.vision"; // public market-data-only host, no API key
const BN_INT: Record<TF, string> = { "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "4h": "4h", "1D": "1d", "1W": "1w" };
const YH_INT: Record<TF, string> = { "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "60m", "4h": "60m", "1D": "1d", "1W": "1wk" };
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" };
export const MAX_LIMIT = 1000;
export type Fetcher = (url: string, headers?: Record<string, string>) => Promise<any>;
const defaultFetch: Fetcher = (url, headers) => getJson(url, 10_000, headers);

const num = (x: unknown) => (typeof x === "string" || typeof x === "number" ? +x : NaN);
const finite = (c: Candle) => [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite) && c.h >= c.l && c.h >= Math.max(c.o, c.c) - 1e-9 && c.l <= Math.min(c.o, c.c) + 1e-9;

export function parseBinance(rows: unknown): Candle[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => ({ t: Math.floor(num(r[0]) / 1000), o: num(r[1]), h: num(r[2]), l: num(r[3]), c: num(r[4]), v: num(r[5]) || 0 })).filter(finite);
}
export function parseYahooCandles(j: any, tf: TF): Candle[] {
  const r = j?.chart?.result?.[0]; const ts: number[] = r?.timestamp ?? []; const q = r?.indicators?.quote?.[0] ?? {};
  const out: Candle[] = [];
  ts.forEach((t, i) => {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    if (o == null || h == null || l == null || c == null) return;
    const c0: Candle = { t: tf === "1D" || tf === "1W" ? Math.floor(t / 86400) * 86400 : t, o: +o, h: +h, l: +l, c: +c, v: +(q.volume?.[i] ?? 0) || 0 };
    if (finite(c0)) out.push(c0);
  });
  return out;
}
/** Aggregate finer candles into `tfSec` buckets aligned to the UNIX epoch (00:00 UTC for 4h). */
export function resample(cs: Candle[], tfSec: number): Candle[] {
  const out: Candle[] = [];
  for (const c of cs) {
    const b = Math.floor(c.t / tfSec) * tfSec; const last = out[out.length - 1];
    if (last && last.t === b) { last.h = Math.max(last.h, c.h); last.l = Math.min(last.l, c.l); last.c = c.c; last.v += c.v; }
    else out.push({ t: b, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v });
  }
  return out;
}
/** Remove duplicates, sort ascending and drop the still-forming candle (its OHLC is not final → would break determinism). */
export function clean(cs: Candle[], tf: TF, nowSec: number): Candle[] {
  const m = new Map<number, Candle>(); for (const c of cs) m.set(c.t, c);
  return [...m.values()].sort((a, b) => a.t - b.t).filter(c => c.t + TF_SEC[tf] <= nowSec);
}

/* ---------- Binance ---------- */
export async function fetchBinance(a: SimAsset, tf: TF, o: { start?: number; end?: number; limit: number }, f: Fetcher = defaultFetch): Promise<Candle[]> {
  const p = new URLSearchParams({ symbol: a.ticker, interval: BN_INT[tf], limit: String(Math.min(MAX_LIMIT, o.limit)) });
  if (o.start != null) p.set("startTime", String(Math.floor(o.start) * 1000));
  if (o.end != null) p.set("endTime", String(Math.floor(o.end) * 1000 - 1));
  await throttle("binance", 120);
  return parseBinance(await f(`${BINANCE_BASE}/api/v3/klines?${p}`));
}
export async function binanceListedAt(a: SimAsset, f: Fetcher = defaultFetch): Promise<number | null> {
  try { const r = await cached(`sim:listed:${a.id}`, 24 * 3600_000, () => fetchBinance(a, "1D", { start: 0, limit: 1 }, f)); return r.value[0]?.t ?? null; } catch { return null; }
}

/* ---------- Yahoo ---------- */
export async function fetchYahoo(a: SimAsset, tf: TF, from: number, to: number, f: Fetcher = defaultFetch): Promise<Candle[]> {
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(a.ticker)}?interval=${YH_INT[tf]}&period1=${Math.floor(from)}&period2=${Math.floor(to)}&includePrePost=false`;
  await throttle("yahoo-sim", 250);
  const raw = parseYahooCandles(await f(u, UA), tf);
  return tf === "4h" ? resample(raw, TF_SEC["4h"]) : raw;
}
function yahooEarliest(tf: TF, nowSec: number): number {
  const d = YAHOO_DEPTH_DAYS[tf]; return d == null ? YAHOO_DAILY_FLOOR : nowSec - d * 86400;
}

/* ---------- availability ---------- */
export async function availability(a: SimAsset, nowSec = Math.floor(Date.now() / 1000), f: Fetcher = defaultFetch): Promise<AssetAvailability> {
  const from: Partial<Record<TF, number | null>> = {};
  if (a.provider === "binance") { const t = await binanceListedAt(a, f); for (const k of Object.keys(TF_SEC) as TF[]) from[k] = t; }
  else for (const k of Object.keys(TF_SEC) as TF[]) from[k] = yahooEarliest(k, nowSec);
  return { from, to: nowSec };
}

/* ---------- main entry ---------- */
export interface CandleQuery { id: string; tf: TF; start?: number; end?: number; limit: number }
export class SimDataError extends Error { constructor(msg: string, public status = 502) { super(msg); } }

export function parseQuery(sp: URLSearchParams): CandleQuery {
  const id = sp.get("id") ?? ""; const tf = sp.get("tf") ?? "";
  if (!simAsset(id)) throw new SimDataError("Unknown asset", 400);
  if (!isTF(tf)) throw new SimDataError("Bad timeframe", 400);
  const n = (k: string) => { const v = sp.get(k); if (v == null || v === "") return undefined; const x = +v; if (!Number.isFinite(x) || x < 0 || x > 4e9) throw new SimDataError(`Bad ${k}`, 400); return Math.floor(x); };
  const start = n("start"), end = n("end");
  if (start != null && end != null) throw new SimDataError("Use either start or end", 400);
  if (start == null && end == null) throw new SimDataError("start or end is required", 400);
  const limit = Math.min(MAX_LIMIT, Math.max(1, n("limit") ?? 500));
  return { id, tf, start, end, limit };
}

export async function getCandles(q: CandleQuery, nowSec = Math.floor(Date.now() / 1000), f: Fetcher = defaultFetch): Promise<CandlesResult> {
  const a = simAsset(q.id)!; const step = TF_SEC[q.tf];
  const earliest = a.provider === "binance" ? await binanceListedAt(a, f) : yahooEarliest(q.tf, nowSec);
  const touchesNow = (q.end ?? q.start! + q.limit * step) > nowSec - 3 * step;
  const key = `sim:c:${q.id}:${q.tf}:${q.start ?? ""}:${q.end ?? ""}:${q.limit}`;
  const { value } = await cached(key, touchesNow ? 60_000 : 6 * 3600_000, async () => {
    let raw: Candle[] = []; let reachedNow = false;
    try {
      if (a.provider === "binance") {
        if (q.start != null) { raw = await fetchBinance(a, q.tf, { start: Math.max(q.start, earliest ?? 0), limit: q.limit }, f); reachedNow = raw.length < q.limit; }
        else raw = await fetchBinance(a, q.tf, { end: q.end, limit: q.limit }, f);
      } else {
        const bucket = q.tf === "4h" ? TF_SEC["4h"] : 1; const maxSpan = YAHOO_MAX_SPAN_DAYS[q.tf] * 86400; const floor = earliest ?? 0;
        const span = Math.min(maxSpan, Math.ceil((q.limit * step * 1.8 + 4 * 86400) / 86400) * 86400);
        if (q.start != null) {
          let from = Math.floor(Math.max(q.start, floor) / bucket) * bucket;
          for (let i = 0; i < 4 && raw.length < q.limit; i++) {
            const to = Math.min(nowSec, from + span); if (to <= from) { reachedNow = true; break; }
            raw = raw.concat(await fetchYahoo(a, q.tf, from, to, f)); from = to; if (to >= nowSec) { reachedNow = true; break; }
          }
          raw = clean(raw, q.tf, nowSec).filter(c => c.t >= q.start!).slice(0, q.limit);
        } else {
          let to = Math.ceil(Math.min(q.end!, nowSec) / bucket) * bucket;
          for (let i = 0; i < 4; i++) {
            const from = Math.max(floor, to - span); if (to <= from) break;
            raw = (await fetchYahoo(a, q.tf, from, to, f)).concat(raw); to = from;
            if (clean(raw, q.tf, nowSec).filter(c => c.t < q.end!).length >= q.limit || from <= floor) break;
          }
          raw = clean(raw, q.tf, nowSec).filter(c => c.t < q.end!); raw = raw.slice(-q.limit);
        }
      }
    } catch (e: any) { throw new SimDataError(`Historical data provider unavailable (${a.provider}): ${String(e?.message ?? e).slice(0, 120)}`); }
    const cs = clean(raw, q.tf, nowSec);
    const sliced = q.start != null ? cs.filter(c => c.t >= q.start!).slice(0, q.limit) : cs.filter(c => c.t < q.end!).slice(-q.limit);
    return { cs: sliced, reachedNow };
  });
  return { candles: value.cs, source: a.provider === "binance" ? "Binance public market data" : "Yahoo Finance chart API", tf: q.tf, id: q.id, earliest, atEnd: q.start != null ? value.reachedNow : false };
}
export { SIM_ASSETS };

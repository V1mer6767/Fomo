import type { FetchFn } from "./replay";
/** Browser-side candle fetcher (talks to our own /api/sim/candles, which hides provider details and keys). One retry on transient errors. */
export const apiFetchCandles: FetchFn = async a => {
  const p = new URLSearchParams({ id: a.id, tf: a.tf, limit: String(a.limit) });
  if (a.start != null) p.set("start", String(a.start)); if (a.end != null) p.set("end", String(a.end));
  let last = "Request failed";
  for (let i = 0; i < 2; i++) {
    try { const r = await fetch(`/api/sim/candles?${p}`); const j = await r.json().catch(() => ({})); if (r.ok) return { candles: j.data.candles, atEnd: !!j.data.atEnd }; last = j.error ?? `HTTP ${r.status}`; if (r.status < 500) break; }
    catch (e: any) { last = e?.message ?? last; }
    await new Promise(res => setTimeout(res, 600));
  }
  throw new Error(last);
};

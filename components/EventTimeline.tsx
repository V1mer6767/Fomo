"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, type IChartApi, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import { useApi } from "@/lib/hooks";
import { apiFetchCandles } from "@/lib/sim/client";
import { simAsset } from "@/lib/sim/assets";
import type { Candle } from "@/lib/sim/types";
import { TYPE_LABEL, type MarketEvent } from "@/lib/events/model";
import { moveAfter, practiceHref, snapDay } from "@/lib/events/move";

const COLORS: Record<string, string> = { "central-banks": "#0ABAB5", macro: "#60a5fa", wars: "#f04462", politics: "#a78bfa", elections: "#a78bfa", crypto: "#f59e0b", economy: "#60a5fa", energy: "#f59e0b", trade: "#fb7185", regulation: "#94a3b8", stocks: "#22c55e", technology: "#81D8D0", other: "#94a3b8" };
const PERIODS = [30, 90, 180, 365];
const pct = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`;

export default function EventTimeline({ assetId }: { assetId: string }) {
  const sim = simAsset(assetId); const [days, setDays] = useState(180); const [show, setShow] = useState(true); const [off, setOff] = useState<Set<string>>(new Set()); const [sel, setSel] = useState<string | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  const from = useMemo(() => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10), [days]);
  const ev = useApi<MarketEvent[]>(`/api/events?asset=${assetId}&from=${from}`, 600_000);
  const events = useMemo(() => (ev.env?.data ?? []).filter(e => !off.has(e.category)), [ev.env, off]);
  const cats = useMemo(() => [...new Set((ev.env?.data ?? []).map(e => e.category))], [ev.env]);
  const host = useRef<HTMLDivElement>(null); const chart = useRef<IChartApi | null>(null); const series = useRef<any>(null); const mk = useRef<any>(null); const clickRef = useRef<(id: string) => void>(() => {}); clickRef.current = setSel;

  useEffect(() => { if (!sim) { setLoading(false); return; } let dead = false; setLoading(true); setErr("");
    apiFetchCandles({ id: assetId, tf: "1D", end: Math.floor(Date.now() / 1000) + 86400, limit: Math.min(1000, days + 40) }).then(r => { if (!dead) { setCandles(r.candles); setLoading(false); } }).catch(e => { if (!dead) { setErr(e.message); setLoading(false); } });
    return () => { dead = true; }; }, [assetId, days, sim]);
  useEffect(() => { if (!host.current || !candles.length) return;
    const c = createChart(host.current, { autoSize: true, layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8E9E9E" }, grid: { vertLines: { color: "rgba(255,255,255,.03)" }, horzLines: { color: "rgba(255,255,255,.04)" } }, rightPriceScale: { borderColor: "rgba(142,158,158,.25)" }, timeScale: { borderColor: "rgba(142,158,158,.25)" } });
    const s = c.addSeries(CandlestickSeries, { upColor: "#22c55e", downColor: "#f04462", borderVisible: false, wickUpColor: "#22c55e", wickDownColor: "#f04462" });
    s.setData(candles.map(x => ({ time: x.t as UTCTimestamp, open: x.o, high: x.h, low: x.l, close: x.c }))); c.timeScale().fitContent();
    c.subscribeClick(p => { if (typeof p.hoveredObjectId === "string") clickRef.current(p.hoveredObjectId); });
    chart.current = c; series.current = s; mk.current = createSeriesMarkers(s, []); return () => { c.remove(); chart.current = null; mk.current = null; }; }, [candles]);
  useEffect(() => { if (!mk.current || !candles.length) return; const first = candles[0].t, last = candles[candles.length - 1].t + 86400;
    const ms: SeriesMarker<Time>[] = !show ? [] : events.map(e => ({ e, t: snapDay(Math.floor(+new Date(e.at) / 1000)) })).filter(x => x.t >= first && x.t < last).sort((a, b) => a.t - b.t)
      .map(({ e, t }) => ({ time: t as UTCTimestamp, position: "aboveBar" as const, shape: "circle" as const, color: COLORS[e.category] ?? "#94a3b8", size: e.importance === "high" || e.importance === "critical" ? 2 : 1, id: e.id, text: sel === e.id ? e.title.slice(0, 24) : "" }));
    mk.current.setMarkers(ms); }, [events, show, candles, sel]);

  const chosen = events.find(e => e.id === sel) ?? null; const at = chosen ? Math.floor(+new Date(chosen.at) / 1000) : 0;
  const m1 = chosen ? moveAfter(candles, at, 1) : null, m3 = chosen ? moveAfter(candles, at, 3) : null;
  return (<section className="card p-4 space-y-3">
    <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Market Event Timeline</h2>
      <button className={`btn ${show ? "btn-on" : ""}`} onClick={() => setShow(v => !v)}>{show ? "Events on" : "Events off"}</button>
      <span className="ml-auto flex gap-1.5">{PERIODS.map(p => <button key={p} className={`chip ${days === p ? "!border-info/70 text-fg" : ""}`} onClick={() => setDays(p)}>{p}d</button>)}</span></div>
    {cats.length > 0 && <div className="hscroll flex gap-1.5">{cats.map(c => <button key={c} className={`chip shrink-0 ${off.has(c) ? "opacity-40" : ""}`} onClick={() => setOff(o => { const n = new Set(o); n.has(c) ? n.delete(c) : n.add(c); return n; })}><i className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: COLORS[c] ?? "#94a3b8" }} />{c}</button>)}</div>}
    {!sim ? <p className="text-sm text-mute">No historical price source for this asset, so the timeline chart is unavailable.</p> : loading ? <div className="h-[300px] animate-pulse rounded-xl bg-panel2/40" /> : err ? <p className="text-sm text-mute">Chart unavailable: {err}</p> : <div ref={host} className="h-[300px] w-full" />}
    {ev.error && <p className="text-xs text-mute">Events unavailable: {ev.error}</p>}
    <p className="text-[11px] text-mute">Daily candles are real historical quotes (UTC). Markers show events related to this asset found in our sources; coverage is limited to central-bank dates and recently collected news, not a complete history.</p>
    {chosen ? <div className="rounded-xl border border-line bg-panel2/40 p-3 text-xs space-y-2">
      <div className="flex flex-wrap items-center gap-2"><b className="text-sm">{chosen.title}</b><span className="chip uppercase">{chosen.importance}</span><span className="chip">{chosen.verification}</span>{chosen.type && <span className="chip">{TYPE_LABEL[chosen.type]}</span>}<button className="ml-auto text-mute" onClick={() => setSel(null)}>✕</button></div>
      <p className="text-mute">{new Date(chosen.at).toLocaleString()} · {chosen.country ?? "global"}{chosen.timeKnown ? "" : " · time not published"}</p>
      {chosen.description && <p>{chosen.description.slice(0, 400)}</p>}
      <p className="text-mute">Movement after the event (descriptive, possible link only — not proof of cause): {m1 ? <b className="text-fg">+1d {pct(m1.pct)}</b> : "1d n/a"} · {m3 ? <b className="text-fg">+3d {pct(m3.pct)}</b> : "3d n/a"}</p>
      <p className="flex flex-wrap gap-x-3 gap-y-1">{chosen.sources.slice(0, 4).map(s => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="text-info">{s.name} ↗</a>)}{chosen.kind === "news" && <Link href={`/news/${chosen.id}`} className="text-info">Full story →</Link>}</p>
      {sim && <Link href={practiceHref(assetId, chosen.at)} className="btn-p inline-flex">Practice on this event</Link>}
    </div> : <p className="text-xs text-mute">Click a marker or an event below for details.</p>}
    <div className="max-h-56 space-y-1 overflow-auto">{events.length ? [...events].sort((a, b) => +new Date(b.at) - +new Date(a.at)).map(e => <button key={e.id} onClick={() => setSel(e.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-panel2/60 ${sel === e.id ? "bg-panel2/70" : ""}`}><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: COLORS[e.category] ?? "#94a3b8" }} /><span className="num shrink-0 text-mute">{e.at.slice(0, 10)}</span><span className="truncate">{e.title}</span></button>) : <p className="text-xs text-mute">No related events in this period.</p>}</div>
  </section>);
}

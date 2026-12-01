"use client";
import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart, createSeriesMarkers, type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type IPriceLine, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import type { ReplayController } from "@/lib/sim/replay";
import { bollinger, ema, macd, rsi, sma, vwap, type Pt } from "@/lib/sim/indicators";
import type { Drawing, DrawingKind, IndicatorCfg } from "@/lib/sim/session";
import { uid } from "@/lib/sim/session";
import type { Candle } from "@/lib/sim/types";

const UP = "#22c55e", DOWN = "#f04462", TEAL = "#0ABAB5", MINT = "#81D8D0", AMBER = "#f59e0b", BLUE = "#60a5fa", VIOLET = "#a78bfa";
export type Preview = { entry?: number | null; sl?: number | null; tp?: number | null } | null;
const T = (t: number) => t as UTCTimestamp;
const line = (a: Pt[]) => a.map(p => ({ time: T(p.t), value: p.v }));

interface Props { ctrl: ReplayController; version: number; indicators: IndicatorCfg; drawings: Drawing[]; drawMode: DrawingKind | null; onDraw: (d: Drawing) => void; onDrawDone: () => void; preview: Preview; fullscreenRef: React.RefObject<HTMLDivElement | null> }

export default function SimChart({ ctrl, version, indicators, drawings, drawMode, onDraw, onDrawDone, preview, fullscreenRef }: Props) {
  const host = useRef<HTMLDivElement>(null); const legend = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null); const candles = useRef<ISeriesApi<"Candlestick"> | null>(null); const vol = useRef<ISeriesApi<"Histogram"> | null>(null);
  const dyn = useRef(new Map<string, ISeriesApi<any>>()); const markers = useRef<ISeriesMarkersPluginApi<Time> | null>(null); const lines = useRef<IPriceLine[]>([]);
  const rendered = useRef<{ n: number; lastT: number; key: string }>({ n: 0, lastT: 0, key: "" }); const pending = useRef<{ t: number; price: number } | null>(null);
  const modeRef = useRef(drawMode); modeRef.current = drawMode; const cbs = useRef({ onDraw, onDrawDone }); cbs.current = { onDraw, onDrawDone };

  /* ---- create once ---- */
  useEffect(() => {
    const el = host.current!;
    const c = createChart(el, { autoSize: true, layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8E9E9E", fontFamily: "Inter, system-ui, sans-serif", panes: { separatorColor: "rgba(142,158,158,.25)" } },
      grid: { vertLines: { color: "rgba(255,255,255,.035)" }, horzLines: { color: "rgba(255,255,255,.045)" } }, crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "rgba(142,158,158,.25)" }, timeScale: { borderColor: "rgba(142,158,158,.25)", timeVisible: true, secondsVisible: false, rightOffset: 6 } });
    const s = c.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, priceLineColor: TEAL });
    chart.current = c; candles.current = s; markers.current = createSeriesMarkers(s, []);
    c.subscribeCrosshairMove(p => {
      const lg = legend.current; if (!lg) return; const d = p.seriesData.get(s) as any; const vs = ctrl.visible; const last = vs[vs.length - 1];
      const o = d && "open" in d ? d : last ? { open: last.o, high: last.h, low: last.l, close: last.c, time: last.t } : null;
      if (!o) { lg.textContent = ""; return; } const f = (x: number) => (x >= 1000 ? x.toFixed(2) : x >= 1 ? x.toFixed(4) : x.toPrecision(6));
      const chg = o.open ? ((o.close - o.open) / o.open) * 100 : 0; lg.innerHTML = `<span class="text-mute">${new Date((o.time as number) * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</span>  O <b>${f(o.open)}</b>  H <b>${f(o.high)}</b>  L <b>${f(o.low)}</b>  C <b>${f(o.close)}</b>  <span style="color:${chg >= 0 ? UP : DOWN}">${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%</span>`;
    });
    c.subscribeClick(p => {
      const m = modeRef.current; if (!m || !p.point || !candles.current) return; const price = candles.current.coordinateToPrice(p.point.y); const time = p.time as number | undefined;
      if (price == null) return;
      if (m !== "trend") { cbs.current.onDraw({ id: uid(), kind: m, price }); cbs.current.onDrawDone(); return; }
      if (time == null) return;
      if (!pending.current) { pending.current = { t: time, price }; return; }
      if (pending.current.t === time) return;
      const [a, b] = pending.current.t < time ? [pending.current, { t: time, price }] : [{ t: time, price }, pending.current];
      pending.current = null; cbs.current.onDraw({ id: uid(), kind: "trend", p1: a, p2: b }); cbs.current.onDrawDone();
    });
    return () => { c.remove(); chart.current = null; candles.current = null; dyn.current.clear(); markers.current = null; lines.current = []; rendered.current = { n: 0, lastT: 0, key: "" }; };
  }, [ctrl]);
  useEffect(() => { if (!drawMode) pending.current = null; if (host.current) host.current.style.cursor = drawMode ? "crosshair" : ""; }, [drawMode]);

  /* ---- data + indicators (only ever fed ctrl.visible) ---- */
  useEffect(() => {
    const c = chart.current, s = candles.current; if (!c || !s) return; const vs: Candle[] = ctrl.visible; if (!vs.length) return;
    const key = `${ctrl.session.id}|${ctrl.session.assetId}|${ctrl.session.tf}`; const r = rendered.current; const last = vs[vs.length - 1];
    const toBar = (x: Candle) => ({ time: T(x.t), open: x.o, high: x.h, low: x.l, close: x.c });
    const appendOne = r.key === key && vs.length === r.n + 1 && vs[vs.length - 2].t === r.lastT;
    if (appendOne) s.update(toBar(last)); else { s.setData(vs.map(toBar)); if (r.key !== key) c.timeScale().fitContent(); }
    // volume
    const wantVol = indicators.volume && vs.some(x => x.v > 0);
    if (wantVol && !vol.current) { vol.current = c.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false }); c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } }); }
    if (!wantVol && vol.current) { c.removeSeries(vol.current); vol.current = null; }
    if (vol.current) { const vb = (x: Candle) => ({ time: T(x.t), value: x.v, color: x.c >= x.o ? "rgba(34,197,94,.35)" : "rgba(240,68,98,.35)" }); if (appendOne) vol.current.update(vb(last)); else vol.current.setData(vs.map(vb)); }
    rendered.current = { n: vs.length, lastT: last.t, key };
    // indicators: create / remove / refresh
    const want = new Map<string, { type: "line" | "hist"; pane: number; color: string; data: Pt[]; w?: number; style?: LineStyle }>();
    if (indicators.sma.on) want.set("sma", { type: "line", pane: 0, color: AMBER, data: sma(vs, indicators.sma.n) });
    if (indicators.ema.on) want.set("ema", { type: "line", pane: 0, color: BLUE, data: ema(vs, indicators.ema.n) });
    if (indicators.vwap) want.set("vwap", { type: "line", pane: 0, color: VIOLET, data: vwap(vs) });
    if (indicators.bb.on) { const b = bollinger(vs, indicators.bb.n, indicators.bb.mult); want.set("bbu", { type: "line", pane: 0, color: MINT, data: b.upper, w: 1 }); want.set("bbm", { type: "line", pane: 0, color: "rgba(129,216,208,.55)", data: b.mid, w: 1, style: LineStyle.Dashed }); want.set("bbl", { type: "line", pane: 0, color: MINT, data: b.lower, w: 1 }); }
    let pane = 1;
    if (indicators.rsi.on) { want.set("rsi", { type: "line", pane, color: TEAL, data: rsi(vs, indicators.rsi.n) }); pane++; }
    if (indicators.macd.on) { const m = macd(vs, indicators.macd.fast, indicators.macd.slow, indicators.macd.sig); want.set("macdh", { type: "hist", pane, color: "", data: m.hist }); want.set("macd", { type: "line", pane, color: BLUE, data: m.macd }); want.set("macds", { type: "line", pane, color: AMBER, data: m.signal }); }
    for (const [k, sr] of [...dyn.current]) if (!want.has(k) || (sr as any).__pane !== want.get(k)!.pane) { c.removeSeries(sr); dyn.current.delete(k); }
    for (const [k, w] of want) {
      let sr = dyn.current.get(k);
      if (!sr) { sr = w.type === "hist" ? c.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, w.pane) : c.addSeries(LineSeries, { color: w.color, lineWidth: (w.w ?? 2) as 1 | 2, lineStyle: w.style ?? LineStyle.Solid, priceLineVisible: false, lastValueVisible: k === "rsi" || k === "macd", crosshairMarkerVisible: false }, w.pane); (sr as any).__pane = w.pane; dyn.current.set(k, sr); }
      if (w.type === "hist") sr.setData(w.data.map(p => ({ time: T(p.t), value: p.v, color: p.v >= 0 ? "rgba(34,197,94,.55)" : "rgba(240,68,98,.55)" }))); else sr.setData(line(w.data));
    }
    const rsiS = dyn.current.get("rsi"); if (rsiS && !(rsiS as any).__lv) { (rsiS as any).__lv = 1; rsiS.createPriceLine({ price: 70, color: "rgba(240,68,98,.5)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" }); rsiS.createPriceLine({ price: 30, color: "rgba(34,197,94,.5)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" }); }
    const panes = c.panes(); panes.forEach((p, i) => { if (i === 0) p.setStretchFactor(3); else p.setStretchFactor(1); });
  }, [ctrl, version, indicators]);

  /* ---- trades, orders, drawings, preview ---- */
  useEffect(() => {
    const s = candles.current, c = chart.current; if (!s || !c) return; const acc = ctrl.session.account; const vs = ctrl.visible; if (!vs.length) return;
    lines.current.forEach(l => s.removePriceLine(l)); lines.current = [];
    const pl = (price: number, color: string, title: string, style = LineStyle.Solid, w: 1 | 2 = 1) => { lines.current.push(s.createPriceLine({ price, color, lineWidth: w, lineStyle: style, axisLabelVisible: true, title })); };
    for (const p of acc.positions) { pl(p.entry, p.side === "long" ? UP : DOWN, `${p.side === "long" ? "LONG" : "SHORT"} entry`, LineStyle.Solid, 2); if (p.sl != null) pl(p.sl, DOWN, "SL", LineStyle.Dashed); if (p.tp != null) pl(p.tp, UP, "TP", LineStyle.Dashed); }
    for (const o of acc.orders) { if (o.price != null) pl(o.price, AMBER, `${o.type.toUpperCase()} ${o.side === "long" ? "BUY" : "SELL"}`, LineStyle.Dotted); if (o.sl != null) pl(o.sl, "rgba(240,68,98,.6)", "SL (order)", LineStyle.Dotted); if (o.tp != null) pl(o.tp, "rgba(34,197,94,.6)", "TP (order)", LineStyle.Dotted); }
    if (preview) { if (preview.entry != null) pl(preview.entry, TEAL, "Entry", LineStyle.LargeDashed); if (preview.sl != null) pl(preview.sl, DOWN, "SL", LineStyle.LargeDashed); if (preview.tp != null) pl(preview.tp, UP, "TP", LineStyle.LargeDashed); }
    for (const d of drawings) if (d.kind !== "trend" && d.price != null) pl(d.price, d.kind === "support" ? "#34d399" : d.kind === "resistance" ? "#fb7185" : "#94a3b8", d.kind === "support" ? "Support" : d.kind === "resistance" ? "Resistance" : "H-line", LineStyle.Dashed);
    // trend lines = 2-point line series
    const want = new Set(drawings.filter(d => d.kind === "trend" && d.p1 && d.p2).map(d => "trend:" + d.id));
    for (const [k, sr] of [...dyn.current]) if (k.startsWith("trend:") && !want.has(k)) { c.removeSeries(sr); dyn.current.delete(k); }
    for (const d of drawings) if (d.kind === "trend" && d.p1 && d.p2) { const k = "trend:" + d.id; if (dyn.current.has(k)) continue; const sr = c.addSeries(LineSeries, { color: "#e2e8f0", lineWidth: 1, lineStyle: LineStyle.Solid, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); sr.setData([{ time: T(d.p1.t), value: d.p1.price }, { time: T(d.p2.t), value: d.p2.price }]); dyn.current.set(k, sr); }
    // markers (entries / exits)
    const first = vs[0].t, ms: SeriesMarker<Time>[] = [];
    const inRange = (t: number) => t >= first;
    const snap = (t: number) => { let lo = 0, hi = vs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (vs[m].t <= t) lo = m; else hi = m - 1; } return vs[lo].t; };
    for (const p of acc.positions) if (inRange(p.openedAt)) ms.push({ time: T(snap(p.openedAt)), position: p.side === "long" ? "belowBar" : "aboveBar", shape: p.side === "long" ? "arrowUp" : "arrowDown", color: p.side === "long" ? UP : DOWN, text: p.side === "long" ? "Buy" : "Sell" });
    for (const t of acc.trades) { if (t.assetId && t.assetId !== ctrl.session.assetId) continue;
      if (inRange(t.openedAt)) ms.push({ time: T(snap(t.openedAt)), position: t.side === "long" ? "belowBar" : "aboveBar", shape: t.side === "long" ? "arrowUp" : "arrowDown", color: t.side === "long" ? UP : DOWN, text: t.side === "long" ? "Buy" : "Sell" });
      if (inRange(t.closedAt)) ms.push({ time: T(snap(t.closedAt)), position: t.side === "long" ? "aboveBar" : "belowBar", shape: "circle", color: t.pnl >= 0 ? UP : DOWN, text: `${t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)} ${t.closeReason.toUpperCase()}` }); }
    ms.sort((a, b) => (a.time as number) - (b.time as number)); markers.current?.setMarkers(ms);
  }, [ctrl, version, drawings, preview]);

  return (<div className="relative h-full w-full">
    <div ref={legend} className="pointer-events-none absolute left-2 top-1 z-10 max-w-[96%] truncate font-mono text-[11px] text-fg/90" />
    <div ref={host} className="h-full w-full" />
    {drawMode && <div className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-info/50 bg-panel/90 px-3 py-1 text-[11px]">{drawMode === "trend" ? "Click two points on the chart" : "Click on the chart to place the line"}</div>}
  </div>);
}

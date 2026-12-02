"use client";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import SimNav from "@/components/sim/SimNav";
import { statsFromTrades } from "@/lib/sim/engine";
import { useTrades } from "@/lib/sim/useTrades";
const f = (x: number | null, d = 2) => (x == null ? "—" : x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
const sg = (x: number) => (x > 0 ? "text-up" : x < 0 ? "text-down" : "");
export default function StatsPage() {
  const { trades, initial, loading } = useTrades(); const [asset, setAsset] = useState(""); const [side, setSide] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const assets = [...new Set(trades.map(t => t.assetId))];
  const sel = useMemo(() => trades.filter(t => (!asset || t.assetId === asset) && (!side || t.side === side) && (!from || t.closedAt >= Date.parse(from + "T00:00:00Z") / 1000) && (!to || t.closedAt < Date.parse(to + "T00:00:00Z") / 1000 + 86400)), [trades, asset, side, from, to]);
  const s = useMemo(() => statsFromTrades(sel, initial), [sel, initial]);
  const tiles: [string, string, string?][] = [["Trades", String(s.n)], ["Win rate", s.winRate == null ? "—" : (s.winRate * 100).toFixed(1) + "%"], ["Wins / Losses", `${s.wins} / ${s.losses}`], ["Total PnL", f(s.total), sg(s.total)], ["Average win", f(s.avgWin), "text-up"], ["Average loss", f(s.avgLoss), "text-down"],
    ["Profit factor", s.profitFactor === Infinity ? "∞" : f(s.profitFactor)], ["Max drawdown", `${f(s.maxDrawdown)} (${(s.maxDrawdownPct * 100).toFixed(1)}%)`, "text-down"], ["Best trade", s.best ? f(s.best.pnl) : "—", "text-up"], ["Worst trade", s.worst ? f(s.worst.pnl) : "—", "text-down"], ["Fees paid", f(s.fees, 4)], ["Breakeven", String(s.breakeven)]];
  return (<div><SimNav /><h1 className="mb-2 text-lg font-semibold">Statistics</h1>
    <div className="mb-3 flex flex-wrap gap-2 text-xs"><select className="selp" value={asset} onChange={e => setAsset(e.target.value)}><option value="">All assets</option>{assets.map(a => <option key={a}>{a}</option>)}</select>
      <select className="selp" value={side} onChange={e => setSide(e.target.value)}><option value="">Long + Short</option><option value="long">Long</option><option value="short">Short</option></select>
      <input type="date" className="inp !rounded-full !py-1 !text-xs" value={from} onChange={e => setFrom(e.target.value)} /><input type="date" className="inp !rounded-full !py-1 !text-xs" value={to} onChange={e => setTo(e.target.value)} /></div>
    {loading ? <p className="p-6 text-center text-sm text-mute">Loading…</p> : !s.n ? <p className="p-6 text-center text-sm text-mute">No closed trades match the filters.</p> : <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{tiles.map(([k, v, c]) => <div key={k} className="card p-3"><div className="text-[11px] text-mute">{k}</div><b className={`num text-base ${c ?? ""}`}>{v}</b></div>)}</div>
      <div className="card mt-3 p-3"><div className="mb-1 text-xs text-mute">Balance curve (realized, after fees)</div><div className="h-60"><ResponsiveContainer><AreaChart data={s.curve.map(p => ({ t: p.t * 1000, v: p.v }))} margin={{ left: 0, right: 6, top: 6 }}><defs><linearGradient id="eqg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#0ABAB5" stopOpacity={0.35} /><stop offset="100%" stopColor="#0ABAB5" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="rgba(255,255,255,.05)" vertical={false} />
        <XAxis dataKey="t" tickFormatter={t => new Date(t).toISOString().slice(5, 10)} stroke="#8E9E9E" fontSize={10} tickLine={false} axisLine={false} minTickGap={40} /><YAxis orientation="right" domain={["auto", "auto"]} stroke="#8E9E9E" fontSize={10} width={56} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={{ background: "#0d1717", border: "1px solid #1f3030", borderRadius: 12, fontSize: 12 }} labelFormatter={t => new Date(t as number).toISOString().slice(0, 16).replace("T", " ") + " UTC"} formatter={(v: any) => [f(v), "Balance"]} /><Area type="stepAfter" dataKey="v" stroke="#0ABAB5" strokeWidth={2} fill="url(#eqg)" /></AreaChart></ResponsiveContainer></div></div>
      <p className="mt-2 text-[11px] text-mute">Losing trades are included in every figure. Curve starts at ${f(initial, 0)} (starting balance of the latest session).</p></>}
  </div>);
}

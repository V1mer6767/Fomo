"use client";
import { useState } from "react";
import SimNav from "@/components/sim/SimNav";
import { useTrades, type JTrade } from "@/lib/sim/useTrades";
const f = (x: number, d = 2) => x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const px = (x: number) => (x >= 1000 ? x.toFixed(2) : x >= 1 ? x.toFixed(4) : x.toPrecision(5));
const dt = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");

function Row({ t, onSave }: { t: JTrade; onSave: (p: { note?: string; reason?: string; tags?: string[] }) => void }) {
  const [open, setOpen] = useState(false); const [note, setNote] = useState(t.note ?? ""); const [reason, setReason] = useState(t.reason ?? ""); const [tags, setTags] = useState((t.tags ?? []).join(", "));
  const R = t.sl ? (t.side === "long" ? t.entry - t.sl : t.sl - t.entry) : 0; const rMult = R > 0 ? (t.side === "long" ? t.exit - t.entry : t.entry - t.exit) / R : null;
  return (<div className="card p-3 text-xs">
    <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(o => !o)}>
      <b className="text-sm">{t.assetId}</b><span className={`chip uppercase ${t.side === "long" ? "!text-up" : "!text-down"}`}>{t.side} {t.leverage}x</span><span className="chip uppercase">{t.closeReason}</span>
      <span className="num text-mute">{dt(t.closedAt)}</span><b className={`num ml-auto text-sm ${t.pnl >= 0 ? "text-up" : "text-down"}`}>{t.pnl >= 0 ? "+" : ""}{f(t.pnl)} USD</b></button>
    {t.reason && <p className="mt-1 text-mute">Why: {t.reason}</p>}
    {open && <div className="mt-3 space-y-3 border-t border-line pt-3">
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        {([["Opened (UTC)", dt(t.openedAt)], ["Closed (UTC)", dt(t.closedAt)], ["Entry", px(t.entry)], ["Exit", px(t.exit)], ["Stop Loss", t.sl ? px(t.sl) : "—"], ["Take Profit", t.tp ? px(t.tp) : "—"], ["Notional", "$" + f(t.notional)], ["Qty", t.qty.toPrecision(6)], ["Gross PnL", f(t.gross)], ["Fees", f(t.fees, 4)], ["Net PnL", f(t.pnl)], ["Result in R", rMult == null ? "—" : f(rMult) + "R"]] as [string, string][]).map(([k, v]) => <div key={k}><div className="text-mute">{k}</div><b className="num">{v}</b></div>)}</div>
      <label className="block"><span className="text-mute">Entry reason</span><input className="inp mt-1 w-full" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <label className="block"><span className="text-mute">Notes / lessons (mistakes, what to improve)</span><textarea className="inp mt-1 h-24 w-full" maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
      <label className="block"><span className="text-mute">Tags (comma separated)</span><input className="inp mt-1 w-full" value={tags} onChange={e => setTags(e.target.value)} placeholder="breakout, fomo, good-risk" /></label>
      <button className="btn btn-on" onClick={() => onSave({ note, reason, tags: tags.split(",").map(s => s.trim()).filter(Boolean) })}>Save</button></div>}
  </div>);
}
export default function JournalPage() {
  const { trades, loading, signedIn, update } = useTrades(); const [q, setQ] = useState(""); const [res, setRes] = useState<"all" | "win" | "loss">("all");
  const shown = trades.filter(t => (res === "all" || (res === "win" ? t.pnl > 0 : t.pnl < 0)) && (!q || [t.assetId, t.reason, t.note, ...(t.tags ?? [])].join(" ").toLowerCase().includes(q.toLowerCase())));
  return (<div><SimNav /><h1 className="mb-2 text-lg font-semibold">Trade journal</h1>
    {!signedIn && !loading && <p className="mb-2 rounded-lg border border-line bg-panel2/40 p-2 text-xs text-mute">Not signed in — showing only the trades of the current session stored on this device.</p>}
    <div className="mb-3 flex flex-wrap gap-2"><input className="inp min-w-0 flex-1 !rounded-full !py-1.5 !text-xs" placeholder="Search asset, reason, notes, tags…" value={q} onChange={e => setQ(e.target.value)} />{(["all", "win", "loss"] as const).map(x => <button key={x} className={`btn ${res === x ? "btn-on" : ""}`} onClick={() => setRes(x)}>{x === "all" ? "All" : x === "win" ? "Wins" : "Losses"}</button>)}</div>
    {loading ? <p className="p-6 text-center text-sm text-mute">Loading…</p> : !shown.length ? <p className="p-6 text-center text-sm text-mute">No trades yet. Close a position in the simulator and it appears here.</p> : <div className="space-y-2">{shown.map(t => <Row key={t.sessionId + t.id} t={t} onSave={p => update(t, p)} />)}</div>}
  </div>);
}

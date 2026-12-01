"use client";
import { useEffect, useMemo, useState } from "react";
import { MAX_LEVERAGE, MIN_NOTIONAL, metrics, previewOrder, validateOrder, type OrderInput } from "@/lib/sim/engine";
import type { ReplayController } from "@/lib/sim/replay";
import type { OrderType, Side } from "@/lib/sim/types";
import type { Preview } from "./SimChart";

const num = (s: string) => { const x = parseFloat(s.replace(",", ".")); return Number.isFinite(x) ? x : null; };
const f = (x: number | null | undefined, d = 2) => x == null ? "—" : x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const px = (x: number) => (x >= 1000 ? x.toFixed(2) : x >= 1 ? x.toFixed(4) : x.toPrecision(5));

export default function OrderTicket({ ctrl, version, onPreview }: { ctrl: ReplayController; version: number; onPreview: (p: Preview) => void }) {
  const [side, setSide] = useState<Side>("long"); const [type, setType] = useState<OrderType>("market");
  const [price, setPrice] = useState(""); const [size, setSize] = useState("1000"); const [lev, setLev] = useState("5"); const [sl, setSl] = useState(""); const [tp, setTp] = useState(""); const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [confirm, setConfirm] = useState(false);
  const last = ctrl.price(); const acc = ctrl.session.account; const m = last != null ? metrics(acc, last) : null;
  const input = useMemo<OrderInput>(() => ({ type, side, price: type === "market" ? null : num(price), notional: num(size) ?? 0, sl: num(sl), tp: num(tp), leverage: Math.round(num(lev) ?? 0), reason: reason.trim() || undefined }), [type, side, price, size, lev, sl, tp, reason]);
  const entry = type === "market" ? last : input.price;
  const err = last == null ? "No data" : validateOrder(acc, input, last);
  const pv = useMemo(() => { try { return last != null && !err ? previewOrder(acc, input, last) : null; } catch { return null; } }, [acc, input, last, err, version]);
  useEffect(() => { onPreview(entry != null || input.sl || input.tp ? { entry: entry ?? null, sl: input.sl, tp: input.tp } : null); return () => onPreview(null); }, [entry, input.sl, input.tp]); // eslint-disable-line
  useEffect(() => { setConfirm(false); }, [side, type, price, size, lev, sl, tp]);
  const setPct = (p: number) => { if (!m) return; const l = Math.max(1, Math.round(num(lev) ?? 1)); const fee = acc.feeRate; setSize(String(Math.floor((m.available * p * l) / (1 + l * fee) * 100) / 100)); };
  const submit = () => {
    if (err) { setMsg({ ok: false, t: err }); return; }
    if (!confirm) { setConfirm(true); return; }
    const e = ctrl.place(input); setConfirm(false);
    if (e) setMsg({ ok: false, t: e }); else { setMsg({ ok: true, t: type === "market" ? "Position opened" : "Order placed" }); setSl(""); setTp(""); setReason(""); }
  };
  const dis = ctrl.ended || ctrl.session.status === "finished";
  return (<div className="space-y-3 text-xs">
    <div className="grid grid-cols-2 gap-2">
      <button className={`btn justify-center !py-2 ${side === "long" ? "btn-on !border-up/80 !bg-up/20" : ""}`} onClick={() => setSide("long")}>Buy / Long</button>
      <button className={`btn justify-center !py-2 ${side === "short" ? "btn-on !border-down/80 !bg-down/20" : ""}`} onClick={() => setSide("short")}>Sell / Short</button>
    </div>
    <div className="flex gap-1.5">{(["market", "limit", "stop"] as OrderType[]).map(t => <button key={t} className={`btn flex-1 justify-center capitalize ${type === t ? "btn-on" : ""}`} onClick={() => setType(t)}>{t}</button>)}</div>
    <div className="flex justify-between text-mute"><span>Last price</span><b className="num text-fg">{last != null ? px(last) : "—"}</b></div>
    {type !== "market" && <label className="block"><span className="text-mute">{type === "limit" ? "Limit price" : "Stop (trigger) price"}</span><input className="inp mt-1 w-full" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder={last != null ? px(last) : ""} /></label>}
    <label className="block"><span className="text-mute">Position size, USD (notional)</span><input className="inp mt-1 w-full" inputMode="decimal" value={size} onChange={e => setSize(e.target.value)} /></label>
    <div className="flex gap-1.5">{[0.1, 0.25, 0.5, 1].map(p => <button key={p} className="chip flex-1 justify-center hover:border-info/70" onClick={() => setPct(p)}>{p * 100}%</button>)}</div>
    <label className="block"><span className="text-mute">Leverage (1–{MAX_LEVERAGE}x)</span>
      <div className="mt-1 flex items-center gap-2"><input type="range" min={1} max={MAX_LEVERAGE} value={Math.min(MAX_LEVERAGE, Math.max(1, Math.round(num(lev) ?? 1)))} onChange={e => setLev(e.target.value)} className="flex-1 accent-[#0ABAB5]" /><input className="inp w-16 !px-2 !py-1 text-center" inputMode="numeric" value={lev} onChange={e => setLev(e.target.value)} /></div></label>
    <div className="grid grid-cols-2 gap-2">
      <label className="block"><span className="text-down">Stop Loss</span><input className="inp mt-1 w-full" inputMode="decimal" value={sl} onChange={e => setSl(e.target.value)} placeholder="optional" /></label>
      <label className="block"><span className="text-up">Take Profit</span><input className="inp mt-1 w-full" inputMode="decimal" value={tp} onChange={e => setTp(e.target.value)} placeholder="optional" /></label>
    </div>
    <label className="block"><span className="text-mute">Reason / setup (for journal)</span><input className="inp mt-1 w-full" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. breakout above resistance" /></label>
    <div className="rounded-xl border border-line bg-panel2/40 p-2.5">
      {pv ? <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        <span className="text-mute">Qty</span><b className="num text-right">{pv.qty.toPrecision(6)}</b>
        <span className="text-mute">Margin</span><b className="num text-right">${f(pv.margin)}</b>
        <span className="text-mute">Entry fee</span><b className="num text-right">${f(pv.entryFee, 4)}</b>
        <span className="text-mute">Liquidation</span><b className="num text-right text-warn">{px(pv.liq)}</b>
        <span className="text-mute">Loss @ SL</span><b className="num text-right text-down">{pv.lossAtSL != null ? "-$" + f(Math.abs(pv.lossAtSL)) : "—"}</b>
        <span className="text-mute">Gain @ TP</span><b className="num text-right text-up">{pv.gainAtTP != null ? "+$" + f(pv.gainAtTP) : "—"}</b>
        <span className="text-mute">Risk : Reward</span><b className="num text-right">{pv.rr != null ? "1 : " + f(pv.rr) : "—"}</b>
      </div> : <p className="text-mute">{err ?? "Enter order parameters"}</p>}
      {m && <p className="mt-1.5 border-t border-line pt-1.5 text-mute">Available: <b className="num text-fg">${f(m.available)}</b> · Min order ${MIN_NOTIONAL}</p>}
    </div>
    {err && <p className="text-down">{err}</p>}
    {msg && !err && <p className={msg.ok ? "text-up" : "text-down"}>{msg.t}</p>}
    <button disabled={dis || !!err} onClick={submit} className={`btn-p w-full justify-center !py-2.5 disabled:opacity-40 ${side === "short" ? "!bg-down" : ""}`}>
      {confirm ? `Confirm ${side === "long" ? "BUY" : "SELL"} ${type}` : `${side === "long" ? "Buy" : "Sell"} ${type}`}</button>
    {confirm && <button className="btn w-full justify-center" onClick={() => setConfirm(false)}>Cancel</button>}
    <p className="text-[10px] text-mute">Simulation only — virtual money, no real orders. Market orders fill at the last visible close; fee {(acc.feeRate * 100).toFixed(2)}% per side.</p>
  </div>);
}

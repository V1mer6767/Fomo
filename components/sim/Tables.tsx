"use client";
import { useState } from "react";
import { liqPrice, metrics } from "@/lib/sim/engine";
import type { ReplayController } from "@/lib/sim/replay";
const f = (x: number | null | undefined, d = 2) => x == null ? "—" : x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const px = (x: number | null | undefined) => x == null ? "—" : x >= 1000 ? x.toFixed(2) : x >= 1 ? x.toFixed(4) : x.toPrecision(5);
const dt = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
const pn = (x: string) => { const v = parseFloat(x.replace(",", ".")); return x.trim() === "" ? null : Number.isFinite(v) ? v : NaN; };
const cls = (v: number) => (v >= 0 ? "text-up" : "text-down");

function EditSLTP({ sl, tp, onSave }: { sl: number | null; tp: number | null; onSave: (sl: number | null, tp: number | null) => string | null }) {
  const [open, setOpen] = useState(false); const [a, setA] = useState(sl?.toString() ?? ""); const [b, setB] = useState(tp?.toString() ?? ""); const [e, setE] = useState("");
  if (!open) return <button className="btn !px-2 !py-0.5" onClick={() => { setA(sl?.toString() ?? ""); setB(tp?.toString() ?? ""); setOpen(true); }}>SL/TP</button>;
  return <span className="inline-flex flex-wrap items-center gap-1"><input className="inp !w-20 !px-2 !py-0.5 text-xs" placeholder="SL" value={a} onChange={x => setA(x.target.value)} /><input className="inp !w-20 !px-2 !py-0.5 text-xs" placeholder="TP" value={b} onChange={x => setB(x.target.value)} />
    <button className="btn btn-on !px-2 !py-0.5" onClick={() => { const s = pn(a), t = pn(b); if (Number.isNaN(s) || Number.isNaN(t)) { setE("Invalid number"); return; } const r = onSave(s, t); if (r) setE(r); else setOpen(false); }}>OK</button><button className="btn !px-2 !py-0.5" onClick={() => setOpen(false)}>✕</button>{e && <span className="text-down">{e}</span>}</span>;
}

export function Positions({ ctrl }: { ctrl: ReplayController }) {
  const acc = ctrl.session.account; const last = ctrl.price(); const [msg, setMsg] = useState("");
  if (!acc.positions.length) return <p className="py-6 text-center text-xs text-mute">No open positions</p>;
  return (<div className="hscroll"><table className="w-full min-w-[720px] text-xs"><thead className="text-left text-mute"><tr><th className="p-1.5">Side</th><th>Entry</th><th>Qty</th><th>Lev</th><th>Liq.</th><th>SL / TP</th><th className="text-right">Unrealized</th><th /></tr></thead><tbody>
    {acc.positions.map(p => { const u = last == null ? 0 : (p.side === "long" ? 1 : -1) * (last - p.entry) * p.qty; return <tr key={p.id} className="border-t border-line">
      <td className={`p-1.5 font-semibold uppercase ${p.side === "long" ? "text-up" : "text-down"}`}>{p.side}</td><td className="num">{px(p.entry)}</td><td className="num">{p.qty.toPrecision(5)}</td><td>{p.leverage}x</td><td className="num text-warn">{px(liqPrice(p.side, p.entry, p.leverage))}</td>
      <td><EditSLTP sl={p.sl} tp={p.tp} onSave={(s, t) => ctrl.editPos(p.id, s, t)} /> <span className="num text-mute">{px(p.sl)} / {px(p.tp)}</span></td>
      <td className={`num text-right font-medium ${cls(u)}`}>{u >= 0 ? "+" : ""}{f(u)}</td><td className="text-right"><button className="btn !px-2.5 !py-0.5" onClick={() => setMsg(ctrl.close(p.id) ?? "")}>Close</button></td></tr>; })}
  </tbody></table>{msg && <p className="text-xs text-down">{msg}</p>}</div>);
}
export function Orders({ ctrl }: { ctrl: ReplayController }) {
  const acc = ctrl.session.account;
  if (!acc.orders.length) return <p className="py-6 text-center text-xs text-mute">No pending orders</p>;
  return (<div className="hscroll"><table className="w-full min-w-[620px] text-xs"><thead className="text-left text-mute"><tr><th className="p-1.5">Type</th><th>Side</th><th>Price</th><th>Notional</th><th>Lev</th><th>SL / TP</th><th /></tr></thead><tbody>
    {acc.orders.map(o => <tr key={o.id} className="border-t border-line"><td className="p-1.5 uppercase">{o.type}</td><td className={o.side === "long" ? "text-up" : "text-down"}>{o.side === "long" ? "BUY" : "SELL"}</td><td className="num">{px(o.price)}</td><td className="num">${f(o.notional)}</td><td>{o.leverage}x</td>
      <td><EditSLTP sl={o.sl} tp={o.tp} onSave={(s, t) => ctrl.editOrd(o.id, s, t)} /> <span className="num text-mute">{px(o.sl)} / {px(o.tp)}</span></td><td className="text-right"><button className="btn !px-2.5 !py-0.5" onClick={() => ctrl.cancel(o.id)}>Cancel</button></td></tr>)}
  </tbody></table></div>);
}
export function History({ ctrl }: { ctrl: ReplayController }) {
  const t = [...ctrl.session.account.trades].reverse();
  if (!t.length) return <p className="py-6 text-center text-xs text-mute">No closed trades yet</p>;
  return (<div className="hscroll"><table className="w-full min-w-[760px] text-xs"><thead className="text-left text-mute"><tr><th className="p-1.5">Closed (UTC)</th><th>Side</th><th>Entry</th><th>Exit</th><th>Why</th><th>Fees</th><th className="text-right">PnL</th></tr></thead><tbody>
    {t.map(x => <tr key={x.id} className="border-t border-line"><td className="p-1.5 num">{dt(x.closedAt)}</td><td className={`uppercase ${x.side === "long" ? "text-up" : "text-down"}`}>{x.side}</td><td className="num">{px(x.entry)}</td><td className="num">{px(x.exit)}</td><td className="uppercase text-mute">{x.closeReason}</td><td className="num">{f(x.fees, 4)}</td><td className={`num text-right font-medium ${cls(x.pnl)}`}>{x.pnl >= 0 ? "+" : ""}{f(x.pnl)}</td></tr>)}
  </tbody></table></div>);
}
export function Account({ ctrl }: { ctrl: ReplayController }) {
  const a = ctrl.session.account; const last = ctrl.price(); const m = last != null ? metrics(a, last) : null; if (!m) return null;
  const rows: [string, string, string?][] = [["Balance", "$" + f(m.balance)], ["Equity", "$" + f(m.equity)], ["Unrealized", (m.unrealized >= 0 ? "+" : "") + f(m.unrealized), cls(m.unrealized)], ["Realized PnL", (m.realized >= 0 ? "+" : "") + f(m.realized), cls(m.realized)], ["Used margin", "$" + f(m.usedMargin)], ["Available", "$" + f(m.available)], ["Fees paid", "$" + f(m.fees, 4)], ["Total return", ((m.equity / m.initial - 1) * 100).toFixed(2) + "%", cls(m.equity - m.initial)]];
  return <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-4 lg:grid-cols-8">{rows.map(([k, v, c]) => <div key={k}><div className="text-mute">{k}</div><b className={`num ${c ?? ""}`}>{v}</b></div>)}</div>;
}

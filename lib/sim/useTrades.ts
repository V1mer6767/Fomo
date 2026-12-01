"use client";
import { useCallback, useEffect, useState } from "react";
import type { SimTrade } from "./types";
import { SIM_LS_KEY } from "./session";
export type JTrade = SimTrade & { sessionId: string };
const fromRow = (t: any): JTrade => ({ id: t.id, sessionId: t.session_id, assetId: t.asset_id, tf: t.tf ?? undefined, side: t.side, entry: +t.entry, exit: +t.exit, qty: +t.qty, notional: +t.notional, leverage: t.leverage, sl: t.sl == null ? null : +t.sl, tp: t.tp == null ? null : +t.tp,
  openedAt: +t.opened_at, closedAt: +t.closed_at, entryFee: +t.entry_fee, exitFee: +t.exit_fee, fees: +t.fees, gross: +t.gross, pnl: +t.pnl, closeReason: t.close_reason, reason: t.reason ?? undefined, note: t.note ?? undefined, tags: t.tags ?? [] });
function local(): { trades: JTrade[]; initial: number } {
  try { const s = JSON.parse(localStorage.getItem(SIM_LS_KEY) || "null"); if (s?.account?.trades) return { trades: s.account.trades.map((t: SimTrade) => ({ ...t, assetId: t.assetId || s.assetId, tf: t.tf ?? s.tf, sessionId: s.id })), initial: s.account.initial }; } catch {}
  return { trades: [], initial: 10000 };
}
export function useTrades() {
  const [trades, setTrades] = useState<JTrade[]>([]); const [initial, setInitial] = useState(10000); const [loading, setLoading] = useState(true); const [signedIn, setSignedIn] = useState(false);
  const load = useCallback(async () => {
    const l = local(); let remote: JTrade[] = []; let anon = true;
    try { const r = await fetch("/api/sim/trades"); const j = await r.json(); anon = !!j.anon; remote = (j.data ?? []).map(fromRow); } catch {}
    const seen = new Set(remote.map(t => t.sessionId + "|" + t.id)); const merged = [...remote, ...l.trades.filter(t => !seen.has(t.sessionId + "|" + t.id))].sort((a, b) => b.closedAt - a.closedAt);
    setTrades(merged); setInitial(l.initial); setSignedIn(!anon); setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  const update = useCallback(async (t: JTrade, p: { note?: string; reason?: string; tags?: string[] }) => {
    setTrades(a => a.map(x => (x.id === t.id && x.sessionId === t.sessionId ? { ...x, ...p } : x)));
    try { const s = JSON.parse(localStorage.getItem(SIM_LS_KEY) || "null"); if (s?.id === t.sessionId) { s.account.trades = s.account.trades.map((x: SimTrade) => (x.id === t.id ? { ...x, ...p } : x)); localStorage.setItem(SIM_LS_KEY, JSON.stringify(s)); } } catch {}
    if (signedIn) await fetch("/api/sim/trades", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id, sessionId: t.sessionId, ...p }) }).catch(() => {});
  }, [signedIn]);
  return { trades, initial, loading, signedIn, update };
}

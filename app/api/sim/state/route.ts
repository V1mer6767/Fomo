import { supabaseServer } from "@/lib/supabase/server";
import { fail } from "@/lib/server";
export const dynamic = "force-dynamic";
/** Latest active session of the signed-in user (rebuilt into the client's SimSession shape), or null. */
export async function GET() {
  const sb = await supabaseServer(); const { data: { user } } = await sb.auth.getUser(); if (!user) return Response.json({ data: null, anon: true });
  const { data: r, error } = await sb.from("sim_sessions").select("*").eq("status", "active").order("updated_at", { ascending: false }).limit(1).maybeSingle(); if (error) return fail(error.message, 500); if (!r) return Response.json({ data: null });
  const { data: tr } = await sb.from("sim_trades").select("*").eq("session_id", r.id).order("closed_at", { ascending: true }).limit(5000); const st = r.state ?? {};
  const trades = (tr ?? []).map((t: any) => ({ id: t.id, assetId: t.asset_id, side: t.side, entry: +t.entry, exit: +t.exit, qty: +t.qty, notional: +t.notional, leverage: t.leverage, sl: t.sl == null ? null : +t.sl, tp: t.tp == null ? null : +t.tp, openedAt: +t.opened_at, closedAt: +t.closed_at, entryFee: +t.entry_fee, exitFee: +t.exit_fee, fees: +t.fees, gross: +t.gross, pnl: +t.pnl, closeReason: t.close_reason, reason: t.reason ?? undefined, note: t.note ?? undefined, tags: t.tags ?? [], tf: t.tf }));
  return Response.json({ data: { id: r.id, mode: r.mode, assetId: r.asset_id, tf: r.tf, startTs: +r.start_ts, endTs: r.end_ts == null ? null : +r.end_ts, cursorTs: r.cursor_ts == null ? null : +r.cursor_ts, status: r.status,
    account: { initial: +r.initial_balance, balance: +r.balance, feeRate: +r.fee_rate, positions: st.positions ?? [], orders: st.orders ?? [], trades, seq: st.seq ?? 0, realizedFees: st.realizedFees ?? 0 },
    equity: st.equity ?? [], indicators: st.indicators, drawings: st.drawings ?? [], speed: st.speed ?? 1, createdAt: Date.parse(r.created_at), updatedAt: Date.parse(r.updated_at) } });
}

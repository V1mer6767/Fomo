import { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { fail } from "@/lib/server";
import { checkAccount } from "@/lib/sim/engine";
import { sanitizeIndicators } from "@/lib/sim/session";
import { isTF } from "@/lib/sim/types";
import { simAsset } from "@/lib/sim/assets";
export const dynamic = "force-dynamic";
const MAX_BODY = 1_500_000, MAX_TRADES = 5000, MAX_EQ = 2000;
const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);

/** Persist a session. Financial math is re-verified on the server: a client that sends tampered PnL/fees/balance is rejected (422). */
export async function POST(req: NextRequest) {
  const raw = await req.text(); if (raw.length > MAX_BODY) return fail("Session too large", 413);
  let s: any; try { s = JSON.parse(raw).session; } catch { return fail("Bad JSON", 400); }
  if (!s || typeof s.id !== "string" || s.id.length > 64 || !s.account || !isTF(s.tf) || !simAsset(s.assetId) || !["replay", "practice"].includes(s.mode)) return fail("Invalid session", 400);
  if (![s.startTs, s.account.initial, s.account.balance, s.account.feeRate].every(fin)) return fail("Invalid session numbers", 400);
  const a = s.account; if (!Array.isArray(a.trades) || !Array.isArray(a.positions) || !Array.isArray(a.orders) || a.trades.length > MAX_TRADES) return fail("Invalid account", 400);
  const bad = checkAccount(a); if (bad) return fail("Verification failed: " + bad, 422);
  const sb = await supabaseServer(); const { data: { user } } = await sb.auth.getUser(); if (!user) return fail("Not signed in", 401);
  const eq = Array.isArray(s.equity) ? s.equity.filter((p: any) => fin(p?.t) && fin(p?.v)) : []; const stride = Math.ceil(eq.length / MAX_EQ) || 1;
  const state = { orders: a.orders, positions: a.positions, seq: a.seq, realizedFees: a.realizedFees, equity: eq.filter((_: any, i: number) => i % stride === 0 || i === eq.length - 1), indicators: sanitizeIndicators(s.indicators), drawings: Array.isArray(s.drawings) ? s.drawings.slice(0, 200) : [], speed: [1, 2, 5, 10].includes(s.speed) ? s.speed : 1 };
  const row = { id: s.id, user_id: user.id, mode: s.mode, asset_id: s.assetId, tf: s.tf, start_ts: Math.round(s.startTs), end_ts: fin(s.endTs) ? Math.round(s.endTs) : null, cursor_ts: fin(s.cursorTs) ? Math.round(s.cursorTs) : null,
    status: s.status === "finished" ? "finished" : "active", initial_balance: a.initial, balance: a.balance, fee_rate: a.feeRate, state, updated_at: new Date().toISOString() };
  const { error } = await sb.from("sim_sessions").upsert(row, { onConflict: "user_id,id" }); if (error) return fail(error.message, 500);
  if (a.trades.length) {
    const rows = a.trades.map((t: any) => ({ session_id: s.id, id: t.id, user_id: user.id, asset_id: s.assetId, tf: s.tf, side: t.side, entry: t.entry, exit: t.exit, qty: t.qty, notional: t.notional, leverage: t.leverage, sl: t.sl ?? null, tp: t.tp ?? null,
      opened_at: Math.round(t.openedAt), closed_at: Math.round(t.closedAt), entry_fee: t.entryFee, exit_fee: t.exitFee, fees: t.fees, gross: t.gross, pnl: t.pnl, close_reason: t.closeReason, reason: typeof t.reason === "string" ? t.reason.slice(0, 200) : null }));
    // note/tags are edited in the journal and are NOT overwritten here
    const { error: e2 } = await sb.from("sim_trades").upsert(rows, { onConflict: "user_id,session_id,id" }); if (e2) return fail(e2.message, 500);
  }
  return Response.json({ ok: true });
}

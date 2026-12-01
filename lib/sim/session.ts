import { DEFAULT_FEE, newAccount } from "./engine";
import type { Account, TF } from "./types";

export interface IndicatorCfg {
  volume: boolean; vwap: boolean;
  sma: { on: boolean; n: number }; ema: { on: boolean; n: number }; rsi: { on: boolean; n: number };
  macd: { on: boolean; fast: number; slow: number; sig: number }; bb: { on: boolean; n: number; mult: number };
}
export const defaultIndicators = (): IndicatorCfg => ({ volume: true, vwap: false, sma: { on: false, n: 20 }, ema: { on: false, n: 50 }, rsi: { on: false, n: 14 }, macd: { on: false, fast: 12, slow: 26, sig: 9 }, bb: { on: false, n: 20, mult: 2 } });
/** Keep numbers sane so a hand-edited / corrupted session can never crash the chart. */
export function sanitizeIndicators(x: any): IndicatorCfg {
  const d = defaultIndicators(); if (!x || typeof x !== "object") return d;
  const n = (v: any, lo: number, hi: number, def: number) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : def);
  const m = (v: any, def: number) => (Number.isFinite(+v) ? Math.min(5, Math.max(0.5, +v)) : def);
  return { volume: x.volume !== false, vwap: !!x.vwap,
    sma: { on: !!x.sma?.on, n: n(x.sma?.n, 2, 400, d.sma.n) }, ema: { on: !!x.ema?.on, n: n(x.ema?.n, 2, 400, d.ema.n) }, rsi: { on: !!x.rsi?.on, n: n(x.rsi?.n, 2, 100, d.rsi.n) },
    macd: { on: !!x.macd?.on, fast: n(x.macd?.fast, 2, 100, 12), slow: n(x.macd?.slow, 3, 200, 26), sig: n(x.macd?.sig, 2, 100, 9) }, bb: { on: !!x.bb?.on, n: n(x.bb?.n, 2, 200, 20), mult: m(x.bb?.mult, 2) } };
}

export type DrawingKind = "hline" | "support" | "resistance" | "trend";
export interface Drawing { id: string; kind: DrawingKind; price?: number; p1?: { t: number; price: number }; p2?: { t: number; price: number } }

export type SimMode = "replay" | "practice";
export interface SimSession {
  id: string; mode: SimMode; assetId: string; tf: TF; startTs: number; endTs: number | null; cursorTs: number | null;
  account: Account; equity: { t: number; v: number }[]; indicators: IndicatorCfg; drawings: Drawing[]; speed: number; createdAt: number; updatedAt: number; status: "active" | "finished";
}
export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
export function newSession(o: { mode: SimMode; assetId: string; tf: TF; startTs: number; endTs?: number | null; initial?: number; feeRate?: number }, now = Date.now()): SimSession {
  return { id: uid(), mode: o.mode, assetId: o.assetId, tf: o.tf, startTs: o.startTs, endTs: o.endTs ?? null, cursorTs: null, account: newAccount(o.initial ?? 10_000, o.feeRate ?? DEFAULT_FEE),
    equity: [], indicators: defaultIndicators(), drawings: [], speed: 1, createdAt: now, updatedAt: now, status: "active" };
}
export const SIM_LS_KEY = "sim.active.v1";

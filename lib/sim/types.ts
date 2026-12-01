/** Trading Simulator — shared types. All timestamps are UNIX seconds, UTC; a candle's `t` is its OPEN time. */
export const TFS = ["1m", "5m", "15m", "30m", "1h", "4h", "1D", "1W"] as const;
export type TF = (typeof TFS)[number];
export const TF_SEC: Record<TF, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400, "1D": 86400, "1W": 604800 };
export const isTF = (x: unknown): x is TF => typeof x === "string" && (TFS as readonly string[]).includes(x);

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }

export type SimClass = "crypto" | "forex" | "commodity" | "index";
export interface SimAsset {
  id: string; symbol: string; name: string; cls: SimClass;
  provider: "binance" | "yahoo"; ticker: string; hasVolume: boolean; note?: string;
}
export interface AssetAvailability { from: Partial<Record<TF, number | null>>; to: number }
export interface CandlesResult { candles: Candle[]; source: string; tf: TF; id: string; earliest: number | null; atEnd: boolean }

/* ---------- trading ---------- */
export type Side = "long" | "short";
export type OrderType = "market" | "limit" | "stop";
export interface SimOrder {
  id: string; type: OrderType; side: Side; /** limit/stop trigger price (market: fill price is decided at execution) */ price: number | null;
  notional: number; sl: number | null; tp: number | null; leverage: number; createdAt: number; reason?: string;
}
export interface SimPosition {
  id: string; side: Side; entry: number; qty: number; notional: number; leverage: number; margin: number;
  sl: number | null; tp: number | null; openedAt: number; entryFee: number; reason?: string;
}
export interface SimTrade {
  id: string; assetId: string; side: Side; entry: number; exit: number; qty: number; notional: number; leverage: number;
  sl: number | null; tp: number | null; openedAt: number; closedAt: number; entryFee: number; exitFee: number; fees: number;
  gross: number; pnl: number; closeReason: "manual" | "sl" | "tp" | "liquidation"; reason?: string; note?: string; tags?: string[];
  tf?: TF; sessionId?: string;
}
export interface Account {
  initial: number; balance: number; feeRate: number; positions: SimPosition[]; orders: SimOrder[]; trades: SimTrade[];
  seq: number; realizedFees: number;
}

import type { SimAsset, TF } from "./types";

const bn = (id: string, name: string, extra: Partial<SimAsset> = {}): SimAsset => ({ id, symbol: `${id}/USDT`, name, cls: "crypto", provider: "binance", ticker: `${id}USDT`, hasVolume: true, note: "Binance spot, quoted in USDT (≈ USD)", ...extra });
const yh = (id: string, symbol: string, name: string, cls: SimAsset["cls"], ticker: string, extra: Partial<SimAsset> = {}): SimAsset => ({ id, symbol, name, cls, provider: "yahoo", ticker, hasVolume: false, ...extra });

/** Only instruments with a real, free OHLCV source. Crypto = Binance public market data; the rest = Yahoo Finance chart API. */
export const SIM_ASSETS: SimAsset[] = [
  bn("BTC", "Bitcoin"), bn("ETH", "Ethereum"), bn("SOL", "Solana"), bn("XRP", "XRP"), bn("BNB", "BNB"),
  bn("ADA", "Cardano"), bn("DOGE", "Dogecoin"), bn("TON", "Toncoin"), bn("LINK", "Chainlink"), bn("AVAX", "Avalanche"), bn("LTC", "Litecoin"), bn("DOT", "Polkadot"),
  yh("EURUSD", "EUR/USD", "Euro / US Dollar", "forex", "EURUSD=X"), yh("GBPUSD", "GBP/USD", "Pound / US Dollar", "forex", "GBPUSD=X"),
  yh("USDJPY", "USD/JPY", "US Dollar / Yen", "forex", "USDJPY=X"), yh("USDCHF", "USD/CHF", "US Dollar / Franc", "forex", "USDCHF=X"),
  yh("AUDUSD", "AUD/USD", "Aussie / US Dollar", "forex", "AUDUSD=X"), yh("USDCAD", "USD/CAD", "US Dollar / CAD", "forex", "USDCAD=X"), yh("NZDUSD", "NZD/USD", "Kiwi / US Dollar", "forex", "NZDUSD=X"),
  yh("XAU", "XAU/USD", "Gold (COMEX futures)", "commodity", "GC=F", { hasVolume: true, note: "Gold futures GC=F (not spot)" }),
  yh("XAG", "XAG/USD", "Silver (COMEX futures)", "commodity", "SI=F", { hasVolume: true, note: "Silver futures SI=F (not spot)" }),
  yh("WTI", "WTI", "Crude Oil WTI (futures)", "commodity", "CL=F", { hasVolume: true, note: "NYMEX futures CL=F" }),
  yh("NG", "NAT GAS", "Natural Gas (futures)", "commodity", "NG=F", { hasVolume: true, note: "NYMEX futures NG=F" }),
  yh("SPX", "S&P 500", "S&P 500 index", "index", "^GSPC"), yh("NDX", "NASDAQ 100", "Nasdaq 100 index", "index", "^NDX"),
  yh("DJI", "DOW", "Dow Jones index", "index", "^DJI"), yh("DAX", "DAX", "DAX 40 index", "index", "^GDAXI"),
];
export const simAsset = (id: string) => SIM_ASSETS.find(a => a.id === id);

/** Yahoo's documented intraday depth (calendar days back from today) and the max span of a single request. Binance has full history. */
export const YAHOO_DEPTH_DAYS: Record<TF, number | null> = { "1m": 29, "5m": 59, "15m": 59, "30m": 59, "1h": 729, "4h": 729, "1D": null, "1W": null };
export const YAHOO_MAX_SPAN_DAYS: Record<TF, number> = { "1m": 7, "5m": 59, "15m": 59, "30m": 59, "1h": 729, "4h": 729, "1D": 36500, "1W": 36500 };
/** Floor for daily/weekly history on Yahoo (conservative; earlier data is sparse for many symbols). */
export const YAHOO_DAILY_FLOOR = Date.UTC(2003, 11, 1) / 1000;

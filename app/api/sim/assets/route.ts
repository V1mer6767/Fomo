import { availability } from "@/lib/sim/data";
import { SIM_ASSETS } from "@/lib/sim/assets";
import { env } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET() {
  const now = Math.floor(Date.now() / 1000);
  const rows = await Promise.all(SIM_ASSETS.map(async a => ({ ...a, availability: await availability(a, now).catch(() => null) })));
  return env(rows, "Binance public market data / Yahoo Finance (availability computed)");
}

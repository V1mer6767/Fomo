import { NextResponse } from "next/server";
import { getCandles, parseQuery, SimDataError } from "@/lib/sim/data";
import { fail } from "@/lib/server";
export const dynamic = "force-dynamic";
/** GET ?id=BTC&tf=1h&start=<unix>&limit=500  (forward)   |   ?id=BTC&tf=1h&end=<unix>&limit=500  (backward, candles strictly before `end`) */
export async function GET(req: Request) {
  try {
    const q = parseQuery(new URL(req.url).searchParams);
    const r = await getCandles(q);
    const old = (q.end ?? q.start! + q.limit * 60) < Date.now() / 1000 - 86400;
    return NextResponse.json({ data: r, source: r.source, fetchedAt: new Date().toISOString() }, { headers: { "Cache-Control": old ? "public, s-maxage=3600, stale-while-revalidate=86400" : "s-maxage=30, stale-while-revalidate=60" } });
  } catch (e: any) { return e instanceof SimDataError ? fail(e.message, e.status) : fail("Unexpected error", 500); }
}

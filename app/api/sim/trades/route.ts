import { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { fail } from "@/lib/server";
export const dynamic = "force-dynamic";
/** All closed simulator trades of the user (journal + statistics). */
export async function GET() {
  const sb = await supabaseServer(); const { data: { user } } = await sb.auth.getUser(); if (!user) return Response.json({ data: [], anon: true });
  const { data, error } = await sb.from("sim_trades").select("*").order("closed_at", { ascending: false }).limit(5000); if (error) return fail(error.message, 500);
  return Response.json({ data });
}
/** Journal edit: only free-text fields (reason / note / tags). Money fields are immutable. */
export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => null); if (!b || typeof b.id !== "string" || typeof b.sessionId !== "string") return fail("Bad request", 400);
  const sb = await supabaseServer(); const { data: { user } } = await sb.auth.getUser(); if (!user) return fail("Not signed in", 401);
  const patch: Record<string, unknown> = {};
  if (typeof b.note === "string") patch.note = b.note.slice(0, 2000); if (typeof b.reason === "string") patch.reason = b.reason.slice(0, 200);
  if (Array.isArray(b.tags)) patch.tags = b.tags.filter((t: unknown) => typeof t === "string").map((t: string) => t.slice(0, 30)).slice(0, 10);
  if (!Object.keys(patch).length) return fail("Nothing to update", 400);
  const { error } = await sb.from("sim_trades").update(patch).eq("id", b.id).eq("session_id", b.sessionId); if (error) return fail(error.message, 500);
  return Response.json({ ok: true });
}

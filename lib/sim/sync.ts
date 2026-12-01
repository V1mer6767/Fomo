import type { SimSession } from "./session";
/** "ok" saved on the server; "anon" not signed in (local only); otherwise an error string. */
export async function syncSession(s: SimSession): Promise<string> {
  const r = await fetch("/api/sim/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: s }) });
  if (r.status === 401) return "anon"; if (r.ok) return "ok";
  const j = await r.json().catch(() => ({})); return j.error ?? `HTTP ${r.status}`;
}
export async function loadRemote(): Promise<SimSession | null> {
  const r = await fetch("/api/sim/state"); if (!r.ok) return null; const j = await r.json(); return j.data ?? null;
}

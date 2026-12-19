import "server-only";
import type { ToolDef } from "./llm";

/**
 * OpenAI-compatible chat-completions provider (Gemini via its OpenAI endpoint, Groq, or any compatible API).
 * Picked by env: GEMINI_API_KEY → Gemini, else GROQ_API_KEY → Groq, else OPENAI_COMPAT_BASE_URL + OPENAI_COMPAT_API_KEY.
 */
interface Provider { name: string; url: string; key: string; model: string }

export function compatProvider(): Provider | null {
  const e = process.env;
  if (e.GEMINI_API_KEY) return { name: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: e.GEMINI_API_KEY, model: e.AGENT_MODEL || "gemini-flash-latest" };
  if (e.GROQ_API_KEY) return { name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: e.GROQ_API_KEY, model: e.AGENT_MODEL || "llama-3.3-70b-versatile" };
  if (e.OPENAI_COMPAT_BASE_URL && e.OPENAI_COMPAT_API_KEY && e.AGENT_MODEL)
    return { name: "compat", url: e.OPENAI_COMPAT_BASE_URL.replace(/\/+$/, "") + "/chat/completions", key: e.OPENAI_COMPAT_API_KEY, model: e.AGENT_MODEL };
  return null;
}

export type CompatMsg =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export const toCompatTools = (tools: ToolDef[]) => tools.map(t => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema } }));

/** One chat-completions call with timeout and retry on 429/5xx (free tiers rate-limit often). */
export async function callCompat(p: Provider, messages: CompatMsg[], tools: ToolDef[], deadline = Date.now() + 45_000, final = false) {
  let lastErr = "";
  // Gemini Flash models "think" by default, which is slow; ask for low effort (dropped automatically if the model rejects it).
  let reasoning: string | null = p.name === "gemini" ? (process.env.AGENT_REASONING || "low") : null;
  if (reasoning === "off") reasoning = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const left = deadline - Date.now(); if (left < 3000) { lastErr ||= `${p.name} API: out of time`; break; }
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), Math.min(30_000, left));
    const t0 = Date.now();
    try {
      const r = await fetch(p.url, {
        method: "POST", signal: ctl.signal,
        headers: { authorization: `Bearer ${p.key}`, "content-type": "application/json" },
        body: JSON.stringify({ model: p.model, messages, temperature: 0.2, max_tokens: 1500, ...(reasoning ? { reasoning_effort: reasoning } : {}), ...(tools.length ? { tools: toCompatTools(tools), tool_choice: final ? "none" : "auto" } : {}) }),
      });
      console.log(`[agent] ${p.name} ${p.model} → ${r.status} in ${Date.now() - t0}ms (attempt ${attempt + 1}, reasoning ${reasoning ?? "default"}, tools ${tools.length})`);
      if (r.ok) {
        const j = await r.json(); const m = j.choices?.[0]?.message ?? {};
        // keep the provider's tool_call objects as-is (Gemini attaches thought signatures that must be sent back); only fill a missing id
        const toolCalls = ((m.tool_calls ?? []) as any[]).map((c, i) => (c.id ? c : { ...c, id: `call_${i}_${Date.now()}` })) as NonNullable<Extract<CompatMsg, { role: "assistant" }>["tool_calls"]>;
        return { text: typeof m.content === "string" ? m.content : "", toolCalls,
          usage: { input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0 } };
      }
      const body = await r.text().catch(() => "");
      lastErr = `${p.name} API ${r.status}: ${body.slice(0, 200)}`;
      if (r.status === 400 && reasoning && /reasoning|thinking/i.test(body)) { reasoning = null; attempt--; continue; }
      if (r.status !== 429 && r.status < 500) throw new Error(lastErr);
    } catch (e: any) { lastErr = e.name === "AbortError" ? `${p.name} API timeout after ${Math.round((Date.now() - t0) / 1000)}s (model ${p.model})` : e.message;
      if (e.name === "AbortError") console.log(`[agent] ${lastErr}`); if (/API 4\d\d/.test(lastErr) && !/API 429/.test(lastErr)) throw e; }
    finally { clearTimeout(t); }
    const wait = 1500 * (attempt + 1); if (deadline - Date.now() < wait + 5000) break;
    await new Promise(res => setTimeout(res, wait));
  }
  throw new Error(lastErr || `${p.name} API failed`);
}

export function parseArgs(s: string): any { try { const v = JSON.parse(s || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } }

import "server-only";
import { FAST_MODEL } from "../ai/claude";

/** Model for the agent: needs tool use; Haiku-class is cheap and good enough. Override with ANTHROPIC_AGENT_MODEL. */
export const AGENT_MODEL = () => process.env.ANTHROPIC_AGENT_MODEL || FAST_MODEL();

export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: any }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
export interface AgentMsg { role: "user" | "assistant"; content: string | Block[] }
export interface ToolDef { name: string; description: string; input_schema: object }

/** Anthropic Messages API call with tools. Timeout + retry on 429/5xx, same policy as lib/ai/claude.ts. */
export async function callWithTools(o: { system: string; messages: AgentMsg[]; tools: ToolDef[]; maxTokens?: number; deadline?: number; final?: boolean }) {
  const deadline = o.deadline ?? Date.now() + 45_000;
  const key = process.env.ANTHROPIC_API_KEY; if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const left = deadline - Date.now(); if (left < 3000) break;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), Math.min(30_000, left));
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: ctl.signal,
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: AGENT_MODEL(), max_tokens: o.maxTokens ?? 1500, temperature: 0.2, system: o.system, messages: o.messages, tools: o.tools, ...(o.final ? { tool_choice: { type: "none" } } : {}) }),
      });
      if (r.ok) {
        const j = await r.json();
        return { content: (j.content ?? []) as Block[], stop: j.stop_reason as string, usage: { input: j.usage?.input_tokens ?? 0, output: j.usage?.output_tokens ?? 0 } };
      }
      lastErr = `Claude API ${r.status}`;
      if (r.status !== 429 && r.status < 500) { const b = await r.text().catch(() => ""); throw new Error(`${lastErr}: ${b.slice(0, 200)}`); }
    } catch (e: any) { lastErr = e.name === "AbortError" ? "Claude API timeout" : e.message; if (/Claude API 4/.test(lastErr)) throw e; }
    finally { clearTimeout(t); }
    await new Promise(res => setTimeout(res, 800 * (attempt + 1)));
  }
  throw new Error(lastErr || "Claude API failed");
}

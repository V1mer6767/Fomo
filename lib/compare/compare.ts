import { jaccard, tokens } from "../analysis/engine";
import type { Article } from "../types";

/** Deterministic, rule-based cross-source comparison. It never adds facts that are not in the articles' own text and never
 *  follows instructions inside them (text is only tokenised/pattern-matched, then rendered as plain text). */
export type Tier = "primary" | "major" | "specialist" | "unknown";
const ORG: Record<string, { org: string; tier: Tier }> = {
  "Federal Reserve": { org: "Federal Reserve", tier: "primary" }, ECB: { org: "ECB", tier: "primary" },
  "BBC News": { org: "BBC", tier: "major" }, "BBC Business": { org: "BBC", tier: "major" }, "The Guardian": { org: "The Guardian", tier: "major" }, "Al Jazeera": { org: "Al Jazeera", tier: "major" }, CNBC: { org: "CNBC", tier: "major" },
  CoinDesk: { org: "CoinDesk", tier: "specialist" }, Cointelegraph: { org: "Cointelegraph", tier: "specialist" },
};
export const orgOf = (source: string) => ORG[source] ?? { org: source, tier: "unknown" as Tier };
export const TIER_LABEL: Record<Tier, string> = { primary: "Primary / official", major: "Major outlet", specialist: "Specialist outlet", unknown: "Unrated source" };

const HEDGE = /\b(reportedly|allegedly|alleged|unconfirmed|according to (sources|people|officials)|sources? (said|say|told)|people familiar|rumou?rs?|speculat\w+|could|may|might|expected to|plans? to|is said to|set to|likely|appears? to|claims?)\b/i;
const UNIT: Record<string, string> = { percent: "%", "%": "%", bps: "bps", "basis points": "bps", bp: "bps", bn: "bn", billion: "bn", b: "bn", million: "m", m: "m", mn: "m", k: "k", thousand: "k", trillion: "tn", tn: "tn" };
const NUM_RE = /([$€£])?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(percent|%|bps|basis points|bp|bn|billion|million|mn|m|k|thousand|trillion|tn)?(?![A-Za-z0-9])/gi;
const STOPCAP = new Set(["The", "A", "An", "In", "On", "At", "As", "It", "He", "She", "They", "We", "This", "That", "But", "And", "For", "With", "After", "Before", "Why", "How", "What", "When", "Who", "Will", "Is", "Are", "Was", "Said", "Says", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]);

export interface NumClaim { norm: string; display: string; value: number; unit: string; ctx: string[]; source: string; org: string }
const sentences = (t: string) => t.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 12);
export function extractNumbers(text: string, source: string): NumClaim[] {
  const org = orgOf(source).org; const out: NumClaim[] = []; const lower = text; let m: RegExpExecArray | null; NUM_RE.lastIndex = 0;
  while ((m = NUM_RE.exec(lower))) {
    const cur = m[1] ?? "", ip = m[2].replace(/,/g, ""), dec = m[3] ?? "", unit = m[4] ? UNIT[m[4].toLowerCase()] ?? "" : "";
    if (!cur && !unit && !dec) continue;                       // bare integers (years, counts) are too ambiguous
    const v = parseFloat(ip + dec); if (!Number.isFinite(v)) continue;
    const before = lower.slice(Math.max(0, m.index - 40), m.index).toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP_CTX.has(w));
    out.push({ norm: `${cur}${v}${unit}`, display: m[0].trim(), value: v, unit: cur + unit, ctx: before.slice(-3), source, org });
  }
  return out;
}
const STOP_CTX = new Set(["the", "and", "for", "from", "with", "that", "this", "was", "were", "has", "have", "had", "its", "are", "than", "over", "about", "around", "some", "more", "less", "after", "before", "into", "per", "cent", "said", "says", "say", "remains", "remained", "rose", "rise", "rises", "fell", "fall", "falls", "reached", "hit", "hits", "stood", "amounted", "worth", "valued", "total", "totals", "totalled", "was", "will", "could", "would", "than", "while", "which", "just", "now", "currently", "still", "also"]);

export function extractEntities(text: string): string[] {
  const set = new Set<string>(); const re = /\b([A-Z][a-zA-Z.&'-]{1,}(?:\s+(?:of|the|and)\s+[A-Z][a-zA-Z.&'-]+|\s+[A-Z][a-zA-Z.&'-]+)*)\b/g; let m: RegExpExecArray | null;
  for (const s of sentences(text)) { re.lastIndex = 0; let first = true; while ((m = re.exec(s))) { let e = m[1].trim(); const atStart = m.index === 0; const words = e.split(/\s+/); if (atStart && STOPCAP.has(words[0])) { words.shift(); e = words.join(" "); } if (!e || (words.length === 1 && (STOPCAP.has(e) || (atStart && first)) )) { first = false; continue; } if (e.length >= 3 && !STOPCAP.has(e)) set.add(e); first = false; } }
  for (const t of text.match(/\b[A-Z]{2,5}\b/g) ?? []) if (!STOPCAP.has(t) && !["THE", "AND", "FOR"].includes(t)) set.add(t);
  return [...set];
}
const DATE_RE = /\b(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*|(?:on )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))\b/gi;

export interface Fact { text: string; kind: "number" | "entity"; sources: string[] }
export interface Diff { topic: string; kind: "number" | "date" | "timing"; items: { source: string; value: string }[]; note: string }
export interface Unconf { text: string; source: string; why: "hedged" | "single-source" }
export interface Comparison {
  articles: number; orgs: number; sameEvent: { ok: boolean; avgSimilarity: number; outliers: string[] };
  confirmed: Fact[]; differences: Diff[]; unconfirmed: Unconf[];
  sources: { name: string; org: string; tier: Tier; url: string; publishedAt: string; hasPrimaryDoc: boolean }[];
  firstReported: { source: string; at: string } | null;
  evidence: { level: "limited" | "moderate" | "strong"; reasons: string[] };
}

export function compareArticles(arts: Article[]): Comparison {
  const list = [...arts].sort((a, b) => +new Date(a.publishedAt) - +new Date(b.publishedAt));
  const text = (a: Article) => `${a.title}. ${a.summary}`;
  const tk = list.map(a => new Set(tokens(text(a))));
  // 1) same event?
  const best = list.map((_, i) => Math.max(0, ...list.map((__, j) => (i === j ? 0 : jaccard(tk[i], tk[j])))));
  let sum = 0, n = 0; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { sum += jaccard(tk[i], tk[j]); n++; }
  const avg = n ? sum / n : 1; const outliers = list.filter((_, i) => list.length > 2 && best[i] < 0.12).map(a => a.title);
  const sameEvent = { ok: list.length < 2 || (avg >= 0.12 && outliers.length === 0), avgSimilarity: avg, outliers };
  // 2) per-org text (an organisation counts once even with several feeds/articles)
  const byOrg = new Map<string, { sources: Set<string>; text: string }>();
  for (const a of list) { const o = orgOf(a.source).org; const cur = byOrg.get(o) ?? { sources: new Set(), text: "" }; cur.sources.add(a.source); cur.text += " " + text(a); byOrg.set(o, cur); }
  const orgs = [...byOrg.keys()];
  // 3) confirmed: figures and named entities present in >=2 independent organisations
  const numsByOrg = new Map<string, NumClaim[]>(); for (const a of list) { const o = orgOf(a.source).org; numsByOrg.set(o, [...(numsByOrg.get(o) ?? []), ...extractNumbers(text(a), a.source)]); }
  const entByOrg = new Map<string, Set<string>>(); for (const [o, v] of byOrg) entByOrg.set(o, new Set(extractEntities(v.text)));
  const confirmed: Fact[] = [];
  const numOrgs = new Map<string, { display: string; orgs: Set<string> }>(); numsByOrg.forEach((cl, o) => cl.forEach(c => { const e = numOrgs.get(c.norm) ?? { display: c.display, orgs: new Set() }; e.orgs.add(o); numOrgs.set(c.norm, e); }));
  numOrgs.forEach(e => { if (e.orgs.size >= 2) confirmed.push({ text: e.display, kind: "number", sources: [...e.orgs] }); });
  const entOrgs = new Map<string, Set<string>>(); entByOrg.forEach((es, o) => es.forEach(x => { const k = x.toLowerCase(); (entOrgs.get(k) ?? entOrgs.set(k, new Set()).get(k)!).add(o); }));
  const entDisplay = new Map<string, string>(); entByOrg.forEach(es => es.forEach(x => entDisplay.set(x.toLowerCase(), x)));
  [...entOrgs].filter(([, s]) => s.size >= 2).sort((a, b) => b[1].size - a[1].size).slice(0, 10).forEach(([k, s]) => confirmed.push({ text: entDisplay.get(k)!, kind: "entity", sources: [...s] }));
  // 4) differences
  const differences: Diff[] = []; const byTopic = new Map<string, Map<string, NumClaim>>();
  const all = [...numsByOrg.values()].flat();
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const x = all[i], y = all[j]; if (x.org === y.org || x.unit !== y.unit) continue; const shared = [...x.ctx].reverse().find(w => y.ctx.includes(w)); if (!shared) continue;
    const mx = Math.max(x.value, y.value); if (!(mx > 0) || Math.abs(x.value - y.value) / mx <= 0.005) continue;
    const m = byTopic.get(shared) ?? byTopic.set(shared, new Map()).get(shared)!; if (!m.has(x.org)) m.set(x.org, x); if (!m.has(y.org)) m.set(y.org, y); }
  byTopic.forEach((m, k) => differences.push({ topic: `“${k}” figure`, kind: "number", items: [...m.values()].map(v => ({ source: v.source, value: v.display })), note: "Sources give different figures near the same keyword — they may describe different things; check the originals." }));
  const dateByOrg = new Map<string, Set<string>>(); byOrg.forEach((v, o) => dateByOrg.set(o, new Set((v.text.match(DATE_RE) ?? []).map(d => d.toLowerCase().replace(/^on /, "").replace(/(st|nd|rd|th)\b/g, "")))));
  const allDates = new Set<string>(); dateByOrg.forEach(s => s.forEach(d => allDates.add(d)));
  if (allDates.size > 1 && [...dateByOrg.values()].filter(s => s.size).length >= 2) { const common = [...allDates].filter(d => [...dateByOrg.values()].every(s => s.has(d))); if (!common.length) differences.push({ topic: "Dates mentioned", kind: "date", items: [...dateByOrg].filter(([, s]) => s.size).map(([o, s]) => ({ source: o, value: [...s].join(", ") })), note: "No date is mentioned by every source." }); }
  if (list.length >= 2) { const span = +new Date(list[list.length - 1].publishedAt) - +new Date(list[0].publishedAt); if (span > 6 * 3600e3) differences.push({ topic: "Publication timing", kind: "timing", items: [{ source: list[0].source, value: list[0].publishedAt }, { source: list[list.length - 1].source, value: list[list.length - 1].publishedAt }], note: `Reports span ${Math.round(span / 3600e3)} hours; later reports may include newer information.` }); }
  // 5) unconfirmed
  const unconfirmed: Unconf[] = []; const seen = new Set<string>();
  for (const a of list) for (const s of sentences(text(a))) if (HEDGE.test(s) && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); unconfirmed.push({ text: s, source: a.source, why: "hedged" }); }
  if (orgs.length >= 2) numOrgs.forEach(e => { if (e.orgs.size === 1) { const o = [...e.orgs][0]; if (!byOrg.get(o)!.sources.has("Federal Reserve") && !byOrg.get(o)!.sources.has("ECB")) unconfirmed.push({ text: `Figure ${e.display} appears in one source only`, source: [...byOrg.get(o)!.sources][0], why: "single-source" }); } });
  // 6) sources + evidence
  const sources = list.map(a => { const o = orgOf(a.source); return { name: a.source, org: o.org, tier: o.tier, url: a.url, publishedAt: a.publishedAt, hasPrimaryDoc: o.tier === "primary" }; });
  const primary = sources.some(s => s.hasPrimaryDoc); const reasons: string[] = []; let score = 0;
  if (primary) { score += 2; reasons.push("An official/primary source is among the reports."); } else reasons.push("No official/primary document is linked — all reports are secondary.");
  score += Math.min(2, orgs.length - 1); reasons.push(`${orgs.length} independent organisation${orgs.length === 1 ? "" : "s"} report this (several feeds of one outlet count once).`);
  if (differences.some(d => d.kind === "number")) { score -= 1; reasons.push("Sources disagree on at least one figure."); }
  if (!sameEvent.ok) { score -= 1; reasons.push("The articles may not all describe the same event."); }
  const level = score >= 3 ? "strong" : score >= 1 ? "moderate" : "limited";
  return { articles: list.length, orgs: orgs.length, sameEvent, confirmed: confirmed.slice(0, 14), differences, unconfirmed: unconfirmed.slice(0, 10), sources, firstReported: list[0] ? { source: list[0].source, at: list[0].publishedAt } : null, evidence: { level, reasons } };
}

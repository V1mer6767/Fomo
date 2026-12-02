"use client";
import { useMemo } from "react";
import { TIER_LABEL, compareArticles } from "@/lib/compare/compare";
import type { Article } from "@/lib/types";

const LEVEL = { strong: "text-up border-up/50", moderate: "text-warn border-warn/50", limited: "text-down border-down/50" } as const;
const Sec = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => <div className="rounded-xl border border-line bg-panel2/30 p-3"><h3 className="text-sm font-semibold">{title}</h3>{hint && <p className="mb-2 text-[11px] text-mute">{hint}</p>}{children}</div>;

export default function SourceComparison({ articles }: { articles: Article[] }) {
  const c = useMemo(() => compareArticles(articles), [articles]);
  return (<section className="card space-y-3 p-4">
    <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Source comparison</h2><span className="chip">rule-based</span><span className="chip">{c.articles} report{c.articles === 1 ? "" : "s"} · {c.orgs} independent source{c.orgs === 1 ? "" : "s"}</span>
      <span className={`chip uppercase ${LEVEL[c.evidence.level]}`}>Evidence: {c.evidence.level}</span></div>
    <ul className="list-disc space-y-0.5 pl-5 text-xs text-mute">{c.evidence.reasons.map(r => <li key={r}>{r}</li>)}</ul>
    {!c.sameEvent.ok && <p className="rounded-lg border border-warn/40 bg-warn/10 p-2 text-xs text-warn">Heads-up: these articles may not all describe the same event{c.sameEvent.outliers.length ? ` (least similar: “${c.sameEvent.outliers[0]}”)` : ""}. Treat the comparison with caution.</p>}
    <div className="grid gap-3 lg:grid-cols-2">
      <Sec title="Confirmed facts" hint="Figures and names that appear in at least two independent organisations. Agreement is not proof — outlets can repeat the same wire or press release.">
        {c.confirmed.length ? <ul className="space-y-1 text-xs">{c.confirmed.map(f => <li key={f.kind + f.text} className="flex flex-wrap items-baseline gap-x-2"><b>{f.text}</b><span className="text-mute">{f.sources.join(", ")}</span></li>)}</ul> : <p className="text-xs text-mute">Nothing is reported by two or more independent sources yet.</p>}</Sec>
      <Sec title="Source differences" hint="Where the reports disagree or differ in figures, dates and timing.">
        {c.differences.length ? <ul className="space-y-2 text-xs">{c.differences.map((d, i) => <li key={i}><b>{d.topic}</b><div className="text-mute">{d.items.map(x => `${x.source}: ${x.value}`).join(" · ")}</div><div className="text-[11px] text-mute">{d.note}</div></li>)}</ul> : <p className="text-xs text-mute">No conflicting figures or dates detected in the texts we have (summaries are short, so this is not a full fact-check).</p>}</Sec>
      <Sec title="Unconfirmed information" hint="Hedged wording (reportedly, could, sources say…) and figures found in a single source.">
        {c.unconfirmed.length ? <ul className="space-y-1.5 text-xs">{c.unconfirmed.map((u, i) => <li key={i}><span className="chip mr-1.5 !py-0 text-[10px]">{u.why === "hedged" ? "hedged" : "single source"}</span>{u.text} <span className="text-mute">— {u.source}</span></li>)}</ul> : <p className="text-xs text-mute">No hedged or single-source claims detected.</p>}</Sec>
      <Sec title="Sources" hint={c.firstReported ? `First reported by ${c.firstReported.source} at ${new Date(c.firstReported.at).toLocaleString()}.` : undefined}>
        <ul className="space-y-1 text-xs">{c.sources.map(s => <li key={s.url} className="flex flex-wrap items-baseline gap-x-2"><a href={s.url} target="_blank" rel="noopener noreferrer" className="text-info">{s.name} ↗</a><span className={`chip !py-0 text-[10px] ${s.tier === "primary" ? "!text-info" : ""}`}>{TIER_LABEL[s.tier]}</span><span className="text-mute">{new Date(s.publishedAt).toLocaleString()}</span></li>)}</ul></Sec>
    </div>
    <p className="text-[11px] text-mute">Evidence level reflects source type, independence and consistency — not how many articles exist. It is based only on headlines and summaries, not the full articles, and is not a verdict on truth.</p>
  </section>);
}

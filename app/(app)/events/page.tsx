"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Banner, Loading } from "@/components/ui";
import { useCalendar } from "@/lib/hooks";
import { COUNTRY_NAMES } from "@/lib/countries";
import { TYPE_EXPLAIN, TYPE_LABEL, dedupe, fromCalendar, surprise, type EventType, type MarketEvent } from "@/lib/events/model";

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const startOfWeek = (d: Date) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const VIEWS: [string, string][] = [["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "This week"], ["next", "Next week"], ["month", "Next 30 days"]];
function range(view: string): [Date, Date] {
  const now = new Date(), t0 = startOfDay(now), day = 864e5;
  if (view === "today") return [t0, new Date(+t0 + day)]; if (view === "tomorrow") return [new Date(+t0 + day), new Date(+t0 + 2 * day)];
  const w = startOfWeek(now); if (view === "week") return [w, new Date(+w + 7 * day)]; if (view === "next") return [new Date(+w + 7 * day), new Date(+w + 14 * day)]; return [t0, new Date(+t0 + 30 * day)];
}
const IMP: Record<string, string> = { high: "text-down border-down/50", critical: "text-down border-down/50", medium: "text-warn border-warn/50", low: "text-mute" };
const STATUS: Record<string, string> = { scheduled: "Upcoming", released: "Published", tentative: "Tentative", postponed: "Postponed" };

function Row({ e }: { e: MarketEvent }) {
  const [open, setOpen] = useState(false); const m = e.macro!; const d = new Date(e.at); const s = surprise(m.forecast, m.actual);
  const released = m.status === "released"; const noActual = released && !m.actual;
  return (<div className="p-3 text-sm">
    <button className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left" onClick={() => setOpen(o => !o)}>
      <span className={`chip uppercase ${IMP[e.importance]}`}>{e.importance}</span>
      <span className="w-12 text-xs font-medium text-mute">{e.country}</span>
      <span className="min-w-[12rem] flex-1 font-medium">{e.title}</span>
      <span className="num text-xs text-mute">{e.timeKnown ? d.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" }) : "time n/a"}</span>
      <span className={`chip ${m.status === "postponed" ? "!text-warn" : m.status === "scheduled" ? "!text-info" : ""}`}>{STATUS[m.status]}</span>
    </button>
    <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs sm:max-w-md">
      <div><div className="text-mute">Previous</div><b className="num">{m.previous ?? "—"}</b></div>
      <div><div className="text-mute">Forecast</div><b className="num">{m.forecast ?? "—"}</b></div>
      <div><div className="text-mute">Actual</div><b className={`num ${s === "above" || s === "below" ? "text-warn" : ""}`}>{m.actual ?? (noActual ? "not provided" : "—")}{s && s !== "inline" && <span className="ml-1 text-[10px] uppercase">{s === "above" ? "▲ above forecast" : "▼ below forecast"}</span>}</b></div>
    </div>
    {open && <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
      {e.type && <p><b>{TYPE_LABEL[e.type]}.</b> <span className="text-mute">{TYPE_EXPLAIN[e.type]}</span></p>}
      <p className="text-mute">{COUNTRY_NAMES[e.country ?? ""] ?? e.country} · {d.toLocaleDateString("en", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}{e.timeKnown ? ` · ${d.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit", timeZoneName: "short" })} (${TZ})` : " · time not published in this source"} · {e.at.slice(0, 16).replace("T", " ")}{e.timeKnown ? " UTC" : ""}</p>
      {noActual && <p className="text-warn">The actual value is not available from our data sources — check the official release.</p>}
      {e.verification === "official" && <p className="text-info">Date taken from the central bank's official schedule.</p>}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">{e.sources.map(x => <a key={x.url} href={x.url} target="_blank" rel="noopener noreferrer" className="text-info">{x.name} ↗</a>)}{e.chartHref && <Link href={e.chartHref} className="text-info">Related asset chart →</Link>}</p>
      {e.assets.length > 0 && <p className="text-mute">Related assets: {e.assets.join(", ")}</p>}
    </div>}
  </div>);
}
export default function Events() {
  const c = useCalendar(); const [view, setView] = useState("week"); const [country, setCountry] = useState(""); const [imp, setImp] = useState(""); const [type, setType] = useState("");
  const all = useMemo(() => dedupe(c.events.map(fromCalendar)), [c.events]);
  const list = useMemo(() => { const [a, b] = range(view); return all.filter(e => { const t = new Date(e.at); return t >= a && t < b && (!country || e.country === country) && (!imp || e.importance === imp) && (!type || e.type === type); }); }, [all, view, country, imp, type]);
  const byDay = list.reduce<Record<string, MarketEvent[]>>((m, e) => { (m[new Date(e.at).toDateString()] ??= []).push(e); return m; }, {});
  const countries = [...new Set(all.map(e => e.country).filter(Boolean))] as string[];
  return (<div className="space-y-4"><div><h1 className="text-2xl font-bold tracking-tight">Economic Calendar</h1><p className="text-xs text-mute">Central-bank decisions, inflation, jobs, GDP, PMI and more. Times shown in your time zone ({TZ}).</p></div>
    <Banner errors={c.env?.errors} source={c.env?.source} at={c.env?.fetchedAt} />
    <div className="hscroll flex gap-2">{VIEWS.map(([v, l]) => <button key={v} className={`btn shrink-0 ${view === v ? "btn-on" : ""}`} onClick={() => setView(v)}>{l}</button>)}</div>
    <div className="flex flex-wrap gap-2">
      <select className="selp" value={country} onChange={e => setCountry(e.target.value)}><option value="">All countries</option>{countries.map(k => <option key={k} value={k}>{COUNTRY_NAMES[k] ?? k}</option>)}</select>
      <select className="selp" value={imp} onChange={e => setImp(e.target.value)}><option value="">Any importance</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
      <select className="selp" value={type} onChange={e => setType(e.target.value)}><option value="">All event types</option>{(Object.keys(TYPE_LABEL) as EventType[]).map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></div>
    {c.loading && !c.events.length ? <Loading /> : Object.keys(byDay).length ? Object.entries(byDay).map(([d, es]) => <section key={d}><h2 className="mb-1.5 text-sm font-semibold text-mute">{new Date(d).toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric" })}</h2>
      <div className="card divide-y divide-line">{es.map(e => <Row key={e.id} e={e} />)}</div></section>)
      : <p className="text-mute">No events in this view. {view === "next" && "The next-week feed is published later in the week, so it may not be available yet."}</p>}
    <p className="text-[11px] text-mute">Forecasts and previous values come from a third-party aggregator; actual values are shown only when a source provides them. Confirm with the official statistics agency. Informational only.</p>
  </div>);
}

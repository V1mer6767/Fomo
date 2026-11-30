"use client";
import { usePrefs } from "@/lib/userdata";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banner, ImpactMeter, Loading, NewsCard } from "@/components/ui";
import Live from "@/components/Live";
import { useNews } from "@/lib/hooks";
import { ASSETS } from "@/lib/assets";
import { CATEGORIES, COUNTRY_NAMES } from "@/lib/countries";

const Sel = ({ v, set, ph, opts }: { v: string; set: (s: string) => void; ph: string; opts: [string, string][] }) => <select className={`selp ${v ? "selp-on" : ""}`} value={v} onChange={e => set(e.target.value)}><option value="">{ph}</option>{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
function Inner() {
  const sp = useSearchParams(); const n = useNews();
  const [cat, setCat] = useState(sp.get("cat") ?? ""); const [country, setCountry] = useState(sp.get("country") ?? "");
  const [imp, setImp] = useState(""); const [asset, setAsset] = useState(""); const [days, setDays] = useState("3"); const [q, setQ] = useState(""); const [prefs] = usePrefs(); const [sortOv, setSort] = useState<string | null>(null); const sort = sortOv ?? prefs.newsSort;
  const list = useMemo(() => n.articles.filter(a => (!cat || a.category === cat) && (!country || a.country === country) && (!imp || a.importance === imp) && (!asset || a.assets.includes(asset))
    && Date.now() - +new Date(a.publishedAt) <= +days * 864e5 && (!q || (a.title + a.summary).toLowerCase().includes(q.toLowerCase()))), [n.articles, cat, country, imp, asset, days, q]);
  const shown = useMemo(() => sort === "impact" ? [...list].sort((a, b) => b.impactScore - a.impactScore || +new Date(b.publishedAt) - +new Date(a.publishedAt)) : list, [list, sort]);
  const [open, setOpen] = useState(false);
  const active = [cat, country, imp, asset].filter(Boolean).length + (days !== "3" ? 1 : 0) + (sortOv && sortOv !== prefs.newsSort ? 1 : 0);
  const reset = () => { setCat(""); setCountry(""); setImp(""); setAsset(""); setDays("3"); setQ(""); setSort(null); };
  return (<div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold tracking-tight">Live News</h1><Live at={n.env?.fetchedAt} demo={n.env?.demo} /></div>
    <Banner demo={n.env?.demo} errors={n.env?.errors} stale={n.env?.stale} source={n.env?.source} at={n.env?.fetchedAt} />
    <div className="card p-3 space-y-3">
      <div className="flex items-center gap-2">
        <input className="inp min-w-0 flex-1 !rounded-full" placeholder="Search news…" value={q} onChange={e => setQ(e.target.value)} />
        <button onClick={() => setOpen(!open)} aria-expanded={open} className={`btn shrink-0 md:hidden ${active ? "btn-on" : ""}`}>Filters{active ? ` · ${active}` : ""}</button>
        {(active > 0 || q) && <button onClick={reset} className="btn shrink-0">Reset</button>}
      </div>
      <div className={`${open ? "flex" : "hidden"} md:flex flex-wrap items-center gap-2`}>
        <Sel v={cat} set={setCat} ph="Category" opts={CATEGORIES.map(c => [c, c])} />
        <Sel v={country} set={setCountry} ph="Country" opts={Object.entries(COUNTRY_NAMES)} />
        <Sel v={imp} set={setImp} ph="Importance" opts={[["critical", "critical"], ["high", "high"], ["medium", "medium"], ["low", "low"]]} />
        <Sel v={asset} set={setAsset} ph="Asset" opts={ASSETS.map(a => [a.id, a.symbol])} />
        <span className="hidden h-5 w-px bg-line md:block" />
        <div className="flex gap-1.5">
          <button className={`btn ${sort === "new" ? "btn-on" : ""}`} onClick={() => setSort("new")}>Newest</button>
          <button className={`btn ${sort === "impact" ? "btn-on" : ""}`} onClick={() => setSort("impact")}>Top impact</button>
        </div>
        <div className="flex gap-1.5">
          <button className={`btn ${days === "1" ? "btn-on" : ""}`} onClick={() => setDays("1")}>24h</button>
          <button className={`btn ${days === "3" ? "btn-on" : ""}`} onClick={() => setDays("3")}>3 days</button>
        </div>
      </div>
    </div>
    <div className="text-xs text-mute">{list.length} articles · {n.events.length} events (similar reports are grouped)</div>
    {n.loading && !n.articles.length ? <Loading n={5} /> : <div className="grid gap-3 lg:grid-cols-2">{shown.slice(0, 80).map(a => <NewsCard key={a.id} a={a} />)}</div>}
    {!n.loading && !list.length && <p className="text-mute">No articles match these filters.</p>}
  </div>);
}
export default function Page() { return <Suspense><Inner /></Suspense>; }

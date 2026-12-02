"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SimNav from "@/components/sim/SimNav";
import SimChart, { type Preview } from "@/components/sim/SimChart";
import OrderTicket from "@/components/sim/OrderTicket";
import { Account, History, Orders, Positions } from "@/components/sim/Tables";
import { apiFetchCandles } from "@/lib/sim/client";
import { ReplayController } from "@/lib/sim/replay";
import { SIM_LS_KEY, newSession, sanitizeIndicators, type DrawingKind, type SimSession } from "@/lib/sim/session";
import { TFS, TF_SEC, type SimAsset, type AssetAvailability, type TF } from "@/lib/sim/types";
import { syncSession, loadRemote } from "@/lib/sim/sync";

type AssetRow = SimAsset & { availability: AssetAvailability | null };
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const toTs = (d: string) => Math.floor(Date.parse(d + "T00:00:00Z") / 1000);

function Setup({ assets, onStart, busy, error }: { assets: AssetRow[]; onStart: (s: SimSession) => void; busy: boolean; error: string }) {
  const qs = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams(); const qa = qs.get("asset"), qd = qs.get("date"), qt = qs.get("tf") as TF | null;
  const [mode, setMode] = useState<"replay" | "practice">("replay"); const [id, setId] = useState(qa && assets.some(x => x.id === qa) ? qa : "BTC"); const [tf, setTf] = useState<TF>(qt && (TFS as readonly string[]).includes(qt) ? qt : "1h"); const [date, setDate] = useState(qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) ? qd : "2024-03-01"); const [bal, setBal] = useState("10000"); const [err, setErr] = useState("");
  const a = assets.find(x => x.id === id); const from = a?.availability?.from[tf] ?? null; const to = a?.availability?.to ?? null;
  const ok = (t: TF) => a?.availability?.from[t] != null;
  const start = () => {
    setErr(""); const initial = parseFloat(bal); if (!(initial >= 100 && initial <= 1e9)) return setErr("Starting balance must be between 100 and 1,000,000,000");
    if (!a) return setErr("Pick an asset"); let s = toTs(date);
    if (mode === "practice") { const lo = from ?? toTs("2020-01-01"), hi = (to ?? Math.floor(Date.now() / 1000)) - 120 * 86400; if (hi <= lo) return setErr("Not enough history for random practice on this asset/timeframe"); s = Math.floor((lo + Math.random() * (hi - lo)) / TF_SEC[tf]) * TF_SEC[tf]; }
    else { if (!Number.isFinite(s)) return setErr("Invalid date"); if (from != null && s < from) return setErr(`Data for ${a.symbol} ${tf} starts ${day(from)}`); if (to != null && s >= to) return setErr("Start date must be in the past"); }
    onStart(newSession({ mode, assetId: id, tf, startTs: s, endTs: mode === "practice" ? s + 90 * 86400 : null, initial }));
  };
  return (<div className="card mx-auto max-w-xl space-y-4 p-4">
    <div><h1 className="text-lg font-semibold">Trading Simulator</h1><p className="text-xs text-mute">Replay real historical candles bar by bar and trade with virtual money. No real orders, no real funds.</p></div>
    <div className="flex gap-1.5">{(["replay", "practice"] as const).map(m => <button key={m} className={`btn flex-1 justify-center ${mode === m ? "btn-on" : ""}`} onClick={() => setMode(m)}>{m === "replay" ? "Historical Replay" : "Practice (random date)"}</button>)}</div>
    <label className="block text-xs"><span className="text-mute">Asset</span><select className="inp mt-1 w-full" value={id} onChange={e => setId(e.target.value)}>{["crypto", "forex", "commodity", "index"].map(c => <optgroup key={c} label={c}>{assets.filter(x => x.cls === c).map(x => <option key={x.id} value={x.id}>{x.symbol} — {x.name}</option>)}</optgroup>)}</select></label>
    {a?.note && <p className="text-[11px] text-warn">{a.note}</p>}
    <div className="text-xs"><span className="text-mute">Timeframe</span><div className="mt-1 flex flex-wrap gap-1.5">{TFS.map(t => <button key={t} disabled={!!a?.availability && !ok(t)} className={`btn disabled:opacity-30 ${tf === t ? "btn-on" : ""}`} onClick={() => setTf(t)}>{t}</button>)}</div></div>
    {qa && qd && <p className="rounded-lg border border-info/40 bg-info/10 p-2 text-[11px]">Prefilled from an event: {qa} on {qd}. Check the date and press Start — the replay begins at the start of that day (UTC), so you can watch the event unfold.</p>}
    {mode === "replay" && <label className="block text-xs"><span className="text-mute">Start date (UTC)</span><input type="date" className="inp mt-1 w-full" value={date} onChange={e => setDate(e.target.value)} min={from ? day(from) : undefined} max={to ? day(to) : undefined} /></label>}
    {mode === "practice" && <p className="text-[11px] text-mute">A random start inside available history; the session ends 90 days later. The date is revealed only in your journal.</p>}
    <p className="text-[11px] text-mute">{from && to ? `Available for ${tf}: ${day(from)} → ${day(to)} (UTC)` : a?.availability === null ? "Availability unknown (provider unreachable) — you can still try." : ""}</p>
    <label className="block text-xs"><span className="text-mute">Starting balance (USD)</span><input className="inp mt-1 w-full" inputMode="decimal" value={bal} onChange={e => setBal(e.target.value)} /></label>
    {(err || error) && <p className="text-xs text-down">{err || error}</p>}
    <button className="btn-p w-full justify-center !py-2.5" disabled={busy} onClick={start}>{busy ? "Loading data…" : "Start simulation"}</button>
  </div>);
}

const SPEEDS = [1, 2, 5, 10];
export default function SimulatorPage() {
  const [assets, setAssets] = useState<AssetRow[]>([]); const [ctrl, setCtrl] = useState<ReplayController | null>(null); const [, setV] = useState(0);
  const [busy, setBusy] = useState(true); const [error, setError] = useState(""); const [tab, setTab] = useState<"pos" | "ord" | "hist">("pos");
  const [draw, setDraw] = useState<DrawingKind | null>(null); const [preview, setPreview] = useState<Preview>(null); const [showInd, setShowInd] = useState(false); const [jumpN, setJumpN] = useState("10"); const [confirmNew, setConfirmNew] = useState(false); const [sync, setSync] = useState(""); const full = useRef<HTMLDivElement>(null);

  const attach = useCallback(async (s: SimSession) => {
    setBusy(true); setError(""); const c = new ReplayController(s, apiFetchCandles);
    try { await c.init(); } catch (e: any) { setError(e?.message ?? "Failed to load data"); setBusy(false); return; }
    c.subscribe(() => setV(v => v + 1)); setCtrl(old => { old?.dispose(); return c; }); setBusy(false);
  }, []);
  useEffect(() => { fetch("/api/sim/assets").then(r => r.json()).then(j => setAssets(j.data ?? [])).catch(() => {}); }, []);
  useEffect(() => { (async () => {
    let s: SimSession | null = null; try { const raw = localStorage.getItem(SIM_LS_KEY); if (raw) s = JSON.parse(raw); } catch {}
    const remote = await loadRemote().catch(() => null); if (remote && (!s || remote.updatedAt > s.updatedAt)) s = remote;
    if (s && s.account && s.assetId && s.status === "active") { s.indicators = sanitizeIndicators(s.indicators); await attach(s); } else setBusy(false);
  })(); }, [attach]);
  useEffect(() => () => ctrl?.dispose(), [ctrl]);
  // persistence: local (debounced) + server when signed in
  const timer = useRef<any>(0); const ver = ctrl?.version ?? 0;
  useEffect(() => { if (!ctrl) return; clearTimeout(timer.current); timer.current = setTimeout(async () => { try { localStorage.setItem(SIM_LS_KEY, JSON.stringify(ctrl.session)); } catch {} const r = await syncSession(ctrl.session).catch(() => null); setSync(r === "ok" ? "Saved to your account" : r === "anon" ? "Saved on this device" : r ? "Sync: " + r : ""); }, 1200); return () => clearTimeout(timer.current); }, [ctrl, ver]);

  const newSim = () => { ctrl?.dispose(); try { localStorage.removeItem(SIM_LS_KEY); } catch {} setCtrl(null); setConfirmNew(false); setError(""); };
  const finish = () => { if (!ctrl) return; ctrl.pause(); ctrl.session.status = "finished"; ctrl.touch(); };
  const onDraw = useCallback((d: any) => { if (!ctrl) return; ctrl.session.drawings = [...ctrl.session.drawings, d]; ctrl.touch(); }, [ctrl]);
  const key = (ctrl?.session.assetId ?? "") + ctrl?.version;
  const asset = useMemo(() => assets.find(a => a.id === ctrl?.session.assetId), [assets, ctrl?.session.assetId]); void key;

  if (!ctrl) return (<div><SimNav />{busy && !assets.length ? <p className="p-6 text-center text-sm text-mute">Loading…</p> : <Setup assets={assets} onStart={attach} busy={busy} error={error} />}</div>);
  const s = ctrl.session; const t = ctrl.time(); const ind = s.indicators;
  const Ib = ({ k, label }: { k: "volume" | "vwap"; label: string }) => <button className={`chip ${ind[k] ? "!border-info/70 text-fg" : ""}`} onClick={() => { ind[k] = !ind[k]; ctrl.touch(); }}>{label}</button>;
  const Inum = ({ k, label }: { k: "sma" | "ema" | "rsi" | "bb"; label: string }) => <span className="inline-flex items-center gap-1"><button className={`chip ${ind[k].on ? "!border-info/70 text-fg" : ""}`} onClick={() => { ind[k].on = !ind[k].on; ctrl.touch(); }}>{label}</button>{ind[k].on && <input className="inp !w-14 !px-1.5 !py-0.5 text-center text-xs" type="number" min={2} max={400} value={ind[k].n} onChange={e => { const n = Math.round(+e.target.value); if (n >= 2 && n <= 400) { ind[k].n = n; ctrl.touch(); } }} />}</span>;
  return (<div ref={full} className="bg-bg">
    <SimNav />
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
      <b className="text-sm">{asset?.symbol ?? s.assetId}</b><span className="chip">{s.tf}</span><span className="chip">{s.mode === "practice" ? "Practice" : "Replay"}</span>
      <span className="num text-mute">{t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : ""}</span>
      {s.mode === "replay" && <span className="text-mute">· started {day(s.startTs)}</span>}{sync && <span className="ml-auto text-[10px] text-mute">{sync}</span>}
    </div>
    <div className="card mb-2 flex flex-wrap items-center gap-1.5 p-2">
      <button className="btn" onClick={() => ctrl.toStart()} title="Back to start (resets account)">⏮ Start</button>
      <button className="btn" disabled={!ctrl.canPrev()} onClick={() => ctrl.prev()} title="Previous candle (only if nothing changed in the account)">◀ Prev</button>
      <button className={`btn ${ctrl.playing ? "btn-on" : ""}`} disabled={ctrl.ended} onClick={() => (ctrl.playing ? ctrl.pause() : ctrl.play())}>{ctrl.playing ? "⏸ Pause" : "▶ Play"}</button>
      <button className="btn" disabled={ctrl.ended || ctrl.loading} onClick={() => ctrl.stepAsync()}>Next ▶</button>
      <span className="inline-flex gap-1">{SPEEDS.map(x => <button key={x} className={`chip ${s.speed === x ? "!border-info/70 text-fg" : ""}`} onClick={() => ctrl.setSpeed(x)}>{x}x</button>)}</span>
      <span className="inline-flex items-center gap-1"><input className="inp !w-16 !px-2 !py-1 text-center text-xs" inputMode="numeric" value={jumpN} onChange={e => setJumpN(e.target.value)} /><button className="btn" disabled={ctrl.ended || ctrl.loading} onClick={() => ctrl.jump(Math.max(1, Math.min(1000, parseInt(jumpN) || 1)))}>Jump</button></span>
      <span className="ml-auto inline-flex flex-wrap gap-1.5">
        <button className={`btn ${showInd ? "btn-on" : ""}`} onClick={() => setShowInd(v => !v)}>Indicators</button>
        <button className="btn" onClick={() => full.current?.requestFullscreen?.().catch(() => {})}>⛶</button>
        {confirmNew ? <><button className="btn !border-down/70" onClick={newSim}>Discard & new</button><button className="btn" onClick={() => setConfirmNew(false)}>Keep</button></> : <button className="btn" onClick={() => setConfirmNew(true)}>New session</button>}
        {s.status === "active" && <button className="btn" onClick={finish}>Finish</button>}
      </span>
    </div>
    {showInd && <div className="card mb-2 flex flex-wrap items-center gap-2 p-2 text-xs"><Ib k="volume" label="Volume" /><Ib k="vwap" label="VWAP" /><Inum k="sma" label="SMA" /><Inum k="ema" label="EMA" /><Inum k="bb" label="Bollinger" /><Inum k="rsi" label="RSI" />
      <button className={`chip ${ind.macd.on ? "!border-info/70 text-fg" : ""}`} onClick={() => { ind.macd.on = !ind.macd.on; ctrl.touch(); }}>MACD</button><span className="mx-1 text-mute">|</span><span className="text-mute">Draw:</span>
      {([["hline", "H-line"], ["support", "Support"], ["resistance", "Resistance"], ["trend", "Trend line"]] as [DrawingKind, string][]).map(([k, l]) => <button key={k} className={`chip ${draw === k ? "!border-info/70 text-fg" : ""}`} onClick={() => setDraw(draw === k ? null : k)}>{l}</button>)}
      {s.drawings.length > 0 && <button className="chip hover:border-down/70" onClick={() => { s.drawings = []; ctrl.touch(); }}>Clear drawings</button>}</div>}
    {(ctrl.error || error) && <p className="mb-2 rounded-lg border border-down/40 bg-down/10 p-2 text-xs text-down">{ctrl.error || error}</p>}
    {ctrl.ended && <p className="mb-2 rounded-lg border border-info/40 bg-info/10 p-2 text-xs">No more data — the session reached its end. Open Statistics to review.</p>}
    <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="card relative min-h-[420px] min-w-0 p-1 sm:min-h-[540px]"><div className="absolute inset-1"><SimChart ctrl={ctrl} version={ctrl.version} indicators={ind} drawings={s.drawings} drawMode={draw} onDraw={onDraw} onDrawDone={() => setDraw(null)} preview={preview} fullscreenRef={full} /></div></div>
      <div className="card p-3"><OrderTicket ctrl={ctrl} version={ctrl.version} onPreview={setPreview} /></div>
    </div>
    <div className="card mt-2 p-3"><Account ctrl={ctrl} /></div>
    <div className="card mt-2 p-3"><div className="mb-2 flex gap-1.5">{([["pos", `Positions (${s.account.positions.length})`], ["ord", `Orders (${s.account.orders.length})`], ["hist", `History (${s.account.trades.length})`]] as const).map(([k, l]) => <button key={k} className={`btn ${tab === k ? "btn-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "pos" ? <Positions ctrl={ctrl} /> : tab === "ord" ? <Orders ctrl={ctrl} /> : <History ctrl={ctrl} />}</div>
  </div>);
}

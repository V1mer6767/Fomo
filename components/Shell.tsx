"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import * as I from "lucide-react";
import { NAV } from "@/lib/nav";
import { useSetting } from "@/lib/storage";
import { useAlertLog } from "@/lib/userdata";
import GlobalSearch from "./GlobalSearch";
import AlertRunner from "./AlertRunner";
import { PanelProvider } from "./Panel";
import { useCapsule } from "./useCapsule";
import { useAuth } from "./AuthProvider";
import { supabaseBrowser } from "@/lib/supabase/client";

type Item = { href: string; label: string };
const TOP: ({ label: string; href: string } | { label: string; items: Item[] })[] = [
  { label: "Dashboard", href: "/" },
  { label: "Live News", href: "/news" },
  { label: "Markets", items: [{ href: "/assets", label: "Asset Intelligence" }, { href: "/crypto", label: "Cryptocurrency" }, { href: "/forex", label: "Forex" }] },
  { label: "AI Intelligence", href: "/intelligence" },
  { label: "AI Analyst", href: "/analyst" },
  { label: "Portfolio", href: "/portfolio" },
  { label: "Simulator", href: "/simulator" },
  { label: "Economic Calendar", href: "/events" },
  { label: "More", items: [{ href: "/history", label: "Historical Comparisons" }, { href: "/monitor", label: "Monitored Events" }, { href: "/briefing", label: "Daily Briefing" }, { href: "/notifications", label: "Notifications" }, { href: "/watchlist", label: "Watchlist" }, { href: "/alerts", label: "Alerts" }, { href: "/settings", label: "Settings" }] },
];

function ProfileMenu() {
  const { configured, user, profile, signOut } = useAuth(); const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null); const path = usePathname();
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  useEffect(() => setOpen(false), [path]);
  const name = profile?.display_name || user?.email?.split("@")[0] || "Guest"; const initial = name.charAt(0).toUpperCase();
  const items = [{ href: "/profile", label: "My Profile", icon: I.User }, { href: "/settings", label: "Account Settings", icon: I.Settings }, { href: "/watchlist", label: "My Watchlist", icon: I.Star }, { href: "/portfolio", label: "My Portfolio", icon: I.Wallet }];
  return (<div ref={ref} className="relative">
    <button onClick={() => setOpen(!open)} aria-label="Profile menu" aria-expanded={open} className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-violet to-pink text-sm font-bold text-white shadow-[0_6px_18px_-6px_rgba(129,216,208,.8)]">
      {profile?.avatar_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : user ? initial : <I.User size={16} />}</button>
    {open && <div className="pop absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-info/40 bg-panel p-1.5 shadow-[0_20px_50px_-15px_rgba(10,186,181,.55)]">
      <div className="px-3 py-2"><div className="truncate text-sm font-semibold">{configured && user ? name : "Local mode"}</div><div className="truncate text-[11px] text-mute">{configured && user ? user.email : "Data is stored in this browser only"}</div></div>
      <div className="my-1 h-px bg-line" />
      {items.map(i => <Link key={i.href} href={i.href} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-mute hover:bg-panel2 hover:text-fg"><i.icon size={15} />{i.label}</Link>)}
      <div className="my-1 h-px bg-line" />
      {configured && user ? <button onClick={signOut} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-down hover:bg-panel2"><I.LogOut size={15} />Sign Out</button>
        : configured ? <Link href="/login" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-info hover:bg-panel2"><I.LogIn size={15} />Sign in</Link>
        : <div className="px-3 py-2 text-[11px] text-mute">Set up Supabase to enable accounts (see README).</div>}
    </div>}
  </div>);
}

function SyncBanner() {
  const { syncError } = useAuth(); if (!syncError) return null;
  return <div role="alert" className="fixed bottom-3 left-1/2 z-[80] max-w-[92vw] -translate-x-1/2 rounded-xl border border-down/60 bg-panel px-4 py-2 text-xs text-down shadow-lg">{syncError}</div>;
}

function Dropdown({ label, items, path }: { label: string; items: Item[]; path: string }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  const active = items.some(i => path.startsWith(i.href));
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  useEffect(() => setOpen(false), [path]);
  return (<div ref={ref} data-active={active} className="relative z-10">
    <button onClick={() => setOpen(!open)} className={pill(active)} data-active={active} aria-expanded={open}>{label}<I.ChevronDown size={13} className={`transition ${open ? "rotate-180" : ""}`} /></button>
    {open && <div className="pop absolute left-0 top-full z-50 mt-2 min-w-[210px] rounded-2xl border border-info/40 bg-panel p-1.5 shadow-[0_20px_50px_-15px_rgba(10,186,181,.55)]">
      {items.map(i => <Link key={i.href} href={i.href} className={`block rounded-xl px-3 py-2 text-sm ${path.startsWith(i.href) ? "bg-info/20 text-fg" : "text-mute hover:bg-panel2 hover:text-fg"}`}>{i.label}</Link>)}</div>}
  </div>);
}
const pill = (a: boolean) => `tab inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap ${a ? "" : "text-mute"}`;

/** Unread personal notifications (polled; refreshed when the notifications page changes them). */
function useUnread() {
  const { configured, user } = useAuth(); const [n, setN] = useState(0);
  useEffect(() => {
    if (!configured || !user) { setN(0); return; }
    let alive = true;
    const load = async () => { try { const { count } = await supabaseBrowser().from("user_notifications").select("id", { count: "exact", head: true }).is("read_at", null); if (alive) setN(count ?? 0); } catch {} };
    load(); const t = setInterval(load, 60_000); window.addEventListener("notif-refresh", load);
    return () => { alive = false; clearInterval(t); window.removeEventListener("notif-refresh", load); };
  }, [configured, user]);
  return n;
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const { configured } = useAuth(); const path = usePathname();
  const [theme, setTheme] = useSetting<"dark" | "light">("theme", "dark");
  const [log] = useAlertLog(); const unread = useUnread();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => setDrawer(false), [path]);
  const Icon = (n: string) => { const C = (I as any)[n] ?? I.Circle; return <C size={17} className="shrink-0" />; };
  const isAct = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  const navCap = useCapsule(path); const drawCap = useCapsule(path + drawer, "0.75rem");
  return (
    <PanelProvider>
      <div className="p-2 sm:p-4 lg:p-5">
        <div className="app-frame mx-auto w-full max-w-[1500px] min-[1800px]:max-w-[2000px] min-[2300px]:max-w-[2600px]">
          <header className="relative z-20 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-4 sm:px-6 sm:pt-5">
            <button className="lg:hidden btn !px-2.5" onClick={() => setDrawer(true)} aria-label="Menu"><I.Menu size={16} /></button>
            <Link href="/" className="flex items-center gap-2.5 mr-1">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-info to-pink shadow-[0_6px_20px_-6px_rgba(10,186,181,.9)]"><I.TrendingUp size={19} className="text-white" /></span>
              <span className="text-[17px] font-bold tracking-tight">Trade <span className="grad-text">Info</span></span>
            </Link>
            <nav ref={navCap.ref as any} aria-label="Main" className="relative hidden lg:flex items-center gap-1 rounded-full border border-line/70 bg-panel/70 p-1 backdrop-blur">
              {navCap.capsule}
              {TOP.map(t => "items" in t ? <Dropdown key={t.label} label={t.label} items={t.items} path={path} /> : <Link key={t.label} href={t.href} data-active={isAct(t.href)} aria-current={isAct(t.href) ? "page" : undefined} className={pill(isAct(t.href))}>{t.label}</Link>)}
            </nav>
            <div className="ml-auto flex items-center gap-2">
              <div className="hidden md:block w-64 xl:w-80"><GlobalSearch /></div>
              <Link href={configured ? "/notifications" : "/alerts"} className="btn relative !px-2.5" aria-label="Notifications"><I.Bell size={15} />{(unread > 0 || (!configured && log.length > 0)) && <span className="absolute -right-1 -top-1 grid min-w-[16px] place-items-center rounded-full bg-pink px-1 text-[9px] font-bold leading-4 text-white ring-2 ring-bg">{unread > 0 ? (unread > 9 ? "9+" : unread) : ""}</span>}</Link>
              <button className="btn !px-2.5" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle theme">{theme === "dark" ? <I.Sun size={15} /> : <I.Moon size={15} />}</button>
              <Link href="/settings" className="btn hidden sm:inline-flex !px-2.5" aria-label="Settings"><I.Settings size={15} /></Link>
              <ProfileMenu />
            </div>
            <div className="md:hidden w-full"><GlobalSearch /></div>
          </header>
          {drawer && <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/65 backdrop-blur-sm fade-in" onClick={() => setDrawer(false)} />
            <aside className="slide-in absolute left-0 top-0 h-full w-72 overflow-y-auto border-r border-info/40 bg-bg p-3">
              <div className="mb-2 flex items-center justify-between px-2 pt-1"><span className="font-bold">Trade <span className="grad-text">Info</span></span><button className="btn !px-2" onClick={() => setDrawer(false)} aria-label="Close"><I.X size={14} /></button></div>
              <div ref={drawCap.ref as any} className="relative">{drawCap.capsule}
              {NAV.map(n => <Link key={n.href} href={n.href} data-active={isAct(n.href)} aria-current={isAct(n.href) ? "page" : undefined} className={`tab my-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${isAct(n.href) ? "" : "text-mute"}`}>{Icon(n.icon)}{n.label}</Link>)}</div>
            </aside></div>}
          <main className="relative z-10 p-4 sm:p-6"><div key={path} className="page-in">{children}</div></main>
          <footer className="relative z-10 px-6 pb-5 text-[11px] text-mute">Informational only — not investment advice. No trades are executed. Impact analyses are rule-based scenarios, not predictions. Data may be delayed.</footer>
        </div>
      </div>
      <SyncBanner />
      <AlertRunner />
    </PanelProvider>
  );
}

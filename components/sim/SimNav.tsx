"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCapsule } from "../useCapsule";
export default function SimNav() {
  const p = usePathname(); const { ref, capsule } = useCapsule(p); const t: [string, string][] = [["/simulator", "Simulator"], ["/simulator/journal", "Journal"], ["/simulator/stats", "Statistics"]];
  return <nav ref={ref as any} aria-label="Simulator" className="relative mb-3 inline-flex max-w-full items-center gap-1 rounded-full border border-line/70 bg-panel/70 p-1 backdrop-blur">{capsule}
    {t.map(([h, l]) => <Link key={h} href={h} data-active={p === h} aria-current={p === h ? "page" : undefined} className={`tab rounded-full px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap ${p === h ? "" : "text-mute"}`}>{l}</Link>)}</nav>;
}

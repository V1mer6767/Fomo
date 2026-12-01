"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export default function SimNav() {
  const p = usePathname(); const t: [string, string][] = [["/simulator", "Simulator"], ["/simulator/journal", "Journal"], ["/simulator/stats", "Statistics"]];
  return <div className="hscroll mb-3 flex gap-1.5">{t.map(([h, l]) => <Link key={h} href={h} className={`btn ${p === h ? "btn-on" : ""}`}>{l}</Link>)}</div>;
}

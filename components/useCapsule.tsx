"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Sliding highlight behind the active tab. Put `ref` on a `relative` container, mark the active child with data-active="true"
 *  (children must be direct, position-wise, children of the container), and render `capsule` inside it. No library; transform-only motion. */
export function useCapsule(dep: unknown, radius = "9999px") {
  const ref = useRef<HTMLElement | null>(null); const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null); const [ready, setReady] = useState(false);
  const measure = useCallback(() => {
    const c = ref.current; const a = c?.querySelector<HTMLElement>('[data-active="true"]'); if (!c || !a) { setBox(null); return; }
    const n = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
    setBox(p => (p && p.x === n.x && p.y === n.y && p.w === n.w && p.h === n.h ? p : n));
  }, []);
  useLayoutEffect(measure, [dep, measure]);
  useEffect(() => {
    const c = ref.current; if (!c) return; const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null; ro?.observe(c); c.querySelectorAll<HTMLElement>("*").forEach(el => { if (el.parentElement === c) ro?.observe(el); });
    window.addEventListener("resize", measure); (document as any).fonts?.ready?.then(measure);
    const id = requestAnimationFrame(() => setReady(true));      // enable the slide transition only after the first placement (no fly-in on load/refresh)
    return () => { ro?.disconnect(); window.removeEventListener("resize", measure); cancelAnimationFrame(id); };
  }, [measure, dep]);
  const capsule = <span aria-hidden="true" className="tab-capsule" data-ready={ready && box ? "1" : "0"} style={{ borderRadius: radius, opacity: box ? 1 : 0, width: box?.w ?? 0, height: box?.h ?? 0, transform: `translate(${box?.x ?? 0}px, ${box?.y ?? 0}px)` }} />;
  return { ref, capsule };
}

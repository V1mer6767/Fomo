import { cancelOrder, closePositionManual, editOrder, editPosition, metrics, onCandle, placeOrder, type OrderInput } from "./engine";
import type { SimSession } from "./session";
import { TF_SEC, type Account, type Candle, type TF } from "./types";

export interface FetchArgs { id: string; tf: TF; start?: number; end?: number; limit: number }
export type FetchFn = (a: FetchArgs) => Promise<{ candles: Candle[]; atEnd: boolean }>;
const CONTEXT = 300, CHUNK = 500, PREFETCH_AT = 120, MAX_SNAPS = 600;

/** Drives a replay session. `visible` is the ONLY candle list the UI may read: nothing after the cursor is ever exposed (the look-ahead buffer is private). */
export class ReplayController {
  session: SimSession; visible: Candle[] = []; version = 0; loading = false; error: string | null = null; playing = false; ended = false; log: string[] = [];
  private buffer: Candle[] = []; private nextStart = 0; private atEnd = false; private fetching: Promise<void> | null = null; private timer: any = 0;
  private snaps: { acc: Account; changed: boolean; eq: number }[] = []; private userDirty = false; private initialLen = 0; private subs = new Set<() => void>();
  constructor(session: SimSession, private fetchFn: FetchFn) { this.session = session; }

  subscribe(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  private emit() { this.version++; this.subs.forEach(f => f()); }
  private step_() { return TF_SEC[this.session.tf]; }

  async init() {
    const s = this.session; const step = this.step_(); this.loading = true; this.error = null; this.emit();
    try {
      const resumeFrom = s.cursorTs != null ? s.cursorTs + step : s.startTs;
      const ctx = await this.fetchFn({ id: s.assetId, tf: s.tf, end: resumeFrom, limit: CONTEXT });
      this.visible = ctx.candles.filter(c => c.t < resumeFrom); this.buffer = []; this.nextStart = resumeFrom; this.atEnd = false; this.snaps = []; this.ended = false;
      await this.fill(true);
      if (!this.visible.length) { if (this.buffer.length) this.reveal(); else throw new Error("No historical data for this asset/date. Try another date or timeframe."); }
      this.initialLen = this.visible.length; this.record();
    } catch (e: any) { this.error = e?.message ?? "Failed to load data"; } finally { this.loading = false; this.emit(); }
  }
  private async fill(force = false) {
    if (this.atEnd && !force) return; if (this.fetching) return this.fetching;
    this.fetching = (async () => {
      try {
        const r = await this.fetchFn({ id: this.session.assetId, tf: this.session.tf, start: this.nextStart, limit: CHUNK });
        let cs = r.candles.filter(c => c.t >= this.nextStart); const end = this.session.endTs;
        if (end != null) { const before = cs.length; cs = cs.filter(c => c.t < end); if (cs.length < before) this.atEnd = true; }
        if (cs.length) this.nextStart = cs[cs.length - 1].t + this.step_();
        this.buffer.push(...cs); if (r.atEnd || !r.candles.length) this.atEnd = true;
      } catch (e: any) { this.error = e?.message ?? "Failed to load data"; this.pause(); } finally { this.fetching = null; }
    })();
    return this.fetching;
  }

  price() { return this.visible.length ? this.visible[this.visible.length - 1].c : null; }
  time() { return this.visible.length ? this.visible[this.visible.length - 1].t : 0; }
  ctx() { return { price: this.price() ?? 0, time: this.time() }; }

  /** Reveal exactly one candle (sync). Returns false if the buffer is empty. */
  private reveal(): boolean {
    const c = this.buffer.shift(); if (!c) return false;
    const before = this.session.account; const r = onCandle(before, c, this.session.assetId);
    this.visible.push(c); this.session.account = r.acc; this.session.cursorTs = c.t; this.userDirty = false;
    if (r.events.length) { this.log = [...r.events.map(e => `${new Date(c.t * 1000).toISOString().slice(0, 16).replace("T", " ")} ${e}`), ...this.log].slice(0, 30); }
    this.session.equity.push({ t: c.t, v: metrics(r.acc, c.c).equity }); if (this.session.equity.length > 20000) this.session.equity.splice(0, 5000);
    this.snaps.push({ acc: before, changed: r.events.length > 0, eq: this.session.equity.length - 1 }); if (this.snaps.length > MAX_SNAPS) this.snaps.shift();
    if (this.buffer.length < PREFETCH_AT && !this.atEnd) void this.fill().then(() => this.emit());
    return true;
  }
  private record() { const c = this.visible[this.visible.length - 1]; if (c && !this.session.equity.length) this.session.equity.push({ t: c.t, v: metrics(this.session.account, c.c).equity }); if (c && this.session.cursorTs == null) this.session.cursorTs = c.t; }

  async stepAsync(): Promise<boolean> {
    if (this.loading) return false;
    if (!this.buffer.length && !this.atEnd) await this.fill();
    if (!this.reveal()) { if (this.atEnd) { this.ended = true; this.pause(); this.emit(); } return false; }
    this.session.updatedAt = Date.now(); this.emit(); return true;
  }
  async jump(n: number) { for (let i = 0; i < Math.min(n, 5000); i++) { if (!(await this.stepAsync())) break; } }

  play() { if (this.playing || this.ended) return; this.playing = true; this.emit(); const loop = async () => { if (!this.playing) return; const ok = await this.stepAsync(); if (!this.playing) return; if (!ok) { this.pause(); return; } this.timer = setTimeout(loop, 1000 / (this.session.speed || 1)); }; loop(); }
  pause() { this.playing = false; clearTimeout(this.timer); this.emit(); }
  setSpeed(x: number) { this.session.speed = [1, 2, 5, 10].includes(x) ? x : 1; this.emit(); }

  /** Step back one candle. Allowed only when that candle changed nothing in the account and the user hasn't acted since (so history stays consistent). */
  canPrev(): boolean { const top = this.snaps[this.snaps.length - 1]; return !!top && this.visible.length > this.initialLen && !top.changed && !this.userDirty; }
  prev(): boolean {
    if (!this.canPrev()) return false; this.pause();
    const top = this.snaps.pop()!; const c = this.visible.pop()!; this.buffer.unshift(c); this.session.account = top.acc; this.session.equity.length = Math.min(this.session.equity.length, top.eq);
    this.session.cursorTs = this.time(); this.emit(); return true;
  }
  /** Re-run from the original start (account reset). */
  async toStart() { this.pause(); const s = this.session; s.cursorTs = null; s.account = { ...s.account, balance: s.account.initial, positions: [], orders: [], trades: [], seq: 0, realizedFees: 0 }; s.equity = []; this.log = []; await this.init(); }

  /* ---- trading actions (always at the last visible close) ---- */
  private apply(r: { acc: Account; error?: string; events: string[] }) { if (r.error) return r.error; this.session.account = r.acc; this.userDirty = true; this.session.updatedAt = Date.now(); this.emit(); return null; }
  place(o: OrderInput) { return this.apply(placeOrder(this.session.account, o, this.ctx(), this.session.assetId)); }
  cancel(id: string) { return this.apply(cancelOrder(this.session.account, id)); }
  close(id: string) { return this.apply(closePositionManual(this.session.account, id, this.ctx(), this.session.assetId)); }
  editPos(id: string, sl: number | null, tp: number | null) { return this.apply(editPosition(this.session.account, id, sl, tp, this.ctx())); }
  editOrd(id: string, sl: number | null, tp: number | null) { return this.apply(editOrder(this.session.account, id, sl, tp)); }
  touch() { this.session.updatedAt = Date.now(); this.emit(); }
  dispose() { this.pause(); this.subs.clear(); }
}

import { test } from "node:test"; import assert from "node:assert/strict";
import { moveAfter, practiceHref, snapDay } from "../lib/events/move";
const D = 86400, base = 1_700_006_400 - (1_700_006_400 % D);
const day = (n: number, c: number) => ({ t: base + n * D, o: c, h: c, l: c, c, v: 1 });
const series = [100, 110, 121, 100, 90].map((c, n) => day(n, c));
test("moveAfter measures from the close before the event day to the close N days later", () => {
  const at = base + 2 * D + 3600; // during day 2
  const m1 = moveAfter(series, at, 1, 1e12)!; assert.equal(m1.from, 110); assert.equal(m1.to, 100); assert.ok(Math.abs(m1.pct - ((100 - 110) / 110) * 100) < 1e-9);
  const m2 = moveAfter(series, at, 2, 1e12)!; assert.equal(m2.to, 90);
});
test("moveAfter returns null without data before the event or after the window", () => {
  assert.equal(moveAfter(series, base + 1800, 1), null);           // no candle ended before the event
  assert.equal(moveAfter(series, base + 2 * D, 10), null);          // window not covered
});
test("snapDay and practiceHref", () => { assert.equal(snapDay(base + 5000), base); assert.equal(practiceHref("BTC", "2026-03-18T19:00:00Z"), "/simulator?asset=BTC&date=2026-03-18&tf=1h"); });

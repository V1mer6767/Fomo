import { test } from "node:test";
import assert from "node:assert/strict";
import { commandToTask, parseAllowedChats, sanitizeTelegramHtml, splitMessage, stripTags } from "../lib/agent/format";

test("sanitizeTelegramHtml keeps allowed tags and escapes the rest", () => {
  assert.equal(sanitizeTelegramHtml("<b>Fed</b> & <script>x</script>"), "<b>Fed</b> &amp; &lt;script&gt;x&lt;/script&gt;");
  assert.equal(sanitizeTelegramHtml('<a href="https://a.com/x?a=1&b=2">src</a>'), '<a href="https://a.com/x?a=1&amp;b=2">src</a>');
  assert.equal(sanitizeTelegramHtml('<a href="javascript:alert(1)">x</a>'), '&lt;a href="javascript:alert(1)"&gt;x</a>');
  assert.equal(sanitizeTelegramHtml("**важливо**"), "<b>важливо</b>");
  assert.equal(sanitizeTelegramHtml('<img src=x onerror=alert(1)>'), "&lt;img src=x onerror=alert(1)&gt;");
});
test("stripTags turns links into text (url)", () => {
  assert.equal(stripTags('<b>A</b> <a href="https://x.io">B</a> &amp;'), "A B (https://x.io) &");
});
test("splitMessage respects the limit and keeps everything", () => {
  const text = Array.from({ length: 40 }, (_, i) => `абзац ${i} ` + "x".repeat(150)).join("\n\n");
  const parts = splitMessage(text, 1000);
  assert.ok(parts.length > 1 && parts.every(p => p.length <= 1000));
  assert.equal(parts.join("\n\n").replace(/\s+/g, ""), text.replace(/\s+/g, ""));
  assert.ok(splitMessage("y".repeat(2500), 1000).every(p => p.length <= 1000));
});
test("parseAllowedChats and commands", () => {
  assert.deepEqual([...parseAllowedChats("123, -456 abc")], ["123", "-456"]);
  assert.equal(parseAllowedChats(undefined).size, 0);
  assert.equal(commandToTask("/start").reply, "help");
  assert.match(commandToTask("/top@MyBot").task!, /3 найважливіші/);
  assert.equal(commandToTask("що по біткоїну?").task, "що по біткоїну?");
});

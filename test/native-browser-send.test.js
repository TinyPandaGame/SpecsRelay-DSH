import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { buildDeepSeekSendExpression } from "../lib/native-browser.js";
const url = "https://chat.deepseek.com/a/chat/s/example";
const marker = "【SpecsRelay test】";
const text = marker + "\n中文 + code `test`";
function page({ editable = false, corrupt = false, retry = false, disabledTicks = 0, noButton = false, draft = "", already = false, ack = true, changedUrl = false } = {}) {
  let ticks = 0, writes = 0, clicks = 0, content = draft, sent = already, commandCalls = 0;
  const events = [];
  class Textarea { set value(value) { writes++; content = corrupt || (retry && writes === 1) ? "wrong" : value; } get value() { return content; } }
  const editor = editable ? { tagName: "DIV", get innerText() { return content; } } : Object.assign(new Textarea(), { tagName: "TEXTAREA" });
  editor.focus = () => {};
  editor.dispatchEvent = event => events.push(event.type);
  // An instance setter would bypass React's native change tracking: never use it.
  if (!editable) Object.defineProperty(editor, "value", { get: () => content, set: () => assert.fail("instance setter") });
  const button = { get disabled() { return ticks < disabledTicks; }, getClientRects: () => [1],
    getAttribute: name => name === "data-testid" ? "send-button" : null, textContent: "",
    click: () => { clicks++; sent = ack; content = ""; } };
  const unrelated = { ...button, getAttribute: () => null, textContent: "附件", click: () => assert.fail("wrong button") };
  editor.parentElement = { querySelectorAll: () => [unrelated] };
  const document = {
    querySelector: selector => selector === (editable ? "[contenteditable='true']" : "textarea[placeholder*='DeepSeek']") ? editor : null,
    querySelectorAll: selector => selector === "[data-virtual-list-item-key]"
      ? (sent ? [{ innerText: text, querySelector: () => null }] : [])
      : selector === "[data-testid='send-button']" && !noButton ? [button] : [],
    getSelection: () => ({ removeAllRanges() {}, addRange() {} }),
    createRange: () => ({ selectNodeContents(node) { assert.equal(node, editor); } }),
    execCommand: (command, ui, value) => { commandCalls++; assert.equal(command, "insertText"); assert.equal(ui, false); content = corrupt ? "wrong" : value; return true; }
  };
  const location = { href: url };
  return { run: () => runInNewContext(buildDeepSeekSendExpression({ text, expectedUrl: url, marker }), {
    document, location, URL, HTMLTextAreaElement: Textarea, Event: class { constructor(type) { this.type = type; } },
    setTimeout: callback => { ticks++; if (changedUrl) location.href = url + "-other"; callback(); }
  }), state: () => ({ writes, clicks, events, commandCalls, content }) };
}
test("textarea uses native setter, emits both events and waits for fallback submit selector", async () => {
  const app = page({ disabledTicks: 4 });
  assert.equal((await app.run()).sent, true);
  assert.deepEqual(app.state().events, ["input", "change"]);
  assert.equal(app.state().writes, 1);
  assert.equal(app.state().clicks, 1);
});
test("contenteditable inserts through execCommand and verifies content", async () => {
  const app = page({ editable: true });
  assert.equal((await app.run()).sent, true);
  assert.equal(app.state().commandCalls, 1);
});
test("one failed write retries, persistent mismatches never click", async () => {
  const retry = page({ retry: true }); await retry.run(); assert.equal(retry.state().writes, 2);
  for (const editable of [true, false]) {
    const app = page({ corrupt: true, editable });
    await assert.rejects(app.run(), /不一致/);
    assert.equal(app.state().clicks, 0);
  }
});
test("drafts, navigation, unavailable buttons and missing acknowledgments fail safely", async () => {
  for (const [options, expected] of [[{ draft: "my draft" }, /草稿/], [{ changedUrl: true }, /原对话/],
    [{ noButton: true }, /按钮不可用/], [{ disabledTicks: 1000 }, /按钮不可用/], [{ ack: false }, /未确认/]]) {
    const app = page(options); await assert.rejects(app.run(), expected);
    assert.equal(app.state().clicks, options.ack === false ? 1 : 0);
    if (options.draft) assert.equal(app.state().content, options.draft);
  }
});
test("an already delivered marker is never sent twice", async () => {
  const app = page({ already: true });
  assert.equal((await app.run()).alreadySent, true);
  assert.equal(app.state().clicks, 0);
});

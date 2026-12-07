import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
function* elements(node) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const item of node) yield* elements(item); return; }
  yield node;
  for (const child of node.children || []) yield* elements(child);
}
async function harness({ failWeb = false, approval = false } = {}) {
  const source = await readFile(new URL("../client-native.js", import.meta.url), "utf8");
  const slots = new Map(), states = [], refs = [], requests = [], timers = new Map();
  let timerId = 0;
  let plugin, phase = "shortcut", cursor = 0, refCursor = 0, steps = 0;
  const handoff = { title: "test", objective: "notes", open_questions: [], ready_for_execution: false };
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState(initial) {
      if (phase === "shortcut") return [true, () => {}];
      const id = cursor++;
      if (!(id in states)) states[id] = initial === "starting" ? "ready" : initial;
      return [states[id], value => { states[id] = typeof value === "function" ? value(states[id]) : value; }];
    },
    useRef() { const id = refCursor++; return refs[id] ??= { current: null }; },
    useMemo: read => read(), useEffect() {}, useSyncExternalStore: (_subscribe, read) => read()
  };
  runInNewContext(source, {
    URLSearchParams, AbortSignal, setTimeout: callback => { callback(); },
    setInterval: (callback, ms) => { assert.equal(ms, 20000); timers.set(++timerId, callback); return timerId; },
    clearInterval: id => timers.delete(id),
    window: { location: { search: "?dsh-desktop-mode=compatibility&dsh-desktop-platform=darwin" } },
    fetch: async (url, options = {}) => {
      const body = options.body ? JSON.parse(options.body) : {};
      requests.push({ url, body, options });
      let result;
      if (url.endsWith("/organizer-settings")) result = { settings: body };
      else if (url.endsWith("/browser/capture")) result = { item: { url: "https://chat.deepseek.com/a/chat/s/test", captureId: "c", transcript: "用户：做笔记工具", messageCount: 1 } };
      else if (url.endsWith("/web-organizer/start")) {
        if (failWeb) return { ok: false, json: async () => ({ error: "网页整理失败" }) };
        result = { runId: "run", sequence: 1, phase: "send", expression: "send" };
      } else if (url.endsWith("/web-organizer/step")) {
        result = approval && steps++ === 0
          ? { runId: "run", sequence: 2, phase: "approval", approvalId: "consent", projectPath: "/workspace", requests: [{ type: "read_file", path: "README.md" }] }
          : { done: true, handoff, provider: "DeepSeek 网页", model: "网页当前模型" };
      } else if (url.endsWith("/web-organizer/approve")) result = { done: true, handoff, provider: "DeepSeek 网页", model: "网页当前模型" };
      else if (url.endsWith("/organize")) result = { handoff, provider: "test", model: "test" };
      else result = {};
      return { ok: true, json: async () => result };
    },
    globalThis: { __ModuleLoader__: { load: ({ factory }) => {
      plugin = factory(name => name === "react" ? react : { Button: "button" });
    } } }
  });
  plugin.apply({ effect: run => run(), slots: {
    inject: (_slot, register) => register(), register: (options, component) => slots.set(`${options.name}/${options.id}`, { options, component })
  } });
  const shortcut = slots.get("sidebar.footer.action/specsrelay-deepseek");
  const tree = shortcut.component({ ...shortcut.options.inject(), useSessions: select => select({ current: "s", byId: { s: { cwd: "/workspace" } } }) });
  const view = [...elements(tree)].find(node => node.type?.name === "SpecsRelayDeepSeekView");
  phase = "view"; refs.length = 0;
  const render = () => { cursor = 0; refCursor = 0; return [...elements(view.type(view.props))]; };
  const button = text => render().find(node => node.type === "button" && node.children.includes(text));
  const mode = () => render().find(node => node.props?.["aria-label"] === "整理方式");
  return { requests, render, button, mode, timers };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
test("web selection uses only page routes; failure requires explicit API fallback click", async () => {
  const app = await harness({ failWeb: true });
  await app.mode().props.onChange({ target: { value: "web" } });
  assert.equal(app.mode().props.value, "web");
  await app.button("整理当前对话").props.onClick(); await tick();
  assert.equal(app.requests.filter(item => item.url.endsWith("/organize")).length, 0);
  const fallback = app.button("改用 DSH 模型整理（调用 API）"); assert.ok(fallback);
  await fallback.props.onClick(); await tick();
  assert.equal(app.requests.filter(item => item.url.endsWith("/organize")).length, 1);
});
for (const approved of [true, false]) test(`local context ${approved ? "approval" : "denial"} requires an actual button action`, async () => {
  const app = await harness({ approval: true });
  await app.mode().props.onChange({ target: { value: "web" } });
  const pending = app.button("整理当前对话").props.onClick(); await tick();
  assert.equal(app.requests.filter(item => item.url.endsWith("/web-organizer/approve")).length, 0);
  assert.ok(app.render().some(node => node.children?.includes("读取文件：README.md")));
  assert.equal(app.timers.size, 1);
  for (const heartbeat of app.timers.values()) heartbeat();
  await tick();
  assert.equal(app.requests.filter(item => item.url.endsWith("/web-organizer/heartbeat")).length, 1);
  assert.equal(app.requests.filter(item => item.url.endsWith("/web-organizer/approve")).length, 0);
  app.button(approved ? "确认读取并回发" : "拒绝读取").props.onClick();
  await pending; await tick();
  const calls = app.requests.filter(item => item.url.endsWith("/web-organizer/approve"));
  assert.equal(app.timers.size, 0);
  assert.equal(calls.length, 1); assert.equal(calls[0].body.confirmed, approved);
  assert.equal(calls[0].body.approvalId, "consent");
  assert.equal(app.requests.filter(item => item.url.endsWith("/organize")).length, 0);
});

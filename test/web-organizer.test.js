import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { createWebOrganizer, organizerSettings, buildReplyProbeExpression } from "../lib/web-organizer.js";
import { createDesktopBrowserHost } from "../lib/native-browser.js";
const url = "https://chat.deepseek.com/a/chat/s/test";
const handoff = { ...JSON.parse(await readFile(new URL("fixtures/long-conversation-handoff.json", import.meta.url))), open_questions: [], ready_for_execution: true };
function harness(official = true) {
  let time = 0, project = "/project", pending;
  const expressions = [];
  const capture = { url, messages: [{ role: "user", content: "做离线笔记" }] };
  const browser = createDesktopBrowserHost({ register: () => ({
    evaluate: async expression => { expressions.push(expression); return pending ?? capture; }
  }) });
  const service = createWebOrganizer({ browser, loadSkill: async () => ({ content: "TEST_SKILL_RULES" }),
    sourcePrompt: (_text, request) => JSON.stringify(request.previousHandoff), sessionProject: () => project, now: () => time });
  const start = (extra = {}) => service.start({ sessionId: "s", ...(official ? { capture } : {}), ...extra });
  const step = (action, result) => { pending = result; return service.step({ sessionId: "s", runId: action.runId, sequence: action.sequence, ...(official ? { result } : {}) }); };
  const response = async (action, content, overrides = {}) => {
    const marker = action.expression.match(/【SpecsRelay 整理 [a-f0-9-]+】/)[0];
    action = await step(action, { url, sent: true });
    const probe = { url, markerFound: true, reply: content, streaming: false, completed: true, ...overrides };
    action = await step(action, probe);
    time += 2100;
    action = await step(action, probe);
    if (action.phase !== "capture") return action;
    return step(action, { url, messages: [...capture.messages,
      { role: "user", content: marker }, { role: "assistant", content }] });
  };
  return { service, start, step, response, expressions, project: value => { project = value; }, advance: ms => { time += ms; } };
}
for (const official of [true, false]) test(`${official ? "official" : "native"} webpage organizes with skill, JSON and no API dependency`, async () => {
  const app = harness(official);
  const start = await app.start();
  assert.match(start.expression, /TEST_SKILL_RULES/);
  assert.match(start.expression, /schema_version/);
  const result = await app.response(start, "```json\n" + JSON.stringify(handoff) + "\n```");
  assert.equal(result.done, true);
  assert.deepEqual(result.handoff, handoff);
  if (!official) assert.ok(app.expressions.some(expression => expression.includes("SWEEP_ATTEMPTS")));
});
test("web format repairs stop after exactly two attempts and only offer API fallback", async () => {
  const app = harness();
  let step = await app.start();
  for (let i = 0; i < 2; i++) {
    step = await app.response(step, "invalid JSON");
    assert.equal(step.phase, "send");
    assert.match(step.expression, /Validation problems/);
  }
  await assert.rejects(app.response(step, "invalid JSON"), /两轮修正/);
  assert.equal((await app.start()).phase, "send");
});
test("unresolved user questions are accepted for clarification without format repair", async () => {
  const app = harness();
  const result = await app.response(await app.start(), JSON.stringify({ ...handoff,
    open_questions: ["需要同步吗？"], ready_for_execution: false }));
  assert.equal(result.requiresClarification, true);
});
test("does not capture streaming, stale, unfinished or paused answers", async () => {
  for (const overrides of [{ streaming: true }, { completed: false }, { markerFound: false }]) {
    const app = harness();
    const step = await app.response(await app.start(), JSON.stringify(handoff), overrides);
    assert.equal(step.phase, "wait");
    app.advance(181000);
    await assert.rejects(app.step(step, { url, ...overrides }), /超时/);
  }
});
test("rejects changed chats/projects, duplicate steps and expired/cancelled runs", async () => {
  let app = harness(), start = await app.start();
  await assert.rejects(app.start(), /已有网页整理/);
  await assert.rejects(app.step(start, { url: url + "-other", sent: true }), /对话已变化/);
  app = harness(); start = await app.start(); app.project("/other");
  await assert.rejects(app.step(start, { url, sent: true }), /项目已变化/);
  app = harness(); start = await app.start(); await app.step(start, { url, sent: true });
  await assert.rejects(app.step(start, { url, sent: true }), /步骤已变化/);
  app.service.cancel({ runId: start.runId, sessionId: "s" });
  await assert.rejects(app.step(start, {}), /已失效/);
  app = harness(); start = await app.start(); app.advance(600001);
  await assert.rejects(app.step(start, {}), /已失效/);
});
test("settings default to DSH and reject unsupported modes", () => {
  assert.deepEqual(organizerSettings(), { mode: "dsh" });
  assert.deepEqual(organizerSettings({ mode: "web" }), { mode: "web" });
  assert.throws(() => organizerSettings({ mode: "automatic" }), /无效/);
});
test("probe uses the final assistant turn and explicit completion controls", () => {
  const copy = { getClientRects: () => [1], getAttribute: () => "copy", textContent: "" };
  const user = { innerText: "marker", querySelector: () => null };
  const answer = { innerText: "answer" };
  const last = { querySelector: () => answer, querySelectorAll: () => [copy] };
  const result = runInNewContext(buildReplyProbeExpression("marker"), { location: { href: url }, document: {
    querySelectorAll: selector => selector.includes("virtual-list") ? [user, last] : [copy], querySelector: () => null
  } });
  assert.equal(result.completed, true);
  assert.equal(result.markerFound, true);
  assert.equal(result.reply, "answer");
});

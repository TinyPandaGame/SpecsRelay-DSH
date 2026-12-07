import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { createWebOrganizer, organizerSettings, buildReplyProbeExpression, isWebOrganizerRequestAllowed } from "../lib/web-organizer.js";
import { createDesktopBrowserHost } from "../lib/native-browser.js";
import { composerFixture } from "./fixtures/composer.js";
const url = "https://chat.deepseek.com/a/chat/s/test";
const handoff = { ...JSON.parse(await readFile(new URL("fixtures/long-conversation-handoff.json", import.meta.url))), open_questions: [], ready_for_execution: true };
function harness(official = true, readContext, options = {}) {
  let time = 0, project = "/project", pending;
  const expressions = [];
  const capture = { url, messages: [{ role: "user", content: "做离线笔记" }] };
  const browser = createDesktopBrowserHost({ register: () => ({
    evaluate: async expression => { expressions.push(expression); return pending ?? capture; }
  }) });
  const service = createWebOrganizer({ browser, loadSkill: async () => ({ content: "TEST_SKILL_RULES" }),
    sourcePrompt: (text, request) => text + JSON.stringify(request.previousHandoff), sessionProject: () => project, now: () => time, readContext, ...options });
  const start = (extra = {}) => service.start({ sessionId: "s", ...(official ? { capture } : {}), ...extra });
  const step = (action, result) => { pending = result; return service.step({ sessionId: "s", runId: action.runId, sequence: action.sequence, ...(official ? { result } : {}) }); };
  const response = async (action, content, overrides = {}) => {
    const marker = action.expression.match(/【SpecsRelay 整理 [a-f0-9-]+】/)[0];
    action = await step(action, { url, sent: true });
    const probe = { url, markerFound: true, reply: content, streaming: false, completed: true, sendReady: true, ...overrides };
    action = await step(action, probe);
    time += 4100;
    action = await step(action, probe);
    if (action.phase !== "capture") return action;
    action = await step(action, { url, messages: [...capture.messages,
      { role: "user", content: marker }, { role: "assistant", content }] });
    assert.equal(action.phase, "verify");
    return step(action, probe);
  };
  return { service, start, step, response, expressions, setPage: value => { pending = value; }, project: value => { project = value; }, advance: ms => { time += ms; } };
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
    for (let index = 0; index < 4; index++) { app.advance(46000); app.service.heartbeat({ ...step, sessionId: "s" }); }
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
test("probe excludes early code copy and requires the last turn's own toolbar", () => {
  for (const codeOnly of [true, false]) for (const stop of [true, false]) {
    const editor = {};
    composerFixture(editor, { stop });
    const copy = { getClientRects: () => [1], getAttribute: () => "copy", textContent: "", closest: () => null };
    const codeCopy = { ...copy, closest: () => ({}) };
    const user = { innerText: "marker", querySelector: () => null };
    const answer = { innerText: "answer", contains: node => node === codeCopy };
    const last = { querySelector: () => answer, querySelectorAll: () => codeOnly ? [codeCopy] : [codeCopy, copy] };
    const result = runInNewContext(buildReplyProbeExpression("marker"), { location: { href: url }, document: {
      querySelectorAll: selector => selector.includes("virtual-list") ? [user, last] : [], querySelector: () => editor
    } });
    assert.equal(result.completed, !codeOnly);
    assert.equal(result.sendReady, !stop);
    assert.equal(result.streaming, stop);
    assert.equal(result.markerFound, true);
    assert.equal(result.reply, "answer");
  }
});
test("long generation pauses and disabled send never satisfy stability", async () => {
  for (const state of [{ streaming: true, sendReady: false }, { streaming: false, sendReady: false }, { completed: false }]) {
    const app = harness();
    let action = await app.step(await app.start(), { url, sent: true });
    const probe = { url, markerFound: true, reply: "unchanged code", completed: true, streaming: false, sendReady: true, ...state };
    action = await app.step(action, probe); app.advance(12000);
    action = await app.step(action, probe);
    assert.equal(action.phase, "wait");
    const final = { ...probe, streaming: false, sendReady: true, completed: true };
    action = await app.step(action, final); app.advance(3999);
    action = await app.step(action, final); assert.equal(action.phase, "wait");
    app.advance(1); assert.equal((await app.step(action, final)).phase, "capture");
  }
});
test("stability window is configurable with a four second minimum", async () => {
  assert.throws(() => harness(true, undefined, { stableWindowMs: 3999 }), /4000/);
  const app = harness(true, undefined, { stableWindowMs: 6000 });
  let action = await app.response(await app.start(), JSON.stringify(handoff));
  assert.equal(action.phase, "wait"); app.advance(1900);
  assert.equal((await app.step(action, { url, markerFound: true, reply: JSON.stringify(handoff), streaming: false, completed: true, sendReady: true })).phase, "capture");
});

for (const official of [true, false]) test(`${official ? "official" : "native"} local requests pause until matching user confirmation`, async () => {
  let reads = 0;
  const app = harness(official, async (root, requests, options) => {
    reads++; assert.equal(root, "/project"); assert.equal(options.confirmed, true);
    return [{ ...requests[0], content: "safe project facts" }];
  });
  const content = '<specsrelay-request type="read_file" path="README.md"/>';
  const approval = await app.response(await app.start(), content);
  assert.equal(approval.phase, "approval"); assert.equal(reads, 0);
  await assert.rejects(app.step(approval, {}), /必须先/);
  await assert.rejects(app.service.approve({ ...approval, sessionId: "s", approvalId: "wrong", confirmed: true }), /确认已失效/);
  assert.equal(reads, 0);
  const probe = { url, markerFound: true, reply: content, streaming: false, completed: true, sendReady: true };
  app.setPage(probe);
  const sent = await app.service.approve({ ...approval, sessionId: "s", confirmed: true, probe });
  assert.equal(reads, 1); assert.match(sent.expression, /safe project facts/);
  await assert.rejects(app.service.approve({ ...approval, sessionId: "s", confirmed: true, probe }), /确认已失效/);
  assert.equal(reads, 1);
});
test("denial, changed page and expired consent never read files", async () => {
  for (const mode of ["deny", "changed", "expired"]) {
    let reads = 0;
    const app = harness(true, async () => { reads++; return []; });
    const content = '<specsrelay-request type="list_dir" path="src"/>';
    const approval = await app.response(await app.start(), content);
    const request = { ...approval, sessionId: "s", confirmed: mode !== "deny",
      probe: { url: mode === "changed" ? url + "-other" : url, markerFound: true, reply: content, streaming: false, completed: true, sendReady: true } };
    if (mode === "expired") app.advance(600001);
    if (mode === "deny") assert.match((await app.service.approve(request)).expression, /未执行读取/);
    else await assert.rejects(app.service.approve(request));
    assert.equal(reads, 0);
  }
});

test("web origins cannot bypass consent routes by using a loopback socket", () => {
  const req = (headers) => ({ method: "POST", socket: { remoteAddress: "127.0.0.1" }, headers: { "content-type": "application/json", host: "127.0.0.1:43120", ...headers } });
  for (const origin of ["https://chat.deepseek.com", "https://evil.example", "null", "dsh-app://evil"]) assert.equal(isWebOrganizerRequestAllowed(req({ origin })), false);
  assert.equal(isWebOrganizerRequestAllowed(req({ origin: "dsh-app://app", "sec-fetch-site": "cross-site" })), true);
  assert.equal(isWebOrganizerRequestAllowed(req({ origin: "http://127.0.0.1:43120", "sec-fetch-site": "same-origin" })), true);
  assert.equal(isWebOrganizerRequestAllowed(req({ "content-type": "text/plain" })), false);
});

test("valid Specs may describe the read protocol without requesting local access", async () => {
  const app = harness(true, async () => assert.fail("no read requested"));
  const result = await app.response(await app.start(), JSON.stringify({ ...handoff,
    context: '支持 <specsrelay-request type="read_file" path="README.md"/> 协议' }));
  assert.equal(result.done, true);
});

test("structured capture may remove toolbar labels, but a changing post-capture probe is rejected", async () => {
  for (const changed of [false, true]) {
    const app = harness();
    let action = await app.start();
    const marker = action.expression.match(/【SpecsRelay 整理 [a-f0-9-]+】/)[0];
    action = await app.step(action, { url, sent: true });
    const content = JSON.stringify(handoff);
    const probe = { url, markerFound: true, streaming: false, completed: true, sendReady: true, reply: "JSON\n复制\n" + content };
    action = await app.step(action, probe); app.advance(4100); action = await app.step(action, probe);
    action = await app.step(action, { url, messages: [{ role: "user", content: marker }, { role: "assistant", content: "```json\n" + content + "\n```" }] });
    if (changed) await assert.rejects(app.step(action, { ...probe, reply: content + "changed" }), /抓取期间/);
    else assert.equal((await app.step(action, probe)).done, true);
  }
});

test("another web organization sends only clean source, not earlier local returns", async () => {
  const app = harness();
  const action = await app.start({ capture: { url, messages: [
    { role: "user", content: "要求离线" },
    { role: "user", content: "【SpecsRelay 整理 previous】\nFILE_PRIVATE_CONTENT" },
    { role: "assistant", content: "JSON_PRIVATE_CONTENT" },
    { role: "user", content: "另外支持导出" }
  ] } });
  assert.match(action.expression, /要求离线/); assert.match(action.expression, /另外支持导出/);
  assert.doesNotMatch(action.expression, /FILE_PRIVATE_CONTENT|JSON_PRIVATE_CONTENT/);
});

test("confirmation wait with heartbeats is excluded from step deadlines", async () => {
  let reads = 0;
  const app = harness(true, async () => { reads++; return [{ content: "facts" }]; });
  const content = '<specsrelay-request type="read_file" path="README.md"/>';
  const approval = await app.response(await app.start(), content);
  for (let minute = 0; minute < 20; minute++) {
    app.advance(50000); app.service.heartbeat({ ...approval, sessionId: "s" });
  }
  assert.equal(reads, 0);
  const send = await app.service.approve({ ...approval, sessionId: "s", confirmed: true,
    probe: { url, reply: content, markerFound: true, streaming: false, completed: true, sendReady: true } });
  assert.equal(send.phase, "send"); assert.equal(reads, 1);
  assert.equal((await app.response(send, JSON.stringify(handoff))).done, true);
});
test("disconnected leases release automatically and stale heartbeats/consents cannot revive them", async () => {
  let sweep, cleared = false, reads = 0;
  const app = harness(true, async () => { reads++; }, { schedule: callback => { sweep = callback; return 7; }, unschedule: timer => { assert.equal(timer, 7); cleared = true; } });
  const approval = await app.response(await app.start(), '<specsrelay-request type="list_dir" path="src"/>');
  app.advance(60001); sweep();
  assert.throws(() => app.service.heartbeat({ ...approval, sessionId: "s" }), /失效/);
  const next = await app.start();
  await assert.rejects(app.service.approve({ ...approval, sessionId: "s", confirmed: true }), /失效/);
  assert.throws(() => app.service.heartbeat({ ...next, sessionId: "other" }), /失效/);
  assert.equal(reads, 0);
  assert.equal(app.service.heartbeat({ ...next, sessionId: "s" }).alive, true);
  app.service.dispose(); assert.equal(cleared, true);
});

test("slightly malformed context tags enter bounded repair, never consent or reading", async () => {
  for (const content of ["<specsrelay-request type='read_file' path='README.md'/>",
    '先看文件：<specsrelay-request type="read_file" path="README.md"/> 谢谢']) {
    const app = harness(true, async () => assert.fail("must not read"));
    let action = await app.start();
    for (let round = 0; round < 2; round++) {
      action = await app.response(action, content);
      assert.equal(action.phase, "send"); assert.match(action.expression, /双引号/);
    }
    await assert.rejects(app.response(action, content), /两轮修正/);
  }
});
test("fourth read round requests the final handoff without a fourth consent/read", async () => {
  let reads = 0;
  const app = harness(true, async () => { reads++; return [{ content: "facts" }]; });
  const content = '<specsrelay-request type="read_file" path="README.md"/>';
  let action = await app.start();
  for (let round = 0; round < 3; round++) {
    const approval = await app.response(action, content);
    assert.equal(approval.phase, "approval");
    action = await app.service.approve({ ...approval, sessionId: "s", confirmed: true,
      probe: { url, reply: content, markerFound: true, completed: true, sendReady: true, streaming: false } });
  }
  action = await app.response(action, content);
  assert.equal(action.phase, "send"); assert.match(action.expression, /最终完整 Handoff/); assert.equal(reads, 3);
  assert.equal((await app.response(action, JSON.stringify(handoff))).done, true);
});

test("rounded path stop icons and disabled send controls remain generating", () => {
  for (const options of [{ stop: true, roundedStop: true }, { disabled: () => true }]) {
    const editor = {}; composerFixture(editor, options);
    const result = runInNewContext(buildReplyProbeExpression("marker"), { location: { href: url }, document: {
      querySelector: () => editor, querySelectorAll: () => []
    } });
    assert.equal(result.streaming, true); assert.equal(result.sendReady, false);
  }
});

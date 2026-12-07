import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { apply, PROTOCOL_VERSION, PLUGIN_VERSION } from "../index.js";
const fixture = JSON.parse(await readFile(new URL("./fixtures/long-conversation-handoff.json", import.meta.url), "utf8"));

test("0.12 keeps descriptor/protocol/ingress and original organizer routes working", async (t) => {
  const home = await mkdtemp(path.join(tmpdir(), "specsrelay-protocol-"));
  const previous = process.env.SPECSRELAY_HOME;
  process.env.SPECSRELAY_HOME = home;
  const routes = new Map(), disposers = [];
  let registered, apiCalls = 0;
  t.after(async () => {
    for (const dispose of disposers.reverse()) await dispose();
    if (previous === undefined) delete process.env.SPECSRELAY_HOME; else process.env.SPECSRELAY_HOME = previous;
    await rm(home, { recursive: true, force: true });
  });
  await apply({
    effect(run) { const dispose = run(); if (typeof dispose === "function") disposers.push(dispose); },
    skills: { register(value) { registered = value; }, get: async () => registered },
    agents: { get: () => ({ status: "idle", session: { header: { cwd: home } }, options: { provider: "test", model: "test" } }) },
    llm: { listProviders: () => [{ id: "test" }], async *stream() { apiCalls++; yield { type: "text-delta", index: 0, text: JSON.stringify(fixture) }; yield { type: "finish", reason: "stop" }; } },
    get() {}, inject() {}, on() { return () => {}; },
    webServer: { register(route) { routes.set(route.path, route.handler); return () => routes.delete(route.path); } }
  });
  const descriptorFile = path.join(home, "dsh-deepseek-bridge.json");
  const descriptor = JSON.parse(await readFile(descriptorFile, "utf8"));
  assert.equal(descriptor.protocolVersion, 1); assert.equal(PROTOCOL_VERSION, 1);
  assert.equal(descriptor.pluginVersion, "0.12.1"); assert.equal(PLUGIN_VERSION, "0.12.1");
  assert.deepEqual(Object.keys(descriptor).sort(), ["protocolVersion", "pluginVersion", "product", "host", "port", "token", "pid", "createdAt"].sort());
  assert.match(descriptor.token, /^[a-f0-9]{64}$/);
  if (process.platform !== "win32") assert.equal((await stat(descriptorFile)).mode & 0o777, 0o600);
  const request = async (route, body, method = "POST", headers = {}) => {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, { method, url: route, socket: { remoteAddress: "127.0.0.1" }, headers: { "content-type": "application/json", host: "127.0.0.1:43120", ...headers } });
    let status, text;
    await routes.get(`/specsrelay/v1/${route}`)(req, { writeHead(code) { status = code; }, end(value) { text = value; }, setHeader() {} });
    return { status, data: JSON.parse(text) };
  };
  assert.equal((await request("organizer-settings", null, "GET")).data.settings.mode, "dsh");
  assert.equal((await request("organizer-settings", { mode: "web" }, "PUT")).status, 200);
  assert.equal((await request("organizer-settings", null, "GET")).data.settings.mode, "web");
  assert.equal((await request("organizer-settings", { mode: "auto" }, "PUT")).status, 400);
  for (const operation of ["start", "step", "approve", "cancel", "heartbeat"]) {
    assert.equal((await request(`web-organizer/${operation}`, {}, "POST", { origin: "https://chat.deepseek.com" })).status, 403);
    assert.equal((await request(`web-organizer/${operation}`, null, "GET")).status, 405);
  }
  const capture = { url: "https://chat.deepseek.com/a/chat/s/test", messages: [{ role: "user", content: "做离线笔记" }] };
  const started = await request("web-organizer/start", { sessionId: "s", capture }, "POST", { origin: "dsh-app://app" });
  assert.equal(started.status, 200); assert.equal(apiCalls, 0);
  assert.equal((await request("web-organizer/heartbeat", { sessionId: "s", runId: started.data.runId })).status, 200);
  assert.equal((await request("web-organizer/heartbeat", { sessionId: "other", runId: started.data.runId })).status, 400);
  const recaptured = await request("browser/capture", { capture: { ...capture, messages: [...capture.messages,
    { role: "user", content: "【SpecsRelay 整理 older】\nLOCAL_RETURN_PRIVATE" },
    { role: "assistant", content: "AUTOMATION_JSON_PRIVATE" },
    { role: "user", content: "Export support" }] } });
  assert.equal(recaptured.status, 200);
  assert.match(recaptured.data.item.transcript, /Export support/);
  assert.doesNotMatch(JSON.stringify(recaptured.data), /LOCAL_RETURN_PRIVATE|AUTOMATION_JSON_PRIVATE/);
  assert.equal((await request("web-organizer/approve", { sessionId: "s", runId: started.data.runId, confirmed: true })).status, 400);
  await request("web-organizer/cancel", { sessionId: "s", runId: started.data.runId });
  assert.equal((await request("organize", { sessionId: "s", text: "做离线笔记" })).status, 200);
  assert.equal(apiCalls, 1);
  const postIngress = (route, body, authorized = true) => fetch(`http://${descriptor.host}:${descriptor.port}${route}`, {
    method: "POST", headers: { "content-type": "application/json", ...(authorized ? { authorization: `Bearer ${descriptor.token}` } : {}) }, body: JSON.stringify(body)
  });
  const base = { protocolVersion: 1, focus: "deepseek", source: { product: "SpecsRelay", version: "test" } };
  const incomingCapture = { ...base, requestId: "capture-1", conversation: { captureId: "capture-1", capturedAt: new Date().toISOString(), title: "测试", url: capture.url, messageCount: 1, transcript: "用户：做离线笔记" } };
  assert.equal((await postIngress("/v1/captures", incomingCapture, false)).status, 401);
  assert.equal((await postIngress("/v1/captures", { ...incomingCapture, protocolVersion: 2 })).status, 400);
  assert.equal((await postIngress("/v1/captures", incomingCapture)).status, 202);
  assert.equal((await request("captures/latest", null, "GET")).data.item.requestId, "capture-1");
  const incomingHandoff = { ...base, projectPath: home, prompt: "按已确认需求执行", relayEnvelope: { relay_id: "handoff-1", payload_profile: "coding_requirement@1", payload: fixture } };
  assert.equal((await postIngress("/v1/handoffs", incomingHandoff, false)).status, 401);
  assert.equal((await postIngress("/v1/handoffs", incomingHandoff)).status, 202);
  assert.equal((await request("handoffs/latest", null, "GET")).data.item.handoffId, "handoff-1");
});

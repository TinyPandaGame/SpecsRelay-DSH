import assert from "node:assert/strict";
import test from "node:test";
import { compactContinuationInput, compactContinuationPacket, continuationTranscript } from "../lib/continuation.js";
import { prepareContinuation } from "../index.js";
const code = "```js\n" + "console.log('example');\n".repeat(40) + "```";
const packet = { goal: "离线笔记", confirmed_decisions: ["只做离线", "只做离线"],
  completed: ["设计已确认\n" + code], in_progress: [], next_steps: ["核对本地实现", "核对本地实现"],
  open_questions: ["需要导出吗？", "需要导出吗？"], project_facts_to_verify: ["现有保存格式"] };
test("input removes long code and adjacent repeats but preserves roles, reversals and unresolved questions", () => {
  const original = `[user]\n只做离线\n\n只做离线\n\n${code}\n\n[assistant]\n建议联网\n\n[user]\n改为联网\n\n[user]\n撤回，仍只做离线\n\n[assistant]\n需要导出吗？`;
  const output = compactContinuationInput(original);
  assert.ok(output.length < original.length);
  assert.doesNotMatch(output, /console\.log/);
  assert.match(output, /已省略长代码块/);
  assert.match(output, /\[assistant\]\n建议联网/);
  assert.match(output, /改为联网[\s\S]*撤回，仍只做离线/);
  assert.match(output, /需要导出吗/);
  assert.equal(output.split("只做离线").length - 1, 2);
});
test("short code, multiline fences and incomplete blocks are handled without dropping following decisions", () => {
  assert.match(compactContinuationInput("[user]\n```js\nx()\n```\n保留结论"), /x\(\)/);
  assert.match(compactContinuationInput("[user]\n```js\n\nx()\n\nx()\n\n```\n决定 B"), /x\(\)\n\nx\(\)/);
  assert.match(compactContinuationInput("[user]\n```js\n未结束\n最终选择 B"), /最终选择 B/);
  assert.doesNotMatch(compactContinuationInput("[user]\n~~~~\n" + "data\n".repeat(20) + "~~~~\n决定 A"), /data/);
  assert.match(compactContinuationInput("[user]\n~~~~\n" + "data\n".repeat(20) + "~~~~\n决定 A"), /决定 A/);
});
test("final packet retains the existing fields, conclusions and questions without repeated facts or code", () => {
  const result = compactContinuationPacket(packet);
  assert.deepEqual(Object.keys(result), Object.keys(packet));
  assert.deepEqual(result.completed, ["设计已确认"]);
  assert.deepEqual(result.confirmed_decisions, ["只做离线"]);
  assert.deepEqual(result.open_questions, ["需要导出吗？"]);
});
test("prepareContinuation uses compact input and reports measured source/input/packet character counts", async () => {
  const messages = [{ role: "user", content: [{ type: "text", text: "只做离线\n\n只做离线\n\n" + code }] }];
  const original = continuationTranscript(messages);
  const calls = [];
  const ctx = {
    agents: { get: () => ({ status: "idle", options: { provider: "p", model: "m" }, session: {
      header: { cwd: "/project" }, deriveMessages: () => messages
    } }) },
    llm: { listProviders: () => [{ id: "p" }], resolveModelInfo: async () => ({ context: { contextWindow: 32000 } }),
      async *stream(call) { calls.push(call); yield { type: "text-delta", index: 0, text: JSON.stringify(packet) }; yield { type: "finish", reason: "stop" }; } },
    get() {}
  };
  const result = await prepareContinuation(ctx, { sessionId: "source" });
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0].messages[0].content[0].text, /console\.log/);
  assert.equal(result.compression.beforeChars, original.length);
  assert.equal(result.compression.preparedChars, compactContinuationInput(original).length);
  assert.equal(result.compression.afterChars, JSON.stringify(result.packet).length);
  assert.ok(result.compression.afterChars < result.compression.beforeChars);
  assert.match(result.prompt, /接续字符数：原文/);
  assert.match(result.prompt, /先只读核对项目现状/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { HANDOFF_VERSION, HANDOFF_PROMPT, parseHandoff, parseHandoffResponse } from "../lib/handoff.js";
import { SPEC_CORE_POLICY } from "../lib/spec-policy.js";
const fixture = JSON.parse(await readFile(new URL("fixtures/handoff-parity.json", import.meta.url)));
test("shared policy is pinned to the Chrome parity baseline and included in the handoff prompt", async () => {
  assert.equal(createHash("sha256").update(await readFile(new URL("../lib/spec-policy.js", import.meta.url))).digest("hex"), fixture.policySha256);
  assert.ok(HANDOFF_PROMPT.includes(SPEC_CORE_POLICY));
  assert.match(HANDOFF_PROMPT, /Every source field you include must be a string/);
  assert.equal(HANDOFF_VERSION, "1.0");
});
test("Chrome golden contract covers source null removal, invalid values and question budgets", () => {
  for (const { input, response, legacy } of fixture.cases) {
    assert.deepEqual(parseHandoffResponse(input), response);
    assert.deepEqual(parseHandoffResponse("```json\n" + input + "\n```"), response);
    assert.deepEqual(parseHandoff(input), legacy);
  }
});
test("four organizer questions trigger repair while three remain clarification-only", () => {
  const base = JSON.parse(fixture.cases[0].input);
  for (const count of [3, 4]) {
    const result = parseHandoffResponse(JSON.stringify({ ...base, open_questions: Array.from({ length: count }, (_, i) => `question ${i}`), ready_for_execution: false }));
    assert.equal(result.errors.includes("open_questions must not contain more than 3 items."), count === 4);
  }
});

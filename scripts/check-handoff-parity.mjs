import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseHandoff, parseHandoffResponse } from "../lib/handoff.js";
const root = process.argv[2];
if (!root) throw new Error("Usage: node scripts/check-handoff-parity.mjs /path/to/SpecsRelay-Chrome");
const chrome = await import(pathToFileURL(resolve(root, "extension/lib/handoff.js")));
assert.equal(await readFile(new URL("../lib/spec-policy.js", import.meta.url), "utf8"), await readFile(resolve(root, "extension/lib/spec-policy.js"), "utf8"));
const fixture = JSON.parse(await readFile(new URL("../test/fixtures/handoff-parity.json", import.meta.url)));
for (const { input, response, legacy } of fixture.cases) {
  assert.deepEqual(chrome.parseHandoffResponse(input), response);
  assert.deepEqual(chrome.parseHandoff(input), legacy);
  assert.deepEqual(parseHandoffResponse(input), response);
  assert.deepEqual(parseHandoff(input), legacy);
}
console.log(`Live Chrome parity passed: policy bytes and ${fixture.cases.length} cases (organizer + legacy parsers).`);

import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile, symlink, link, rm, rename, opendir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseLocalContextRequests, readApprovedContext } from "../lib/local-context.js";
async function fixture(t) {
  const base = await mkdtemp(path.join(tmpdir(), "specsrelay-context-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = path.join(base, "project"); await mkdir(root);
  await writeFile(path.join(root, "README.md"), "项目说明\n只读上下文");
  await mkdir(path.join(root, "src")); await writeFile(path.join(root, "src", "app.js"), "export const name = 'app';");
  return { base, root };
}
const read = name => ({ type: "read_file", path: name });
const confirmed = { confirmed: true };
test("protocol accepts only bounded standalone tags, never examples or extra operations", () => {
  assert.deepEqual(parseLocalContextRequests('<specsrelay-request type="read_file" path="README.md"/>'), [read("README.md")]);
  assert.equal(parseLocalContextRequests('{"objective":"normal"}'), null);
  assert.throws(() => parseLocalContextRequests('Example: <specsrelay-request type="read_file" path="README.md"/>'), error => error.code === "LOCAL_CONTEXT_FORMAT");
  assert.equal(parseLocalContextRequests(JSON.stringify({ context: '<specsrelay-request type="read_file" path="README.md"/>' })), null);
  for (const text of [
    '<specsrelay-request type="exec" path="echo"/>',
    '<specsrelay-request type="read_file" path="README.md" approved="true"/>',
    '<specsrelay-request type="read_file" path="README.md"/>'.repeat(4)
  ]) assert.throws(() => parseLocalContextRequests(text), /无效/);
});
test("no confirmation means no filesystem access; approved file and directory are bounded", async (t) => {
  const { root } = await fixture(t);
  await assert.rejects(readApprovedContext("/does-not-exist", [read("README.md")]), /必须先/);
  await writeFile(path.join(root, ".env"), "TOP_SECRET");
  const result = await readApprovedContext(root, [read("README.md"), { type: "list_dir", path: "." }], confirmed);
  assert.equal(result[0].content, "项目说明\n只读上下文");
  assert.equal(result[1].content, "README.md\nsrc/");
});
test("rejects escapes, encoded paths, hidden directories and sensitive names", async (t) => {
  const { root } = await fixture(t);
  for (const name of ["../other", "/etc/passwd", "C:\\secret", "src/../../other", "%2e%2e/secret", "src//app.js", ".env", ".env.example", ".git/config", ".ssh/id_rsa", "secrets.json", "credentials.txt", "key.pem", "auth.key", "a\u0000.md"]) {
    await assert.rejects(readApprovedContext(root, [read(name)], confirmed), /无效|禁止/);
  }
});
test("rejects symlinks, symlink parents and hard links, including replacements after request creation", async (t) => {
  const { root, base } = await fixture(t);
  await writeFile(path.join(base, "outside.txt"), "outside");
  await symlink(path.join(base, "outside.txt"), path.join(root, "linked.txt"));
  await symlink(base, path.join(root, "parent"));
  await link(path.join(base, "outside.txt"), path.join(root, "hard.txt"));
  for (const name of ["linked.txt", "parent/outside.txt", "hard.txt"]) await assert.rejects(readApprovedContext(root, [read(name)], confirmed), /链接/);
  const requests = parseLocalContextRequests('<specsrelay-request type="read_file" path="README.md"/>');
  await rm(path.join(root, "README.md")); await symlink(path.join(base, "outside.txt"), path.join(root, "README.md"));
  await assert.rejects(readApprovedContext(root, requests, confirmed), /链接/);
});
test("oversized, binary, credential-bearing and excessive directories are rejected", async (t) => {
  const { root } = await fixture(t);
  for (const [name, content, error] of [["big.txt", "x".repeat(32769), /过大/], ["binary.txt", "abc\0def", /文本/],
    ["notes.txt", "sk-" + "x".repeat(28), /凭据/], ["settings.json", '{"password":"my-private-value"}', /凭据/],
    ["private.txt", "-----BEGIN RSA PRIVATE KEY-----", /凭据/]]) {
    await writeFile(path.join(root, name), content);
    await assert.rejects(readApprovedContext(root, [read(name)], confirmed), error);
  }
  await Promise.all(Array.from({ length: 201 }, (_, n) => writeFile(path.join(root, "src", `${n}.txt`), "x")));
  await assert.rejects(readApprovedContext(root, [{ type: "list_dir", path: "src" }], confirmed), /200/);
  for (const name of ["one.txt", "two.txt", "three.txt"]) await writeFile(path.join(root, name), "汉".repeat(10000));
  await assert.rejects(readApprovedContext(root, [read("one.txt"), read("two.txt"), read("three.txt")], confirmed), /64 KiB/);
});

test("blocks added credential families and environment filenames", async t => {
  const { root } = await fixture(t);
  for (const name of ["prod.env", "app.env", "env.production", "ENV.local", "config.env.backup"]) {
    await writeFile(path.join(root, name), "ordinary data");
    await assert.rejects(readApprovedContext(root, [read(name)], confirmed), /敏感/);
  }
  const values = [
    'aws_secret_access_key = "wJalrXUtnFEMI7MDENGbPxRfiCYEXAMPLEKEY12345"',
    'postgresql://app:actual-password@db.internal/db',
    'xox' + 'b-123456789012-123456789012-abcdefghijklmnopqrstuvwx',
    'xox' + 'p-123456789012-123456789012-abcdefghijklmnopqrstuvwx',
    'rk_' + 'live_1234567890abcdefghijklmn', 'sk_' + 'live_1234567890abcdefghijklmn',
    JSON.stringify({ type: "service_account", private_key: "actual-private-material" })
  ];
  for (const value of values) {
    await writeFile(path.join(root, "settings.txt"), value);
    await assert.rejects(readApprovedContext(root, [read("settings.txt")], confirmed), /凭据/);
  }
  const listing = await readApprovedContext(root, [{ type: "list_dir", path: "." }], confirmed);
  assert.doesNotMatch(listing[0].content, /env/i);
});
test("keeps 0.12.0 bearer, prefixed token, short sk- and SECRET_KEY coverage", async t => {
  const { root } = await fixture(t);
  const values = [
    'curl -H "Authorization: Bearer FAKEfake0123456789abcdefFAKE" https://example.test',
    "use token_FAKEfake0123456789abcd here", "api_key_FAKEfake0123456789abcd",
    "key sk-FAKEfake012345678 end", "SECRET_KEY=FAKEfake0123456789", "DJANGO_SECRET_KEY = 'FAKEfake0123456789'"
  ];
  for (const value of values) {
    await writeFile(path.join(root, "notes.md"), value);
    await assert.rejects(readApprovedContext(root, [read("notes.md")], confirmed), /凭据/, value);
  }
  const documentation = 'Authorization: Bearer <your token>\nAuthorization: Bearer YOUR_ACCESS_TOKEN_HERE\nSECRET_KEY=<your secret>';
  await writeFile(path.join(root, "notes.md"), documentation);
  assert.equal((await readApprovedContext(root, [read("notes.md")], confirmed))[0].content, documentation);
});
test("documentation placeholders do not reject the whole file or mask a later real value", async t => {
  const { root } = await fixture(t);
  const documentation = `api_key: "<your token>"\npassword=<your password>\naws_secret_access_key=YOUR_SECRET_KEY\ntoken=process.env.TOKEN\npostgres://app:YOUR_PASSWORD@localhost/db\n{"type":"service_account","private_key":"<your key>"}`;
  await writeFile(path.join(root, "README.md"), documentation);
  assert.equal((await readApprovedContext(root, [read("README.md")], confirmed))[0].content, documentation);
  await writeFile(path.join(root, "README.md"), documentation + '\npassword="real-password-123"');
  await assert.rejects(readApprovedContext(root, [read("README.md")], confirmed), /凭据/);
});

test("directory identity is rechecked before consuming entries after an open race", async t => {
  const { root, base } = await fixture(t);
  let consumed = 0;
  await assert.rejects(readApprovedContext(root, [{ type: "list_dir", path: "src" }], {
    confirmed: true,
    openDirectory: async target => {
      const dir = await opendir(target);
      await rename(target, path.join(root, "original-src"));
      await symlink(base, target);
      return { close: () => dir.close(), async *[Symbol.asyncIterator]() { consumed++; yield* dir; } };
    }
  }), /链接|变化/);
  assert.equal(consumed, 0);
});
test("directory replacement by another inode is rejected even without a symlink", async t => {
  const { root } = await fixture(t);
  await assert.rejects(readApprovedContext(root, [{ type: "list_dir", path: "src" }], {
    confirmed: true,
    openDirectory: async target => {
      const dir = await opendir(target); await rename(target, path.join(root, "original-src")); await mkdir(target); return dir;
    }
  }), /目录发生变化/);
});

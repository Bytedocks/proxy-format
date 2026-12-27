import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { convert, formats, parse } from "../proxy-format.mjs";

const wanted = { scheme: "http", host: "gate.example", port: 7777, username: "user-country-US", password: "secret" };
const cli = (args, input) => spawnSync(process.execPath, ["proxy-format.mjs", ...args], { input, encoding: "utf8" });

test("reads all input formats", () => {
  for (const line of [
    "gate.example:7777:user-country-US:secret",
    "user-country-US:secret@gate.example:7777",
    "http://user-country-US:secret@gate.example:7777/",
    "user-country-US:secret:gate.example:7777",
  ]) assert.deepEqual(parse(line), wanted, line);
  assert.deepEqual(parse("10.0.0.1:1080", "socks5"), { scheme: "socks5", host: "10.0.0.1", port: 1080, username: "", password: "" });
});

test("keeps special characters in passwords", () => {
  const p = parse("gate.example:7777:user:p:ss@w/rd%");
  assert.equal(p.password, "p:ss@w/rd%");
  assert.equal(formats.url(p), "http://user:p%3Ass%40w%2Frd%25@gate.example:7777");
  assert.deepEqual(parse(formats.url(p)), p);
  assert.deepEqual(parse(formats.list(p)), p);
  assert.equal(new URL(formats.url(p)).hostname, "gate.example");
});

test("rejects lines that are not proxies", () => {
  for (const line of ["hello", "host:99999", "host:0", "ftp://host:21", "a:b:c", "http://host", "user:pass@host", "ho st:80"])
    assert.equal(parse(line), null, line);
});

test("converts lists, skips comments and duplicates", () => {
  const text = "# my list\r\ngate.example:7777:u:p\r\n\r\nu:p@gate.example:7777\r\nnonsense\r\n";
  assert.deepEqual(convert(text, { to: "list", unique: true }), { output: "gate.example:7777:u:p", skipped: [5] });
  assert.equal(convert(text, { to: "list" }).output.split("\n").length, 2);
  assert.deepEqual(JSON.parse(convert(text, { to: "playwright", unique: true }).output), [{ server: "http://gate.example:7777", username: "u", password: "p" }]);
  assert.equal(convert('h.example:1:u:a,"b', { to: "csv" }).output.split("\n")[1], 'http,h.example,1,u,"a,""b"');
  assert.equal(formats.curl(parse("h.example:1:u:it's")), `curl -x http://h.example:1 -U 'u:it'\\''s' https://api.ipify.org`);
});

test("command line", () => {
  const good = cli(["--scheme", "socks5"], "gate.example:1080:u:p\n");
  assert.deepEqual([good.status, good.stdout], [0, "socks5://u:p@gate.example:1080\n"]);
  const bad = cli([], "broken secret line\n");
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr.includes("line 1") && !bad.stderr.includes("secret"));
  assert.equal(cli(["--to", "xml"], "").status, 2);
  assert.equal(cli(["--to", "constructor"], "").status, 2);
  assert.equal(cli(["missing.txt"], "").status, 2);
});

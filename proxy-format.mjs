#!/usr/bin/env node
// Converts proxy lists between formats. Node.js 18 or newer, no packages.
import { readFileSync, realpathSync } from "node:fs";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const SCHEMES = ["http", "https", "socks4", "socks5", "socks5h"];
const isPort = (s) => /^\d{1,5}$/.test(s ?? "") && +s > 0 && +s < 65536;
const isHost = (s) => /^[a-z0-9._-]+$/i.test(s ?? "");
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Reads one line in any of the supported formats. Returns null if it is not a proxy. */
export function parse(line, scheme = "http") {
  let rest = line.trim();
  const url = rest.match(/^([a-z0-9]+):\/\//i);
  if (url) {
    scheme = url[1].toLowerCase();
    if (!SCHEMES.includes(scheme)) return null;
    rest = rest.slice(url[0].length).replace(/\/$/, "");
  }
  const make = (host, port, username = "", password = "") =>
    isHost(host) && isPort(port) ? { scheme, host, port: +port, username, password } : null;

  const parts = rest.split(":");
  // host:port and host:port:username:password (the password may contain ":" and "@")
  if (parts.length === 2 && !rest.includes("@")) return make(parts[0], parts[1]);
  if (!url && parts.length >= 4 && isHost(parts[0]) && isPort(parts[1]))
    return make(parts[0], parts[1], parts[2], parts.slice(3).join(":"));

  // username:password@host:port, with or without scheme
  const at = rest.lastIndexOf("@");
  if (at > 0) {
    const [host, port, extra] = rest.slice(at + 1).split(":");
    const login = rest.slice(0, at);
    const colon = login.indexOf(":");
    const user = colon < 0 ? login : login.slice(0, colon);
    const pass = colon < 0 ? "" : login.slice(colon + 1);
    if (extra !== undefined) return null;
    return url ? make(host, port, decode(user), decode(pass)) : make(host, port, user, pass);
  }
  // username:password:host:port
  if (parts.length === 4) return make(parts[2], parts[3], parts[0], parts[1]);
  return null;
}

const login = (p) => (p.username ? `${encodeURIComponent(p.username)}:${encodeURIComponent(p.password)}@` : "");
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;

export const formats = {
  url: (p) => `${p.scheme}://${login(p)}${p.host}:${p.port}`,
  list: (p) => [p.host, p.port, ...(p.username ? [p.username, p.password] : [])].join(":"),
  curl: (p) => `curl -x ${p.scheme}://${p.host}:${p.port}${p.username ? ` -U ${quote(`${p.username}:${p.password}`)}` : ""} https://api.ipify.org`,
  json: (p) => p,
  playwright: (p) => ({
    server: `${p.scheme}://${p.host}:${p.port}`,
    ...(p.username && { username: p.username, password: p.password }),
  }),
  csv: (p) => [p.scheme, p.host, p.port, p.username, p.password].map(cell).join(","),
};

/** Converts a whole text. Returns the output and the numbers of the lines that could not be read. */
export function convert(text, { to = "url", scheme = "http", unique = false } = {}) {
  const skipped = [];
  const seen = new Set();
  const proxies = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith("#")) return;
    const proxy = parse(line, scheme);
    if (!proxy) return skipped.push(i + 1);
    const key = formats.url(proxy);
    if (unique && seen.has(key)) return;
    seen.add(key);
    proxies.push(proxy);
  });
  const rows = proxies.map(formats[to]);
  if (to === "json" || to === "playwright") return { output: JSON.stringify(rows, null, 2), skipped };
  return { output: (to === "csv" ? ["scheme,host,port,username,password", ...rows] : rows).join("\n"), skipped };
}

const HELP = `Usage: node proxy-format.mjs [file] [options]      (without a file it reads from the pipe)

  --to FORMAT       ${Object.keys(formats).join(", ")} (default: url)
  --scheme SCHEME   ${SCHEMES.join(", ")} for lines without one (default: http)
  --unique          leave out duplicates
  --help            show this text`;

function main() {
  let options;
  try {
    options = parseArgs({
      allowPositionals: true,
      options: {
        to: { type: "string", default: "url" },
        scheme: { type: "string", default: "http" },
        unique: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    console.error(`${error.message}\n\n${HELP}`);
    return 2;
  }
  const { values, positionals } = options;
  if (values.help || (!positionals.length && process.stdin.isTTY)) return console.log(HELP), 0;
  if (!Object.hasOwn(formats, values.to) || !SCHEMES.includes(values.scheme)) return console.error(HELP), 2;
  let text;
  try {
    text = readFileSync(positionals[0] ?? 0, "utf8").replace(/^\uFEFF/, "");
  } catch (error) {
    console.error(`Cannot read the list: ${error.code}`);
    return 2;
  }
  const { output, skipped } = convert(text, values);
  if (output) console.log(output);
  // only the line numbers, so that no password ends up in a log
  if (skipped.length) console.error(`Skipped, not a proxy: line ${skipped.join(", ")}`);
  return skipped.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();

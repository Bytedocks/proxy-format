# proxy-format

Every tool wants proxies in a different format. This converts a whole list in one go. One JavaScript file, no packages, nothing leaves your computer.

```console
$ node proxy-format.mjs proxies.txt
http://user-country-US:p%40ss@gate.example:7777

$ node proxy-format.mjs proxies.txt --to curl
curl -x http://gate.example:7777 -U 'user-country-US:p@ss' https://api.ipify.org
```

## Install

You need Node.js 18 or newer.

```bash
git clone https://github.com/bytedocks/proxy-format
cd proxy-format
node proxy-format.mjs --help
```

## What it reads

The format is detected line by line, so a list can be mixed. Empty lines and lines with `#` are ignored.

```text
host:port
host:port:username:password
username:password@host:port
username:password:host:port
socks5://username:password@host:port
```

## What it writes

| `--to` | Good for |
|---|---|
| `url` (default) | Python Requests, HTTPX, aiohttp, Scrapy, environment variables |
| `list` | Anti-detect browsers and most desktop tools |
| `curl` | A quick test in the terminal |
| `playwright` | The `proxy` option in Playwright |
| `json`, `csv` | Your own scripts and spreadsheets |

`--scheme socks5` sets the type for lines without one. `--unique` removes duplicates. The list can also come from a pipe: `cat proxies.txt | node proxy-format.mjs --to json`

Special characters in passwords, such as `@`, `:` and `/`, are encoded for URLs and decoded again on the way back. Lines that are not proxies are reported by line number only, so no password ends up in a log. The exit code is then 1.

## In your own code

```js
import { parse, formats } from "./proxy-format.mjs";

const proxy = parse("gate.example:7777:user:pass");
formats.playwright(proxy); // { server: 'http://gate.example:7777', username: 'user', password: 'pass' }
```

---

Made by [Bytedocks](https://bytedocks.io/?utm_source=github&utm_medium=proxy-format), residential, mobile, ISP and datacenter proxies. Check whether a proxy works: [free online proxy checker](https://bytedocks.io/tools/proxy-checker). Run the tests with `npm test`. MIT license.

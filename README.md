<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=500&size=28&duration=3500&pause=1200&color=F97316&center=true&vCenter=true&width=700&lines=fivem-logs-mcp.;FiveM+Logs+for+AI+Assistants.;Secrets+Redacted.+Read-Only." alt="fivem-logs-mcp: FiveM logs for AI assistants, secrets redacted, read-only" />

<p>
  <img src="https://img.shields.io/badge/Node.js-20%2B-F97316?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 20 or newer" />
  <img src="https://img.shields.io/badge/MCP-stdio-181818?style=flat-square" alt="MCP over stdio" />
  <img src="https://img.shields.io/badge/License-MIT-5865F2?style=flat-square" alt="MIT license" />
</p>

</div>

<br />

## Overview

**fivem-logs-mcp** is a **Model Context Protocol** server that lets an AI assistant search your **FiveM** / **txAdmin** logs, so you can ask *"why is my resource crashing?"* without pasting anything. It only reads, and it masks the secrets and identifiers it recognises before a line reaches the assistant.

<br />

## Showcase

Real tool calls on the [sample logs](examples/sample-logs/default/logs/fxserver.log). Repeated errors become one entry with a count and its Lua stack:

<img src="docs/images/summarize-errors.svg" alt="summarize_errors with limit 1 returns six error groups and shows the top one: a rage_shop SCRIPT ERROR seen 3 times, with two stack lines" />

Three lines as they are on disk, then the same lines as a tool returns them:

<img src="docs/images/redaction.svg" alt="A fake licence key, Steam web API key and MySQL password visible in the file come back from search_log as [LICENSE_KEY], [REDACTED] and [CREDENTIALS]" />

<br />

## Quick start

Requires **Node.js 20** or newer.

```bash
git clone https://github.com/hatingnights/fivem-logs-mcp
cd fivem-logs-mcp
npm install
```

Try it on the sample logs, no AI client needed:

```bash
node examples/call-tool.mjs summarize_errors
```

Then connect your own logs. The server takes one argument: your `txData` folder, a logs folder, or a single log file. For Claude Code:

```bash
claude mcp add fivem-logs '--' node C:/path/to/fivem-logs-mcp/bin/fivem-logs-mcp.js C:/FXServer/txData
```

Keep the quotes around `'--'`: PowerShell can drop a bare one. Claude Desktop, other clients and `npx` on Windows are in the [tutorial](docs/tutorial.md#6-connect-your-assistant).

<br />

## Tools

| Tool | Returns |
|---|---|
| `list_logs` | Available log files, newest first |
| `summarize_errors` | Errors (optionally warnings) grouped, with counts and Lua stack traces |
| `search_log` | Case-insensitive text search with surrounding lines |
| `tail_log` | Last lines, filtered by text or resource |

<br />

## Documentation

| Page | What is in it |
|---|---|
| [Tutorial](docs/tutorial.md) | From clone to a diagnosed crash on the sample logs, then your assistant and your logs |
| [Reference](docs/reference.md) | Every tool, parameter, limit and output; configuration; what redaction covers and misses |
| [How it works](docs/how-it-works.md) | Code layout, design decisions, safety notes, extending, tests |
| [Troubleshooting](docs/troubleshooting.md) | Error messages and surprising behaviour |

<br />

## Limits

**Redaction is best effort. Read this before connecting real logs.**

- Player names, chat messages, file paths, host names and file names are **not** hidden.
- Some secrets still get through, for example `private_key=value`, `Authorization: Basic …`, a webhook of a service other than Discord, or the words after a space in an unquoted value. The [full list](docs/reference.md#what-gets-through) is in the reference.
- Log lines can contain text written by players. The tool descriptions tell the assistant to treat it as data, but keep confirmations on for any other tool that can change things.

Also:

- Nothing is written, and only `.log` files can be read: those found in the folder you pass, or the single one you pass.
- Only the first 600 characters of a line are kept, searched and classified.
- Not tried against a live FiveM server, on Linux or macOS, on Node.js 20, or inside Claude Desktop.

<br />

## Tests

```bash
npm install
npm test
```

28 tests covering redaction, encodings, the tools and file access. Details in [How it works](docs/how-it-works.md#tests).

<br />

---

<div align="center">

<sub>Designed & developed by hatingnights · Rage Studios · MIT License</sub>

</div>

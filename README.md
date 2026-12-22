<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=500&size=28&duration=3500&pause=1200&color=F97316&center=true&vCenter=true&width=700&lines=fivem-logs-mcp.;FiveM+Logs+for+AI+Assistants.;Secrets+Redacted.+Read-Only." />

<p>
  <img src="https://img.shields.io/badge/Node.js-20%2B-F97316?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/MCP-stdio-181818?style=flat-square" />
  <img src="https://img.shields.io/badge/License-MIT-5865F2?style=flat-square" />
</p>

</div>

<br />

## Overview

**fivem-logs-mcp** is a **Model Context Protocol** server that lets an AI assistant read your **FiveM** / **txAdmin** logs and answer *"why is my resource crashing?"* without you copying anything. It is **read-only** and hides licence keys, tokens, identifiers and IP addresses before a line reaches the assistant.

<br />

## Installation

Requires **Node.js 20** or newer.

```bash
git clone https://github.com/hatingnights/fivem-logs-mcp
cd fivem-logs-mcp
npm install --omit=dev
```

The server takes one argument: a `.log` file, a logs folder, or your `txData` folder. The `FIVEM_LOGS` variable works too.

### Claude Code

```bash
claude mcp add fivem-logs -- node /path/to/fivem-logs-mcp/bin/fivem-logs-mcp.js /path/to/txData
```

### Claude Desktop and other MCP clients

```json
{
  "mcpServers": {
    "fivem-logs": {
      "command": "node",
      "args": ["C:/path/to/fivem-logs-mcp/bin/fivem-logs-mcp.js", "C:/path/to/txData"]
    }
  }
}
```

<br />

## Tools

| Tool | Returns |
|---|---|
| `list_logs` | Available log files, newest first |
| `summarize_errors` | Errors grouped by message and resource, with counts and Lua stack traces |
| `search_log` | Text search with surrounding lines |
| `tail_log` | Last lines, filtered by text or resource |

<br />

## Security

- Only the `.log` files found in the folder you pass can be read, and nothing is ever written.
- Redacted: licence keys, webhooks, tokens, passwords, connection strings, player identifiers, e-mail addresses, IP addresses and the txAdmin PIN.
- Searches run on the **redacted** text, so hidden values cannot be guessed by searching for them.
- Redaction is **best effort**: player names, chat messages and secrets in unusual formats can get through. Think about what is in your logs before connecting them.
- Log lines can contain text written by players. The tool descriptions tell the assistant to treat it as data, but keep confirmations on for any other tool that can change things.

<br />

## Tests

```bash
npm install
npm test
```

<br />

---

<div align="center">

<sub>Designed & developed by hatingnights · Rage Studios · MIT License</sub>

</div>

[← README](../README.md)

# Tutorial

From a fresh clone to a diagnosed resource crash on the sample logs, then your own assistant and logs.

You need [Node.js](https://nodejs.org/) 20 or newer and git. The commands here were run on Windows 10 with Node.js 26, in PowerShell 7 and Git Bash.

## 1. Get the code

```bash
git clone https://github.com/hatingnights/fivem-logs-mcp
cd fivem-logs-mcp
npm install
```

Use the full `npm install`. The small client used below needs a development dependency; `npm install --omit=dev` is enough only for running the server.

## 2. Look at the sample logs

`examples/sample-logs` is laid out like a txAdmin `txData` folder:

```text
examples/sample-logs/
└── default/            <- a server profile
    └── logs/
        ├── admin.log
        └── fxserver.log
```

The logs are synthetic. They contain a resource that fails to start (`rage_garage`), a repeating script error (`rage_shop`), server hitch warnings and made-up secrets such as `CHANGE_ME`.

## 3. Call your first tool

`examples/call-tool.mjs` starts the server, calls one tool and prints exactly the text an assistant would receive. Without arguments it lists the tools:

```bash
node examples/call-tool.mjs
```

```text
list_logs()
summarize_errors(file, resource, severity, limit)
search_log(file, resource, query, context, limit)
tail_log(file, resource, contains, lines)
```

```bash
node examples/call-tool.mjs list_logs
```

```json
{
  "logs": [
    {
      "name": "default/admin.log",
      "sizeKB": 0,
      "modified": "2026-12-23T12:37:06.032Z"
    },
    {
      "name": "default/fxserver.log",
      "sizeKB": 3,
      "modified": "2026-12-23T12:37:05.128Z"
    }
  ]
}
```

Your dates and order will differ, because a clone sets them. It does not matter: when you do not name a file, tools use the newest log whose name starts with `fxserver`.

## 4. Find what is broken

```bash
node examples/call-tool.mjs summarize_errors limit=1
```

<img src="images/summarize-errors.svg" alt="summarize_errors output: six groups in total, the first one is a rage_shop SCRIPT ERROR with count 3, first line 28, last line 40 and two stack lines" />

There are six error groups; drop `limit=1` to see them all. Add `severity=all` to include warnings, which gives nine.

Now the resource that does not start:

```bash
node examples/call-tool.mjs tail_log resource=rage_garage
```

```json
{
  "file": "default/fxserver.log",
  "lines": [
    "22: [   script:rage_garage] SCRIPT ERROR: @rage_garage/server/main.lua:7: attempt to index a nil value (global 'Config')",
    "23: [   script:rage_garage] > main chunk (@rage_garage/server/main.lua:7)",
    "24: [    c-scripting-core] Failed to load script @rage_garage/server/main.lua."
  ]
}
```

The cause is there: `Config` is nil at line 7 of `server/main.lua`. One related line is missing, because `Couldn't start resource rage_garage.` names the resource in plain words, and the resource filter only recognises `[script:name]` and `@name/`. A text search finds it:

```bash
node examples/call-tool.mjs search_log "query=Couldn't"
```

```json
{
  "file": "default/fxserver.log",
  "total": 1,
  "matches": [
    {
      "line": 25,
      "lines": [
        "24: [    c-scripting-core] Failed to load script @rage_garage/server/main.lua.",
        "25: [           resources] Couldn't start resource rage_garage.",
        "26: [         script:core] Player connecting: PlayerTwo steam:[ID] discord:[ID] from [IP]"
      ]
    }
  ]
}
```

## 5. See what redaction does, and what it does not

Print three lines straight from the file.

PowerShell:

```powershell
Get-Content examples/sample-logs/default/logs/fxserver.log | Select-Object -Skip 6 -First 3
```

Git Bash:

```bash
sed -n 7,9p examples/sample-logs/default/logs/fxserver.log
```

Then ask the server for the same lines:

```bash
node examples/call-tool.mjs search_log "query=Connecting to" context=2
```

<img src="images/redaction.svg" alt="The file shows a fake licence key, web API key and MySQL password; the tool output shows [LICENSE_KEY], [REDACTED] and [CREDENTIALS] in their place" />

Searching happens on the redacted text, so a hidden value cannot be found by searching for it. Names and chat are ordinary text and stay visible:

<img src="images/hidden-values.svg" alt="Searching for the hidden IP address returns zero matches; searching for PlayerOne returns the chat line with the player name" />

Redaction only knows certain shapes. Read [what gets through](reference.md#what-gets-through) before you connect real logs.

## 6. Connect your assistant

Replace `C:/path/to/fivem-logs-mcp` with where you cloned the repository and `C:/FXServer/txData` with your own folder. Forward slashes work on Windows. Use absolute paths, and quote any path that contains spaces.

### Claude Code

```bash
claude mcp add fivem-logs '--' node C:/path/to/fivem-logs-mcp/bin/fivem-logs-mcp.js C:/FXServer/txData
claude mcp list
```

`claude mcp list` should show `Connected` next to `fivem-logs`.

- Keep the quotes around `'--'`. When Claude Code is installed through npm, PowerShell runs a `claude.ps1` script and drops a bare `--`. Quoted, the command works in PowerShell and Git Bash.
- By default the server is added for the current project. Put `--scope user` before `'--'` to have it everywhere. In a folder you have not trusted yet, `claude mcp list` may then say `Not checked`; run `claude` there once.
- To undo: `claude mcp remove fivem-logs`.

Tried with Claude Code 2.1.356 on Windows, using a throwaway configuration folder: adding, listing and removing the server. Asking questions in a live session was not tried.

### Claude Desktop

**Not tried:** neither the app nor its configuration file was touched.

Open **Settings → Developer → Edit Config** and add `fivem-logs` under `mcpServers`, keeping any servers already there:

```json
{
  "mcpServers": {
    "fivem-logs": {
      "command": "node",
      "args": [
        "C:/path/to/fivem-logs-mcp/bin/fivem-logs-mcp.js",
        "C:/FXServer/txData"
      ]
    }
  }
}
```

In JSON, write Windows paths with `/` or with doubled `\\`. Quit Claude Desktop completely and start it again. The [MCP guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers) puts the file at `%APPDATA%\Claude\claude_desktop_config.json` on Windows and `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS, and the logs in `%APPDATA%\Claude\logs` and `~/Library/Logs/Claude`.

### Any other MCP client

It is a plain stdio server. Give the client a command, its arguments and, if you prefer it to an argument, the `FIVEM_LOGS` environment variable:

```json
{
  "command": "node",
  "args": ["C:/path/to/fivem-logs-mcp/bin/fivem-logs-mcp.js"],
  "env": { "FIVEM_LOGS": "C:/FXServer/txData" }
}
```

The names of the outer keys depend on the client. `examples/call-tool.mjs` is itself such a client, built on the official TypeScript library. Apart from it and Claude Code, no client was tried.

### Windows and `npx`

The setups above start `node`, so this does not concern them. It matters if you start the server through `npx` instead, for example straight from GitHub:

```bash
npx -y github:hatingnights/fivem-logs-mcp C:/FXServer/txData
```

**This GitHub form was not tried.** It downloads the repository and runs whatever is on its default branch; append `#<commit>` to pin a version. These instructions do not rely on an npm registry package, so do not run a bare `npx fivem-logs-mcp`.

On Windows `npx` is a batch file (`npx.cmd`), and a client that starts programs without a shell cannot run it. Wrap it in `cmd /c`:

```json
{
  "command": "cmd",
  "args": ["/c", "npx", "-y", "github:hatingnights/fivem-logs-mcp", "C:/FXServer/txData"]
}
```

```powershell
claude mcp add fivem-logs '--' cmd /c npx -y github:hatingnights/fivem-logs-mcp C:/FXServer/txData
```

In **Git Bash** write `cmd //c`. A single `/c` is rewritten to `C:/` and the server fails to connect.

What was checked, using a locally installed copy and `npx --offline`:

| Way of starting | Result |
|---|---|
| Node.js `spawn('npx', …)` without a shell | `ENOENT` |
| Node.js `spawn('npx.cmd', …)` without a shell | `EINVAL` |
| `cmd /c npx …` | works |
| Plain `npx` from Claude Code 2.1.356 and from the TypeScript MCP client | works |

So some clients handle `npx` themselves. If yours reports it cannot start the server, use `cmd /c`.

## 7. Point it at your own logs

First look at what the server would hand over, locally, without any assistant:

```bash
node examples/call-tool.mjs list_logs logs=C:/FXServer/txData
node examples/call-tool.mjs summarize_errors logs=C:/FXServer/txData
node examples/call-tool.mjs tail_log lines=300 logs=C:/FXServer/txData
```

Skim the output for anything private. It is a spot check: the last command shows at most 300 lines of one file. Put quotes around the whole argument if the path has spaces (`"logs=C:/FX Server/txData"`). Then ask your assistant things like:

- "Why is my resource `rage_garage` not starting?"
- "What errors repeat the most in the server log?"
- "Show what happened just before the last script error."

These prompts were not tried against an assistant; which tools it calls is up to it.

---

Next: [Reference →](reference.md)

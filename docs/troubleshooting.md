[← README](../README.md)

# Troubleshooting

When a client only says the server failed, run the same command yourself. A startup problem prints its reason, and `call-tool.mjs` shows it too:

```bash
node examples/call-tool.mjs list_logs logs=C:/FXServer/nothing
```

```text
fivem-logs-mcp: Log location not found: C:/FXServer/nothing
call-tool: Connection closed
```

## Starting the server

### `Cannot find package '@modelcontextprotocol/server'`

The error code is `ERR_MODULE_NOT_FOUND`. Dependencies are not installed: run `npm install` in the repository. If the missing package is `@modelcontextprotocol/client`, you installed with `--omit=dev` and are running the example client; run `npm install` without it.

### `Usage: fivem-logs-mcp <log file | logs folder | txData folder>`

No location reached the server. Add it as an argument or set `FIVEM_LOGS`.

### `fivem-logs-mcp: Log location not found: C:\Program`

A path with spaces was not quoted, so only its first part arrived. Quote it. In JSON, each argument is its own string in `args`. A relative path that fails in a client but works in your terminal is resolved from the client's folder: use an absolute one.

### `fivem-logs-mcp: No .log file found in …`

The server looks in the folder itself, then `logs/`, then `<profile>/logs/`, and only for names ending in `.log`. See [which files are read](reference.md#which-files-are-read).

### `fivem-logs-mcp: Not a log file: …`

A single file is accepted only if its name ends in `.log`. To serve another file, put a copy with that extension somewhere on its own, after checking what is in it.

## Clients

### Claude Code: `error: unknown option '-y'`

PowerShell dropped the `--`. This happens when `claude` is the npm-installed `claude.ps1` script. Write `'--'` with quotes.

### Claude Code in Git Bash: `Failed to connect — CONNECTION_CLOSED: Connection closed`

If the server was added with `cmd /c …`, run `claude mcp get fivem-logs` and look at the arguments. `C:/` where you typed `/c` means Git Bash rewrote it. Remove the server and add it again with `cmd //c`.

Any other startup failure shows the same message: run the command yourself to see why.

### `spawn npx ENOENT` or the server never starts through `npx`

On Windows, use `"command": "cmd"` with `"args": ["/c", "npx", …]`. See [Windows and npx](tutorial.md#windows-and-npx).

### Claude Desktop does not show the tools

Not tried with this server. Per the [MCP guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers): check the JSON syntax, use absolute paths, quit the app completely, and read `mcp.log` and `mcp-server-fivem-logs.log` in `%APPDATA%\Claude\logs`.

## Tool results

### `Unknown log "server.log". Available: …`

`file` must be a name exactly as `list_logs` returns it, including the profile (`default/fxserver.log`) and letter case.

### `Input validation error: Invalid arguments for tool …`

A parameter is missing, out of range or of the wrong type. The message names it. The ranges are in the [reference](reference.md#tools).

### Profile logs are missing from `list_logs`

- A `.log` file at the top of the folder you passed hides everything deeper. Move it, or pass the profile's `logs` folder.
- A profile folder that is a junction or symlink is skipped. Pass it directly.

### The summary does not show my crash

- Only certain words count: `errors`, `crashed` or `timed out` alone do not. See [severity](reference.md#summarize_errors).
- It may be in another file: pass `file`.
- Text past the first 600 characters of a line is ignored.
- Two errors that differ only in numbers are one group. Check `count` and `lastLine`.

Then search for it with `search_log`, or read the end of the log with `tail_log`.

### The `resource` filter returns nothing

It needs the whole resource name, as it appears in `[script:name]` or `@name/`. Lines that mention a resource in plain words do not match. To find them, use `search_log` with the name as `query` and no `resource`.

### Search returns old matches, not the latest

`search_log` returns the first matches in the file and reports how many there are in `total`. For the newest, use `tail_log` with `contains`.

### Calls are slow

Every call reads the whole file. Point the server at a folder or file with less in it. See [limits](reference.md#limits).

## Privacy

### A secret or an address came through

Redaction is pattern matching and [has gaps](reference.md#what-gets-through). Change the exposed secret, then stop logging it at the source. You can also [add a pattern](how-it-works.md#extending-it).

### Player names are visible

That is expected: names and chat are not redacted.

---

Next: [README →](../README.md)

[← README](../README.md)

# How it works

## Layout

| Path | Contents |
|---|---|
| `bin/fivem-logs-mcp.js` | Entry point: reads the location, checks that a log exists, serves over stdio |
| `src/server.js` | The four tools: names, descriptions, input schemas |
| `src/logs.js` | Finding files, parsing lines, tail, search, grouping |
| `src/redact.js` | The redaction patterns |
| `test/` | Tests: the server (`logs`), redaction (`redact`), encodings and file rules (`files`) |
| `examples/` | Sample logs and a one-file MCP client |

Runtime dependencies: `@modelcontextprotocol/server` for the protocol and `zod` for input schemas. `@modelcontextprotocol/client` is a development dependency, used by the tests and `examples/call-tool.mjs`.

## One call, start to end

```text
MCP client ──stdio──> tool handler (server.js)
                        │  pickLog: scan the location, match `file` against the list
                        ▼
                      readLog: decode and stream the file line by line (logs.js)
                        │  strip NULs and colour codes → redact → cut to 600 → parse channel and resource
                        ▼
                      tail / search / summarize
                        │
MCP client <──stdio── JSON text
```

## Design decisions

**Redact first, then filter.** `parseLine` redacts before anything else sees the line. Search, the `contains` and `resource` filters and error grouping all work on the masked text, so you cannot learn a hidden value by probing with queries. The price is that you cannot search for a specific IP address or licence either.

**Cut after redacting.** Truncating first could split a secret in two and leave a half that no pattern recognises.

**Linear patterns.** A log line can be megabytes long, so no pattern may rescan the same text from every position. Where that would happen, a simple pattern picks out whole words and a function looks inside each one.

**Names, not paths.** A tool accepts a `file` name only to compare it with the files found by the scan. `../server.cfg` or an absolute path is simply an unknown name.

**No state.** No index, no cache, no watcher. Every call rescans the location and rereads the file, so results are never stale.

**Read only.** Log access goes through `stat`, `readdir` and `createReadStream`. The server calls nothing that writes.

**stdout belongs to the protocol.** Anything the server has to say goes to stderr, which clients usually keep in a log.

## Safety and privacy

- **Where your logs go.** The server's own code opens no network connection. Its answers go to your MCP client, and the client normally sends them to a model provider. That is the reason for redaction, and the reason to know [its gaps](reference.md#what-gets-through).
- **Player-written text.** Names and chat end up in server logs, so a player can write something that reads like an instruction to an assistant. The tool descriptions say to treat log lines as data. That is a request to the model, not an enforcement: keep confirmations on for tools that can change files or run commands.
- **What can be read.** Only the files listed for the location you chose. Pass the narrowest location that does the job. Only `.log` files are accepted, a single file included, so `server.cfg` cannot be served unless someone renames it.
- **Paths.** Results carry file names, not full paths, with one exception: the `No .log file found in <location>` error repeats the location you configured.

## Extending it

**A redaction pattern.** Add a `[pattern, replacement]` pair to `RULES` in `src/redact.js`. Patterns run in order, each on the output of the previous one, so put specific ones (webhooks) before general ones (URL credentials, e-mail). Use the `g` flag. Keep them linear. Then add cases to `test/redact.test.js`: what must be hidden, lines that must stay unchanged, and, for a new kind of repetition, a unit in the 100,000-character test.

**A tool.** In `src/server.js`, call the local `tool()` helper with a name, a description, a `zod` object schema and a handler `(path, args) => object`. The helper resolves `file`, adds it to the result, and appends the warning about player-written text. Include `file` in the schema. Put the reading logic in `src/logs.js` and use `readLog`, so redaction is applied for you.

## Tests

```bash
npm install
npm test
```

Output on Windows with Node.js 26:

```text
✔ reads and redacts UTF-16LE with BOM (6.5158ms)
✔ reads and redacts UTF-16BE with BOM (1.0504ms)
✔ reads and redacts UTF-8 with BOM (0.6884ms)
✔ reads and redacts UTF-16LE without BOM (0.7166ms)
✔ redacts UTF-16 appended to a UTF-8 log (0.9395ms)
✔ decodes a UTF-16BE log larger than one read (213.9378ms)
✔ a single-file argument must be a log file (122.5226ms)
✔ does not merge errors about different resources (1.5318ms)
✔ still merges errors that differ only in a number (0.7121ms)
✔ redacts secrets and identifiers (111.4457ms)
✔ lists logs found inside a txData folder (5.3647ms)
✔ groups repeated errors and keeps one stack (12.9428ms)
✔ search returns context and tail filters by resource (7.1207ms)
✔ search honours resource like tail and summary do (3.1497ms)
✔ secrets cannot be probed through search (1.6761ms)
✔ only listed logs can be read (4.6477ms)
✔ refuses to start without logs (240.8452ms)
✔ redacts the whole value after =>, == and other operators (2.4322ms)
✔ redacts a value that contains ; or , or an escaped quote (0.151ms)
✔ redacts versioned, scheme-less and escaped Discord webhooks (0.0875ms)
✔ redacts URL passwords, also with an empty user name or escaped slashes (0.146ms)
✔ redacts secrets in escaped JSON (0.0899ms)
✔ redacts server.cfg convars written without quotes (0.345ms)
✔ redacts the txAdmin PIN behind a channel prefix (3.1802ms)
✔ leaves ordinary log lines alone (0.7263ms)
✔ handles a 100,000 character line in well under 200 ms (60.6611ms)
✔ a secret_key and a Lua table key are masked (0.1ms)
✔ brackets around a secret word do not hide ordinary text (0.1ms)
ℹ tests 28
ℹ suites 0
ℹ pass 28
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 605.9681
```

The tests start the real server over a small `txData` folder in the temporary directory, and check redaction, encodings and file rules directly. One test fails if a 100,000-character line takes 200 ms or more to redact, so a much slower machine could trip it. They do not cover the cases listed under [what gets through](reference.md#what-gets-through).

`examples/` holds no test files, so `npm test` does not pick anything up from there. The `.gitignore` excludes `*.log` but makes an exception for `examples/sample-logs/`.

---

Next: [Troubleshooting →](troubleshooting.md)

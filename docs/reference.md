[← README](../README.md)

# Reference

- [Command line and configuration](#command-line-and-configuration)
- [Which files are read](#which-files-are-read)
- [How a line is processed](#how-a-line-is-processed)
- [Tools](#tools)
- [Redaction](#redaction)
- [Limits](#limits)

## Command line and configuration

```text
fivem-logs-mcp <log file | logs folder | txData folder>   (or set FIVEM_LOGS)
```

From a clone, run it as `node bin/fivem-logs-mcp.js <location>`. It is meant to be started by an MCP client: it speaks the protocol on stdin and stdout, and writes only its own messages to stderr.

| Setting | Meaning |
|---|---|
| First argument | The location. Extra arguments are ignored |
| `FIVEM_LOGS` | The location, used when there is no argument. The argument wins |
| `--help`, `-h` | Print the usage line and exit with code 0 |

There is no configuration file and there are no other options. A relative location is resolved against the folder the client starts the server in, so prefer absolute paths. Client setup is in the [tutorial](tutorial.md#6-connect-your-assistant).

The server exits with code 1, before serving anything, when:

| Message on stderr | Cause |
|---|---|
| `Usage: fivem-logs-mcp …` | No argument and no `FIVEM_LOGS` |
| `fivem-logs-mcp: Log location not found: <location>` | The path does not exist |
| `fivem-logs-mcp: No .log file found in <location>` | The folder has no log in any of the places below |
| `fivem-logs-mcp: Not a log file: <location> (only files ending in .log are read)` | You passed a single file with another extension |

## Which files are read

| You pass | Files available | Names |
|---|---|---|
| A file | That file, only if its name ends in `.log` | `fxserver.log` |
| A folder containing `.log` files | Those files only; subfolders are not looked at | `fxserver.log` |
| Otherwise, a folder with `logs/` | The `.log` files in `logs/` | `fxserver.log` |
| Otherwise, a `txData` folder | The `.log` files in every `<profile>/logs/` | `default/fxserver.log` |

- The first row that finds something wins. One stray `.log` file at the top of `txData` therefore hides all the profile logs.
- The `.log` extension is matched in any letter case.
- Linked profile folders are not scanned (checked with a Windows junction). Pass the profile folder itself instead.
- The folder is scanned again on every call, so new log files appear without a restart.
- A tool can only open a name from this list. The name you send is compared with the list and never turned into a path.

**Default file.** When a call has no `file`, the newest file (by modification time) whose name starts with `fxserver` is used; if none does, the newest file.

## How a line is processed

In this order:

1. NUL characters, stray byte-order marks, ANSI escape sequences and FiveM colour codes (`^0` to `^9`) are removed, and trailing spaces trimmed.
2. [Redaction](#redaction) is applied.
3. The line is cut to 600 characters, with `…` added. Nothing after that point is returned, searched or classified.
4. A leading `[channel]` is read. The **resource** is the name after `script:` in the channel, or else the first `@name/` in the message.

Line numbers start at 1. About UTF-16, see [encoding](#encoding).

## Tools

All four are annotated as read-only, non-destructive, idempotent and closed-world. Each result is a single text block containing indented JSON. The three tools that read a log also tell the assistant, in their description, that log lines can contain text written by players and must be treated as data.

### `list_logs`

No parameters.

```json
{
  "logs": [
    { "name": "default/admin.log", "sizeKB": 0, "modified": "2026-12-23T12:37:06.032Z" },
    { "name": "default/fxserver.log", "sizeKB": 3, "modified": "2026-12-23T12:37:05.128Z" }
  ]
}
```

(Reflowed to one line per file.) Newest first. `sizeKB` is rounded, so files under 512 bytes show 0. `modified` is UTC. Full paths are not returned.

### `summarize_errors`

Errors, grouped. Reads the whole file.

| Parameter | Type | Default | Limits |
|---|---|---|---|
| `file` | string | [default file](#which-files-are-read) | up to 200 characters |
| `resource` | string | all | up to 100 characters; whole name, any letter case |
| `severity` | `"error"` or `"all"` | `"error"` | `"all"` adds warnings |
| `limit` | integer | 20 | 1 to 100 groups |

```json
{
  "severity": "error",
  "resource": "rage_garage",
  "channel": "script:rage_garage",
  "message": "SCRIPT ERROR: @rage_garage/server/main.lua:7: attempt to index a nil value (global 'Config')",
  "count": 1,
  "firstLine": 22,
  "stack": ["> main chunk (@rage_garage/server/main.lua:7)"],
  "lastLine": 22
}
```

This is one entry of `shown`. Around it are `file` and `groups`, the number of groups found before `limit` is applied.

**Severity** is decided by the first rule that matches the message, ignoring case:

| Message contains | Severity |
|---|---|
| `script error` | error |
| `hitch warning` | warning |
| the word `error` or `failed`, or `couldn't`, `could not`, `exception`, `stack traceback` | error |
| the word `warning`, or `deprecated` | warning |
| anything else | not listed |

So `errors`, `crashed`, `Segmentation fault` and `timed out` are **not** picked up, while a chat line saying "got an error" is.

**Grouping.** Lines fall into one group when severity, channel and message are the same once numbers are set aside. Digits that belong to a name (`car1`, `map-2`) are kept, so errors about different resources stay apart. Hitch warnings with different timings are joined, and so is the same error text at `main.lua:12` and at `main.lua:99`: the group shows the first occurrence's message and stack, and the later ones are visible through `count`, `lastLine` or a text search.

**Stack.** Lines starting with `>` directly after the first occurrence, at most 8.

**Order.** Errors before warnings, then by `count`, highest first. It is not chronological.

**Resource filter.** It looks at the line that starts the group. A message that names a resource in plain words (`Couldn't start resource rage_garage.`) has no resource, so the filter leaves it out.

### `search_log`

Case-insensitive plain text search (no regular expressions).

| Parameter | Type | Default | Limits |
|---|---|---|---|
| `query` | string, required | | 1 to 200 characters |
| `file` | string | default file | up to 200 characters |
| `resource` | string | all | up to 100 characters; whole name, any letter case |
| `context` | integer | 1 | 0 to 5 lines before and after |
| `limit` | integer | 20 | 1 to 50 matches |

```json
{
  "file": "default/fxserver.log",
  "total": 4,
  "matches": [
    {
      "line": 22,
      "lines": [
        "22: [   script:rage_garage] SCRIPT ERROR: @rage_garage/server/main.lua:7: attempt to index a nil value (global 'Config')"
      ]
    }
  ]
}
```

(`query` "SCRIPT ERROR", `context` 0, `limit` 1.) `total` counts every matching line. `matches` holds the **first** ones in the file, that is the oldest. There is no paging; use `tail_log` with `contains` for the newest.

`resource` limits the matches as in `tail_log`. The context lines around a match are shown whatever resource they come from.

### `tail_log`

| Parameter | Type | Default | Limits |
|---|---|---|---|
| `file` | string | default file | up to 200 characters |
| `resource` | string | all | up to 100 characters; whole name, any letter case |
| `contains` | string | all | up to 200 characters; any letter case |
| `lines` | integer | 50 | 1 to 300 |

The last `lines` lines that pass both filters, oldest first:

```json
{
  "file": "default/fxserver.log",
  "lines": [
    "38: [ citizen-server-impl] server thread hitch warning: timer interval of 201 milliseconds",
    "43: [ citizen-server-impl] server thread hitch warning: timer interval of 164 milliseconds"
  ]
}
```

(`contains` "hitch", `lines` 2.)

### Errors

A failed call returns a result marked `isError` with one of these texts:

| Text | Cause |
|---|---|
| `Unknown log "server.log". Available: default/admin.log, default/fxserver.log` | `file` is not exactly a name from `list_logs` (case matters) |
| `No .log file found in <location>` | The logs were removed after the server started. The message includes the configured path |
| `Input validation error: Invalid arguments for tool tail_log: lines: Too big: expected number to be <=300` | A parameter is out of range, missing or of the wrong type |

Calling a tool that does not exist fails with `Tool <name> not found`. Unknown parameters are ignored.

## Redaction

**Best effort.** It is a list of patterns applied one line at a time. It recognises shapes, not meaning, and it will miss things. Treat whatever is in your logs as something your assistant, and the model provider behind it, may see.

Searching and filtering happen after redaction, so a value that was masked cannot be found by searching for it. A value that slipped through can.

### What is covered

| What | Example in the log | Returned |
|---|---|---|
| `cfxk_` server keys | `server license key cfxk_CHANGE_ME` | `server license key [LICENSE_KEY]` |
| Discord webhooks, with or without `https://`, `/api/webhooks/` or `/api/vN/webhooks/` | `https://discord.com/api/v10/webhooks/000/EXAMPLE` | `[WEBHOOK]` |
| `user:password@` after `://`, also with an empty user | `mysql://fxuser:CHANGE_ME@localhost/fxdb` | `mysql://[CREDENTIALS]@localhost/fxdb` |
| JWTs (`eyJ….….…`) | `eyJFAKE.EXAMPLE.NOT-A-REAL-TOKEN` | `[TOKEN]` |
| Bearer tokens | `Authorization: Bearer CHANGE_ME` | `Authorization: Bearer [TOKEN]` |
| Values after certain words (below) | `password=CHANGE_ME` | `password=[REDACTED]` |
| | `password => CHANGE_ME` | `password => [REDACTED]` |
| | `{"password":"CHANGE_ME"}` | `{"password":[REDACTED]}` |
| | `{\"password\":\"CHANGE_ME\"}` | `{\"password\":[REDACTED]}` |
| `server.cfg` convars (below) | `rcon_password CHANGE_ME` | `rcon_password [REDACTED]` |
| | `setr discord_bot_token CHANGE_ME` | `setr discord_bot_token [REDACTED]` |
| `license`, `license2`, `steam`, `discord`, `fivem`, `xbl`, `live`, `ip` identifiers written `name:value` | `license:00000000000000000000` | `license:[ID]` |
| E-mail addresses | `mail admin@example.com` | `mail [EMAIL]` |
| IPv4, except `127.0.0.1` and `0.0.0.0` | `from 203.0.113.7:30120` | `from [IP]:30120` |
| IPv6 | `from 2001:db8::42` | `from [IP]` |
| The txAdmin PIN (below) | `[    script:monitor] ┃   4821   ┃` | `[    script:monitor] ┃   [PIN]   ┃` |

**Words.** `password`, `passwd`, `pwd`, `secret`, `secret_key` (also `secretKey`), `token`, `apikey` (also `api_key`, `api-key`), `licensekey` and `connection_string`, also at the end of a longer name such as `client_secret`. The word may be a quoted key, also in brackets (`["password"] = …`), and must be followed by `=`, `:`, `=>`, `==`, `===`, `!=`, `!==`, `~=` or `:=`, or by a space and a quoted value. An unquoted value runs to the next space. A `;` or `,` is part of it, unless a space, a quoted JSON key or a connection-string key (`database=`, `uid=` and similar) follows.

**Convars**, which `server.cfg` often writes without quotes:

- after `set`, `setr`, `sets` or `seta`: any convar whose name contains one of the words above or `webhook`. A name that is a single plain word (`set token x`) counts only at the start of the line;
- without `set`: `rcon_password`, `sv_licenseKey`, `steam_webApiKey`, `sv_tebexSecret` and `mysql_connection_string`, unless the next word is an ordinary one such as `is`, `not` or `changed`.

**PIN.** A line holding only four digits and symbols. Behind a `[channel]` prefix it also needs the channel to be `txAdmin` or `monitor`, or the digits to sit between box borders (`┃ │ ║ |`). The exact form txAdmin writes to its log was not checked against a real server.

### What gets through

Every line below comes back **unchanged**.

| In the log | Why |
|---|---|
| `private_key=…`, `password1=…` | The word is not directly before the `=` |
| `pass=…`, `pin=…`, `key=…`, `auth=…` | Not in the word list |
| `password is CHANGE_ME` | Ordinary sentence |
| `https://example.invalid/x?key=CHANGE_ME` | Query parameter not in the list |
| `https://CHANGE_ME@localhost/x` | No `:` and no dot in the host name (with a dot it is hidden as an e-mail address) |
| `mysql://fxuser:CHANGE ME@localhost/fxdb` | A space inside the URL |
| `https://hooks.slack.invalid/services/…` | Only Discord webhook URLs are recognised |
| `Authorization: Basic …`, `Authorization: Bot …` | Only `Bearer` |
| `Executing: set token CHANGE_ME` | A one-word convar name in the middle of a line |
| Private keys and other values spread over several lines | Lines are handled one at a time |

### Partly redacted

A value with spaces is hidden whole only when it is quoted. These are easy to miss, because a `[REDACTED]` marker is there and the rest is still beside it.

| In the log | Returned |
|---|---|
| `password=CHANGE ME TWO` | `password=[REDACTED] ME TWO` |
| `rcon_password CHANGE ME` | `rcon_password [REDACTED] ME` |

### Personal data and identifiers that are not covered

| Not hidden | Example |
|---|---|
| Player names and chat | `PlayerOne: my name is Jane Doe` |
| File paths, including any user name in them | `C:\FXServer\server-data\server.cfg` |
| Host names and join links | `play.example.invalid:30120`, `cfx.re/join/abc123` |
| Identifiers without the `name:` prefix | `{"license":"00000000000000000000"}`, `STEAM_0:1:000000`, a bare Discord ID |
| Capitalised prefixes | `License:00000000000000000000` |
| Some IPv6 forms | `::abcd:42`, or an address followed by a colon |
| Character IDs, coordinates, phone numbers, spelled-out e-mail | `citizenid: ABC12345` |
| A PIN that is not alone on its line, or behind another channel without a box | `PIN: 4821`, `[     script:shop] 4821` |

Log file names and profile folder names are returned as they are.

### Encoding

A file is read as UTF-8, or as UTF-16 (either byte order) when it starts with a byte-order mark, which is what Windows PowerShell 5.1 writes with `>`. NUL characters are removed before redaction, so UTF-16 without the mark, or UTF-16 lines appended to a UTF-8 file with `>>`, are redacted too; non-ASCII characters in those may come out garbled.

### False positives

| In the log | Returned |
|---|---|
| `version 2.0.0.1` | `version [IP]` |
| `ox_lib@3.0.0.tgz` | `[EMAIL]` |
| `mac 00:00:5e:00:53:01` | `mac [IP]` |
| `std::string add::face` | `std::string [IP]` |
| `token: expired` | `token: [REDACTED]` |
| `if password == nil then` | `if password == [REDACTED] then` |
| `set sv_secret_door true` | `set sv_secret_door [REDACTED]` |
| `Bearer of bad news` | `Bearer [TOKEN] bad news` |
| a line containing only `2026`, with no channel | `[PIN]` |
| `take 2^8 damage` (colour code removal) | `take 2 damage` |

## Limits

| Limit | Value |
|---|---|
| Line length kept | 600 characters |
| `tail_log` lines | 300 |
| `search_log` matches / context | 50 / 5 |
| `summarize_errors` groups | 100 |
| Stack lines per group | 8 |

**File size.** Files are streamed, not loaded into memory, and read in full on every call. In one test on a single Windows machine, a 19 MB file of ordinary lines took about 0.7 s per call.

**Long lines.** Redaction time grows in proportion to the length of a line. In the same setup a 100,000-character line took a few milliseconds and a 1,000,000-character line under 0.05 s.

**Result size.** The largest `tail_log` (300 lines of 600 characters) is about 180,000 characters. Clients limit how much tool output they pass to the model; ask for fewer lines.

---

Next: [How it works →](how-it-works.md)

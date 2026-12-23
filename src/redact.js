// Removes secrets and personal identifiers before a line leaves the machine.
// Best effort: player names and free chat text cannot be recognised.
// Log lines can be huge, so every rule must stay linear: no open-ended repeat
// that the engine could retry from every position of the same word.

// Words that make the value after them a secret.
const WORD = String.raw`(?:password|passwd|pwd|secret[_-]?key|secret|token|api[_-]?key|licensekey|connection_string)`;
// `=`, `:`, the Lua/JS operators, or plain space when a quote follows.
const SEPARATOR = String.raw`(?:\s*(?:===|!==|==|!=|~=|=>|:=|=|:)\s*|\s+(?=\\*["']))`;
// What can follow a `;` or `,` that really ends a value: a space, or the next pair.
const NEXT_PAIR = String.raw`\s|$|\\*["'][\w.-]{1,64}\\*["']\s*:|(?:server|host|data source|port|database|initial catalog|uid|user|user id|userid|username|pwd|password|charset|sslmode|ssl)\s*=`;
const VALUE = [
  String.raw`\\+["'](?:[\s\S]*?\\["'](?=[\s,;}\])]|$)|[\s\S]*$)`, // quoted inside escaped JSON
  String.raw`"[^"\\]*(?:\\.[^"\\]*)*"`,
  String.raw`'[^'\\]*(?:\\.[^'\\]*)*'`,
  String.raw`["'][\s\S]*$`, // a quote that never closes
  String.raw`[^\s;,]+(?:[;,](?!${NEXT_PAIR})[^\s;,]*)*`,
].join('|');
// The word may be a quoted key, also inside brackets: ["password"] = ...
const KEY_END = String.raw`(?:\\*["'](?:\s{0,4}\])?)?`;
const KEYED = new RegExp(String.raw`(${WORD}${KEY_END}${SEPARATOR})(?:${VALUE})`, 'gi');

// server.cfg writes convars as `name value`, often without quotes.
const SECRET_NAME = /password|passwd|pwd|secret|token|api[_-]?key|license[_-]?key|connection_string|webhook/i;
const SET_CONVAR = /\b(set[rsa]?\s+)([\w.:-]+)(\s+)("[^"]*"|'[^']*'|\S+)/gi;
const KNOWN_CONVAR =
  /\b(rcon_password|sv_licenseKey|steam_webApiKey|sv_tebexSecret|mysql_connection_string)(\s+)(?!(?:is|was|not|has|must|should|cannot|needs|missing|changed|updated|and|or)\b)(?![=:!~])("[^"]*"|'[^']*'|\S+)/gi;
const MASKED = /^\[(?:REDACTED|LICENSE_KEY|CREDENTIALS|TOKEN|WEBHOOK)\]/;

function hideSetConvar(match, command, name, gap, value, offset, line) {
  // A plain word ("Failed to set token expiry") only counts where a command would start.
  const convar = /[_.:]|[a-z][A-Z]/.test(name) || (offset <= 100 && /^(?:\[[^\]]{0,60}\]\s*){0,3}$/.test(line.slice(0, offset)));
  return convar && SECRET_NAME.test(name) && !MASKED.test(value) ? `${command}${name}${gap}[REDACTED]` : match;
}

const hideKnownConvar = (match, name, gap, value) => (MASKED.test(value) ? match : `${name}${gap}[REDACTED]`);

// user:password@ (the user may be empty) after any "://", also JSON-escaped ":\/\/".
function hideCredentials(word) {
  if (!word.includes('@')) return word;
  const parts = word.split(/(:(?:\\?\/){2})/); // odd items are the separators
  for (let i = 2; i < parts.length; i += 2) {
    // "host:40120/path@x" is a port, not a password
    if (!/^[^/:@]*:(?!\d{1,5}[\\/?#])/.test(parts[i])) continue;
    const at = parts[i].lastIndexOf('@');
    if (at >= 0) parts[i] = `[CREDENTIALS]${parts[i].slice(at)}`;
  }
  return parts.join('');
}

// JWT: three dot-separated parts, the first starting with "eyJ".
function hideTokens(word) {
  if (!word.includes('eyJ')) return word;
  const parts = word.split('.');
  const kept = [];
  for (let i = 0; i < parts.length; i++) {
    const start = parts[i].search(/(?<!\w)eyJ[\w-]/);
    if (start >= 0 && parts[i + 1] && parts[i + 2]) {
      kept.push(`${parts[i].slice(0, start)}[TOKEN]`);
      i += 2;
    } else {
      kept.push(parts[i]);
    }
  }
  return kept.join('.');
}

// txAdmin prints its setup PIN alone inside a box, sometimes behind a [channel].
function hidePin(match, prefix, lead, tail) {
  // Behind a prefix a lone number may be a year or a price: ask for txAdmin or a box border.
  const boxed = /[┃│║|]/.test(lead) && /[┃│║|]/.test(tail);
  const txAdmin = /\[\s*(?:script:)?(?:txadmin|monitor)\s*\]/i.test(prefix);
  return !prefix || boxed || txAdmin ? `${prefix}${lead}[PIN]${tail}` : match;
}

const RULES = [
  [/(?:https?:(?:\\?\/){2})?(?:\b\w{1,20}\.)?\bdiscord(?:app)?\.com\\?\/api\\?\/(?:v\d{1,3}\\?\/)?webhooks\\?\/\S+/gi, '[WEBHOOK]'],
  [/[^\s'"]+/g, hideCredentials],
  [/\bcfxk_[A-Za-z0-9_]+/g, '[LICENSE_KEY]'],
  [/[\w.-]+/g, hideTokens],
  [/\b(Bearer)\s+[\w.~+/=-]+/gi, '$1 [TOKEN]'],
  [KEYED, '$1[REDACTED]'],
  [SET_CONVAR, hideSetConvar],
  [KNOWN_CONVAR, hideKnownConvar],
  [/\b(license2?|steam|discord|fivem|xbl|live|ip):[0-9a-fA-F.]{4,}/g, '$1:[ID]'],
  [/(?<![\w.+-])[\w.+-]+@[\w-]+\.[\w.-]+/g, '[EMAIL]'],
  [/\b(?!127\.0\.0\.1\b|0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]'],
  [/(?<![\w:])(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}(?![\w:])/gi, '[IP]'],
  [/(?<![\w:])(?:[0-9a-f]{1,4}:)+:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?![\w:])/gi, '[IP]'],
  [/^((?:\s*\[[^\]]{0,60}\]){0,3})([^\p{L}\p{N}]*)\d{4}([^\p{L}\p{N}]*)$/u, hidePin],
];

export const redact = (text) => RULES.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);

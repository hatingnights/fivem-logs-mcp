// Removes secrets and personal identifiers before a line leaves the machine.
// Best effort: player names and free chat text cannot be recognised.
const RULES = [
  [/https?:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\S+/gi, '[WEBHOOK]'],
  [/\b([a-z][a-z0-9+.-]*):\/\/[^\s/:@'"]+:[^\s'"]+@/gi, '$1://[CREDENTIALS]@'],
  [/\bcfxk_[A-Za-z0-9_]+/g, '[LICENSE_KEY]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[TOKEN]'],
  [/\b(Bearer)\s+[\w.~+/=-]+/gi, '$1 [TOKEN]'],
  [
    /((?:password|passwd|pwd|secret|token|api[_-]?key|licensekey|connection_string)["']?\s*(?:[:=]\s*|\s+(?=["'])))(?:"[^"]*"|'[^']*'|[^\s;,]+)/gi,
    '$1[REDACTED]',
  ],
  [/\b(license2?|steam|discord|fivem|xbl|live|ip):[0-9a-fA-F.]{4,}/g, '$1:[ID]'],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[EMAIL]'],
  [/\b(?!127\.0\.0\.1\b|0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]'],
  [/(?<![\w:])(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}(?![\w:])/gi, '[IP]'],
  [/(?<![\w:])(?:[0-9a-f]{1,4}:)+:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?![\w:])/gi, '[IP]'],
  // txAdmin prints its setup PIN alone inside a box.
  [/^([^\p{L}\p{N}]*)\d{4}([^\p{L}\p{N}]*)$/u, '$1[PIN]$2'],
];

export const redact = (text) => RULES.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);

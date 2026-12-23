// Finds, reads and analyses FiveM / txAdmin log files. Nothing is ever written.
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { redact } from './redact.js';

const MAX_LINE = 600;
const ANSI = /\x1b\[[0-9;]*[A-Za-z]|\^[0-9]/g;
// NULs (UTF-16 read as UTF-8) and stray byte-order marks would hide secrets from the patterns.
const NOISE = /[\0\uFEFF]/g;
// Numbers to ignore when grouping. Digits inside a name (car1, map-2) stay.
const NUMBER = /(?<!\w|[a-z_]-)\d+(?=(?:ms|s|kb|mb)?(?!\w|-[a-z_]))/gi;
const ERROR = /script error|\berror\b|\bfailed\b|couldn't|could not|exception|stack traceback/i;
const WARNING = /\bwarning\b|deprecated/i;

const hasLogName = (name) => name.toLowerCase().endsWith('.log');
const isLog = (entry) => entry.isFile() && hasLogName(entry.name);

async function logsIn(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter(isLog).map((entry) => ({ name: entry.name, path: join(dir, entry.name) }));
}

/**
 * Accepts one log file, a folder of logs, or a txData folder
 * (<txData>/<profile>/logs). Only these files can ever be read.
 */
export async function findLogs(target) {
  const root = resolve(target);
  const info = await stat(root).catch(() => null);
  if (!info) throw new Error(`Log location not found: ${target}`);
  if (info.isFile()) {
    if (!hasLogName(root)) throw new Error(`Not a log file: ${target} (only files ending in .log are read)`);
    return [{ name: basename(root), path: root }];
  }

  const direct = await logsIn(root);
  if (direct.length) return direct;

  const nested = await logsIn(join(root, 'logs'));
  if (nested.length) return nested;

  const profiles = await readdir(root, { withFileTypes: true });
  const lists = await Promise.all(
    profiles
      .filter((entry) => entry.isDirectory())
      .map(async (profile) =>
        (await logsIn(join(root, profile.name, 'logs'))).map((log) => ({ ...log, name: `${profile.name}/${log.name}` })),
      ),
  );
  return lists.flat();
}

export async function describeLogs(target) {
  const files = await Promise.all(
    (await findLogs(target)).map(async (log) => {
      const info = await stat(log.path);
      return { name: log.name, path: log.path, sizeKB: Math.round(info.size / 1024), modified: info.mtime.toISOString() };
    }),
  );
  return files.sort((a, b) => b.modified.localeCompare(a.modified));
}

/** `name` must be one of the listed files: it is never used to build a path. */
export async function pickLog(target, name) {
  const logs = await describeLogs(target);
  if (logs.length === 0) throw new Error(`No .log file found in ${target}`);
  if (name) {
    const found = logs.find((log) => log.name === name);
    if (!found) throw new Error(`Unknown log "${name}". Available: ${logs.map((log) => log.name).join(', ')}`);
    return found;
  }
  return logs.find((log) => basename(log.name).startsWith('fxserver')) ?? logs[0];
}

export function parseLine(raw) {
  const clean = redact(raw.replace(NOISE, '').replace(ANSI, '').trimEnd());
  const text = clean.length > MAX_LINE ? `${clean.slice(0, MAX_LINE)}…` : clean;
  const match = /^\[([^\]]+)\]\s?(.*)$/.exec(text);
  const channel = match?.[1].trim() ?? null;
  const message = match ? match[2] : text;
  const resource = channel?.startsWith('script:') ? channel.slice(7) : (/@([\w-]+)\//.exec(message)?.[1] ?? null);
  return { text, channel, message, resource };
}

/** Text of a log: UTF-16 if it starts with that byte-order mark, else UTF-8. The mark is dropped. */
async function* decode(path) {
  let decoder;
  let bigEndian = false;
  let odd = Buffer.alloc(0); // half a UTF-16BE unit left over from the last chunk
  for await (let chunk of createReadStream(path)) {
    if (!decoder) {
      bigEndian = chunk[0] === 0xfe && chunk[1] === 0xff;
      const utf16 = bigEndian || (chunk[0] === 0xff && chunk[1] === 0xfe);
      decoder = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8');
    }
    if (bigEndian) {
      const bytes = Buffer.concat([odd, chunk]);
      const even = bytes.length - (bytes.length % 2);
      odd = bytes.subarray(even);
      chunk = bytes.subarray(0, even).swap16();
    }
    yield decoder.decode(chunk, { stream: true });
  }
  if (decoder) yield decoder.decode();
}

export async function* readLog(path) {
  const stream = Readable.from(decode(path));
  let number = 0;
  try {
    for await (const raw of createInterface({ input: stream, crlfDelay: Infinity })) {
      yield { number: ++number, ...parseLine(raw) };
    }
  } finally {
    stream.destroy();
  }
}

const numbered = (line) => `${line.number}: ${line.text}`;
const includes = (text, part) => !part || text.toLowerCase().includes(part.toLowerCase());
const fromResource = (line, resource) => !resource || line.resource?.toLowerCase() === resource.toLowerCase();

export async function tail(path, { lines = 50, contains, resource } = {}) {
  const kept = [];
  for await (const line of readLog(path)) {
    if (includes(line.text, contains) && fromResource(line, resource)) {
      kept.push(numbered(line));
      if (kept.length > lines) kept.shift();
    }
  }
  return { lines: kept };
}

export async function search(path, { query, resource, context = 1, limit = 20 }) {
  const before = [];
  const matches = [];
  let open = [];
  let total = 0;
  for await (const line of readLog(path)) {
    for (const match of open) match.lines.push(numbered(line));
    open = open.filter((match) => match.lines.length < match.size);

    if (includes(line.text, query) && fromResource(line, resource)) {
      total++;
      if (matches.length < limit) {
        const match = { line: line.number, lines: [...before, numbered(line)], size: before.length + 1 + context };
        matches.push(match);
        if (context > 0) open.push(match);
      }
    }
    before.push(numbered(line));
    if (before.length > context) before.shift();
  }
  return { total, matches: matches.map(({ line, lines }) => ({ line, lines })) };
}

export function classify(message) {
  if (/script error/i.test(message)) return 'error';
  if (/hitch warning/i.test(message)) return 'warning';
  if (ERROR.test(message)) return 'error';
  return WARNING.test(message) ? 'warning' : null;
}

/** Groups repeated errors and warnings, keeping the Lua stack of the first one. */
export async function summarize(path, { severity = 'error', resource, limit = 20 } = {}) {
  const groups = new Map();
  let last = null; // group that stack lines belong to
  let stackOpen = false;

  for await (const line of readLog(path)) {
    if (/^\s*>/.test(line.message)) {
      if (last && stackOpen && last.stack.length < 8) last.stack.push(line.message.trim());
      if (last && !last.resource) last.resource = line.resource;
      continue;
    }
    last = null;
    const level = classify(line.message);
    if (!level || (severity === 'error' && level !== 'error')) continue;
    if (!fromResource(line, resource)) continue;

    const key = `${level}|${line.channel}|${line.message.replace(NUMBER, 'N')}`;
    let group = groups.get(key);
    stackOpen = !group; // only the first occurrence records its stack
    if (!group) {
      group = {
        severity: level,
        resource: line.resource,
        channel: line.channel,
        message: line.message.trim(),
        count: 0,
        firstLine: line.number,
        stack: [],
      };
      groups.set(key, group);
    }
    group.count++;
    group.lastLine = line.number;
    last = group;
  }

  const all = [...groups.values()].sort(
    (a, b) => Number(b.severity === 'error') - Number(a.severity === 'error') || b.count - a.count,
  );
  return { groups: all.length, shown: all.slice(0, limit) };
}


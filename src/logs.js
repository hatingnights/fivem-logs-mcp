// Finds, reads and analyses FiveM / txAdmin log files. Nothing is ever written.
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { redact } from './redact.js';

const MAX_LINE = 600;
const ANSI = /\x1b\[[0-9;]*[A-Za-z]|\^[0-9]/g;
const ERROR = /script error|\berror\b|\bfailed\b|couldn't|could not|exception|stack traceback/i;
const WARNING = /\bwarning\b|deprecated/i;

const isLog = (entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.log');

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
  if (info.isFile()) return [{ name: basename(root), path: root }];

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
  const clean = redact(raw.replace(ANSI, '').trimEnd());
  const text = clean.length > MAX_LINE ? `${clean.slice(0, MAX_LINE)}…` : clean;
  const match = /^\[\s*([^\]]+?)\s*\]\s?(.*)$/.exec(text);
  const channel = match?.[1] ?? null;
  const message = match ? match[2] : text;
  const resource = channel?.startsWith('script:') ? channel.slice(7) : (/@([\w-]+)\//.exec(message)?.[1] ?? null);
  return { text, channel, message, resource };
}

export async function* readLog(path) {
  const stream = createReadStream(path, 'utf8');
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

export async function search(path, { query, context = 1, limit = 20 }) {
  const before = [];
  const matches = [];
  let open = [];
  let total = 0;
  for await (const line of readLog(path)) {
    for (const match of open) match.lines.push(numbered(line));
    open = open.filter((match) => match.lines.length < match.size);

    if (includes(line.text, query)) {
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

    const key = `${level}|${line.channel}|${line.message.replace(/\d+/g, 'N')}`;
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


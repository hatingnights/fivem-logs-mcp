import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { findLogs, summarize, tail } from '../src/logs.js';

const SERVER = fileURLToPath(new URL('../bin/fivem-logs-mcp.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'fivem-logs-files-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function write(name, content) {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

const LINE = '[         script:shop] password=CHANGE_ME from 203.0.113.7\r\n';
const CLEAN = '1: [         script:shop] password=[REDACTED] from [IP]';
const utf16le = Buffer.from(LINE, 'utf16le');
const utf16be = Buffer.from(utf16le).swap16();

for (const [label, content] of [
  ['UTF-16LE with BOM', Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le])],
  ['UTF-16BE with BOM', Buffer.concat([Buffer.from([0xfe, 0xff]), utf16be])],
  ['UTF-8 with BOM', Buffer.from(`\uFEFF${LINE}`)],
  ['UTF-16LE without BOM', utf16le],
]) {
  test(`reads and redacts ${label}`, async () => {
    assert.deepEqual((await tail(write(`${label}.log`, content), { resource: 'shop' })).lines, [CLEAN]);
  });
}

// Windows PowerShell 5.1 `>>` appends UTF-16LE to a file whatever its encoding.
test('redacts UTF-16 appended to a UTF-8 log', async () => {
  const path = write('appended.log', Buffer.concat([Buffer.from('started\r\n'), utf16le]));
  const text = (await tail(path)).lines.join('\n');
  assert.match(text, /password=\[REDACTED\] from \[IP\]/);
  assert.doesNotMatch(text, /CHANGE_ME|203\.0/);
});

test('decodes a UTF-16BE log larger than one read', async () => {
  const text = `${'tick 🚗 ok\n'.repeat(20_000)}password=CHANGE_ME\n`;
  const content = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(text, 'utf16le').swap16()]);
  const path = write('large.log', content);
  assert.deepEqual((await tail(path, { lines: 2 })).lines, ['20000: tick 🚗 ok', '20001: password=[REDACTED]']);
  assert.equal((await tail(path, { lines: 30_000, contains: 'tick 🚗 ok' })).lines.length, 20_000);
});

test('a single-file argument must be a log file', async () => {
  const cfg = write('server.cfg', 'rcon_password CHANGE_ME\n');
  await assert.rejects(findLogs(cfg), /Not a log file/);
  assert.deepEqual((await findLogs(write('UPPER.LOG', 'x'))).map((log) => log.name), ['UPPER.LOG']);

  const started = spawnSync(process.execPath, [SERVER, cfg], { encoding: 'utf8', input: '' });
  assert.equal(started.status, 1);
  assert.match(started.stderr, /Not a log file.*\.log/);
});

test('does not merge errors about different resources', async () => {
  const names = ['car1', 'car2', 'map-1', 'map-2', '1of1_truck', '2of1_truck'];
  const path = write('resources.log', names.map((name) => `[           resources] Couldn't load resource ${name}.`).join('\n'));
  assert.equal((await summarize(path)).groups, names.length);
});

test('still merges errors that differ only in a number', async () => {
  const path = write(
    'numbers.log',
    ['error 12 after 150ms at main.lua:4:', 'error 7 after 2011ms at main.lua:90:'].join('\n'),
  );
  assert.equal((await summarize(path)).groups, 1);
});

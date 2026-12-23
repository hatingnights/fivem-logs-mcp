import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { redact } from '../src/redact.js';

const SERVER = fileURLToPath(new URL('../bin/fivem-logs-mcp.js', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'fivem-logs-'));
const client = new Client({ name: 'logs-test', version: '1.0.0' });

const LOG = [
  '[           resources] Started resource shop',
  '[ citizen-server-impl] server thread hitch warning: timer interval of 178 milliseconds',
  '[ citizen-server-impl] server thread hitch warning: timer interval of 201 milliseconds',
  '[         script:shop] ^1SCRIPT ERROR: @shop/server/main.lua:12: attempt to index a nil value (field \'x\')^7',
  '[         script:shop] > handler (@shop/server/main.lua:12)',
  '[         script:shop] SCRIPT ERROR: @shop/server/main.lua:12: attempt to index a nil value (field \'x\')',
  '[         script:shop] > handler (@shop/server/main.lua:12)',
  '[      script:banking] joined license:0123456789abcdef from 203.0.113.7',
  '[           resources] Couldn\'t load resource ghost.',
].join('\n');

mkdirSync(join(root, 'default', 'logs'), { recursive: true });
writeFileSync(join(root, 'default', 'logs', 'fxserver.log'), LOG);
writeFileSync(join(root, 'secret.txt'), 'do not read');

before(() => client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER, root] })));
after(async () => {
  await client.close();
  rmSync(root, { recursive: true, force: true });
});

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError ?? false, false, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test('redacts secrets and identifiers', () => {
  const secrets = [
    'sv_licenseKey cfxk_1AbCdEf_xyz',
    'https://discord.com/api/webhooks/123/SECRETVALUE',
    'mysql://root:SECRETVALUE@localhost/db',
    'password=SECRETVALUE;',
    'set mysql_connection_string "SECRETVALUE"',
    '"token": "SECRETVALUE"',
    'Authorization: Bearer SECRETVALUE',
    'license:aabbccddeeff00112233',
    'discord:123456789012345678',
    'mail SECRETVALUE@example.com',
    'from 203.0.113.7:30120',
    'from 2001:db8:0:0:0:0:2:1',
  ];
  for (const line of secrets) {
    assert.doesNotMatch(redact(line), /SECRETVALUE|1AbCdEf|aabbcc|123456789012|203\.0\.113|2001:db8/, line);
  }
  assert.equal(redact('┃   4821   ┃'), '┃   [PIN]   ┃');
  const harmless = 'at 02:08:58 listening on 0.0.0.0:30120, version 8.1.3 @shop/server/main.lua:12';
  assert.equal(redact(harmless), harmless);
});

test('lists logs found inside a txData folder', async () => {
  const { logs } = await call('list_logs');
  assert.deepEqual(logs.map((log) => log.name), ['default/fxserver.log']);
  assert.equal('path' in logs[0], false);
});

test('groups repeated errors and keeps one stack', async () => {
  const { shown } = await call('summarize_errors');
  assert.equal(shown.length, 2);
  assert.equal(shown[0].count, 2);
  assert.equal(shown[0].resource, 'shop');
  assert.deepEqual(shown[0].stack, ['> handler (@shop/server/main.lua:12)']);
  assert.doesNotMatch(shown[0].message, /\^\d/);

  const all = await call('summarize_errors', { severity: 'all' });
  assert.equal(all.shown.find((group) => group.severity === 'warning').count, 2);
  assert.equal((await call('summarize_errors', { resource: 'banking' })).groups, 0);
});

test('search returns context and tail filters by resource', async () => {
  const found = await call('search_log', { query: 'HITCH', context: 1 });
  assert.equal(found.total, 2);
  assert.equal(found.matches[0].lines.length, 3);
  assert.equal(found.matches[0].line, 2);

  const banking = await call('tail_log', { resource: 'banking' });
  assert.deepEqual(banking.lines, ['8: [      script:banking] joined license:[ID] from [IP]']);
  assert.equal((await call('tail_log', { lines: 2 })).lines.length, 2);
});

test('search honours resource like tail and summary do', async () => {
  const found = await call('search_log', { query: 'server', resource: 'SHOP', context: 0 });
  assert.equal(found.total, 4);
  assert.ok(found.matches.every((match) => match.lines[0].includes('shop')));
  assert.equal((await call('search_log', { query: 'server', resource: 'nothing' })).total, 0);
});

test('secrets cannot be probed through search', async () => {
  assert.equal((await call('search_log', { query: '203.0.113.7' })).total, 0);
});

test('only listed logs can be read', async () => {
  for (const file of ['../secret.txt', 'secret.txt', join(root, 'secret.txt')]) {
    const result = await client.callTool({ name: 'tail_log', arguments: { file } });
    assert.equal(result.isError, true, file);
    assert.doesNotMatch(result.content[0].text, /do not read/);
  }
});

test('refuses to start without logs', () => {
  assert.equal(spawnSync(process.execPath, [SERVER, join(root, 'nope')]).status, 1);
  assert.equal(spawnSync(process.execPath, [SERVER], { env: { ...process.env, FIVEM_LOGS: '' } }).status, 1);
});

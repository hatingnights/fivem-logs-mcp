import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLine } from '../src/logs.js';
import { redact } from '../src/redact.js';

const check = (cases) => {
  for (const [input, expected] of cases) assert.equal(redact(input), expected, input);
};

test('redacts the whole value after =>, == and other operators', () => {
  check([
    ['password => CHANGE_ME', 'password => [REDACTED]'],
    ['password == "CHANGE_ME"', 'password == [REDACTED]'],
    ["apikey=>'CHANGE_ME'", 'apikey=>[REDACTED]'],
    ['token ~= CHANGE_ME', 'token ~= [REDACTED]'],
    ['token !== CHANGE_ME', 'token !== [REDACTED]'],
    ['secret := CHANGE_ME', 'secret := [REDACTED]'],
  ]);
});

test('redacts a value that contains ; or , or an escaped quote', () => {
  check([
    ['password=CHANGE;ME', 'password=[REDACTED]'],
    ['password=CHANGE,ME', 'password=[REDACTED]'],
    ['token: CHANGE;ME,TOO;', 'token: [REDACTED];'],
    ['{"token":"CHANGE\\"ME"}', '{"token":[REDACTED]}'],
    // the next pair of a connection string or JSON object is not part of the value
    ['password=CHANGE_ME;database=fxdb', 'password=[REDACTED];database=fxdb'],
    ['password=CHANGE_ME, user=bob', 'password=[REDACTED], user=bob'],
    ['{"token":123,"name":"shop"}', '{"token":[REDACTED],"name":"shop"}'],
    [String.raw`{\"token\":123,\"name\":\"shop\"}`, String.raw`{\"token\":[REDACTED],\"name\":\"shop\"}`],
  ]);
});

test('redacts versioned, scheme-less and escaped Discord webhooks', () => {
  for (const url of [
    'https://discord.com/api/v10/webhooks/000/EXAMPLE',
    'https://canary.discord.com/api/v9/webhooks/000/EXAMPLE',
    'discord.com/api/webhooks/000/EXAMPLE',
    'https:\\/\\/discord.com\\/api\\/webhooks\\/000\\/EXAMPLE',
  ]) {
    assert.equal(redact(`post ${url}`), 'post [WEBHOOK]', url);
  }
});

test('redacts URL passwords, also with an empty user name or escaped slashes', () => {
  check([
    ['redis://:CHANGE_ME@localhost', 'redis://[CREDENTIALS]@localhost'],
    ['mysql:\\/\\/fxuser:CHANGE_ME@localhost', 'mysql:\\/\\/[CREDENTIALS]@localhost'],
    ['u=http://a.invalid/r?to=mysql://fxuser:CHANGE@ME@localhost/db', 'u=http://a.invalid/r?to=mysql://[CREDENTIALS]@localhost/db'],
  ]);
});

test('redacts secrets in escaped JSON', () => {
  check([
    [String.raw`{\"password\":\"CHANGE_ME\"}`, String.raw`{\"password\":[REDACTED]}`],
    [String.raw`{\"token\": \"CHANGE_ME\", \"id\": 1}`, String.raw`{\"token\": [REDACTED], \"id\": 1}`],
    [String.raw`{\"password\":\"CHANGE\\\"ME\"}`, String.raw`{\"password\":[REDACTED]}`],
    [String.raw`{\\\"secret\\\":\\\"CHANGE_ME\\\"}`, String.raw`{\\\"secret\\\":[REDACTED]}`],
  ]);
});

test('redacts server.cfg convars written without quotes', () => {
  for (const line of [
    'rcon_password CHANGE_ME',
    'set rcon_password CHANGE_ME',
    'sv_licenseKey CHANGE_ME',
    'set sv_licenseKey CHANGE_ME',
    'set steam_webApiKey CHANGE_ME',
    'steam_webApiKey CHANGE_ME',
    'sv_tebexSecret CHANGE_ME',
    'sets sv_tebexSecret CHANGE_ME',
    'set mysql_connection_string server=localhost;uid=root;password=CHANGE_ME',
    'mysql_connection_string server=localhost;pwd=CHANGE_ME',
    'setr discord_bot_token CHANGE_ME',
    'seta my_webhook https://hooks.example.invalid/CHANGE_ME',
    'set shop:api_key CHANGE_ME',
    'set token CHANGE_ME',
    '[    c-scripting-core] rcon_password CHANGE_ME',
  ]) {
    assert.doesNotMatch(redact(line), /CHANGE|localhost/, line);
  }
  assert.equal(redact('set rcon_password CHANGE_ME # admin'), 'set rcon_password [REDACTED] # admin');
});

test('redacts the txAdmin PIN behind a channel prefix', () => {
  check([
    ['[         txAdmin] ┃   4821   ┃', '[         txAdmin] ┃   [PIN]   ┃'],
    ['[    script:monitor] ┃   4821   ┃', '[    script:monitor] ┃   [PIN]   ┃'],
    ['[    script:monitor] 4821', '[    script:monitor] [PIN]'],
    ['[12:00:01] [txAdmin] │ 4821 │', '[12:00:01] [txAdmin] │ [PIN] │'],
    ['[  c-scripting-core] | 4821 |', '[  c-scripting-core] | [PIN] |'],
  ]);
});

test('leaves ordinary log lines alone', () => {
  for (const line of [
    'rcon_password is not set',
    'rcon_password must be changed',
    'rcon_password changed',
    'sv_licenseKey updated',
    'Failed to set token expiry for PlayerOne',
    'Could not set password for user PlayerOne',
    'set sv_hostname "My Server"',
    'set sv_maxclients 48',
    'setr voice_defaultRadio LMENU',
    "attempt to index a nil value (field 'password')",
    'GET http://localhost:40120/users/@me',
    'see https://docs.fivem.net/docs/scripting-reference/convars/',
    'Loading discord.com/api/users',
    String.raw`{\"name\":\"shop\",\"price\":1500}`,
    'eyJustSaying. not. a token',
    'started: a;b,c',
    '[         script:shop] 2026',
    '[         script:shop] price: 1500',
    '[         script:shop] > handler (@rage_shop/server/main.lua:42)',
    '[ citizen-server-impl] server thread hitch warning: timer interval of 178 milliseconds',
    "[           resources] Couldn't load resource car1.",
    'at 02:08:58 listening on 0.0.0.0:30120, version 8.1.3',
  ]) {
    assert.equal(redact(line), line);
  }
});

test('handles a 100,000 character line in well under 200 ms', () => {
  const SIZE = 100_000;
  const repeated = [
    'a', 'QUJD', '1.', 'ab:', 'a.', 'a-', '@', 'a@', '[]', '\\', '"', "'", ';', ',"', 'password=', 'password="',
    'password=\\"', 'password=a;', 'token ', 'set ', 'set a_', 'rcon_password ', 'eyJ', 'eyJ-', 'a://', 'a://a:', 'discord.',
  ].map((unit) => unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE));
  const stretched = [
    `[${' '.repeat(SIZE)}x`,
    `password${' '.repeat(SIZE)}x`,
    `password=${'\\'.repeat(SIZE)}x`,
    `set token${'a'.repeat(SIZE)}`,
    `set${' '.repeat(SIZE)}x`,
    `rcon_password${' '.repeat(SIZE)}x`,
    `[a]${' '.repeat(SIZE)}x`,
  ];
  for (const line of [...repeated, ...stretched]) {
    const start = performance.now();
    parseLine(line);
    const ms = performance.now() - start;
    assert.ok(ms < 200, `${JSON.stringify(line.slice(0, 24))}… took ${ms.toFixed(0)} ms`);
  }
});

test('a secret_key and a Lua table key are masked', () => {
  assert.equal(redact('secret_key=CHANGE_ME'), 'secret_key=[REDACTED]');
  assert.equal(redact('secretKey: CHANGE_ME'), 'secretKey: [REDACTED]');
  assert.equal(redact('["password"] = "CHANGE_ME",'), '["password"] = [REDACTED],');
  assert.equal(redact("Config['token'] = 'CHANGE_ME'"), "Config['token'] = [REDACTED]");
});

test('brackets around a secret word do not hide ordinary text', () => {
  for (const line of ['[password] field is empty', 'keys["token"] is nil', 'secret_keys loaded']) {
    assert.equal(redact(line), line);
  }
});

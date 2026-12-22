#!/usr/bin/env node
// stdout carries the protocol: log only to stderr.
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { findLogs } from '../src/logs.js';
import { createServer } from '../src/server.js';

const location = process.argv[2] ?? process.env.FIVEM_LOGS;

if (!location || location === '--help' || location === '-h') {
  console.error('Usage: fivem-logs-mcp <log file | logs folder | txData folder>   (or set FIVEM_LOGS)');
  process.exit(location ? 0 : 1);
}

try {
  if ((await findLogs(location)).length === 0) throw new Error(`No .log file found in ${location}`);
} catch (error) {
  console.error(`fivem-logs-mcp: ${error.message}`);
  process.exit(1);
}

const handle = serveStdio(() => createServer(location));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    void handle.close().finally(() => process.exit(0));
  });
}

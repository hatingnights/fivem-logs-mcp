// Starts the server over stdio, calls one tool and prints what an AI assistant would receive.
//   node examples/call-tool.mjs                          list the tools
//   node examples/call-tool.mjs <tool> [name=value ...]  call one
// Reads examples/sample-logs unless logs=<file or folder> is given. Needs `npm install`.
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const NUMBERS = new Set(['context', 'limit', 'lines']);
const local = (path) => fileURLToPath(new URL(path, import.meta.url));

const [tool, ...pairs] = process.argv.slice(2);
const { logs = local('./sample-logs'), ...input } = Object.fromEntries(
  pairs.map((pair) => {
    const [name, ...rest] = pair.split('=');
    const value = rest.join('=');
    return [name, NUMBERS.has(name) ? Number(value) : value];
  }),
);

const client = new Client({ name: 'call-tool', version: '1.0.0' });
try {
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [local('../bin/fivem-logs-mcp.js'), logs] }),
  );
  if (!tool) {
    for (const { name, inputSchema } of (await client.listTools()).tools) {
      console.log(`${name}(${Object.keys(inputSchema.properties ?? {}).join(', ')})`);
    }
  } else {
    const result = await client.callTool({ name: tool, arguments: input });
    console.log(result.content[0].text);
    if (result.isError) process.exitCode = 1;
  }
} catch (error) {
  console.error(`call-tool: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.close();
}

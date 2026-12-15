import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createServer, safeSubfolder, defaultOutDir } from '../src/mcp.js';
import { ikeaLikeGlb, fakeFetch } from './helpers.js';

async function connect(opts) {
  const server = createServer(opts);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

test('lists three tools with read-only hints where they apply', async () => {
  const client = await connect({ outDir: tmpdir() });
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(), ['download_models', 'get_product_info', 'search_products']);
  assert.equal(tools.find(t => t.name === 'search_products').annotations.readOnlyHint, true);
  assert.equal(tools.find(t => t.name === 'download_models').annotations.destructiveHint, false);
  assert.match(client.getInstructions(), /never invent article numbers/i);
});

test('search, info and download through MCP', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ikea-3d-mcp-'));
  try {
    const client = await connect({ outDir: dir, fetch: fakeFetch({ glb: await ikeaLikeGlb(), product: { name: 'BILLY' } }) });

    const s = await client.callTool({ name: 'search_products', arguments: { query: 'billy' } });
    assert.equal(s.structuredContent.results[0].has3d, true);

    const i = await client.callTool({ name: 'get_product_info', arguments: { inputs: ['12345678', 'nope'] } });
    assert.equal(i.structuredContent.results[0].has3d, true);
    assert.equal(i.structuredContent.results[1].error.code, 'BAD_INPUT');

    const d = await client.callTool({ name: 'download_models', arguments: { inputs: ['12345678', '87654321'], subfolder: 'bedroom', units: 'cm' } });
    const [ok, missing] = d.structuredContent.results;
    assert.equal(ok.file, join(dir, 'bedroom', 'billy-bookcase-white-12345678.glb'));
    assert.deepEqual(ok.dimensionsCm, { width: 100, height: 200, depth: 50 });
    assert.equal(missing.error.code, 'NO_MODEL');
    assert.deepEqual(await readdir(join(dir, 'bedroom')), ['billy-bookcase-white-12345678.glb']);
    assert.deepEqual(JSON.parse(d.content[0].text), d.structuredContent);

    const again = await client.callTool({ name: 'download_models', arguments: { inputs: ['12345678'], subfolder: 'bedroom' } });
    assert.equal(again.structuredContent.results[0].error.code, 'EXISTS');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('download_models cannot write outside the models folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ikea-3d-mcp-'));
  try {
    const client = await connect({ outDir: dir, fetch: fakeFetch({ glb: await ikeaLikeGlb() }) });
    for (const subfolder of ['../escape', '/tmp/x', 'a/../../x', 'C:\\x']) {
      const r = await client.callTool({ name: 'download_models', arguments: { inputs: ['12345678'], subfolder } });
      assert.equal(r.isError, true, subfolder);
      assert.equal(r.structuredContent.error.code, 'BAD_INPUT');
    }
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('safeSubfolder and defaultOutDir', () => {
  assert.equal(safeSubfolder(join(tmpdir(), 'b'), undefined), join(tmpdir(), 'b'));
  assert.equal(safeSubfolder(join(tmpdir(), 'b'), 'x/y'), join(tmpdir(), 'b', 'x', 'y'));
  assert.equal(defaultOutDir({ IKEA_3D_OUT: join(tmpdir(), 'out') }), join(tmpdir(), 'out'));
  assert.match(defaultOutDir({}), /ikea-3d$/);
});

test('ikea-3d mcp speaks MCP over stdio', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../bin/ikea-3d.js', import.meta.url)), 'mcp', '-o', tmpdir()],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(transport);
  try {
    assert.equal(client.getServerVersion().name, 'ikea-3d');
    assert.equal((await client.listTools()).tools.length, 3);
  } finally { await client.close(); }
});

test('ikea-3d mcp exits cleanly when the client closes stdin', async () => {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/ikea-3d.js', import.meta.url)), 'mcp', '-o', tmpdir()], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d; });
  await new Promise(r => setTimeout(r, 500));
  child.stdin.end();
  const code = await new Promise(r => child.on('exit', r));
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stderr, /unsettled/);
});

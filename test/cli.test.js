import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BIN = fileURLToPath(new URL('../bin/ikea-3d.js', import.meta.url));
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', input, timeout: 120_000 });
const LIVE = !!process.env.IKEA_LIVE;

test('--help and --version', () => {
  const h = run(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /Usage/);
  assert.match(run(['-v']).stdout, /^\d+\.\d+\.\d+\n$/);
});

test('usage errors exit 1, as JSON with --json', () => {
  assert.equal(run([]).status, 1);
  assert.equal(run(['--quality', '0', '80458207']).status, 1);
  assert.equal(run(['--textures', 'gif', '80458207']).status, 1);
  assert.equal(run(['--bogus']).status, 1);
  const j = run(['--json', '--units', 'ft', '80458207']);
  assert.equal(j.status, 1);
  assert.equal(JSON.parse(j.stdout).error.code, 'USAGE');
});

test('a bad input fails with exit 2 and BAD_INPUT, without the network', () => {
  const r = run(['--json', 'not-a-product']);
  assert.equal(r.status, 2);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.results[0].error.code, 'BAD_INPUT');
});

test('live: search, info, get and stdin against IKEA', { skip: !LIVE && 'set IKEA_LIVE=1 to run' }, async () => {
  const s = JSON.parse(run(['search', 'billy bookcase', '--json', '--limit', '3']).stdout);
  assert.equal(s.ok, true);
  assert.ok(s.results.length > 0);

  const i = JSON.parse(run(['info', '80458207', '--json', '-c', 'fr', '-l', 'fr']).stdout);
  assert.equal(i.results[0].has3d, true);

  const dir = await mkdtemp(join(tmpdir(), 'ikea-3d-live-'));
  try {
    const g = run(['-o', dir, '--json'], 'https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/\n# a comment\n');
    assert.equal(g.status, 0, g.stderr);
    const r = JSON.parse(g.stdout).results[0];
    assert.equal(Math.round(r.dimensionsCm.height), 236);
    assert.deepEqual(await readdir(dir), ['pax-caisson-darmoire-blanc-80458207.glb']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('live: the printed path is relative to the current folder', { skip: !LIVE && 'set IKEA_LIVE=1 to run' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ikea-3d-rel-'));
  try {
    const r = spawnSync(process.execPath, [BIN, '80458207', '-o', 'models', '--no-lookup'], { cwd: dir, encoding: 'utf8', timeout: 120_000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, new RegExp(`^models[\\\\/]80458207\\.glb  `, 'm'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { parseRef, slugify, convert, download, search, loadSharp, IkeaError } from '../src/index.js';
import { ikeaLikeGlb, fakeFetch } from './helpers.js';

const sharp = await loadSharp();

test('parseRef reads links, article numbers and combination numbers', () => {
  assert.deepEqual(parseRef('https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/'),
    { itemNo: '80458207', country: 'fr', lang: 'fr', slug: 'pax-caisson-darmoire-blanc', url: 'https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/' });
  assert.equal(parseRef('https://www.ikea.com/fr/fr/p/malm-cadre-de-lit-haut-2-rangements-blanc-loenset-s49176074/?foo=1#x').itemNo, '49176074');
  assert.equal(parseRef('https://ikea.com/us/en/p/billy-bookcase-white-00263850').country, 'us');
  assert.equal(parseRef('804.582.07').itemNo, '80458207');
  assert.equal(parseRef(' 80458207 ').itemNo, '80458207');
  assert.equal(parseRef('S49176074').itemNo, '49176074');
  assert.equal(parseRef('804-582-07').itemNo, '80458207');
});

test('parseRef rejects anything else with BAD_INPUT', () => {
  for (const bad of ['', '1234', '123456789', 'billy', 'https://example.com/p/x-80458207/', 'https://www.ikea.com/fr/fr/cat/rangement-st001/', 'https://evil-ikea.com/fr/fr/p/x-80458207/']) {
    assert.throws(() => parseRef(bad), e => e instanceof IkeaError && e.code === 'BAD_INPUT', bad);
  }
});

test('slugify makes safe file names', () => {
  assert.equal(slugify("PAX Caisson d'armoire"), 'pax-caisson-d-armoire');
  assert.equal(slugify('blanc/Lönset'), 'blanc-lonset');
  assert.equal(slugify('  ÄNGSMARK — 140×200 '), 'angsmark-140-200');
  assert.ok(slugify('x'.repeat(200)).length <= 80);
});

test('convert removes Draco and turns WebP textures into JPEG', async () => {
  const { info, warnings } = await convert(await ikeaLikeGlb());
  assert.ok(!info.extensions.includes('KHR_draco_mesh_compression'));
  assert.equal(info.triangles, 12);
  if (sharp) {
    assert.deepEqual(info.textures, ['image/jpeg']);
    assert.ok(!info.extensions.includes('EXT_texture_webp'));
    assert.deepEqual(warnings, []);
  } else {
    assert.match(warnings[0], /sharp/);
  }
});

test('convert options: png, keep, keepDraco, units', async () => {
  const glb = await ikeaLikeGlb();
  if (sharp) assert.deepEqual((await convert(glb, { textures: 'png' })).info.textures, ['image/png']);
  const kept = await convert(glb, { textures: 'keep', keepDraco: true });
  if (sharp) assert.deepEqual(kept.info.textures, ['image/webp']);
  const bytes = await kept.io.writeBinary(kept.document);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true))));
  assert.ok(json.extensionsUsed.includes('KHR_draco_mesh_compression'));
  const cm = await convert(glb, { units: 'cm' });
  assert.equal(Math.round(cm.info.bounds.max[1]), 200);
  await assert.rejects(convert(glb, { textures: 'gif' }), TypeError);
  await assert.rejects(convert(glb, { units: 'ft' }), TypeError);
});

test('download writes a plain GLB named after the product', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ikea-3d-'));
  try {
    const fetch = fakeFetch({ glb: await ikeaLikeGlb() });
    const r = await download('123.456.78', { outDir: dir, fetch });
    assert.equal(r.ok, true);
    assert.equal(r.file, join(dir, 'billy-bookcase-white-12345678.glb'));
    assert.deepEqual(r.dimensionsCm, { width: 100, height: 200, depth: 50 });
    assert.equal(r.product.price.currency, 'USD');
    const doc = await new NodeIO().readBinary(new Uint8Array(await readFile(r.file)));
    assert.equal(doc.getRoot().listExtensionsUsed().length, sharp ? 0 : 1);
    await assert.rejects(download('12345678', { outDir: dir, fetch }), e => e.code === 'EXISTS');
    assert.equal((await download('12345678', { outDir: dir, fetch, force: true })).ok, true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('download: link slug, custom name, gltf output, units', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ikea-3d-'));
  try {
    const fetch = fakeFetch({ glb: await ikeaLikeGlb() });
    const a = await download('https://www.ikea.com/fr/fr/p/billy-bibliotheque-blanc-12345678/', { outDir: dir, fetch, lookup: false });
    assert.equal(a.file, join(dir, 'billy-bibliotheque-blanc-12345678.glb'));
    assert.equal(a.product, null);
    const b = await download('12345678', { outDir: dir, fetch, name: 'My Shelf', format: 'gltf', units: 'cm' });
    assert.equal(b.file, join(dir, 'my-shelf.gltf'));
    assert.ok(b.files.some(f => f.endsWith('my-shelf.bin')));
    assert.deepEqual(b.dimensionsCm, { width: 100, height: 200, depth: 50 });
    const gltf = JSON.parse(await readFile(b.file, 'utf8'));
    assert.deepEqual(gltf.nodes.find(n => n.name === 'units_cm').scale, [100, 100, 100]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('download reports NO_MODEL and dry runs download nothing', async () => {
  const fetch = fakeFetch({ glb: await ikeaLikeGlb() });
  await assert.rejects(download('87654321', { fetch, lookup: false }), e => e.code === 'NO_MODEL');
  const dry = await download('12345678', { fetch, dryRun: true, lookup: false });
  assert.equal(dry.has3d, true);
  assert.ok(fetch.calls.every(c => !c.url.endsWith('12345678-mini.glb') || c.method === 'HEAD'));
  const none = await download('87654321', { fetch, dryRun: true, lookup: false });
  assert.equal(none.ok, false);
  assert.equal(none.error.code, 'NO_MODEL');
});

test('search returns products with a has3d flag', async () => {
  const fetch = fakeFetch({ glb: await ikeaLikeGlb(), product: { name: 'BILLY' } });
  const [p] = await search('billy', { fetch });
  assert.equal(p.itemNo, '12345678');
  assert.equal(p.has3d, true);
  assert.equal(p.size, '100x50x200 cm');
});

#!/usr/bin/env node
// ikea-3d: download IKEA 3D models as standard glTF/GLB files.
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { relative, isAbsolute } from 'node:path';
import { download, search, productInfo, hasModel, parseRef, IkeaError, TEXTURE_FORMATS, UNITS, loadSharp } from '../src/index.js';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const HELP = `ikea-3d ${VERSION}: download IKEA 3D models as standard glTF/GLB files

Usage
  ikea-3d [get] <link|number>...     download models (the default command)
  ikea-3d info <link|number>...      product details and whether a 3D model exists
  ikea-3d search <words...>          search the catalogue, with a has3d flag per result
  ikea-3d mcp [-o <dir>]             run as a local MCP server for AI apps (stdio)

Inputs
  A product link (https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/),
  an article number (804.582.07 or 80458207) or a combination number (s49176074).
  With no inputs and a pipe on stdin, one input per line is read from stdin.

Options for get
  -o, --out <dir>          output folder (default: current folder)
  -n, --name <name>        file name without extension (one input only)
  -f, --format <glb|gltf>  one .glb file, or .gltf + .bin + images (default: glb)
  -t, --textures <fmt>     ${TEXTURE_FORMATS.join(' | ')} (default: jpeg)
  -q, --quality <1-100>    JPEG/WebP quality (default: 85)
  -u, --units <unit>       ${Object.keys(UNITS).join(' | ')}: scale the model (default: m, the glTF standard)
      --keep-draco         keep Draco geometry compression (smaller files, fewer apps can open them)
      --force              overwrite existing files
      --dry-run            check that a model exists, download nothing
      --no-lookup          skip the product-name lookup (name files after the number)

Option for mcp
  -o, --out <dir>          models folder (default: $IKEA_3D_OUT, else ~/Downloads/ikea-3d)

Options for every command
  -c, --country <cc>       IKEA country for names and search, e.g. fr, gb, de (default: from the link, else us)
  -l, --lang <ll>          language, e.g. fr, en, de (default: from the link, else en)
      --limit <n>          search results (default: 12)
      --json               print one JSON document on stdout, nothing else
  -h, --help               this help
  -v, --version            version

Exit codes
  0 everything worked   1 usage error   2 at least one input failed (see "error.code" with --json)

Examples
  ikea-3d https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/
  ikea-3d 804.582.07 -o models --units cm
  ikea-3d search "billy bookcase" --country gb --json
  cat list.txt | ikea-3d -o models --json

The models belong to IKEA: use them for your own projects, do not redistribute them.`;

const BOOL = new Set(['keep-draco', 'force', 'dry-run', 'no-lookup', 'json', 'help', 'version']);
let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' }, name: { type: 'string', short: 'n' },
      format: { type: 'string', short: 'f' }, textures: { type: 'string', short: 't' },
      quality: { type: 'string', short: 'q' }, units: { type: 'string', short: 'u' },
      country: { type: 'string', short: 'c' }, lang: { type: 'string', short: 'l' },
      limit: { type: 'string' },
      ...Object.fromEntries([...BOOL].map(k => [k, { type: 'boolean', ...(k === 'help' ? { short: 'h' } : k === 'version' ? { short: 'v' } : {}) }])),
    },
  });
} catch (e) {
  usage(e.message);
}
const { values: v, positionals } = parsed;
const json = v.json;

function usage(message) {
  if (process.argv.includes('--json')) process.stdout.write(JSON.stringify({ ok: false, error: { code: 'USAGE', message } }, null, 2) + '\n');
  else process.stderr.write(`ikea-3d: ${message}\nRun "ikea-3d --help" for usage.\n`);
  process.exit(1);
}
const log = msg => { if (!json) process.stderr.write(msg + '\n'); };
// paths inside the current folder are shown relative to it, others in full
const shown = p => { const r = relative(process.cwd(), p); return r && !r.startsWith('..') && !isAbsolute(r) ? r : p; };
const errOf = e => ({ code: e instanceof IkeaError ? e.code : 'UNEXPECTED', message: e.message });

if (v.help) { process.stdout.write(HELP + '\n'); process.exit(0); }
if (v.version) { process.stdout.write(VERSION + '\n'); process.exit(0); }

let [cmd, ...args] = positionals;
if (!['get', 'info', 'search', 'mcp'].includes(cmd)) { args = positionals; cmd = 'get'; }

if (cmd === 'mcp') {
  if (args.length) usage('mcp takes no inputs; use -o <dir> to choose the models folder');
  const { runStdio } = await import('../src/mcp.js');
  await runStdio({ outDir: v.out, version: VERSION });
  // serve until the client closes stdin, then exit cleanly
  await new Promise(done => { process.stdin.once('end', done); process.stdin.once('close', done); });
  process.exit(0);
}

if (!args.length && !process.stdin.isTTY && cmd !== 'search') {
  const text = await new Promise(res => { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', c => s += c); process.stdin.on('end', () => res(s)); });
  args = text.split(/\r?\n/).map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
}
if (!args.length) usage(cmd === 'search' ? 'search needs some words' : 'give at least one IKEA link or article number');

const quality = v.quality === undefined ? 85 : Number(v.quality);
if (!Number.isInteger(quality) || quality < 1 || quality > 100) usage('--quality must be a whole number from 1 to 100');
if (v.textures && !TEXTURE_FORMATS.includes(v.textures)) usage(`--textures must be one of ${TEXTURE_FORMATS.join(', ')}`);
if (v.units && !(v.units in UNITS)) usage(`--units must be one of ${Object.keys(UNITS).join(', ')}`);
if (v.format && !['glb', 'gltf'].includes(v.format)) usage('--format must be glb or gltf');
if (v.name && args.length > 1) usage('--name works with one input only');
const limit = v.limit === undefined ? 12 : Number(v.limit);
if (!Number.isInteger(limit) || limit < 1 || limit > 100) usage('--limit must be a whole number from 1 to 100');
const loc = { country: v.country?.toLowerCase(), lang: v.lang?.toLowerCase() };

const done = (payload, failed) => {
  if (json) process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  process.exit(failed ? 2 : 0);
};

if (cmd === 'search') {
  try {
    const results = await search(args.join(' '), { country: loc.country ?? 'us', lang: loc.lang ?? 'en', limit });
    if (!json) {
      if (!results.length) log('No results.');
      for (const p of results) {
        const flag = p.has3d === true ? '3D ' : p.has3d === false ? '   ' : '?  ';
        log(`${flag}${p.itemNo}  ${[p.name, p.type, p.variant, p.size].filter(Boolean).join(', ')}${p.price ? `  ${p.price.amount} ${p.price.currency}` : ''}`);
      }
      if (results.length) log('\n"3D" = a model can be downloaded: ikea-3d <number>');
    }
    done({ ok: true, query: args.join(' '), country: loc.country ?? 'us', lang: loc.lang ?? 'en', results }, false);
  } catch (e) {
    log(`Search failed: ${e.message}`);
    done({ ok: false, error: errOf(e) }, true);
  }
}

if (cmd === 'info') {
  const results = [];
  for (const input of args) {
    try {
      const ref = parseRef(input);
      const o = { country: loc.country ?? ref.country ?? 'us', lang: loc.lang ?? ref.lang ?? 'en' };
      const [product, has3d] = await Promise.all([productInfo(ref.itemNo, o).catch(() => null), hasModel(ref.itemNo)]);
      results.push({ input, itemNo: ref.itemNo, ok: true, has3d, product });
      log(`${ref.itemNo}  ${has3d ? '3D model available' : 'no 3D model'}${product ? `  ${[product.name, product.type, product.variant, product.size].filter(Boolean).join(', ')}` : ''}`);
    } catch (e) {
      results.push({ input, ok: false, error: errOf(e) });
      log(`${input}: ${e.message}`);
    }
  }
  done({ ok: results.every(r => r.ok), results }, !results.every(r => r.ok));
}

// get
if (!v['keep-draco'] && (v.textures ?? 'jpeg') !== 'keep' && (v.textures ?? 'jpeg') !== 'webp' && !(await loadSharp())) {
  log('Note: sharp is not installed, textures stay in WebP. "npm install sharp" converts them to JPEG/PNG.');
}
const results = [];
for (const input of args) {
  try {
    const r = await download(input, {
      outDir: v.out, name: v.name, format: v.format, textures: v.textures ?? 'jpeg', quality,
      keepDraco: v['keep-draco'], units: v.units, force: v.force, dryRun: v['dry-run'],
      lookup: !v['no-lookup'], ...loc,
    });
    results.push(r);
    if (v['dry-run']) log(`${r.itemNo}  ${r.has3d ? '3D model available' : 'no 3D model'}`);
    else {
      const d = r.dimensionsCm;
      log(`${shown(r.file)}  ${d.width} × ${d.depth} × ${d.height} cm (W × D × H)`);
      for (const w of r.warnings ?? []) log(`  warning: ${w}`);
    }
  } catch (e) {
    results.push({ input, ok: false, error: errOf(e) });
    log(`${input}: ${e.message}`);
  }
}
done({ ok: results.every(r => r.ok), results }, !results.every(r => r.ok));

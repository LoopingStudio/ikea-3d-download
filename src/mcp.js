// MCP server: the same features as the CLI, as tools an AI app can call.
// Runs locally over stdio: `ikea-3d mcp [--out <dir>]`.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { homedir } from 'node:os';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import { download, search, productInfo, hasModel, parseRef, IkeaError, TEXTURE_FORMATS, UNITS } from './index.js';

/** Where models go when the user did not choose: ~/Downloads/ikea-3d (or $IKEA_3D_OUT). */
export function defaultOutDir(env = process.env) {
  return resolve(env.IKEA_3D_OUT || join(homedir(), 'Downloads', 'ikea-3d'));
}

/** Resolves a subfolder inside the base folder, refusing anything that escapes it. */
export function safeSubfolder(base, sub) {
  if (!sub) return base;
  if (isAbsolute(sub) || /^[a-z]:/i.test(sub)) throw new IkeaError('BAD_INPUT', 'subfolder must be relative to the models folder');
  const target = resolve(base, sub);
  const rel = relative(base, target);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new IkeaError('BAD_INPUT', 'subfolder must stay inside the models folder');
  return target;
}

const errOf = e => ({ code: e instanceof IkeaError ? e.code : 'UNEXPECTED', message: e.message });
const reply = data => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data });
const fail = e => ({ isError: true, ...reply({ ok: false, error: errOf(e) }) });

const INSTRUCTIONS = `Finds IKEA products and downloads their 3D models as standard GLB/glTF files on this computer.
Workflow: search_products in the user's country and language (keep results with has3d: true), confirm the choice with the user if there is any doubt, then download_models.
Never invent article numbers: take them from a link the user gave or from search results. IKEA's search is fuzzy, so check names and sizes before downloading.
NO_MODEL means IKEA has no model for that article: say so and offer a similar product that has one.
The models belong to IKEA: they are for the user's own projects and must not be redistributed.`;

/**
 * @param {object} [o]
 * @param {string} [o.outDir] base folder for downloads
 * @param {string} [o.version]
 * @param {typeof fetch} [o.fetch] for tests
 */
export function createServer({ outDir = defaultOutDir(), version = '0.0.0', fetch: f } = {}) {
  const base = resolve(outDir);
  const server = new McpServer({ name: 'ikea-3d', version }, { instructions: INSTRUCTIONS });
  const loc = { country: z.string().regex(/^[a-z]{2}$/i).optional().describe('IKEA country code, e.g. "fr", "gb", "us", "de". Default: from the link, else "us".'),
    lang: z.string().regex(/^[a-z]{2}$/i).optional().describe('Language code for that country, e.g. "fr", "en", "de". Default: from the link, else "en".') };
  const inputs = z.array(z.string().min(1)).min(1).max(25)
    .describe('IKEA product links, 8-digit article numbers ("804.582.07" or "80458207") or combination numbers ("s49176074")');

  server.registerTool('search_products', {
    title: 'Search IKEA products',
    description: 'Searches IKEA\'s catalogue. Each result has name, type, variant, size, price, link, and has3d (true when a 3D model can be downloaded).',
    inputSchema: { query: z.string().min(1).describe('Search words, ideally in the country\'s language'), ...loc,
      limit: z.number().int().min(1).max(50).optional().describe('Maximum results, default 12') },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ query, country = 'us', lang = 'en', limit = 12 }) => {
    try {
      const results = await search(query, { country: country.toLowerCase(), lang: lang.toLowerCase(), limit, fetch: f });
      return reply({ ok: true, query, country, lang, results });
    } catch (e) { return fail(e); }
  });

  server.registerTool('get_product_info', {
    title: 'Get IKEA product details',
    description: 'For each product: whether a 3D model exists (has3d) and its catalogue details. Downloads nothing.',
    inputSchema: { inputs, ...loc },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ inputs: list, country, lang }) => {
    const results = await Promise.all(list.map(async input => {
      try {
        const ref = parseRef(input);
        const o = { country: (country ?? ref.country ?? 'us').toLowerCase(), lang: (lang ?? ref.lang ?? 'en').toLowerCase(), fetch: f };
        const [product, has3d] = await Promise.all([productInfo(ref.itemNo, o).catch(() => null), hasModel(ref.itemNo, { fetch: f })]);
        return { input, itemNo: ref.itemNo, ok: true, has3d, product };
      } catch (e) { return { input, ok: false, error: errOf(e) }; }
    }));
    return reply({ ok: results.every(r => r.ok), results });
  });

  server.registerTool('download_models', {
    title: 'Download IKEA 3D models',
    description: `Downloads 3D models and converts them to standard files (no Draco compression, JPEG textures by default) in the models folder on this computer: ${base}. Returns each file's path and its size in centimetres. Existing files are not overwritten unless overwrite is true.`,
    inputSchema: {
      inputs,
      subfolder: z.string().optional().describe('Optional folder inside the models folder, e.g. "bedroom"'),
      format: z.enum(['glb', 'gltf']).optional().describe('"glb" (one file, default) or "gltf" (.gltf + .bin + images)'),
      textures: z.enum(TEXTURE_FORMATS).optional().describe('Texture format, default "jpeg"'),
      units: z.enum(Object.keys(UNITS)).optional().describe('Model units, default "m" (the glTF standard). "cm" for apps that ignore units.'),
      overwrite: z.boolean().optional().describe('Replace existing files with the same name. Default false.'),
      ...loc,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async ({ inputs: list, subfolder, format, textures, units, overwrite, country, lang }) => {
    let dir;
    try { dir = safeSubfolder(base, subfolder); } catch (e) { return fail(e); }
    const results = [];
    for (const input of list) {
      try {
        results.push(await download(input, { outDir: dir, format, textures, units, force: overwrite, country: country?.toLowerCase(), lang: lang?.toLowerCase(), fetch: f }));
      } catch (e) { results.push({ input, ok: false, error: errOf(e) }); }
    }
    return reply({ ok: results.every(r => r.ok), folder: dir, results });
  });

  return server;
}

/** Starts the server on stdin/stdout. Logs go to stderr only. */
export async function runStdio(opts) {
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
  const server = createServer(opts);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`ikea-3d MCP server ready, models go to ${resolve(opts?.outDir ?? defaultOutDir())}\n`);
  return server;
}

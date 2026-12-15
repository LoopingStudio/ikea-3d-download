// Library entry point. See README.md for examples.

import { mkdir, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseRef, fetchModel, productInfo, hasModel, search, modelUrl, IkeaError } from './ikea.js';
import { convert, writeModel, loadSharp, TEXTURE_FORMATS, UNITS } from './convert.js';

export { parseRef, fetchModel, productInfo, hasModel, search, modelUrl, IkeaError, convert, writeModel, loadSharp, TEXTURE_FORMATS, UNITS };

/** "PAX Caisson d'armoire" → "pax-caisson-d-armoire" */
export function slugify(text) {
  return String(text ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80).replace(/-+$/, '');
}

const exists = p => access(p).then(() => true, () => false);

/**
 * Downloads one article and writes a converted model.
 * @param {string} input IKEA link, article number or combination number
 * @param {object} [o]
 * @param {string} [o.outDir='.'] folder to write to (created if missing)
 * @param {string} [o.name] file name without extension; default: from the link, the product name, or the number
 * @param {'glb'|'gltf'} [o.format='glb']
 * @param {boolean} [o.force=false] overwrite existing files
 * @param {boolean} [o.lookup=true] ask IKEA's search for the product name and size
 * @param {boolean} [o.dryRun=false] only check that a model exists, write nothing
 * @param {string} [o.country] / [o.lang] used for the product lookup; default from the link, else us/en
 * @param {'jpeg'|'png'|'webp'|'keep'} [o.textures] @param {number} [o.quality] @param {boolean} [o.keepDraco] @param {string} [o.units]
 * @returns {Promise<object>} a result object, see AGENTS.md
 */
export async function download(input, o = {}) {
  const ref = parseRef(input);
  const { itemNo } = ref;
  const country = o.country ?? ref.country ?? 'us';
  const lang = o.lang ?? ref.lang ?? 'en';
  const format = o.format ?? 'glb';
  if (!['glb', 'gltf'].includes(format)) throw new IkeaError('BAD_INPUT', 'format must be glb or gltf');

  let product = null;
  const warnings = [];
  if (o.lookup !== false) {
    try { product = await productInfo(itemNo, { country, lang, fetch: o.fetch }); }
    catch (e) { warnings.push(`Product details unavailable: ${e.message}`); }
  }

  const result = { input: String(input), itemNo, ok: false, product, source: modelUrl(itemNo) };

  if (o.dryRun) {
    result.has3d = await hasModel(itemNo, { fetch: o.fetch });
    result.ok = result.has3d;
    if (!result.has3d) result.error = { code: 'NO_MODEL', message: `IKEA has no 3D model for article ${itemNo}` };
    if (warnings.length) result.warnings = warnings;
    return result;
  }

  const original = await fetchModel(itemNo, { fetch: o.fetch });
  const converted = await convert(original, o);
  warnings.push(...converted.warnings);

  const base = o.name ? slugify(o.name)
    : ref.slug ? `${ref.slug}-${itemNo}`
    : product ? `${slugify([product.name, product.type, product.variant].filter(Boolean).join(' '))}-${itemNo}`
    : itemNo;
  const outDir = resolve(o.outDir ?? '.');
  await mkdir(outDir, { recursive: true });
  const path = join(outDir, `${base || itemNo}.${format}`);
  if (!o.force && await exists(path)) throw new IkeaError('EXISTS', `${path} already exists (use --force to overwrite)`);
  const files = await writeModel(converted, path);

  const { bounds, triangles, textures, extensions } = converted.info;
  const scale = UNITS[o.units ?? 'm'];
  const sizeCm = i => Math.round(((bounds.max[i] - bounds.min[i]) / scale) * 1000) / 10;
  Object.assign(result, {
    ok: true,
    file: path,
    files,
    format,
    units: o.units ?? 'm',
    dimensionsCm: { width: sizeCm(0), height: sizeCm(1), depth: sizeCm(2) },
    triangles,
    textures,
    extensions,
    originalBytes: original.length,
  });
  if (warnings.length) result.warnings = warnings;
  return result;
}

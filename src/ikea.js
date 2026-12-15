// Everything that talks to IKEA's servers: parsing references, finding models,
// looking up product details and searching the catalogue.

const MODEL_BASE = 'https://web-api.ikea.com/us/en/rotera/static/models/';
const SEARCH_BASE = 'https://sik.search.blue.cdtapps.com/';
const TIMEOUT_MS = 60_000;

export class IkeaError extends Error {
  /** @param {string} code machine-readable code, see AGENTS.md */
  constructor(code, message) {
    super(message);
    this.name = 'IkeaError';
    this.code = code;
  }
}

/**
 * Accepts an IKEA product link, an article number ("804.582.07", "80458207")
 * or a combination number ("s49176074") and returns its parts.
 * @returns {{ itemNo: string, country?: string, lang?: string, slug?: string, url?: string }}
 */
export function parseRef(input) {
  const raw = String(input ?? '').trim();
  if (/^https?:\/\//i.test(raw)) {
    let u;
    try { u = new URL(raw); } catch { throw new IkeaError('BAD_INPUT', `Not a valid link: ${raw}`); }
    if (!/(^|\.)ikea\.com$/i.test(u.hostname)) throw new IkeaError('BAD_INPUT', `Not an ikea.com link: ${raw}`);
    const m = u.pathname.match(/^\/([a-z]{2})\/([a-z]{2})\/p\/(?:([^/]*?)-)?s?(\d{8})\/?$/i);
    if (!m) throw new IkeaError('BAD_INPUT', `Not an IKEA product page link: ${raw}`);
    return { itemNo: m[4], country: m[1].toLowerCase(), lang: m[2].toLowerCase(), slug: m[3]?.toLowerCase(), url: `https://www.ikea.com${u.pathname}` };
  }
  const digits = raw.replace(/^s/i, '').replace(/[\s.\-]/g, '');
  if (!/^\d{8}$/.test(digits)) throw new IkeaError('BAD_INPUT', `Expected an IKEA link or an 8-digit article number, got "${raw}"`);
  return { itemNo: digits };
}

/** Public URL of the model IKEA's own "View in 3D" viewer loads. */
export function modelUrl(itemNo) {
  return `${MODEL_BASE}${itemNo}-mini.glb`;
}

async function request(url, init = {}, fetchImpl = globalThis.fetch) {
  try {
    return await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), ...init });
  } catch (e) {
    throw new IkeaError('NETWORK', `Could not reach ${new URL(url).host}: ${e.message}`);
  }
}

/** True when IKEA publishes a 3D model for this article. One HEAD request, nothing downloaded. */
export async function hasModel(itemNo, { fetch: f } = {}) {
  const r = await request(modelUrl(itemNo), { method: 'HEAD' }, f);
  if (r.ok) return true;
  if (r.status === 404 || r.status === 400) return false;
  throw new IkeaError('HTTP', `IKEA answered HTTP ${r.status} for ${itemNo}`);
}

/** Downloads the original (Draco-compressed, WebP-textured) GLB. */
export async function fetchModel(itemNo, { fetch: f } = {}) {
  const r = await request(modelUrl(itemNo), {}, f);
  if (r.status === 404 || r.status === 400) throw new IkeaError('NO_MODEL', `IKEA has no 3D model for article ${itemNo}`);
  if (!r.ok) throw new IkeaError('HTTP', `IKEA answered HTTP ${r.status} for ${itemNo}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length < 12 || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) !== 0x46546c67) {
    throw new IkeaError('BAD_MODEL', `The file IKEA returned for ${itemNo} is not a GLB model`);
  }
  return bytes;
}

function toProduct(p) {
  if (!p) return null;
  const price = p.salesPrice && typeof p.salesPrice.numeral === 'number'
    ? { amount: p.salesPrice.numeral, currency: p.salesPrice.currencyCode ?? null }
    : null;
  return {
    itemNo: p.itemNo,
    combination: p.itemType === 'SPR',
    name: p.name ?? null,
    type: p.typeName ?? null,
    variant: p.validDesignText ?? null,
    size: p.itemMeasureReferenceText ?? null,
    description: p.mainImageAlt ?? null,
    price,
    url: p.pipUrl ?? null,
    imageUrl: p.mainImageUrl ?? null,
  };
}

async function searchRaw(query, { country = 'us', lang = 'en', limit = 24, fetch: f } = {}) {
  const url = `${SEARCH_BASE}${encodeURIComponent(country)}/${encodeURIComponent(lang)}/search-result-page?` +
    new URLSearchParams({ q: query, types: 'PRODUCT', size: String(limit) });
  const r = await request(url, { headers: { Accept: 'application/json' } }, f);
  if (!r.ok) throw new IkeaError('HTTP', `IKEA search answered HTTP ${r.status} (country "${country}", language "${lang}")`);
  const d = await r.json();
  return (d?.searchResultPage?.products?.main?.items ?? []).map(x => x.product).filter(Boolean);
}

/** Product details (name, size, price, link) for one article, or null if the search does not find it. */
export async function productInfo(itemNo, opts = {}) {
  const items = await searchRaw(itemNo, { ...opts, limit: 10 });
  return toProduct(items.find(p => p.itemNo === itemNo));
}

/**
 * Searches IKEA's catalogue. With checkModels (the default), each result says
 * whether a 3D model can be downloaded.
 */
export async function search(query, { country = 'us', lang = 'en', limit = 12, checkModels = true, fetch: f } = {}) {
  const products = (await searchRaw(query, { country, lang, limit, fetch: f })).map(toProduct);
  if (checkModels) {
    await Promise.all(products.map(async p => {
      try { p.has3d = await hasModel(p.itemNo, { fetch: f }); } catch { p.has3d = null; }
    }));
  }
  return products;
}

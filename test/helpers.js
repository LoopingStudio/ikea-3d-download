// Builds an IKEA-like GLB (Draco geometry, WebP texture) in memory so tests run offline.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRDracoMeshCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { loadSharp } from '../src/index.js';

export async function ikeaLikeGlb({ webp = true } = {}) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  // a 1 m × 2 m × 0.5 m box standing on the floor, centred like IKEA's models
  const [w, h, d] = [0.5, 2, 0.25];
  const p = [[-w, 0, -d], [w, 0, -d], [w, h, -d], [-w, h, -d], [-w, 0, d], [w, 0, d], [w, h, d], [-w, h, d]];
  const faces = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 1, 5, 6, 1, 6, 2, 0, 3, 7, 0, 7, 4];
  const position = doc.createAccessor().setType('VEC3').setArray(new Float32Array(p.flat())).setBuffer(buffer);
  const uv = doc.createAccessor().setType('VEC2').setArray(new Float32Array(p.flatMap(([x, y]) => [x + w, y / h]))).setBuffer(buffer);
  const indices = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(faces)).setBuffer(buffer);
  const material = doc.createMaterial('wood');
  const sharp = await loadSharp();
  if (webp && sharp) {
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 120, g: 80, b: 40 } } }).webp().toBuffer();
    material.setBaseColorTexture(doc.createTexture('Basecolor_0').setImage(new Uint8Array(image)).setMimeType('image/webp'));
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }
  const prim = doc.createPrimitive().setAttribute('POSITION', position).setAttribute('TEXCOORD_0', uv).setIndices(indices).setMaterial(material);
  const mesh = doc.createMesh('BILLY').addPrimitive(prim);
  doc.createScene('scene').addChild(doc.createNode('00000000-BILLY').setMesh(mesh));
  doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({ method: KHRDracoMeshCompression.EncoderMethod.SEQUENTIAL });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'draco3d.decoder': await draco3d.createDecoderModule(),
  });
  return io.writeBinary(doc);
}

/** A fetch stand-in that serves one model and one search result. */
export function fakeFetch({ glb, itemNo = '12345678', product = {} }) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET' });
    const u = new URL(url);
    if (u.host === 'web-api.ikea.com') {
      const found = u.pathname.endsWith(`/${itemNo}-mini.glb`);
      return new Response(found && init.method !== 'HEAD' ? glb : null, { status: found ? 200 : 404 });
    }
    if (u.host === 'sik.search.blue.cdtapps.com') {
      const items = u.searchParams.get('q').includes(itemNo) || product.name
        ? [{ product: { itemNo, itemType: 'ART', name: 'BILLY', typeName: 'Bookcase', validDesignText: 'white', itemMeasureReferenceText: '100x50x200 cm', pipUrl: `https://www.ikea.com/us/en/p/billy-bookcase-white-${itemNo}/`, salesPrice: { numeral: 59.99, currencyCode: 'USD' }, ...product } }]
        : [];
      return Response.json({ searchResultPage: { products: { main: { items } } } });
    }
    return new Response(null, { status: 500 });
  };
  fn.calls = calls;
  return fn;
}

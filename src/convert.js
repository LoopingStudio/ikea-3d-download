// Turns IKEA's GLB (Draco geometry, WebP textures) into a plain glTF file
// that Blender, three.js, Unity, Unreal, SketchUp importers and the rest can open.

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, getBounds } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

export const TEXTURE_FORMATS = ['jpeg', 'png', 'webp', 'keep'];
export const UNITS = { m: 1, cm: 100, mm: 1000, in: 1 / 0.0254 };

let sharpPromise;
/** sharp is optional: without it textures stay in WebP. */
export function loadSharp() {
  sharpPromise ??= import('sharp').then(m => m.default).catch(() => null);
  return sharpPromise;
}

let decoderPromise, encoderPromise;
async function makeIO({ encodeDraco = false } = {}) {
  decoderPromise ??= draco3d.createDecoderModule();
  const deps = { 'draco3d.decoder': await decoderPromise };
  if (encodeDraco) {
    encoderPromise ??= draco3d.createEncoderModule();
    deps['draco3d.encoder'] = await encoderPromise;
  }
  const sharp = await loadSharp();
  if (sharp) deps.sharp = sharp;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies(deps);
}

function stats(doc) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const b = getBounds(scene);
  let triangles = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      if (prim.getMode() === 4) triangles += Math.floor((idx ? idx.getCount() : pos?.getCount() ?? 0) / 3);
    }
  }
  return {
    bounds: { min: b.min, max: b.max },
    triangles,
    textures: root.listTextures().map(t => t.getMimeType()),
    extensions: root.listExtensionsUsed().map(e => e.extensionName),
  };
}

/**
 * @param {Uint8Array} glb IKEA's original model
 * @param {object} [o]
 * @param {'jpeg'|'png'|'webp'|'keep'} [o.textures='jpeg']
 * @param {number} [o.quality=85] JPEG/WebP quality, 1-100
 * @param {boolean} [o.keepDraco=false] keep the geometry Draco-compressed (smaller, less compatible)
 * @param {'m'|'cm'|'mm'|'in'} [o.units='m'] glTF is in metres; other units scale the model
 * @returns {Promise<{ document: import('@gltf-transform/core').Document, io: NodeIO, warnings: string[], info: object }>}
 */
export async function convert(glb, { textures = 'jpeg', quality = 85, keepDraco = false, units = 'm' } = {}) {
  if (!TEXTURE_FORMATS.includes(textures)) throw new TypeError(`textures must be one of ${TEXTURE_FORMATS.join(', ')}`);
  if (!(units in UNITS)) throw new TypeError(`units must be one of ${Object.keys(UNITS).join(', ')}`);
  const warnings = [];
  const io = await makeIO({ encodeDraco: keepDraco });
  const doc = await io.readBinary(glb);
  const root = doc.getRoot();

  if (textures !== 'keep') {
    const sharp = await loadSharp();
    const needsWork = root.listTextures().some(t => t.getMimeType() !== `image/${textures}`);
    if (needsWork && !sharp) {
      warnings.push(`sharp is not installed, textures were left as they are (WebP). Run "npm install sharp" to get ${textures.toUpperCase()}.`);
    } else if (needsWork) {
      await doc.transform(textureCompress({ encoder: sharp, targetFormat: textures, quality }));
    }
  }

  const scale = UNITS[units];
  if (scale !== 1) {
    for (const scene of root.listScenes()) {
      const wrapper = doc.createNode(`units_${units}`).setScale([scale, scale, scale]);
      for (const child of scene.listChildren()) { scene.removeChild(child); wrapper.addChild(child); }
      scene.addChild(wrapper);
    }
  }

  for (const ext of root.listExtensionsUsed()) {
    const name = ext.extensionName;
    if (name === 'KHR_draco_mesh_compression' && !keepDraco) ext.dispose();
    if (name === 'EXT_texture_webp' && !root.listTextures().some(t => t.getMimeType() === 'image/webp')) ext.dispose();
  }

  return { document: doc, io, warnings, info: stats(doc) };
}

/** Writes a converted document as .glb (one file) or .gltf (+ .bin + images). Returns the written paths. */
export async function writeModel({ document, io }, path) {
  if (path.toLowerCase().endsWith('.gltf')) {
    const { dirname, join, basename } = await import('node:path');
    // name side files after the model so several models can share a folder
    const base = basename(path).replace(/\.gltf$/i, '');
    const root = document.getRoot();
    root.listBuffers().forEach((b, i) => b.setURI(i ? `${base}_${i}.bin` : `${base}.bin`));
    root.listTextures().forEach((t, i) => {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/ktx2': 'ktx2' }[t.getMimeType()] ?? 'img';
      t.setURI(`${base}_${t.getName() ? t.getName().replace(/[^A-Za-z0-9_-]+/g, '_') : 'texture'}_${i}.${ext}`);
    });
    await io.write(path, document);
    const { readFile } = await import('node:fs/promises');
    const json = JSON.parse(await readFile(path, 'utf8'));
    const files = [path];
    for (const r of [...(json.buffers ?? []), ...(json.images ?? [])]) {
      if (r.uri && !r.uri.startsWith('data:')) files.push(join(dirname(path), decodeURIComponent(r.uri)));
    }
    return files;
  }
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path, await io.writeBinary(document));
  return [path];
}

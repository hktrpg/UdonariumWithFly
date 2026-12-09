import { assertTriangleBudget, MODEL_MAX_FILE_BYTES } from './mesh-ir';
import { dirOfPackagePath, packagePathOf, resolvePackageFile } from './model-package-files';

type Resource = { uri?: string; bufferView?: number; mimeType?: string; byteLength?: number };
interface GltfDocument {
  asset: { version: string };
  buffers?: Resource[];
  images?: Resource[];
  meshes?: { primitives: { indices?: number; attributes: { POSITION?: number }; mode?: number }[] }[];
  nodes?: { mesh?: number }[];
  accessors?: { count: number }[];
  bufferViews?: { buffer: number; byteOffset: number; byteLength: number }[];
}

const magic = 0x46546c67, jsonChunk = 0x4e4f534a, binChunk = 0x004e4942;
const align = (n: number) => Math.ceil(n / 4) * 4;
export const modelFilePattern = /^([a-f0-9]{64})\.glb$/;

function checkSize(bytes: number): void {
  if (bytes > MODEL_MAX_FILE_BYTES) throw new Error('MODEL_FILE_TOO_LARGE');
}

function parseDocument(text: string): GltfDocument {
  const doc: GltfDocument = JSON.parse(text);
  if (doc.asset?.version !== '2.0') throw new Error('MODEL_INVALID_GLTF');
  let triangles = 0;
  for (const node of doc.nodes ?? []) {
    for (const part of doc.meshes?.[node.mesh]?.primitives ?? []) {
      const count = doc.accessors?.[part.indices ?? part.attributes.POSITION]?.count;
      if (!Number.isSafeInteger(count) || count < 0) throw new Error('MODEL_INVALID_GLTF');
      const mode = part.mode ?? 4;
      triangles += mode === 4 ? count / 3 : mode >= 5 ? Math.max(0, count - 2) : 0;
    }
  }
  assertTriangleBudget(triangles);
  return doc;
}

async function unpack(file: File) {
  checkSize(file.size);
  if (!/\.glb$/i.test(file.name)) return { doc: parseDocument(await file.text()), tail: new Blob() };
  const header = new DataView(await file.slice(0, 20).arrayBuffer());
  if (header.byteLength !== 20 || header.getUint32(0, true) !== magic || header.getUint32(4, true) !== 2
    || header.getUint32(8, true) !== file.size || header.getUint32(16, true) !== jsonChunk) throw new Error('MODEL_INVALID_GLTF');
  const end = 20 + header.getUint32(12, true);
  if (end > file.size || end % 4) throw new Error('MODEL_INVALID_GLTF');
  return { doc: parseDocument(await file.slice(20, end).text()), tail: file.slice(end) };
}

function dataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Embed only resources referenced by the primary document. Keep existing GLB binary chunks intact. */
export async function packageDirectModel(files: File[]): Promise<File> {
  const primary = files.find(f => /\.glb$/i.test(f.name)) ?? files.find(f => /\.gltf$/i.test(f.name));
  if (!primary) throw new Error('MODEL_NO_GLTF');
  const { doc, tail: originalTail } = await unpack(primary);
  let tail = originalTail;
  const base = dirOfPackagePath(packagePathOf(primary));
  let bytes = primary.size;
  let changed = false;
  const local = (uri: string) => {
    if (/^(?:[a-z][\w+.-]*:|[\/\\])/i.test(uri)) throw new Error('MODEL_LOCAL_RESOURCE');
    const file = resolvePackageFile(files, uri, base);
    if (!file || file === primary) throw new Error('MODEL_LOCAL_RESOURCE');
    return file;
  };
  const mimeOf = (file: File) => file.type && file.type !== 'application/octet-stream' ? file.type
    : ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[file.name.split('.').pop()?.toLowerCase()] || 'application/octet-stream');

  // The usual .gltf + .bin + textures case stays binary. Existing accessor offsets are preserved.
  const buffer = doc.buffers?.[0];
  if (/\.gltf$/i.test(primary.name) && buffer?.uri && !/^data:/i.test(buffer.uri)) {
    const first = local(buffer.uri);
    if (first.size < buffer.byteLength) throw new Error('MODEL_INVALID_GLTF');
    checkSize(primary.size + first.size);
    const parts: BlobPart[] = [first];
    let offset = first.size;
    delete buffer.uri;
    const views = doc.bufferViews ??= [];
    const textures = new Map<File, number>();
    for (const image of doc.images ?? []) {
      if (!image.uri || /^data:/i.test(image.uri)) continue;
      const texture = local(image.uri);
      let index = textures.get(texture);
      if (index === undefined) {
        const aligned = align(offset);
        checkSize(primary.size + aligned + texture.size);
        parts.push(new Uint8Array(aligned - offset), texture);
        index = views.push({ buffer: 0, byteOffset: aligned, byteLength: texture.size }) - 1;
        textures.set(texture, index);
        offset = aligned + texture.size;
      }
      delete image.uri;
      image.mimeType = image.mimeType || mimeOf(texture);
      image.bufferView = index;
    }
    buffer.byteLength = offset;
    const header = new DataView(new ArrayBuffer(8));
    header.setUint32(0, align(offset), true);
    header.setUint32(4, binChunk, true);
    tail = new Blob([header.buffer, ...parts, new Uint8Array(align(offset) - offset)]);
    bytes += tail.size;
    changed = true;
  }

  // Secondary buffers and sidecars of an existing GLB retain their original buffer indices.
  const encoded = new Map<File, string>();
  for (const item of [...doc.buffers ?? [], ...doc.images ?? []]) {
    if (!item.uri || /^data:/i.test(item.uri)) continue;
    const file = local(item.uri);
    bytes += Math.ceil(file.size / 3) * 4;
    checkSize(bytes);
    let uri = encoded.get(file);
    if (!uri) {
      uri = await dataUri(file.slice(0, file.size, mimeOf(file)));
      encoded.set(file, uri);
    }
    item.uri = uri;
    changed = true;
  }
  if (!changed && /\.glb$/i.test(primary.name)) return primary;
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const padded = align(json.length), size = 20 + padded + tail.size;
  checkSize(size);
  const header = new DataView(new ArrayBuffer(20));
  [magic, 2, size, padded, jsonChunk].forEach((value, i) => header.setUint32(i * 4, value, true));
  return new File([header.buffer, json, new Uint8Array(padded - json.length).fill(32), tail], primary.name.replace(/\.gltf$/i, '.glb'), { type: 'model/gltf-binary' });
}

export async function modelDigest(file: Blob): Promise<string> {
  checkSize(file.size);
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function referencedModels(xml: string): string[] {
  return [...new Set(Array.from(xml.matchAll(/\bmodelIdentifier\s*=\s*["']([a-f0-9]{64})["']/gi), m => m[1].toLowerCase()))];
}

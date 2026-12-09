import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { packageDirectModel, modelDigest, referencedModels } from './direct-model-package';
import { FolderMediaHydrator } from 'service/folder-media-hydrator';
import { acquireModel } from './model-renderer';
import { modelAssets } from './model-assets';
import { FileArchiver } from '../core/file-storage/file-archiver';
import { EventSystem } from '../core/system';
import { ObjectSerializer } from '../core/synchronize-object/object-serializer';
import { Terrain } from '../terrain';
import { GameCharacter } from '../game-character';

async function cubePackage(color = '#ed402b'): Promise<File[]> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 4, 4);
  const texture = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: texture }));
  const glb = await new GLTFExporter().parseAsync(mesh, { binary: true }) as ArrayBuffer;
  mesh.geometry.dispose(); mesh.material.dispose(); texture.dispose();
  const jsonBytes = new DataView(glb).getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, jsonBytes)));
  const bin = glb.slice(28 + jsonBytes);
  doc.buffers[0].uri = 'mesh.bin';
  const image = doc.images[0];
  const view = doc.bufferViews[image.bufferView];
  delete image.bufferView;
  image.uri = 'skin.png';
  return [new File([JSON.stringify(doc)], 'cube.gltf'), new File([bin], 'mesh.bin'),
    new File([bin.slice(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength)], 'skin.png', { type: 'image/png' })];
}

describe('Direct models and baked room compatibility', () => {
  it('embeds local sidecars, round-trips binary archive assets and preserves synced references', async () => {
    const files = await cubePackage();
    await expectAsync(packageDirectModel(files.slice(0, 2))).toBeRejectedWithError('MODEL_LOCAL_RESOURCE');
    const file = await packageDirectModel(files);
    const id = await modelDigest(file);
    const archived = new File([file], id + '.glb', { type: 'model/gltf-binary' });
    const terrain = Terrain.create('scenery', 2, 2, 2, 'wall', 'floor');
    const token = GameCharacter.create('mini', 1, 'portrait');
    try {
      terrain.modelIdentifier = token.modelIdentifier = id;
      await FileArchiver.instance.importMediaFile(archived);
      expect(await modelDigest(modelAssets.get(id)!)).toBe(id);
      const xml = terrain.toXml() + token.toXml();
      expect(referencedModels(xml)).toEqual([id]);
      const copy = ObjectSerializer.instance.parseXml(terrain.toXml()) as Terrain;
      try { expect(copy.modelIdentifier).toBe(id); expect(copy.width).toBe(2); } finally { copy.destroy(); }
      expect(token.toXml()).toContain('portrait');
    } finally { token.destroy(); terrain.destroy(); }
  });

  it('publishes only completed imports and retains their file until the last piece is removed', async () => {
    const prepared = await modelAssets.prepare(await cubePackage());
    expect(modelAssets.get(prepared.id)).toBeUndefined();
    const a = Terrain.create('first', 1, 1, 1, '', '');
    const b = GameCharacter.create('second', 1, 'portrait');
    try {
      a.modelIdentifier = b.modelIdentifier = prepared.id;
      prepared.publish();
      a.destroy();
      await Promise.resolve();
      expect(modelAssets.get(prepared.id)).toBe(prepared.file);
      b.destroy();
      await Promise.resolve();
      expect(modelAssets.get(prepared.id)).toBeUndefined();
    } finally { a.destroy(); b.destroy(); }
  });

  it('keeps a model referenced by later ZIP entries and releases an unused model after restore', async () => {
    const used = await modelAssets.prepare(await cubePackage());
    const orphan = await modelAssets.prepare(await cubePackage('#2830aa'));
    const source = Terrain.create('archived terrain', 1, 1, 1, '', '');
    source.modelIdentifier = used.id;
    const xml = new File([source.toXml()], 'terrain.xml', { type: 'application/xml' });
    source.destroy();
    const published = jasmine.createSpy('orphan was imported');
    let restored: Terrain;
    const listener = {};
    EventSystem.register(listener)
      .on('MODEL_AVAILABLE/' + orphan.id, published)
      .on('XML_LOADED', e => { restored = ObjectSerializer.instance.parseXml(e.data.xmlElement) as Terrain; });
    try {
      const archiver = FileArchiver.instance;
      const zip = await archiver.createZipBlobAsync([used.file, orphan.file, xml]);
      await archiver.load([new File([zip], 'room.zip', { type: 'application/zip' })]);
      await Promise.resolve();
      expect(published).toHaveBeenCalled();
      expect(restored.modelIdentifier).toBe(used.id);
      expect(modelAssets.get(used.id)?.size).toBe(used.file.size);
      expect(modelAssets.get(orphan.id)).toBeUndefined();
    } finally {
      EventSystem.unregister(listener);
      restored?.destroy();
    }
  });

  it('drops a late folder model after its last piece was removed during the read', async () => {
    const asset = await modelAssets.prepare(await cubePackage());
    const terrain = Terrain.create('removed while loading', 1, 1, 1, '', '');
    terrain.modelIdentifier = asset.id;
    const loading = FileArchiver.instance.importMediaFile(asset.file);
    terrain.destroy();
    await loading;
    expect(modelAssets.get(asset.id)).toBeUndefined();
  });

  it('coalesces thirty folder model reads and allows a later retry after a failed read', async () => {
    const hydrator = FolderMediaHydrator.instance;
    const asset = await modelAssets.prepare(await cubePackage());
    spyOn(hydrator, 'canHydrate').and.returnValue(true);
    let readable = false;
    const disk = spyOn<any>(hydrator, 'importMediaByHash').and.callFake(async () => {
      if (readable) asset.publish();
      return readable;
    });
    const copies = () => Promise.all(Array.from({ length: 30 }, () => hydrator.hydrateModel(asset.id)));
    try {
      expect((await copies()).every(result => !result)).toBeTrue();
      expect(disk).toHaveBeenCalledTimes(1);
      readable = true;
      expect((await copies()).every(Boolean)).toBeTrue();
      expect(await hydrator.hydrateModel(asset.id)).toBeTrue();
      expect(disk).toHaveBeenCalledTimes(2);
    } finally { modelAssets.releaseUnused(asset.id); }
  });

  it('uses shared geometry and textures across 30 independently posed instances, releases the last lease', async () => {
    const file = await packageDirectModel(await cubePackage());
    const id = await modelDigest(file);
    const leases = await Promise.all(Array.from({ length: 30 }, () => acquireModel(id, file)));
    const meshOf = (index: number) => leases[index].model.getObjectByProperty('isMesh', true) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const geometry = meshOf(0).geometry;
    const map = meshOf(0).material.map;
    const dispose = spyOn(geometry, 'dispose').and.callThrough();
    const freeTexture = spyOn(map, 'dispose').and.callThrough();
    try {
      expect(new Set(leases.map((_, i) => meshOf(i).geometry)).size).toBe(1);
      expect(new Set(leases.map((_, i) => meshOf(i).material.map)).size).toBe(1);
      leases[0].model.position.x = 1;
      expect(leases[1].model.position.x).toBe(0);
      leases[0].release();
      expect(dispose).not.toHaveBeenCalled();
      const canvas = document.createElement('canvas');
      leases[29].draw(canvas, 50, 50, 50, 46, 30, 96, 0);
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, 96, 96).data;
      expect(pixels.some((v, i) => i % 4 === 3 && v > 0)).toBeTrue();
    } finally { leases.forEach(lease => lease.release()); }
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(freeTexture).toHaveBeenCalledTimes(1);
  });
});

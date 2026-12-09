import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { acquireModel } from '../src/app/class/terrain-model/model-renderer';

async function texturedCube(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f83';
  ctx.fillRect(0, 0, 4, 4);
  const map = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshStandardMaterial({ map });
  const cube = new THREE.Mesh(new THREE.BoxGeometry(), material);
  try {
    const bytes = await new GLTFExporter().parseAsync(cube, { binary: true }) as ArrayBuffer;
    return new File([bytes], 'cube.glb');
  } finally { cube.geometry.dispose(); material.dispose(); map.dispose(); }
}

export async function measureModels() {
  const file = await texturedCube();
  const rows = [];
  for (const count of [1, 10, 30]) {
    for (const shared of [false, true]) {
      const start = performance.now();
      const leases = await Promise.all(Array.from({ length: count }, (_, i) => acquireModel(shared ? 'copy' : 'copy-' + i, file)));
      const acquireMs = Math.round(performance.now() - start);
      try {
        const meshes = leases.map(lease => lease.model.getObjectByProperty('isMesh', true) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>);
        const canvases = leases.map(() => document.createElement('canvas'));
        const samples: number[] = [];
        for (let frame = 0; frame < 15; frame++) {
          await new Promise(requestAnimationFrame);
          const begin = performance.now();
          leases.forEach((lease, i) => lease.draw(canvases[i], 50, 50, 50, 46, frame * 3, 96, 0));
          if (frame >= 3) samples.push(performance.now() - begin);
        }
        samples.sort((a, b) => a - b);
        rows.push({ count, shared, acquireMs, drawP95Ms: +samples[Math.ceil(samples.length * .95) - 1].toFixed(1),
          geometries: new Set(meshes.map(mesh => mesh.geometry)).size,
          textures: new Set(meshes.map(mesh => mesh.material.map)).size });
      } finally { leases.forEach(lease => lease.release()); }
    }
  }
  return rows;
}

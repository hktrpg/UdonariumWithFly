import { loadGltfScene, LoadedGltf } from './load-gltf';
import type { Object3D, AnimationMixer, Scene, WebGLRenderer } from 'three';

interface Instance {
  model: Object3D;
  mixer?: AnimationMixer;
  draw(canvas: HTMLCanvasElement, width: number, height: number, depth: number, pitch: number, yaw: number, pixels: number, delta: number, roll?: number): void;
  release(): void;
}
interface SharedModel {
  refs: number;
  loaded: Promise<LoadedGltf>;
  // Keep one bounded view for identical static pieces. Animated poses are always rendered independently.
  view?: { key: string; canvas: HTMLCanvasElement };
}
const assets = new Map<string, SharedModel>();
let renderer: WebGLRenderer | undefined;

/** A single WebGL context renders into the CSS tabletop. Each token retains its own pose and output surface. */
export async function acquireModel(id: string, file: File): Promise<Instance> {
  let entry = assets.get(id);
  if (!entry) {
    entry = { refs: 0, loaded: loadGltfScene([file], true) };
    assets.set(id, entry);
  }
  entry.refs++;
  let loaded: LoadedGltf;
  let scene: Scene, mixer: AnimationMixer;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    mixer?.stopAllAction();
    if (mixer) mixer.uncacheRoot(mixer.getRoot());
    scene?.traverse((obj: any) => { if (obj.isSkinnedMesh) obj.skeleton.dispose(); });
    if (--entry.refs === 0) {
      assets.delete(id);
      if (entry.view) { entry.view.canvas.width = entry.view.canvas.height = 0; entry.view = undefined; }
      loaded?.dispose();
      if (!assets.size && renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer = undefined;
      }
    }
  };
  try {
    loaded = await entry.loaded;
    const { THREE } = loaded;
    renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true });
    const { clone } = await import('three/examples/jsm/utils/SkeletonUtils.js');
    const model = clone(loaded.scene);
    if (loaded.animations?.length) {
      mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(loaded.animations[0]).play();
    }
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const origin = new THREE.Group(), scaled = new THREE.Group(), board = new THREE.Group();
    origin.add(model);
    origin.position.copy(center).negate();
    scaled.add(origin);
    const axes = new THREE.Group();
    axes.add(scaled);
    axes.rotation.x = Math.PI / 2;
    board.add(axes);
    scene = new THREE.Scene();
    scene.add(board, new THREE.HemisphereLight(0xffffff, 0x8090a0, 1.6));
    const light = new THREE.DirectionalLight(0xffffff, 1.5);
    light.position.set(-2, 3, 4);
    scene.add(light);
    const camera = new THREE.OrthographicCamera();
    return { model, mixer, release, draw(canvas, width, height, depth, pitch, yaw, pixels, delta, roll = 0) {
      const ctx = canvas.getContext('2d');
      if (!ctx || renderer.getContext().isContextLost()) throw new Error('MODEL_NO_WEBGL');
      if (canvas.width !== pixels || canvas.height !== pixels) canvas.width = canvas.height = pixels;
      // Position on the board and CSS colour effects are applied outside this projection.
      const key = !mixer && entry.refs > 1 ? [width, height, depth, pitch, yaw, roll, pixels].join('/') : '';
      if (key && entry.view?.key === key) {
        ctx.clearRect(0, 0, pixels, pixels);
        ctx.drawImage(entry.view.canvas, 0, 0);
        return;
      }
      const span = Math.max(1, Math.hypot(width, height, depth));
      scaled.scale.set(width / (size.x || 1), height / (size.y || 1), depth / (size.z || 1));
      board.rotation.set(-pitch * Math.PI / 180, roll * Math.PI / 180, -yaw * Math.PI / 180, 'YXZ');
      camera.left = camera.bottom = -span / 2;
      camera.right = camera.top = span / 2;
      camera.near = 0.1;
      camera.far = span * 4;
      camera.position.z = span * 2;
      camera.updateProjectionMatrix();
      mixer?.update(delta);
      if (renderer.domElement.width !== pixels || renderer.domElement.height !== pixels) renderer.setSize(pixels, pixels, false);
      renderer.render(scene, camera);
      ctx.clearRect(0, 0, pixels, pixels);
      ctx.drawImage(renderer.domElement, 0, 0);
      if (key) {
        const cached = entry.view?.canvas ?? document.createElement('canvas');
        if (cached.width !== pixels || cached.height !== pixels) cached.width = cached.height = pixels;
        const copy = cached.getContext('2d');
        if (copy) {
          copy.clearRect(0, 0, pixels, pixels);
          copy.drawImage(canvas, 0, 0);
          entry.view = { key, canvas: cached };
        }
      }
    } };
  } catch (error) { release(); throw error; }
}

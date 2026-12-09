import { BufferSharingTask } from '../core/file-storage/buffer-sharing-task';
import { ObjectStore } from '../core/synchronize-object/object-store';
import type { ObjectNode } from '../core/synchronize-object/object-node';
import { EventSystem, Network } from '../core/system';
import { MODEL_MAX_FILE_BYTES } from './mesh-ir';
import { modelDigest, modelFilePattern, packageDirectModel } from './direct-model-package';

type Transfer = BufferSharingTask<Uint8Array>;
const roomKey = () => Network.peer.isRoom ? JSON.stringify([Network.peer.roomId, Network.peer.roomName, Network.peer.hasPassword]) : '';
const valid = (id: string) => /^[a-f0-9]{64}$/.test(id);
const key = (id: string, receiver: string) => 'model/' + id + '/' + receiver;

/** Room binary assets travel separately from frequently updated object state. */
class ModelAssets {
  private files = new Map<string, File>();
  private releaseCandidates = new Set<string>();
  private releaseScheduled = false;
  private restores = 0;
  private wanted = new Map<string, number>();
  private active = new Map<string, Transfer>();
  private initialized = false;
  private room: string;
  private generation = 0;
  private retry?: ReturnType<typeof setInterval>;

  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.room = roomKey();
    EventSystem.register(this)
      .on('OPEN_NETWORK', () => {
        if (this.room && this.room !== roomKey()) {
          this.files.clear();
          this.wanted.clear();
        }
        this.room = roomKey();
        this.refresh();
      })
      .on('CLOSE_NETWORK', () => this.endTransfers())
      .on('NETWORK_SESSION_CHANGING', () => this.endTransfers())
      .on('CONNECT_PEER', () => this.refresh())
      .on<string>('QUERY_MODEL', e => {
        if (!e.isSendFromSelf && this.files.has(e.data) && this.referenced(e.data)) EventSystem.call('OFFER_MODEL', e.data, e.sendFrom);
      })
      .on<string>('OFFER_MODEL', e => {
        const id = e.data;
        if (!this.wanted.has(id) || this.files.has(id) || !Network.peerIds.includes(e.sendFrom)) return;
        const transferId = key(id, Network.peerId);
        if (this.active.has(transferId) || this.active.size >= 3) return;
        const task = BufferSharingTask.createReceiveTask<Uint8Array>(transferId, e.sendFrom, MODEL_MAX_FILE_BYTES + 16);
        const generation = this.generation;
        this.active.set(transferId, task);
        task.onfinish = (_, data) => {
          this.active.delete(transferId);
          if (task.didCompleteSuccessfully && data instanceof Uint8Array && generation === this.generation) {
            void this.restore(new File([new Uint8Array(data).buffer], id + '.glb'), 'referenced').catch(err => console.warn('Model transfer failed', err));
          }
        };
        task.start();
        EventSystem.call('REQUEST_MODEL', id, e.sendFrom);
      })
      .on<string>('REQUEST_MODEL', e => {
        const file = this.files.get(e.data);
        const transferId = key(e.data, e.sendFrom);
        if (!file || !this.referenced(e.data) || !Network.peerIds.includes(e.sendFrom) || this.active.size >= 3 || this.active.has(transferId)) return;
        const task = BufferSharingTask.createSendTask<Uint8Array>(transferId, e.sendFrom);
        this.active.set(transferId, task);
        task.oncancel = task.onfinish = () => this.active.delete(transferId);
        void file.arrayBuffer().then(bytes => {
          if (this.active.get(transferId) === task) task.start(new Uint8Array(bytes));
        }).catch(() => this.active.delete(transferId));
      });
  }

  private referenced(id: string): boolean {
    return ['terrain', 'character'].some(alias =>
      ObjectStore.instance.getObjects<ObjectNode>(alias).some(piece => piece.getAttribute('modelIdentifier') === id));
  }

  private endTransfers(): void {
    this.generation++;
    for (const task of this.active.values()) task.cancel();
    this.active.clear();
    this.stopTimer();
  }

  get(id: string): File | undefined { return this.files.get(id); }

  /** Archive media can arrive before replacement objects with the same IDs. */
  beginRestore(): void { this.restores++; }
  endRestore(): void {
    this.restores--;
    this.scheduleReleases();
  }

  releaseUnused(id: string): void {
    if (!id || !this.files.has(id)) return;
    this.releaseCandidates.add(id);
    this.scheduleReleases();
  }

  private scheduleReleases(): void {
    if (this.restores || this.releaseScheduled || !this.releaseCandidates.size) return;
    this.releaseScheduled = true;
    queueMicrotask(() => {
      this.releaseScheduled = false;
      if (this.restores) return;
      for (const alias of ['terrain', 'character']) {
        for (const piece of ObjectStore.instance.getObjects<ObjectNode>(alias)) {
          this.releaseCandidates.delete(piece.getAttribute('modelIdentifier'));
        }
      }
      for (const id of this.releaseCandidates) this.files.delete(id);
      this.releaseCandidates.clear();
    });
  }

  async prepare(files: File[], expectedId?: string) {
    this.initialize();
    const generation = this.generation;
    const file = await packageDirectModel(files);
    const id = await modelDigest(file);
    if (expectedId && expectedId !== id) throw new Error('MODEL_INVALID_GLTF');
    if (generation !== this.generation) throw new DOMException('Room changed', 'AbortError');
    const stored = this.files.get(id) ?? new File([file], id + '.glb', { type: 'model/gltf-binary' });
    return { id, file: stored, publish: () => {
      if (generation !== this.generation) throw new DOMException('Room changed', 'AbortError');
      if (this.files.has(id)) return;
      this.files.set(id, stored);
      this.updateTimer();
      EventSystem.trigger('MODEL_AVAILABLE/' + id, null);
    } };
  }

  async restore(file: File, scope: 'archive' | 'referenced' = 'archive'): Promise<void> {
    const match = modelFilePattern.exec(file.name.split(/[\/\\]/).pop());
    if (!match || this.files.has(match[1])) return;
    const asset = await this.prepare([file], match[1]);
    // A queued folder read or peer transfer can finish after its last piece was removed.
    if (scope === 'archive') {
      asset.publish();
      this.releaseUnused(asset.id); // Defer until the outer archive's XML has restored its references.
    } else if (this.wanted.has(asset.id) || this.referenced(asset.id)) {
      asset.publish();
    }
  }

  watch(id: string): () => void {
    if (!valid(id)) return () => {};
    this.initialize();
    this.wanted.set(id, (this.wanted.get(id) ?? 0) + 1);
    if (this.wanted.get(id) === 1 && !this.files.has(id) && Network.peerIds.length) EventSystem.call('QUERY_MODEL', id);
    this.updateTimer();
    return () => {
      const count = (this.wanted.get(id) ?? 1) - 1;
      if (count) this.wanted.set(id, count);
      else {
        this.wanted.delete(id);
        this.releaseUnused(id);
      }
      this.updateTimer();
    };
  }

  /** Allow a low-quality client to back up full models without allocating any GPU resources. */
  async fetchForBackup(ids: string[], timeout = 15000): Promise<void> {
    const missing = ids.filter(id => valid(id) && !this.files.has(id));
    if (!missing.length || !Network.peerIds.length) return;
    await new Promise<void>(resolve => {
      const owner = {};
      const releases: (() => void)[] = [];
      const pending = new Set(missing);
      const finish = () => {
        clearTimeout(timer);
        EventSystem.unregister(owner);
        for (const release of releases) release();
        resolve();
      };
      const timer = setTimeout(finish, timeout);
      const observer = EventSystem.register(owner).on('NETWORK_SESSION_CHANGING', finish).on('CLOSE_NETWORK', finish);
      for (const id of missing) {
        observer.on('MODEL_AVAILABLE/' + id, () => { pending.delete(id); if (!pending.size) finish(); });
        releases.push(this.watch(id));
      }
    });
  }

  private stopTimer(): void { clearInterval(this.retry); this.retry = undefined; }
  private updateTimer(): void {
    const waiting = Network.peerIds.length && [...this.wanted.keys()].some(id => !this.files.has(id));
    if (!waiting) this.stopTimer();
    else if (!this.retry) this.retry = setInterval(() => this.refresh(), 12000);
  }
  private refresh(): void {
    if (Network.peerIds.length) {
      for (const id of this.wanted.keys()) {
        if (!this.files.has(id) && !this.active.has(key(id, Network.peerId))) EventSystem.call('QUERY_MODEL', id);
      }
    }
    this.updateTimer();
  }
}

export const modelAssets = new ModelAssets();

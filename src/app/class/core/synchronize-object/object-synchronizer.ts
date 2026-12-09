import { EventSystem, Network } from '../system';
import { netDebug } from '../system/network/net-debug';
import { ChatTabList } from '../../chat-tab-list';
import { GameObject, ObjectContext } from './game-object';
import { markForChanged } from './object-event-extension';
import { ObjectFactory } from './object-factory';
import { CatalogItem, ObjectStore } from './object-store';
import { SynchronizeRequest, SynchronizeTask } from './synchronize-task';

type PeerId = string;
type ObjectIdentifier = string;

export class ObjectSynchronizer {
  private static _instance: ObjectSynchronizer
  static get instance(): ObjectSynchronizer {
    if (!ObjectSynchronizer._instance) ObjectSynchronizer._instance = new ObjectSynchronizer();
    return ObjectSynchronizer._instance;
  }

  private requestMap: Map<ObjectIdentifier, SynchronizeRequest> = new Map();
  private peerMap: Map<PeerId, SynchronizeTask[]> = new Map();
  private tasks: SynchronizeTask[] = [];
  /** Nested hold: skip inbound apply and delay catalog send (folder resume / ZIP load). */
  private peerSyncHold = 0;
  private pendingCatalogPeers = new Set<PeerId>();
  private pendingInboundCatalogs: { items: CatalogItem[]; sendFrom: string }[] = [];
  private pendingInboundUpdates: { context: ObjectContext; sendFrom: string }[] = [];
  /** Join probe: pull host catalogs/requests while still holding inbound apply. */
  private joinFetch = false;
  /** Ignore stale inbound pose updates shortly after local drag release (prevents one-frame snap-back). */
  private poseGraceUntil = new Map<ObjectIdentifier, number>();
  static readonly POSE_GRACE_MS = 900;

  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private probeIndex = 0;
  private catalogSends = new Map<string, number>();

  private constructor() { }

  /** Call after committing a drag pose so in-flight peer updates do not overwrite it. */
  markPoseGraceReleased(identifier: ObjectIdentifier) {
    if (!identifier) return;
    this.poseGraceUntil.set(identifier, performance.now() + ObjectSynchronizer.POSE_GRACE_MS);
  }

  private isPoseGraceActive(identifier: ObjectIdentifier): boolean {
    const until = this.poseGraceUntil.get(identifier);
    if (!until) return false;
    if (performance.now() >= until) {
      this.poseGraceUntil.delete(identifier);
      return false;
    }
    return true;
  }

  initialize() {
    this.destroy();
    EventSystem.register(this)
      .on('CONNECT_PEER', 2, event => {
        if (!event.isSendFromSelf) return;
        netDebug('CONNECT_PEER GameRoomService !!!', event.data.peerId);
        this.scrubStaleHolders();
        this.startProbes();
        if (this.peerSyncHold > 0) {
          this.pendingCatalogPeers.add(event.data.peerId);
          return;
        }
        this.sendCatalog(event.data.peerId);
      })
      .on('CLOSE_NETWORK', () => this.resetRoom())
      .on('NETWORK_SESSION_CHANGING', () => this.resetRoom())
      .on('DISCONNECT_PEER', event => {
        this.stopCatalog(event.data.peerId);
        if (!Network.peerIds.some(id => id !== event.data.peerId)) this.stopProbes();
        this.removePeerMap(event.data.peerId);
        this.pendingCatalogPeers.delete(event.data.peerId);
        this.scrubHolderPeer(event.data.peerId);
      })
      .on<CatalogItem[]>('SYNCHRONIZE_GAME_OBJECT', event => {
        if (event.isSendFromSelf) return;
        if (this.peerSyncHold > 0) {
          if (this.joinFetch) {
            this.applyInboundCatalog(event.data, event.sendFrom);
          } else {
            const items = Array.isArray(event.data) ? event.data.slice() : [];
            this.pendingInboundCatalogs.push({ items, sendFrom: event.sendFrom });
          }
          return;
        }
        this.applyInboundCatalog(event.data, event.sendFrom);
      })
      .on('REQUEST_GAME_OBJECT', event => {
        if (event.isSendFromSelf) return;
        if (this.peerSyncHold > 0) return;
        if (ObjectStore.instance.isDeleted(event.data)) {
          EventSystem.call('DELETE_GAME_OBJECT', { aliasName: '', identifier: event.data }, event.sendFrom);
        } else {
          let object: GameObject = ObjectStore.instance.get(event.data);
          if (object) EventSystem.call('UPDATE_GAME_OBJECT', object.toContext(), event.sendFrom);
        }
      })
      .on('UPDATE_GAME_OBJECT', 1000, event => {
        if (this.peerSyncHold > 0 && !event.isSendFromSelf) {
          this.pendingInboundUpdates.push({ context: event.data, sendFrom: event.sendFrom });
          return;
        }
        this.applyInboundUpdate(event.data, event.sendFrom, event.isSendFromSelf);
      })
      .on('DELETE_GAME_OBJECT', 1000, event => {
        // Local destroy already removed the object; the network layer echoes our own
        // DELETE back on a later tick. Applying that echo after Room ZIP reload would
        // delete the freshly recreated objects that reuse the same syncId.
        if (event.isSendFromSelf) return;
        if (this.peerSyncHold > 0) return;
        let identifier: ObjectIdentifier = event.data.identifier;
        ObjectStore.instance.delete(identifier, false);
      });
  }

  /** Pause catalog/inbound apply so a join-then-load does not push lobby defaults. */
  holdPeerSync() {
    this.peerSyncHold++;
    for (const peer of this.catalogSends.keys()) {
      this.pendingCatalogPeers.add(peer);
      this.stopCatalog(peer);
    }
  }

  /** Join probe: request host objects without applying them to the local tabletop. */
  enableJoinFetch() {
    this.joinFetch = true;
  }

  disableJoinFetch() {
    this.joinFetch = false;
  }

  /**
   * Resume sync. When applyQueued is true, apply held inbound updates/catalogs then
   * send our catalog. When false (failed join/load), drop the queues.
   */
  releasePeerSync(applyQueued = true) {
    if (this.peerSyncHold < 1) return;
    this.peerSyncHold--;
    if (this.peerSyncHold > 0) return;
    const updates = this.pendingInboundUpdates;
    this.pendingInboundUpdates = [];
    const inbound = this.pendingInboundCatalogs;
    this.pendingInboundCatalogs = [];
    if (applyQueued) {
      updates.sort((a, b) => inboundApplyRank(a.context?.aliasName) - inboundApplyRank(b.context?.aliasName));
      for (const { context, sendFrom } of updates) {
        this.applyInboundUpdate(context, sendFrom, false);
      }
      for (const { items, sendFrom } of inbound) {
        this.applyInboundCatalog(items, sendFrom);
      }
      for (const peerId of this.pendingCatalogPeers) {
        this.sendCatalog(peerId);
      }
    }
    this.pendingCatalogPeers.clear();
  }

  destroy() {
    this.resetRoom();
    this.peerSyncHold = 0;
    this.joinFetch = false;
    EventSystem.unregister(this);
  }

  private resetRoom() {
    this.stopProbes();
    for (const task of this.tasks) task.cancel();
    this.tasks = [];
    this.peerMap.clear();
    this.requestMap.clear();
    this.pendingCatalogPeers.clear();
    this.pendingInboundCatalogs = [];
    this.pendingInboundUpdates = [];
    this.poseGraceUntil.clear();
  }

  private applyInboundUpdate(context: ObjectContext, sendFrom: string, isSendFromSelf: boolean) {
    let object: GameObject = ObjectStore.instance.get(context.identifier);
    if (object) {
      if (!isSendFromSelf && this.isPoseGraceActive(context.identifier)) {
        const inVer = context.majorVersion + context.minorVersion;
        if (inVer <= object.version + 0.0001) return;
      }
      let updateObject = isSendFromSelf ? object : this.updateObject(object, context);
      if (updateObject) {
        markForChanged(updateObject, sendFrom);
      } else if (!isSendFromSelf) {
        EventSystem.call('UPDATE_GAME_OBJECT', object.toContext(), sendFrom);
      }
    } else if (ObjectStore.instance.isDeleted(context.identifier)) {
      EventSystem.call('DELETE_GAME_OBJECT', { aliasName: context.aliasName, identifier: context.identifier }, sendFrom);
    } else {
      let newObject = this.createObject(context);
      if (newObject) markForChanged(newObject, sendFrom);
    }
  }

  private applyInboundCatalog(catalog: CatalogItem[], sendFrom: string) {
    if (!Array.isArray(catalog) || catalog.length < 1) return;
    netDebug('SYNCHRONIZE_GAME_OBJECT ' + sendFrom);
    for (let item of catalog) {
      // Do not request (or push DELETE for) lobby sample tabs we lack — refuse recreate only.
      if (ChatTabList.isLobbySampleTabId(item.identifier) && !ObjectStore.instance.get(item.identifier)) {
        continue;
      }
      if (ObjectStore.instance.isDeleted(item.identifier) && !this.joinFetch) {
        EventSystem.call('DELETE_GAME_OBJECT', { aliasName: '', identifier: item.identifier }, sendFrom);
      } else if (this.joinFetch || (ObjectStore.instance.get(item.identifier)?.version ?? -1) < item.version) {
        this.addRequestMap(item, sendFrom);
      }
    }
    this.synchronize();
  }

  private updateObject(object: GameObject, context: ObjectContext): GameObject {
    let version = context.majorVersion + context.minorVersion;
    if (object.version < version) {
      object.apply(context);
    } else if (version < object.version) {
      return null;
    }
    return object;
  }

  private createObject(context: ObjectContext): GameObject {
    // Lobby MainTab/SubTab use fixed syncIds. If this page does not already have them,
    // do not create from peer catalog/UPDATE — that re-injects empty sample tabs into rooms.
    if (context?.aliasName === 'chat-tab' && ChatTabList.isLobbySampleTabId(context.identifier)) {
      console.warn('[ObjectSynchronizer] refuse peer create of lobby sample chat tab', context.identifier);
      return null;
    }
    let newObject: GameObject = ObjectFactory.instance.create(context.aliasName, context.identifier);
    if (!newObject) {
      console.warn(context.aliasName + ' is Unknown...?', context);
      return null;
    }
    // Room ZIP reload / peer resync reuses syncIds that were just DELETE-marked.
    ObjectStore.instance.clearDeleted(context.identifier);
    // Suppress SyncVar update() during add?apply so onStoreAdded cannot broadcast
    // default 0,0 poses before real syncData is applied (multi-tab top-left drift).
    // Add before apply so ObjectStore.get works when onChildAdded fires MESSAGE_ADDED.
    newObject.syncSuppressed = true;
    try {
      ObjectStore.instance.add(newObject, false);
      newObject.apply(context);
    } finally {
      newObject.syncSuppressed = false;
    }
    return newObject;
  }

  private startProbes() {
    if (this.probeTimer !== null) return;
    this.probeTimer = setInterval(() => {
      const peers = Network.peerIds;
      if (this.peerSyncHold || !Network.isOpen || !peers.length) return;
      this.sendCatalog(peers[this.probeIndex++ % peers.length]);
    }, 25_000);
  }

  private stopProbes() {
    if (this.probeTimer !== null) clearInterval(this.probeTimer);
    this.probeTimer = null;
    this.probeIndex = 0;
    for (const id of this.catalogSends.keys()) this.stopCatalog(id);
  }

  private stopCatalog(peer: string) {
    clearInterval(this.catalogSends.get(peer));
    this.catalogSends.delete(peer);
  }

  private sendCatalog(sendTo: PeerId) {
    if (this.catalogSends.has(sendTo)) return;
    let catalog = ObjectStore.instance.getCatalog();
    let interval = window.setInterval(() => {
      let count = catalog.length < 2048 ? catalog.length : 2048;
      EventSystem.call('SYNCHRONIZE_GAME_OBJECT', catalog.splice(0, count), sendTo);
      if (catalog.length < 1) this.stopCatalog(sendTo);
    });
    this.catalogSends.set(sendTo, interval);
  }

  private addRequestMap(item: CatalogItem, sendFrom: PeerId) {
    let request = this.requestMap.get(item.identifier);
    if (request && request.version === item.version) {
      if (!request.holderIds.includes(sendFrom)) request.holderIds.push(sendFrom);
      this.addPeerMap(sendFrom);
    } else if (!request || request.version < item.version) {
      this.requestMap.set(item.identifier, { identifier: item.identifier, version: item.version, holderIds: [sendFrom], ttl: 2 });
      this.addPeerMap(sendFrom);
    }
  }

  private addPeerMap(targetPeerId: PeerId) {
    if (!this.peerMap.has(targetPeerId)) this.peerMap.set(targetPeerId, []);
  }

  private removePeerMap(targetPeerId: PeerId) {
    this.peerMap.delete(targetPeerId);
  }

  /** Remove catalog holders that are no longer in the mesh (re-key / lobby ghosts). */
  private scrubStaleHolders() {
    const mesh = new Set(Network.peerIds);
    mesh.add(Network.peerId);
    for (const peerId of this.peerMap.keys()) {
      if (!mesh.has(peerId)) this.removePeerMap(peerId);
    }
    for (const [identifier, request] of this.requestMap) {
      request.holderIds = request.holderIds.filter(id => mesh.has(id));
      if (request.holderIds.length < 1) {
        this.requestMap.delete(identifier);
      }
    }
  }

  /** Drop stale holder after peer disconnect / re-key (old peerId in catalog). */
  private scrubHolderPeer(peerId: PeerId) {
    if (!peerId) return;
    for (const [identifier, request] of this.requestMap) {
      const idx = request.holderIds.indexOf(peerId);
      if (idx < 0) continue;
      request.holderIds.splice(idx, 1);
      if (request.holderIds.length < 1) {
        this.requestMap.delete(identifier);
      }
    }
  }

  private synchronize() {
    let isContinue = true;
    while (0 < this.requestMap.size && this.tasks.length < 32 && isContinue) {
      isContinue = this.runSynchronizeTask();
    };
  }

  private runSynchronizeTask() {
    let targetPeerId = this.getTargetPeerId();
    if (targetPeerId.length < 1) return false;
    let requests: SynchronizeRequest[] = this.makeRequestList(targetPeerId);

    if (requests.length < 1) {
      this.removePeerMap(targetPeerId);
      return 0 < this.peerMap.size;
    }
    let task = SynchronizeTask.create(targetPeerId, requests);
    this.tasks.push(task);

    let targetPeerIdTasks = this.peerMap.get(targetPeerId);
    if (targetPeerIdTasks) targetPeerIdTasks.push(task);

    task.onfinish = task => {
      this.tasks.splice(this.tasks.indexOf(task), 1);
      let targetPeerIdTasks = this.peerMap.get(targetPeerId);
      if (targetPeerIdTasks) targetPeerIdTasks.splice(targetPeerIdTasks.indexOf(task), 1);
      this.synchronize();
    }

    task.ontimeout = (task, remainedRequests) => {
      netDebug('GameObject synchronize timeout');
      remainedRequests.forEach(request => this.requestMap.set(request.identifier, request));
    }

    return true;
  }

  private makeRequestList(targetPeerId: PeerId, maxRequest: number = 32): SynchronizeRequest[] {
    const entries = [...this.requestMap.entries()].filter(([, request]) =>
      request.holderIds.includes(targetPeerId));
    if (this.joinFetch) {
      entries.sort(([idA], [idB]) => joinFetchRequestRank(idA) - joinFetchRequestRank(idB));
    }

    const requests: SynchronizeRequest[] = [];
    for (const [identifier, request] of entries) {
      if (maxRequest <= requests.length) break;

      const gameObject = ObjectStore.instance.get(identifier);
      if (!gameObject || gameObject.version < request.version || this.joinFetch) {
        requests.push(request);
      }

      this.requestMap.delete(identifier);
    }
    return requests;
  }

  private getTargetPeerId(): PeerId {
    let min = 9999;
    let selectPeerId: PeerId = '';
    const openIds = new Set(Network.peerIds);

    let peers = Network.peers.filter(p => openIds.has(p.peerId));

    for (let i = peers.length - 1; 0 <= i; i--) {
      let rand = Math.floor(Math.random() * (i + 1));
      [peers[i], peers[rand]] = [peers[rand], peers[i]];
    }

    for (let peer of peers) {
      let tasks = this.peerMap.get(peer.peerId);
      if (peer.isOpen && tasks && tasks.length < min) {
        min = tasks.length;
        selectPeerId = peer.peerId;
      }
    }
    return selectPeerId;
  }
}

/** Data nodes first so tabletop parents attach a complete tree on join apply. */
function inboundApplyRank(aliasName: string): number {
  if (aliasName === 'data' || aliasName === 'node') return 0;
  return 1;
}

/**
 * During joinFetch, pull game-table before the rest of the catalog so the join
 * probe can confirm before bulk object/file sync saturates the DataChannel.
 */
function joinFetchRequestRank(identifier: string): number {
  const obj = ObjectStore.instance.get(identifier);
  const alias = obj?.aliasName || '';
  if (alias === 'game-table') return 0;
  if (alias === 'table-selecter') return 1;
  return 2;
}

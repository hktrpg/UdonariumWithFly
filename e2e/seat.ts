import '../src/main';
// This entry point is compiled only by the local multiplayer test target.
import { ConnectionCallback, Connection } from '../src/app/class/core/system/network/connection';
import { MessagePack } from '../src/app/class/core/system/util/message-pack';
import { DiceBot } from '../src/app/class/dice-bot';
import { setZeroTimeout } from '../src/app/class/core/system/util/zero-timeout';
import { Network } from '../src/app/class/core/system';
import { PeerContext } from '../src/app/class/core/system/network/peer-context';
import { ObjectStore } from '../src/app/class/core/synchronize-object/object-store';
import { CharacterToken } from '../src/app/class/character-token';
import { GameCharacter } from '../src/app/class/game-character';
import { ChatTab } from '../src/app/class/chat-tab';
import { ChatTabList } from '../src/app/class/chat-tab-list';
import { reportEntries } from '../src/app/class/session-report';
import { PeerCursor } from '../src/app/class/peer-cursor';

const injector = () => (window as any).ng.getInjector(document.querySelector('app-root'));
function binaryString(bytes: Uint8Array): string {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(chunks.join(''));
}
const unpack = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0));
const peers = new Set<string>();
const identity = (id: string) => Object.assign(PeerContext.create(id), { peerId: id, userId: id, roomId: 'e2e', roomName: 'Synthetic room', isOpen: true });
let suppressUpdate = '';
const tabId = 'e2e-chat';
export const seat = {
  boot(id: string) {
    if (Network.peer.userId !== id) throw new Error('Test seat was not initialized');
    this.gm(false);
  },
  skipUpdate(id: string) { suppressUpdate = id; },
  queueSessionMarkers(label: string) {
    Network.send({ eventName: 'E2E_SESSION_MARKER', data: { identifier: label + '-send' } });
    ObjectStore.instance.update(new GameCharacter(label + '-object').toContext());
  },
  async reopenWithQueuedMarkers() {
    const sent: string[] = [];
    window.deliver = async packet => {
      const batch = MessagePack.decode(unpack(packet.batch));
      if (!Array.isArray(batch)) throw new Error('Expected an event batch');
      for (const event of batch) {
        if (event.data?.identifier?.startsWith('generation-')) sent.push(event.data.identifier);
      }
    };
    this.queueSessionMarkers('generation-old');
    const opened = new Promise<void>(resolve => {
      const original = Network.callback.onOpen;
      Network.callback.onOpen = peer => {
        Network.callback.onOpen = original;
        original?.(peer);
        resolve();
      };
    });
    Network.open('replacement');
    await opened;
    this.queueSessionMarkers('generation-new');
    await new Promise<void>(resolve => setZeroTimeout(() => setZeroTimeout(resolve)));
    return sent;
  },
  async openReport() {
    const { PanelService } = await import('../src/app/service/panel.service');
    const { ChatLogOutputComponent } = await import('../src/app/component/chat-log-output/chat-log-output.component');
    injector().get(PanelService).open(ChatLogOutputComponent, { width: 600, height: 420 });
  },
  async closeReport() {
    const { PanelService } = await import('../src/app/service/panel.service');
    (window as any).ng.getInjector(document.querySelector('app-chat-log-output')).get(PanelService).close();
  },
  async switchTable() {
    const { TableSelecter } = await import('../src/app/class/table-selecter');
    const { GameTable } = await import('../src/app/class/game-table');
    const table = new GameTable();
    table.name = 'Second test table';
    table.playerCanView = true;
    table.initialize();
    TableSelecter.instance.viewTableLocal(table.identifier);
  },
  async directTerrains() {
    const { Terrain } = await import('../src/app/class/terrain');
    return ObjectStore.instance.getObjects(Terrain).filter(t => t.modelIdentifier).length;
  },
  async dropModel(position = { x: 125, y: 125, z: 0 }) {
    const { TabletopFileDropService } = await import('../src/app/service/tabletop-file-drop.service');
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 1]);
    const doc = { asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      materials: [{ doubleSided: true }], buffers: [{ uri: 'shape.bin', byteLength: positions.byteLength }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0,0,0], max: [1,1,1] }] };
    const files = [new File([JSON.stringify(doc)], 'e2e-model.gltf'), new File([positions.buffer], 'shape.bin')];
    const service: InstanceType<typeof TabletopFileDropService> = injector().get(TabletopFileDropService);
    await service.handleDrop(files, position);
  },
  async quality(tier: 'low' | 'medium' | 'high') {
    const { DeviceResourceProfileService } = await import('../src/app/service/device-resource-profile.service');
    injector().get(DeviceResourceProfileService).setPreference(tier);
  },
  async modelToken() {
    const token = ObjectStore.instance.getObjects<GameCharacter>('character').find(c => c.modelIdentifier);
    if (!token) return null;
    const { modelAssets } = await import('../src/app/class/terrain-model/model-assets');
    return { id: token.identifier, model: token.modelIdentifier, x: CharacterToken.appearanceHostFor(token).getPoseForView().x, bytes: modelAssets.get(token.modelIdentifier)?.size ?? 0 };
  },
  async archive() {
    const { SaveDataService } = await import('../src/app/service/save-data.service');
    const { FileArchiver } = await import('../src/app/class/core/file-storage/file-archiver');
    const service: InstanceType<typeof SaveDataService> = injector().get(SaveDataService);
    const blob = await FileArchiver.instance.createZipBlobAsync(await service.buildRoomFiles(false));
    const dir = await navigator.storage.getDirectory();
    const writer = await (await dir.getFileHandle('test-room.zip', { create: true })).createWritable();
    await writer.write(blob);
    await writer.close();
  },
  async restoreArchive() {
    const { FileArchiver } = await import('../src/app/class/core/file-storage/file-archiver');
    const raw = await (await (await navigator.storage.getDirectory()).getFileHandle('test-room.zip')).getFile();
    await FileArchiver.instance.load([new File([raw], 'test-room.zip', { type: 'application/zip' })]);
  },
  async rememberFolder() {
    const store = await import('localforage');
    const { FolderBackupService } = await import('../src/app/service/folder-backup.service');
    await store.setItem(FolderBackupService.STORAGE_KEY, await navigator.storage.getDirectory());
  },
  async restoreFolder(slotId = 'latest') {
    const { FolderBackupService } = await import('../src/app/service/folder-backup.service');
    const backup: InstanceType<typeof FolderBackupService> = injector().get(FolderBackupService);
    const room = (await backup.listRoomBackups()).find(item => item.roomId === 'e2e');
    if (!room) throw new Error('Saved room missing from backup listing');
    await backup.loadRoomBackup({ room, slot: { id: slotId, kind: slotId === 'latest' ? 'latest' : 'recent', savedAt: '' } });
  },
  async folderService() {
    const { FolderBackupService } = await import('../src/app/service/folder-backup.service');
    return injector().get(FolderBackupService) as InstanceType<typeof FolderBackupService>;
  },
  async flushFolder() {
    const backup = await this.folderService();
    backup.markContentTrusted();
    return backup.flush();
  },
  async previewFolderBackup() {
    const { FolderBackupService } = await import('../src/app/service/folder-backup.service');
    const backup: InstanceType<typeof FolderBackupService> = injector().get(FolderBackupService);
    return backup.saveWithPreview();
  },
  async audioBackup(include: boolean) {
    const { SaveDataService } = await import('../src/app/service/save-data.service');
    const service: InstanceType<typeof SaveDataService> = injector().get(SaveDataService);
    await service.saveRoomToDirectoryAsync(await navigator.storage.getDirectory(), 'e2e', 'Synthetic room', undefined, undefined, include);
  },
  async addTestAudio(bytes: number[]) {
    const { AudioStorage } = await import('../src/app/class/core/file-storage/audio-storage');
    const { AudioLibrary } = await import('../src/app/class/audio-library');
    const sound = await AudioStorage.instance.addAsync(new File([new Uint8Array(bytes)], 'test.wav', { type: 'audio/wav' }));
    AudioLibrary.instance.ensureListed(sound.identifier);
    return sound.identifier;
  },
  async hasAudio(id: string) {
    const { AudioStorage } = await import('../src/app/class/core/file-storage/audio-storage');
    return !!AudioStorage.instance.get(id)?.blob;
  },
  async setPieceEffects(id: string) {
    const piece = CharacterToken.appearanceHostFor(ObjectStore.instance.get<GameCharacter>(id));
    piece.mutateAppearance(() => { piece.isFlipVertical = true; piece.isInverse = true; piece.isHollow = true; });
  },
  async benchmarkModels() { return (await import('./model-benchmark')).measureModels(); },
  async modelFiles() {
    const { SaveDataService } = await import('../src/app/service/save-data.service');
    const { modelAssets } = await import('../src/app/class/terrain-model/model-assets');
    const service: InstanceType<typeof SaveDataService> = injector().get(SaveDataService);
    const files = await service.buildRoomFiles(false);
    const models = files.filter(file => file.name.endsWith('.glb'));
    const manifest = JSON.parse(await files.find(file => file.name === 'fly_backupContents.json')!.text());
    const dir = await navigator.storage.getDirectory();
    await service.saveRoomToDirectoryAsync(dir, 'e2e', 'Synthetic room', undefined, undefined, false);
    const disk = await (await (await dir.getDirectoryHandle('media')).getFileHandle(models[0].name)).getFile();
    const room = await (await dir.getDirectoryHandle('rooms')).getDirectoryHandle('e2e');
    const state = await (await (await room.getDirectoryHandle('latest')).getFileHandle('state.zip')).getFile();
    return { names: models.map(f => f.name), missing: manifest.missing.filter((s: string) => s.startsWith('model/')),
      packed: manifest.files.includes(models[0].name), bytes: disk.size, expected: modelAssets.get(models[0].name.slice(0,64))?.size, state: state.size };
  },
  useTestDiceApi() { DiceBot.apiUrl = location.origin + '/test-dice'; },
  diceHelp(system: string) { return DiceBot.getHelpMessage(system); },
  dice(command: string, system = 'DiceBot') { return DiceBot.rollCommandAsync(command, system); },
  link(other: string, connected: boolean) {
    if (connected) { peers.add(other); Network.callback.onConnect(identity(other)); }
    else { peers.delete(other); Network.callback.onDisconnect(identity(other)); }
  },
  receive(from: string, batch: string) { Network.callback.onData(identity(from), MessagePack.decode(unpack(batch))); },
  put(id: string, x: number) {
    const token = ObjectStore.instance.get<GameCharacter>(id) ?? new GameCharacter(id);
    if (!ObjectStore.instance.get(id)) { token.initialize(); }
    token.location.x = x;
    token.update();
  },
  x(id: string) { return ObjectStore.instance.get<GameCharacter>(id)?.location.x ?? null; },
  remove(id: string) { ObjectStore.instance.get(id)?.destroy(); },
  message(text: string, to = '', id = tabId) {
    let tab = ObjectStore.instance.get<ChatTab>(id);
    if (!tab) { tab = new ChatTab(id); tab.initialize(); ChatTabList.instance.appendChild(tab); }
    tab.addMessage({ text, to, from: Network.peer.userId, name: Network.peer.userId, timestamp: Date.now() });
  },
  chat() {
    const tab = ObjectStore.instance.get<ChatTab>(tabId);
    return tab ? tab.chatMessages.filter(message => message.isDisplayable).map(message => message.text) : [];
  },
  report() {
    const tab = ObjectStore.instance.get<ChatTab>(tabId);
    return tab ? reportEntries([tab], -Infinity, Infinity, true).map(entry => entry.text) : [];
  },
  gm(value: boolean) { if (!PeerCursor.myCursor) PeerCursor.myCursor = new PeerCursor(); PeerCursor.myCursor.isGMMode = value; },
};
declare global { interface Window { seat: typeof seat; deliver: (packet: { batch: string; to?: string }) => Promise<void>; } }
window.seat = seat;

class LocalConnection implements Connection {
  callback = new ConnectionCallback();
  peer = identity(new URL(location.href).searchParams.get('seat') || 'solo');
  get peerId() { return this.peer.peerId; }
  get peers() { return [...peers].map(identity); }
  get peerIds() { return [...peers]; }
  bandwidthUsage = 0;
  bandwidthPeak = 0;
  configure() {}
  open() { queueMicrotask(() => this.callback.onOpen?.(this.peer)); }
  close() { this.callback.onClose?.(this.peer); }
  connect() { return false; }
  disconnect() { return false; }
  disconnectAll() {}
  clearBandwidthPeak() {}
  flushDeferredSends() {}
  listAllRooms = async () => [];
  listAllPeers = async () => this.peerIds;
  listRoomMemberPeerIds = () => this.peerIds;
  isRoomChannelReady = () => true;
  send(batch: any[], to?: string) {
    const accepted = batch.filter(event => {
      if (!suppressUpdate || event.eventName !== 'UPDATE_GAME_OBJECT' || event.data?.identifier !== suppressUpdate) return true;
      suppressUpdate = '';
      return false;
    });
    if (accepted.length) void window.deliver?.({ batch: binaryString(MessagePack.encode(accepted)), to });
    return true;
  }
}

// Only substitute the external signalling/transport adapter. Angular boots the normal application.
Object.assign(Network, { dynamicImport: async () => LocalConnection });

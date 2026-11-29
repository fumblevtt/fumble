import {
  type BoardActor,
  type BoardChangeResult,
  boardActorJson,
  boardElements,
  createSceneDocument,
  fumbleCommitRules,
  fumblePermissionResolver,
  isRoomAdmin,
  WebsocketEvents,
} from '@fumblevtt/shared';
import {
  type ChangeOperation,
  type ChangeSet,
  createChangeSet,
  createEditor,
  type DocumentSnapshot,
  type Editor,
  FILE_FORMAT,
} from '@neo-excalidraw/core';
import { SceneService } from '@server/modules/scene/service';
import type { AppSocket } from '@server/socket-server';
import { SocketStore } from '@server/store/socket';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { boardActorOf, SERVER_ACTOR } from './actor';
import { hideLinks } from './links';
import { reprojectTokens, tokenIdsIn } from './tokens';

export type BoardEditor = Editor<typeof boardElements>;

const PERSIST_INTERVAL = 1000;
const UNLOAD_GRACE = 60_000;

type Projector = (changeSet: ChangeSet) => void;

function readDocument(content: unknown, sceneId: string, editor: BoardEditor): DocumentSnapshot {
  const isFile =
    typeof content === 'object' &&
    content !== null &&
    Reflect.get(content, 'format') === FILE_FORMAT;
  return isFile ? editor.io.parse(content).document : createSceneDocument(sceneId);
}

function createBoardEditor(): BoardEditor {
  const editor = createEditor({ elements: boardElements, maxChangeLogEntries: 1 });
  editor.history.setLimit(0);
  editor.permissions.setResolver(fumblePermissionResolver);
  editor.permissions.setActor(SERVER_ACTOR);
  editor.transactions.onBeforeCommit(fumbleCommitRules, { trusted: true });
  return editor;
}

const touchedKeys = (input: unknown) => {
  const ops: unknown = typeof input === 'object' && input !== null && Reflect.get(input, 'ops');
  if (!Array.isArray(ops)) return [];
  return ops.flatMap((op: unknown) => {
    if (typeof op !== 'object' || op === null) return [];
    const record: unknown = Reflect.get(op, 'record');
    const source = typeof record === 'object' && record !== null ? record : op;
    const kind: unknown = Reflect.get(source, 'kind');
    const id: unknown = Reflect.get(source, 'id');
    return typeof kind === 'string' && typeof id === 'string' ? [`${kind}:${id}`] : [];
  });
};

export class SceneHost {
  readonly editor: BoardEditor = createBoardEditor();
  private sender: string | undefined;
  private persistTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly projectors = new Set<Projector>();

  constructor(
    readonly roomId: string,
    readonly sceneId: string,
    content: unknown,
  ) {
    this.editor.document.load(readDocument(content, sceneId, this.editor));
    this.editor.document.onChange((changeSet) => {
      this.schedulePersist();
      this.broadcast(changeSet, this.sender);
      for (const projector of this.projectors) projector(changeSet);
    });
  }

  sockets(): AppSocket[] {
    return SocketStore.getRoomSockets(this.roomId).filter(
      (socket) => socket.data.sceneId === this.sceneId,
    );
  }

  onChange(projector: Projector): () => void {
    this.projectors.add(projector);
    return () => this.projectors.delete(projector);
  }

  apply(input: unknown, socket: AppSocket, actor: BoardActor): BoardChangeResult {
    this.sender = socket.id;
    let result;
    try {
      result = this.editor.sync.applyChanges(input, {
        trust: 'checked',
        actor: boardActorJson(actor),
        origin: { kind: 'remote', peerId: socket.id },
      });
    } finally {
      this.sender = undefined;
    }

    if (result.status === 'applied' && isRoomAdmin(actor.role)) {
      reprojectTokens(this, tokenIdsIn(result.changeSet));
    }
    if (result.status !== 'rejected') return { ok: true };
    const id =
      typeof input === 'object' && input !== null ? String(Reflect.get(input, 'id')) : 'invalid';
    socket.emit(WebsocketEvents.BOARD_REJECTED, {
      id,
      reason: result.error.message,
      correction: this.correction(input, actor),
    });
    return { ok: false, reason: result.error.message };
  }

  snapshotFor(actor: BoardActor): DocumentSnapshot {
    return this.editor.document.snapshotFor(boardActorJson(actor), {
      transform: hideLinks(this.roomId, actor),
    });
  }

  broadcast(changeSet: ChangeSet, exceptSocketId?: string) {
    const actors = new Map<string, BoardActor>();
    for (const socket of this.sockets()) {
      if (socket.id === exceptSocketId) continue;
      const { profile } = socket.data;
      const actor = actors.get(profile.userId) ?? boardActorOf(profile);
      actors.set(profile.userId, actor);
      const projected = this.editor.sync.project(changeSet, boardActorJson(actor), {
        transform: hideLinks(this.roomId, actor),
      });
      if (projected.ops.length > 0) {
        socket.emit(WebsocketEvents.BOARD_CHANGES, this.editor.sync.stripPreviousValues(projected));
      }
    }
  }

  private correction(input: unknown, actor: BoardActor): ChangeSet {
    const keys = new Set(touchedKeys(input));
    const visible = new Map(
      this.snapshotFor(actor).records.map((record) => [`${record.kind}:${record.id}`, record]),
    );
    const ops: ChangeOperation[] = [...keys].flatMap((key): ChangeOperation[] => {
      const record = visible.get(key);
      if (record) return [{ op: 'put', record }];
      const [kind, ...rest] = key.split(':');
      if (kind !== 'element' && kind !== 'asset' && kind !== 'group') return [];
      return [{ op: 'delete', kind, id: rest.join(':') }];
    });
    return createChangeSet(crypto.randomUUID(), { kind: 'remote', source: 'fumble.server' }, ops);
  }

  schedulePersist() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = undefined;
      try {
        this.persist();
      } catch (error) {
        console.error(`Failed to persist scene ${this.sceneId}`, error);
      }
    }, PERSIST_INTERVAL);
  }

  persist() {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = undefined;
    const path = SceneService.getFilePathById({ roomId: this.roomId, sceneId: this.sceneId });
    const file = this.editor.io.exportDocument({ pendingAssets: 'keep' });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, this.editor.io.stringify(file, { space: 2 }));
  }

  dispose() {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = undefined;
    this.projectors.clear();
    this.editor.dispose();
  }
}

const hosts = new Map<string, SceneHost>();
const loading = new Map<string, Promise<SceneHost>>();
const unloadTimers = new Map<string, ReturnType<typeof setTimeout>>();
const loadListeners = new Set<(host: SceneHost) => void>();

const keyOf = (roomId: string, sceneId: string) => `${roomId}/${sceneId}`;

export abstract class SceneHosts {
  static loaded(roomId: string, sceneId: string): SceneHost | undefined {
    return hosts.get(keyOf(roomId, sceneId));
  }

  static all(roomId: string): SceneHost[] {
    return [...hosts.values()].filter((host) => host.roomId === roomId);
  }

  static onLoad(listener: (host: SceneHost) => void): () => void {
    loadListeners.add(listener);
    return () => loadListeners.delete(listener);
  }

  /** A loaded scene is never reloaded: memory holds changes that are not saved yet. */
  static load(roomId: string, sceneId: string): Promise<SceneHost> {
    const key = keyOf(roomId, sceneId);
    const timer = unloadTimers.get(key);
    if (timer) clearTimeout(timer);
    unloadTimers.delete(key);
    const existing = hosts.get(key);
    if (existing) return Promise.resolve(existing);
    const pending = loading.get(key);
    if (pending) return pending;

    const load = (async () => {
      const path = SceneService.getFilePathById({ roomId, sceneId });
      const file = Bun.file(path);
      const content: unknown = (await file.exists()) ? await file.json().catch(() => null) : null;
      const existing = hosts.get(key);
      if (existing) return existing;
      const host = new SceneHost(roomId, sceneId, content);
      hosts.set(key, host);
      if (reprojectTokens(host)) host.persist();
      for (const listener of loadListeners) listener(host);
      return host;
    })().finally(() => loading.delete(key));
    loading.set(key, load);
    return load;
  }

  static persist(roomId: string, sceneId: string) {
    hosts.get(keyOf(roomId, sceneId))?.persist();
  }

  /** For deleted scenes, so nothing writes them back. */
  static discard(roomId: string, sceneId: string) {
    const key = keyOf(roomId, sceneId);
    hosts.get(key)?.dispose();
    hosts.delete(key);
  }

  /** Keeps the scene a while after its last viewer left, then saves and unloads it. */
  static release(roomId: string, sceneId: string) {
    const key = keyOf(roomId, sceneId);
    const host = hosts.get(key);
    if (!host || host.sockets().length > 0 || unloadTimers.has(key)) return;
    unloadTimers.set(
      key,
      setTimeout(() => {
        unloadTimers.delete(key);
        if (host.sockets().length > 0 || hosts.get(key) !== host) return;
        try {
          host.persist();
        } catch (error) {
          console.error(`Failed to persist scene ${sceneId}`, error);
        }
        host.dispose();
        hosts.delete(key);
      }, UNLOAD_GRACE),
    );
  }

  static _clearForTesting() {
    for (const timer of unloadTimers.values()) clearTimeout(timer);
    unloadTimers.clear();
    for (const host of hosts.values()) host.dispose();
    hosts.clear();
    loading.clear();
  }
}

import type { BinaryFiles } from '@excalidraw/excalidraw/types';
import {
  DEFAULT_SCENE_SETTINGS,
  type ElementActions,
  type FileActions,
  type LayeredElement,
  type SceneSettings,
} from '@fumblevtt/shared';
import { byIndex, throttle } from '@fumblevtt/shared';
import { SceneService } from '@server/modules/scene/service';
import { TokenLibrary } from '@server/storage/token-library';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { layerOrderFixes } from './layerOrder';

export interface SceneData {
  users: Record<string, string>;
  elements: Record<string, LayeredElement>;
  files: BinaryFiles;
  settings: SceneSettings;
  /** Until loaded, elements and files are empty, so the scene must never be written back. */
  loaded: boolean;
}
export interface RoomState {
  users: Record<string, string>;
  scenes: Record<string, SceneData>;
}

const PERSIST_INTERVAL = 1000;

let state: Record<string, RoomState> = {};
const loading = new Map<string, Promise<SceneData>>();
const persisters = new Map<string, () => void>();

export function _clearRoomStateForTesting(): void {
  state = {};
  loading.clear();
  persisters.clear();
}

function ensureRoom(roomId: string) {
  state[roomId] ??= { users: {}, scenes: {} };
  return state[roomId];
}

export const normalizeGridStep = (step: number) => Math.min(100, Math.max(1, Math.round(step)));

function ensureScene(roomId: string, sceneId: string) {
  const room = ensureRoom(roomId);
  room.scenes[sceneId] ??= {
    users: {},
    elements: {},
    files: {},
    settings: { ...DEFAULT_SCENE_SETTINGS },
    loaded: false,
  };
  return room.scenes[sceneId];
}

function serializeScene(scene: SceneData) {
  return {
    type: 'excalidraw',
    elements: Object.values(scene.elements).sort(byIndex),
    files: scene.files,
    appState: {
      gridModeEnabled: scene.settings.gridModeEnabled,
      gridStep: scene.settings.gridStep,
    },
  };
}

export abstract class RoomStore {
  /** A loaded scene is never reloaded: memory holds changes that are not saved yet. */
  static async loadScene({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    const scene = ensureScene(roomId, sceneId);
    if (scene.loaded) return scene;

    const key = `${roomId}/${sceneId}`;
    const pending = loading.get(key);
    if (pending) return pending;

    const load = SceneService.getContentById({ roomId, sceneId })
      .then(async (content) => {
        const target = ensureScene(roomId, sceneId);
        const elements = (content.elements ?? []).map((element) =>
          TokenLibrary.project(roomId, element),
        );
        target.elements = Object.fromEntries(elements.map((element) => [element.id, element]));
        target.files = content.files ?? {};
        const gridStep = content.appState?.gridStep;
        target.settings = {
          gridModeEnabled: content.appState?.gridModeEnabled === true,
          gridStep:
            typeof gridStep === 'number' && Number.isFinite(gridStep)
              ? normalizeGridStep(gridStep)
              : DEFAULT_SCENE_SETTINGS.gridStep,
        };
        target.loaded = true;
        const reordered = this.fixLayerOrder({ roomId, sceneId }).length > 0;
        if (reordered || JSON.stringify(elements) !== JSON.stringify(content.elements ?? [])) {
          await this.persistScene({ roomId, sceneId });
        }
        return target;
      })
      .finally(() => loading.delete(key));
    loading.set(key, load);
    return load;
  }

  static async getSceneContent({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    return serializeScene(await this.loadScene({ roomId, sceneId }));
  }

  /** For deleted scenes, so nothing writes them back. */
  static unloadScene({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    const scene = state[roomId]?.scenes[sceneId];
    if (!scene) return;
    scene.loaded = false;
    scene.elements = {};
    scene.files = {};
  }

  /** Synchronous, so it cannot interleave with the scene being moved or renamed. */
  static async persistScene({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    const scene = state[roomId]?.scenes[sceneId];
    if (!scene?.loaded) return;

    const path = SceneService.getFilePathById({ roomId, sceneId });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(serializeScene(scene), null, 2));
  }

  static schedulePersist({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    const key = `${roomId}/${sceneId}`;
    let persist = persisters.get(key);
    if (!persist) {
      persist = throttle(() => {
        this.persistScene({ roomId, sceneId }).catch((error: unknown) => {
          console.error(`Failed to persist scene ${sceneId}`, error);
        });
      }, PERSIST_INTERVAL);
      persisters.set(key, persist);
    }
    persist();
  }

  static getRoom(roomId: string) {
    return ensureRoom(roomId);
  }

  static getScene({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    return ensureScene(roomId, sceneId);
  }

  static joinRoom({
    roomId,
    socketId,
    userId,
  }: {
    roomId: string;
    socketId: string;
    userId: string;
  }) {
    ensureRoom(roomId).users[socketId] = userId;
  }

  static leaveRoom({ roomId, socketId }: { roomId: string; socketId: string }) {
    delete ensureRoom(roomId).users[socketId];
  }

  static joinScene({
    roomId,
    sceneId,
    socketId,
    userId,
  }: {
    roomId: string;
    sceneId: string;
    socketId: string;
    userId: string;
  }) {
    ensureScene(roomId, sceneId).users[socketId] = userId;
  }

  static leaveScene({
    roomId,
    sceneId,
    socketId,
  }: {
    roomId: string;
    sceneId: string;
    socketId: string;
  }) {
    delete ensureScene(roomId, sceneId).users[socketId];
  }

  static isUserOnline({ roomId, userId }: { roomId: string; userId: string }): boolean {
    const room = state[roomId];
    return room != null && Object.values(room.users).some((id) => id === userId);
  }

  static updateSceneSettings(roomId: string, sceneId: string, settings: Partial<SceneSettings>) {
    const scene = ensureScene(roomId, sceneId);
    scene.settings = { ...scene.settings, ...settings };
    return scene.settings;
  }

  static processElementAction(roomId: string, sceneId: string, [action, id, data]: ElementActions) {
    const scene = ensureScene(roomId, sceneId);

    switch (action) {
      case 'create':
        scene.elements[id] = data;
        break;
      case 'delete':
        delete scene.elements[id];
        break;
      case 'update':
        if (scene.elements[id]) {
          scene.elements[id] = { ...scene.elements[id], ...data } as LayeredElement;
        }
        break;
    }

    return { scene, action, id, data };
  }

  /** Applies the indices that keep layers stacked in order; the updates are for everyone in the scene, the sender too. */
  static fixLayerOrder({ roomId, sceneId }: { roomId: string; sceneId: string }, movedId?: string) {
    const scene = ensureScene(roomId, sceneId);
    return [...layerOrderFixes(Object.values(scene.elements), movedId)].map(([id, index]) => {
      const before = scene.elements[id]!;
      const update = {
        index,
        version: (before.version ?? 0) + 1,
        versionNonce: Math.floor(Math.random() * 2 ** 31),
        updated: Date.now(),
      } as Partial<LayeredElement>;
      const after = { ...before, ...update } as LayeredElement;
      scene.elements[id] = after;
      return { action: ['update', id, update] as ElementActions, before, after };
    });
  }

  static processFileAction(roomId: string, sceneId: string, [action, id, data]: FileActions) {
    const scene = ensureScene(roomId, sceneId);

    switch (action) {
      case 'create':
        scene.files[id] = data;
        break;
      case 'delete':
        delete scene.files[id];
        break;
      case 'update':
        if (scene.files[id]) Object.assign(scene.files[id], data);
        break;
    }

    return scene;
  }
}

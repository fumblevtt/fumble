import { playerClient } from '@client/api/clients/player';
import type { RoomState } from '@client/api/room/useRoomState';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  type ElementActions,
  type FileActions,
  isTokenFileId,
  type LayeredElement,
  type Layers,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { ElementChange } from '../excalidraw/elementChanges';
import type { FileChange } from '../excalidraw/fileChanges';
import type { ComposedPlugins } from '../excalidraw/plugin';
import { toElementAction, touchesToken } from '../utils/elementActions';
import { createElementTweens } from '../utils/elementTweens';
import { fileIdOf, showFiles } from '../utils/tokens';
import type { BoardSync } from './useBoardSync';
import type { SceneStore } from './useSceneStore';

export function useSceneSync({
  api,
  state,
  plugins,
  scene,
  tokensChanged,
  boardSync,
  activeLayer,
}: {
  api: ExcalidrawImperativeAPI | null;
  state: RoomState | undefined;
  plugins: ComposedPlugins;
  scene: SceneStore;
  tokensChanged: () => void;
  boardSync: BoardSync;
  activeLayer: Layers;
}) {
  const roomId = useRoomId();
  const { socket } = useRoomSocket();
  const toBoard = useEffectEvent((element: LayeredElement) => plugins.toBoard(element));

  useEffect(() => {
    if (!api) return;

    if (state) {
      scene.load(state);
      showFiles(api, [...scene.files()]);
      api.updateScene({ elements: scene.elements().map(toBoard), captureUpdate: 'NEVER' });
    }

    const tweens = createElementTweens();
    let frame: number | null = null;
    const render = () => {
      frame = null;
      const now = performance.now();
      api.updateScene({
        elements: scene
          .elements()
          .map((element) =>
            toBoard({ ...element, ...tweens.at(element.id, now) } as LayeredElement),
          ),
        captureUpdate: 'NEVER',
      });
      if (tweens.prune(now)) frame = requestAnimationFrame(render);
    };

    const onElementEvent = (event: ElementActions) => {
      const [action, id, data] = event;
      const current = scene.get(id);
      if (action === 'update') {
        if (!current) return;
        tweens.start(id, current, data, performance.now());
      } else {
        tweens.delete(id);
      }
      scene.apply(event);
      if (touchesToken(event, current)) tokensChanged();
      if (frame !== null) cancelAnimationFrame(frame);
      render();
    };
    socket.on(WebsocketEvents.ELEMENTS, onElementEvent);

    const onFileEvent = ([action, id, data]: FileActions) => {
      if (action === 'create') {
        scene.setFile(id, { ...data });
        showFiles(api, [...scene.files()]);
      }
      if (action === 'delete') scene.deleteFile(id);
    };
    socket.on(WebsocketEvents.FILES, onFileEvent);

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      socket.off(WebsocketEvents.ELEMENTS, onElementEvent);
      socket.off(WebsocketEvents.FILES, onFileEvent);
    };
  }, [api, socket, state, scene, tokensChanged]);

  useEffect(() => {
    api?.updateScene({ elements: scene.elements().map(plugins.toBoard), captureUpdate: 'NEVER' });
  }, [api, plugins.toBoard, scene]);

  // Only files of images deleted here are deleted on the server; others just forget them.
  const deletedFileIds = useRef(new Set<string>());

  const onElementsChange = (changes: readonly ElementChange[]) => {
    for (const change of changes) {
      const stored = scene.get(change.id);
      const action = toElementAction(change, stored);
      if (!action) continue;
      const sent = plugins.prepare(action);
      if (sent[0] === 'delete') {
        const fileId = fileIdOf(stored);
        if (fileId && !isTokenFileId(fileId)) deletedFileIds.current.add(fileId);
      }
      scene.apply(sent);
      if (touchesToken(sent, stored)) tokensChanged();
      boardSync.element(sent);
    }
  };

  const onFilesChange = (changes: readonly FileChange[]) => {
    for (const change of changes) {
      const { id } = change;
      if (change.type === 'create') {
        if (scene.file(id) || isTokenFileId(id)) continue;
        const file = { ...change.file, layerId: activeLayer };
        scene.setFile(id, file);
        void playerClient
          .rooms({ id: roomId })
          .files.post({ id, file }, { query: { socketId: socket.id } });
      }
      // Not sent: a file's id is a hash of its content, so only metadata such as lastRetrieved changes.
      const known = scene.file(id);
      if (change.type === 'update' && known) scene.setFile(id, { ...known, ...change.file });
      if (change.type === 'delete') {
        scene.deleteFile(id);
        if (!deletedFileIds.current.delete(id)) continue;
        void playerClient
          .rooms({ id: roomId })
          .files({ fileId: id })
          .delete(undefined, { query: { socketId: socket.id } });
      }
    }
  };

  return { onElementsChange, onFilesChange };
}

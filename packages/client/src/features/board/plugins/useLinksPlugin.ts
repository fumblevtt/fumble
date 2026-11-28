import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useAudioEngine } from '@client/features/audio/hooks/useRoomAudio';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { useTabsStore } from '@client/stores/tabs';
import { isElementLink } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { parseAppLink, parseElementLink, WebsocketEvents } from '@fumblevtt/shared';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { BoardPlugin } from '../excalidraw/plugin';

export function useLinksPlugin({
  sceneId,
  api,
}: {
  sceneId: string | undefined;
  api: ExcalidrawImperativeAPI | null;
}): BoardPlugin {
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { openScene } = useSceneTabs();
  const { socket } = useRoomSocket();
  const audio = useAudioEngine();

  const open = (link: string | null | undefined) => {
    const target = parseAppLink(link);
    if (!target) return false;
    const { kind, id } = target;
    if (kind === 'scene') {
      openScene(id, { preview: false });
    } else if (kind === 'audio') {
      const status = audio.getState().tracks[id];
      const isPlaying = !!status && !status.paused && !status.ended && !status.failed;
      socket.emit(WebsocketEvents.AUDIO_CONTROL, [isPlaying ? 'pause' : 'play', id]);
    } else {
      tabs.getState().open(kind, id, { preview: false });
    }
    return true;
  };

  const elementLinkScene = (link: string) => {
    // isElementLink: only this site's links open in the app.
    const target = isElementLink(link) ? parseElementLink(link) : null;
    return target?.roomId === roomId ? target.sceneId : null;
  };

  const pendingLink = useRef<{ sceneId: string; link: string } | null>(null);
  useEffect(() => {
    const pending = pendingLink.current;
    if (!api || !pending || pending.sceneId !== sceneId) return;
    pendingLink.current = null;
    api.setViewport({ target: pending.link });
  }, [api, sceneId]);

  const goToElement = (link: string, targetSceneId: string) => {
    if (targetSceneId === sceneId && api) {
      api.setViewport({ target: link });
      return;
    }
    pendingLink.current = { sceneId: targetSceneId, link };
    openScene(targetSceneId, { preview: false });
  };
  // Read by the handlers, so the plugin itself changes only with the shown scene.
  const latest = useRef({ open, elementLinkScene, goToElement });
  useLayoutEffect(() => {
    latest.current = { open, elementLinkScene, goToElement };
  });

  return useMemo<BoardPlugin>(
    () => ({
      name: 'links',
      props: {
        onLinkOpen: (element, event) => {
          const { link } = element;
          if (!link) return;
          const elementScene = latest.current.elementLinkScene(link);
          if (elementScene) {
            event.preventDefault();
            latest.current.goToElement(link, elementScene);
            return;
          }
          if (latest.current.open(link)) event.preventDefault();
        },
        // Names the scene, which a player's address does not.
        generateLinkForSelection: (elementId) => {
          const url = new URL(`/room/${roomId}/scene/${sceneId ?? ''}`, window.location.origin);
          url.searchParams.set('element', elementId);
          return url.toString();
        },
      },
      container: {
        // The link popup handles only clicks; a middle click would open the raw fumble:// link.
        onAuxClickCapture: (event) => {
          if (event.button !== 1 || !(event.target instanceof Element)) return;
          const anchor = event.target.closest('a.excalidraw-hyperlinkContainer-link');
          if (anchor && latest.current.open(anchor.getAttribute('href'))) event.preventDefault();
        },
      },
    }),
    [roomId, sceneId],
  );
}

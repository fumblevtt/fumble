import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useAudioEngine } from '@client/features/audio/hooks/useRoomAudio';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { useTabsStore } from '@client/stores/tabs';
import { isElementLink } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { parseAppLink, WebsocketEvents } from '@fumblevtt/shared';
import { useEffect, useRef } from 'react';

const ELEMENT_LINK_PATH = /^\/room\/([^/]+)(?:\/scene\/([^/]+))?\/?$/;

export function useAppLinks({
  sceneId,
  api,
}: {
  sceneId: string | undefined;
  api: ExcalidrawImperativeAPI | null;
}) {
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

  /** Links copied from a scene name it; links without one, e.g. copied by older versions, mean the shown scene. */
  const elementLinkScene = (link: string) => {
    if (!isElementLink(link)) return null;
    const match = ELEMENT_LINK_PATH.exec(new URL(link).pathname);
    if (match?.[1] !== roomId) return null;
    return match[2] ?? sceneId ?? null;
  };

  const pendingElementLink = useRef<{ sceneId: string; link: string } | null>(null);
  useEffect(() => {
    const pending = pendingElementLink.current;
    if (!api || !pending || pending.sceneId !== sceneId) return;
    pendingElementLink.current = null;
    api.scrollToContent(pending.link);
  }, [api, sceneId]);

  const goToElement = (link: string, targetSceneId: string) => {
    if (targetSceneId === sceneId && api) {
      api.scrollToContent(link);
      return;
    }
    pendingElementLink.current = { sceneId: targetSceneId, link };
    openScene(targetSceneId, { preview: false });
  };

  const onLinkOpen: NonNullable<ExcalidrawProps['onLinkOpen']> = (element, event) => {
    const { link } = element;
    if (!link) return;
    const elementScene = elementLinkScene(link);
    if (elementScene) {
      event.preventDefault();
      goToElement(link, elementScene);
      return;
    }
    if (open(link)) event.preventDefault();
  };

  // Excalidraw's link popup handles only clicks: a middle click would open the raw fumble:// link.
  // Element links are real addresses, so a middle click still opens them in a new browser tab.
  const onAuxClickCapture = (event: React.MouseEvent) => {
    if (event.button !== 1 || !(event.target instanceof Element)) return;
    const anchor = event.target.closest('a.excalidraw-hyperlinkContainer-link');
    if (anchor && open(anchor.getAttribute('href'))) event.preventDefault();
  };

  /** Names the scene, which a player's address does not. */
  const elementLink = (linkSceneId: string, elementId: string) => {
    const url = new URL(`/room/${roomId}/scene/${linkSceneId}`, window.location.origin);
    url.searchParams.set('element', elementId);
    return url.toString();
  };

  return { onLinkOpen, onAuxClickCapture, elementLink };
}

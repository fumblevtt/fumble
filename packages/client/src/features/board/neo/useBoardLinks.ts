import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useAudioEngine } from '@client/features/audio/hooks/useRoomAudio';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { useTabsStore } from '@client/stores/tabs';
import { parseAppLink, parseElementLink, WebsocketEvents } from '@fumblevtt/shared';
import { asElementId } from '@neo-excalidraw/core';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { BoardEditor } from './boardEditor';

export function useBoardLinks(editor: BoardEditor | undefined, sceneId: string | undefined) {
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { openScene } = useSceneTabs();
  const { socket } = useRoomSocket();
  const audio = useAudioEngine();
  const pending = useRef<{ sceneId: string; elementId: string } | null>(null);

  const openAppLink = useEffectEvent((link: string) => {
    const target = parseAppLink(link);
    if (!target) return;
    const { kind, id } = target;
    if (kind === 'scene') {
      openScene(id, { preview: false });
    } else if (kind === 'audio') {
      const status = audio.getState().tracks[id];
      const isPlaying = !!status && !status.paused && !status.ended && !status.failed;
      socket?.emit(WebsocketEvents.AUDIO_CONTROL, [isPlaying ? 'pause' : 'play', id]);
    } else {
      tabs.getState().open(kind, id, { preview: false });
    }
  });

  const openWebLink = useEffectEvent((link: string) => {
    const target = new URL(link).origin === window.location.origin ? parseElementLink(link) : null;
    if (!target || target.roomId !== roomId) {
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    if (target.sceneId === sceneId && editor) {
      void editor.viewport.centerOn(asElementId(target.elementId)).catch(() => undefined);
      return;
    }
    pending.current = { sceneId: target.sceneId, elementId: target.elementId };
    openScene(target.sceneId, { preview: false });
  });

  useEffect(() => {
    if (!editor) return;
    const target = pending.current;
    if (target && target.sceneId === sceneId) {
      pending.current = null;
      void editor.viewport.centerOn(asElementId(target.elementId)).catch(() => undefined);
    }
    const offs = [
      editor.links.registerScheme('fumble', {
        open: (link) => openAppLink(link),
        canOpen: (link) => parseAppLink(link) !== null,
      }),
      editor.links.registerScheme('https', { open: (link) => openWebLink(link) }),
      editor.links.registerScheme('http', { open: (link) => openWebLink(link) }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [editor, sceneId]);
}

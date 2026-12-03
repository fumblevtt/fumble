import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useAudioEngine } from '@client/features/audio/hooks/useRoomAudio';
import { isPlaying } from '@client/features/audio/utils/playback';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { useTabsStore } from '@client/stores/tabs';
import { audioKey, parseAppLink, parseElementLink, WebsocketEvents } from '@fumblevtt/shared';
import { asElementId } from '@drawback/core';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { BoardEditor } from './boardEditor';

type FocusTarget = { sceneId: string | undefined; elementId: string };

function centerWhenLoaded(editor: BoardEditor, sceneId: string, target: FocusTarget | null) {
  if (!target || (target.sceneId !== undefined && target.sceneId !== sceneId)) return false;
  const id = asElementId(target.elementId);
  if (!editor.elements.get(id)) return false;
  void editor.viewport.centerOn(id, { animate: { duration: 300 } }).catch(() => undefined);
  return true;
}

export function useBoardLinks({
  editor,
  sceneId,
  sceneTrackIds,
  mountedSceneId,
  focusElement,
}: {
  editor: BoardEditor | undefined;
  sceneId: string | undefined;
  sceneTrackIds: readonly string[];
  mountedSceneId: string | undefined;
  focusElement: string | undefined;
}) {
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { openScene } = useSceneTabs();
  const { socket } = useRoomSocket();
  const audio = useAudioEngine();
  const pending = useRef<FocusTarget | null>(null);

  const openAppLink = useEffectEvent((link: string) => {
    const target = parseAppLink(link);
    if (!target) return;
    const { kind, id } = target;
    if (kind === 'scene') {
      openScene(id, { preview: false });
    } else if (kind === 'audio') {
      const scope = sceneTrackIds.includes(id) ? sceneId : undefined;
      const status = audio.getState().tracks[audioKey({ trackId: id, sceneId: scope ?? null })];
      const action = isPlaying(status) ? 'pause' : 'play';
      if (scope) socket?.emit(WebsocketEvents.AUDIO_CONTROL, [action, id], scope);
      else socket?.emit(WebsocketEvents.AUDIO_CONTROL, [action, id]);
    } else {
      tabs.getState().open(kind, id, { preview: false });
    }
  });

  const focus = useEffectEvent(() => {
    if (!editor || !sceneId || mountedSceneId !== sceneId) return;
    if (centerWhenLoaded(editor, sceneId, pending.current)) pending.current = null;
  });

  const openWebLink = useEffectEvent((link: string) => {
    const target = new URL(link).origin === window.location.origin ? parseElementLink(link) : null;
    if (!target || target.roomId !== roomId) {
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    pending.current = { sceneId: target.sceneId, elementId: target.elementId };
    if (target.sceneId === sceneId) focus();
    else openScene(target.sceneId, { preview: false });
  });

  useEffect(() => {
    if (focusElement) pending.current = { sceneId: undefined, elementId: focusElement };
    focus();
  }, [focusElement, mountedSceneId, sceneId]);

  useEffect(() => {
    if (!editor) return;
    const retry = () => {
      if (pending.current) focus();
    };
    const offs = [
      editor.events.on('document.change', retry),
      editor.events.on('document.load', retry),
      editor.links.registerScheme('fumble', {
        open: (link) => openAppLink(link),
        canOpen: (link) => parseAppLink(link) !== null,
      }),
      editor.links.registerScheme('https', { open: (link) => openWebLink(link) }),
      editor.links.registerScheme('http', { open: (link) => openWebLink(link) }),
      editor.links.registerScheme('obsidian', {
        open: (link) => window.open(link, '_blank', 'noopener,noreferrer'),
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [editor]);
}

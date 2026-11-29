import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { showToast } from '@client/components/Toast/toast.service';
import { type BoardPresence, type BoardRejection, WebsocketEvents } from '@fumblevtt/shared';
import type { ChangeSet, DocumentSnapshot } from '@neo-excalidraw/core';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardEditor } from './boardEditor';
import { addPing } from './pings';

const LOCAL_ORIGINS: ReadonlySet<string> = new Set([
  'local-user',
  'local-api',
  'plugin',
  'history',
]);
const SERVER = { kind: 'remote', peerId: 'fumble.server' } as const;

export function useBoardSync({
  editor,
  presence,
  pingColor,
}: {
  editor: BoardEditor | undefined;
  presence: { name: string; color: string };
  pingColor: (userId: string) => string;
}) {
  const { socket, joinCount } = useRoomSocket();
  const { t } = useTranslation();
  const colorOf = useEffectEvent(pingColor);
  const rejected = useEffectEvent((reason: string) =>
    showToast({
      id: 'board-rejected',
      intent: 'error',
      title: t('board.notAllowed'),
      text: reason,
    }),
  );

  useEffect(() => {
    if (!editor || !socket) return;
    editor.presence.setLocal({ name: presence.name, color: presence.color });
  }, [editor, socket, presence.name, presence.color]);

  useEffect(() => {
    if (!editor || !socket) return;

    const load = (snapshot: DocumentSnapshot | null) => {
      if (snapshot) editor.document.load(snapshot, { keepHistory: true });
    };
    const offChanges = editor.document.onChange((changeSet) => {
      if (!LOCAL_ORIGINS.has(changeSet.origin.kind)) return;
      socket.emit(
        WebsocketEvents.BOARD_CHANGES,
        editor.sync.stripPreviousValues(changeSet),
        () => {},
      );
    });
    const offPreview = editor.events.on('interaction.preview', (preview) =>
      socket.emit(WebsocketEvents.BOARD_PREVIEW, preview),
    );
    const offPresence = editor.presence.onLocalChange(({ state, changed }) =>
      socket.emit(
        WebsocketEvents.BOARD_PRESENCE,
        Object.fromEntries(changed.map((key) => [key, state[key] ?? null])),
      ),
    );

    const onChanges = (changeSet: ChangeSet) => {
      editor.sync.applyChanges(changeSet, { origin: SERVER });
    };
    const onRejected = ({ correction, reason }: BoardRejection) => {
      editor.sync.applyChanges(correction, { origin: SERVER });
      rejected(reason);
    };
    const onPreview = ({ peerId, preview }: { peerId: string; preview: unknown }) =>
      editor.interactions.applyRemotePreview(peerId, preview);
    const onPresence = ({ peerId, state }: BoardPresence) => {
      if (state) editor.presence.update(peerId, state);
      else editor.presence.remove(peerId);
    };
    const onPing = ([userId, x, y]: [string, number, number]) =>
      addPing(editor, x, y, colorOf(userId));

    socket.on(WebsocketEvents.BOARD_CHANGES, onChanges);
    socket.on(WebsocketEvents.BOARD_REJECTED, onRejected);
    socket.on(WebsocketEvents.BOARD_RESET, load);
    socket.on(WebsocketEvents.BOARD_PREVIEW, onPreview);
    socket.on(WebsocketEvents.BOARD_PRESENCE, onPresence);
    socket.on(WebsocketEvents.BOARD_PING, onPing);
    socket.emit(WebsocketEvents.BOARD_RESYNC, load);

    return () => {
      offChanges();
      offPreview();
      offPresence();
      socket.off(WebsocketEvents.BOARD_CHANGES, onChanges);
      socket.off(WebsocketEvents.BOARD_REJECTED, onRejected);
      socket.off(WebsocketEvents.BOARD_RESET, load);
      socket.off(WebsocketEvents.BOARD_PREVIEW, onPreview);
      socket.off(WebsocketEvents.BOARD_PRESENCE, onPresence);
      socket.off(WebsocketEvents.BOARD_PING, onPing);
      editor.presence.clear();
      editor.interactions.clearRemote();
    };
  }, [editor, socket, joinCount]);

  const ping = (x: number, y: number, color: string) => {
    if (!editor) return;
    socket?.emit(WebsocketEvents.BOARD_PING, [x, y]);
    addPing(editor, x, y, color);
  };

  return { ping };
}

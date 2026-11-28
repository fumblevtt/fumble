import { useTokens } from '@client/api/tokens';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { convertToExcalidrawElements, viewportCoordsToSceneCoords } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  type Layers,
  type TokenLibraryEntry,
  tokenAppearance,
  tokenFileId,
} from '@fumblevtt/shared';
import { useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PLAYER_TOKEN_DRAG_TYPE, TOKEN_DRAG_TYPE } from '@client/features/tokens/utils/tokenImage';
import { type TokenPlayer, usePlayerTokens } from '@client/features/tokens/hooks/usePlayerTokens';

type ViewportPoint = { clientX: number; clientY: number };

const isTokenDrag = (event: React.DragEvent) =>
  event.dataTransfer.types.includes(TOKEN_DRAG_TYPE) ||
  event.dataTransfer.types.includes(PLAYER_TOKEN_DRAG_TYPE);

export function useTokenPlacement({
  api,
  activeLayer,
  userId,
  enabled,
  focus,
}: {
  api: ExcalidrawImperativeAPI | null;
  activeLayer: Layers;
  userId: string | undefined;
  enabled: boolean;
  focus?: () => void;
}) {
  const roomId = useRoomId();
  const { t } = useTranslation();
  const { data: library } = useTokens(roomId, enabled);
  const playerTokens = usePlayerTokens(roomId, enabled);

  const showFailure = (error?: Error) =>
    showToast({ intent: 'error', title: t('board.token.failed'), text: error?.message });

  const placeToken = (entry: TokenLibraryEntry, at?: ViewportPoint) => {
    const { token } = entry;
    if (!api) return;
    if (!token || !entry.id) {
      showFailure();
      return;
    }

    const appState = api.getAppState();
    const size = appState.gridSize;
    const point = viewportCoordsToSceneCoords(
      at ?? {
        clientX: appState.offsetLeft + appState.width / 2,
        clientY: appState.offsetTop + appState.height / 2,
      },
      appState,
    );
    const corner = (value: number) =>
      appState.gridModeEnabled ? Math.floor(value / size) * size : value - size / 2;

    const id = crypto.randomUUID();
    const [element] = convertToExcalidrawElements([
      {
        type: 'image',
        id,
        fileId: tokenFileId(id),
        status: 'saved',
        x: corner(point.x),
        y: corner(point.y),
        width: size * token.width,
        height: size * token.height,
      },
    ]);
    if (element?.type !== 'image') {
      showFailure();
      return;
    }
    api.updateScene({
      elements: [
        ...api.getSceneElementsIncludingDeleted(),
        {
          ...element,
          customData: {
            layerId: activeLayer,
            ownerId: token.playerId ?? userId,
            token: { templateId: entry.id, appearance: tokenAppearance(token) },
          },
        },
      ],
      appState: { selectedElementIds: { [element.id]: true } },
      captureUpdate: 'IMMEDIATELY',
    });
    focus?.();
  };

  const placeOnCurrentBoard = useEffectEvent(placeToken);

  const placePlayerToken = (player: TokenPlayer, at?: ViewportPoint) => {
    playerTokens.ensure(player).then((entry) => placeOnCurrentBoard(entry, at), showFailure);
  };

  const onTokenDragOver = (event: React.DragEvent) => {
    if (!isTokenDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onTokenDrop = (event: React.DragEvent) => {
    if (!isTokenDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const at = { clientX: event.clientX, clientY: event.clientY };
    const playerId = event.dataTransfer.getData(PLAYER_TOKEN_DRAG_TYPE);
    const player = playerTokens.players.find((candidate) => candidate.id === playerId);
    if (player) {
      placePlayerToken(player, at);
      return;
    }
    const id = event.dataTransfer.getData(TOKEN_DRAG_TYPE);
    const entry = library?.find((item) => item.token && item.id === id);
    if (entry) placeToken(entry, at);
  };

  return { placeToken, placePlayerToken, onTokenDragOver, onTokenDrop };
}

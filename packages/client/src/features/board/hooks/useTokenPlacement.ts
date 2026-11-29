import { useTokens } from '@client/api/tokens';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { PLAYER_TOKEN_DRAG_TYPE, TOKEN_DRAG_TYPE } from '@client/features/tokens/utils/tokenImage';
import { type TokenPlayer, usePlayerTokens } from '@client/features/tokens/hooks/usePlayerTokens';
import { GRID_SIZE, OWNER_KEY, TOKEN_TYPE, type TokenLibraryEntry } from '@fumblevtt/shared';
import type { CanvasView } from '@neo-excalidraw/canvas';
import { useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardEditor } from '../neo/boardEditor';

type ViewportPoint = { clientX: number; clientY: number };

const isTokenDrag = (event: React.DragEvent) =>
  event.dataTransfer.types.includes(TOKEN_DRAG_TYPE) ||
  event.dataTransfer.types.includes(PLAYER_TOKEN_DRAG_TYPE);

export function tokenFootprint(
  editor: BoardEditor,
  point: { x: number; y: number },
  cells: { width: number; height: number },
) {
  const grid = editor.grid.geometry();
  const size = grid ? editor.grid.get().size : GRID_SIZE;
  const w = size * cells.width;
  const h = size * cells.height;
  const corner = { x: point.x - w / 2, y: point.y - h / 2 };
  const snapped = grid ? editor.grid.snapPoint(corner, 'intersection') : corner;
  return { x: snapped.x, y: snapped.y, w, h };
}

export function useTokenPlacement({
  editor,
  view,
  userId,
  enabled,
}: {
  editor: BoardEditor | undefined;
  view: () => CanvasView | undefined;
  userId: string | undefined;
  enabled: boolean;
}) {
  const roomId = useRoomId();
  const { t } = useTranslation();
  const { data: library } = useTokens(roomId, enabled);
  const playerTokens = usePlayerTokens(roomId, enabled);

  const showFailure = (error?: Error) =>
    showToast({ intent: 'error', title: t('board.token.failed'), text: error?.message });

  const worldAt = (at: ViewportPoint | undefined) => {
    if (!editor) return { x: 0, y: 0 };
    const root = view()?.root.getBoundingClientRect();
    if (!at || !root) {
      const bounds = editor.viewport.visibleBounds();
      return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
    }
    return editor.viewport.screenToWorld({ x: at.clientX - root.left, y: at.clientY - root.top });
  };

  const placeToken = (entry: TokenLibraryEntry, at?: ViewportPoint) => {
    const { token } = entry;
    if (!editor) return;
    if (!token || !entry.id) {
      showFailure();
      return;
    }
    const footprint = tokenFootprint(editor, worldAt(at), token);
    const owner = token.playerId ?? userId;
    const { name, crop, ringColor, ringWidth } = token;
    const id = editor.elements.create({
      type: TOKEN_TYPE,
      layerId: editor.layers.active(),
      ...footprint,
      ...(owner ? { data: { [OWNER_KEY]: owner } } : {}),
      props: { templateId: entry.id, appearance: { name, crop, ringColor, ringWidth } },
    });
    editor.selection.set([id]);
    view()?.root.focus();
  };

  const placeOnCurrentBoard = useEffectEvent(placeToken);

  const placePlayerToken = (player: TokenPlayer, at?: ViewportPoint) => {
    playerTokens.ensure(player).then((entry) => placeOnCurrentBoard(entry, at), showFailure);
  };

  const onTokenDragOver = (event: React.DragEvent) => {
    if (!isTokenDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onTokenDrop = (event: React.DragEvent) => {
    if (!isTokenDrag(event)) return;
    event.preventDefault();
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

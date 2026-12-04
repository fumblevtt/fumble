import { playerClient } from '@client/api/clients/player';
import {
  type BoardActor,
  boardActorJson,
  BoardLayer,
  boardElements,
  fumbleCommitRules,
  fumblePermissionResolver,
  isRoomAdmin,
  isToken,
  OWNER_KEY,
  Permission,
  readBoardActor,
} from '@fumblevtt/shared';
import { createEditor, type DocumentSnapshot, type Editor } from '@drawback/core';
import { registerDefaultFonts } from '@drawback/fonts';
import { fontFiles } from '@drawback/fonts/assets';

export type BoardEditor = Editor<typeof boardElements>;

const MOVE_TOOLS: ReadonlySet<string> = new Set(['core.select', 'core.hand', 'core.laser']);
const ADMIN_TOOLS: ReadonlySet<string> = new Set(['core.image']);
const BOARD_ASSET_SRC = /(\/board-assets\/[a-f0-9]{64})\.[a-z]{3,4}$/;

const boardAssetDisplaySrc = (src: string) => src.replace(BOARD_ASSET_SRC, '$1.webp');

const LAYER_SHORTCUTS = [
  ['Mod+1', BoardLayer.Token],
  ['Mod+2', BoardLayer.GM],
  ['Mod+3', BoardLayer.Background],
] as const;

export function createBoardEditor(roomId: string, document: DocumentSnapshot): BoardEditor {
  const editor = createEditor({ elements: boardElements, document });
  registerDefaultFonts(editor, { files: fontFiles });
  editor.permissions.setResolver(fumblePermissionResolver);
  editor.transactions.onBeforeCommit(fumbleCommitRules);
  editor.assets.configure({
    resolver: {
      resolve: ({ src = '' }, { purpose }) => ({
        url: purpose === 'display' ? boardAssetDisplaySrc(src) : src,
      }),
    },
    uploader: {
      async upload(file, { signal, mime }) {
        const bytes = await file.arrayBuffer();
        const response = await playerClient
          .rooms({ id: roomId })
          ['board-assets'].post(
            { file: new File([bytes], file.name ?? 'upload', { type: mime }) },
            { fetch: { signal: signal as AbortSignal } },
          );
        if (response.error || !response.data) throw new Error('Upload failed');
        return { src: response.data.src };
      },
    },
  });
  editor.clipboard.onBeforePaste((payload) => {
    if (isRoomAdmin(readBoardActor(editor.permissions.actor())?.role)) return payload;
    const elements = payload.elements.filter(
      (element) => !isToken(element) && element.type !== 'core.image',
    );
    return elements.length === 0 ? false : { ...payload, elements, assets: [] };
  });
  for (const [shortcut, layerId] of LAYER_SHORTCUTS) {
    const id = `fumble.layer.${layerId}`;
    editor.commands.register({
      id,
      label: `Layer: ${layerId}`,
      category: 'Fumble',
      canRun: () => editor.permissions.can('core.create', { layer: layerId }),
      run: () => editor.layers.setActive(layerId),
    });
    editor.input.keymap.bind(shortcut, id);
  }
  return editor;
}

/** The client checks are only UX: the server enforces the same rules. */
export function applyBoardActor(editor: BoardEditor, actor: BoardActor) {
  const admin = isRoomAdmin(actor.role);
  editor.permissions.setActor(boardActorJson(actor));
  // Create data wins over what a create passes, so gamemasters get none: they place tokens for
  // players. What they make without an owner belongs to the main gamemaster (see OwnerProperties).
  editor.elements.setCreateData(admin ? undefined : { [OWNER_KEY]: actor.userId });
  for (const tool of editor.tools.list()) {
    const available =
      MOVE_TOOLS.has(tool.id) ||
      (ADMIN_TOOLS.has(tool.id)
        ? admin
        : admin || (actor.canDraw && actor.role === Permission.Player));
    editor.tools.setAvailable(tool.id, available);
  }
  if (!admin && editor.permissions.can('core.create', { layer: BoardLayer.Token })) {
    editor.layers.setActive(BoardLayer.Token);
  }
}

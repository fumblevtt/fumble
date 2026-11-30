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
import architectsDaughterLatin from '@drawback/fonts/files/architects-daughter-latin-400-normal.woff2?url';
import architectsDaughterLatinExt from '@drawback/fonts/files/architects-daughter-latin-ext-400-normal.woff2?url';
import inconsolataLatin from '@drawback/fonts/files/inconsolata-latin-wght-normal.woff2?url';
import inconsolataLatinExt from '@drawback/fonts/files/inconsolata-latin-ext-wght-normal.woff2?url';
import interItalic from '@drawback/fonts/files/inter-latin-wght-italic.woff2?url';
import interExtItalic from '@drawback/fonts/files/inter-latin-ext-wght-italic.woff2?url';
import interLatin from '@drawback/fonts/files/inter-latin-wght-normal.woff2?url';
import interLatinExt from '@drawback/fonts/files/inter-latin-ext-wght-normal.woff2?url';

export type BoardEditor = Editor<typeof boardElements>;

const FONT_FILES = {
  'architects-daughter-latin-400-normal.woff2': architectsDaughterLatin,
  'architects-daughter-latin-ext-400-normal.woff2': architectsDaughterLatinExt,
  'inconsolata-latin-wght-normal.woff2': inconsolataLatin,
  'inconsolata-latin-ext-wght-normal.woff2': inconsolataLatinExt,
  'inter-latin-wght-italic.woff2': interItalic,
  'inter-latin-ext-wght-italic.woff2': interExtItalic,
  'inter-latin-wght-normal.woff2': interLatin,
  'inter-latin-ext-wght-normal.woff2': interLatinExt,
};

const MOVE_TOOLS: ReadonlySet<string> = new Set(['core.select', 'core.hand', 'core.laser']);
const ADMIN_TOOLS: ReadonlySet<string> = new Set(['core.image']);
const LAYER_SHORTCUTS = [
  ['Mod+1', BoardLayer.Token],
  ['Mod+2', BoardLayer.GM],
  ['Mod+3', BoardLayer.Background],
] as const;

export function createBoardEditor(roomId: string, document: DocumentSnapshot): BoardEditor {
  const editor = createEditor({ elements: boardElements, document });
  registerDefaultFonts(editor, { files: FONT_FILES });
  editor.permissions.setResolver(fumblePermissionResolver);
  editor.transactions.onBeforeCommit(fumbleCommitRules);
  editor.assets.configure({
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

import { useDialog } from '@client/components/Dialog/DialogProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { LANGUAGES } from '@client/lib/i18n';
import { useThemeStore } from '@client/stores/theme';
import { BoardLayer, isRoomAdmin, parseElementLink, TOKEN_TYPE } from '@fumblevtt/shared';
import type { CanvasView } from '@drawback/canvas';
import type { Rgb } from '@fumblevtt/shared';
import { createUiRegistry, DefaultEditor } from '@drawback/ui';
import '@drawback/ui/styles.css';
import { PersonCircleRegular } from '@fluentui/react-icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardEditor } from '../neo/boardEditor';
import { OwnerProperties } from '../neo/OwnerProperties';
import { pingRenderer } from '../neo/pings';
import { importSceneFile, readSceneFile, sceneHasContent } from '../neo/sceneImport';
import { createTokenRenderer } from '../neo/tokenRenderer';
import { ImportSceneDialog } from './ImportSceneDialog';
import { RenderTopRightUI } from './RenderTopRightUI';

const LONG_PRESS = 300;
const PRESS_TOLERANCE = 4;
const PING_TOOLS: ReadonlySet<string> = new Set(['core.select', 'core.hand']);
const OWNED_TYPES = [
  TOKEN_TYPE,
  'core.rectangle',
  'core.ellipse',
  'core.diamond',
  'core.line',
  'core.arrow',
  'core.freedraw',
  'core.text',
  'core.image',
];
const PLAYER_HIDDEN = ['mainMenu', 'layers', 'grid'];

export const elementLink = (roomId: string, sceneId: string, elementId: string) => {
  const url = new URL(`/room/${roomId}/scene/${sceneId}`, window.location.origin);
  url.searchParams.set('element', elementId);
  return url.toString();
};

function createBoardRegistry() {
  const registry = createUiRegistry();
  // On top: who an element belongs to decides what players may do with it.
  for (const type of OWNED_TYPES) {
    registry.propertyEditors.register(type, OwnerProperties, { placement: 'start' });
  }
  registry.icons.register('token', ({ size }) => <PersonCircleRegular fontSize={size} />);
  return registry;
}

export function Board({
  editor,
  sceneId,
  role,
  ringRgb,
  ping,
  pingColor,
  onMount,
  onDragOver,
  onDrop,
}: {
  editor: BoardEditor;
  sceneId: string;
  role: string | null | undefined;
  ringRgb: (ringColor: string) => Rgb;
  ping: (x: number, y: number, color: string) => void;
  pingColor: string;
  onMount: (view: CanvasView) => void;
  onDragOver?: (event: React.DragEvent) => void;
  onDrop?: (event: React.DragEvent) => void;
}) {
  const roomId = useRoomId();
  const { t, i18n: translation } = useTranslation();
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const [registry] = useState(createBoardRegistry);
  const { openDialog } = useDialog();

  const openFile = async (file: File) => {
    const scene = await readSceneFile(editor, file);
    if (sceneHasContent(editor)) {
      const confirmed = await openDialog(ImportSceneDialog, {
        fileName: file.name,
        replaces: scene.fromScene,
      });
      if (!confirmed) return;
    }
    await importSceneFile(editor, scene);
  };

  // "Copy link to object" and link badges use Fumble's scene links.
  useEffect(() => {
    editor.links.setElementLinks({
      toUrl: (id) => elementLink(roomId, sceneId, id),
      parse: (url) => {
        const target = parseElementLink(url);
        return target?.roomId === roomId && target.sceneId === sceneId
          ? target.elementId
          : undefined;
      },
    });
    return () => editor.links.setElementLinks(undefined);
  }, [editor, roomId, sceneId]);
  const [renderers] = useState(() => [createTokenRenderer(ringRgb)]);
  const view = useRef<CanvasView | undefined>(undefined);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };

  const onPointerDown = (event: React.PointerEvent) => {
    cancelPress();
    if (event.button !== 0 || !PING_TOOLS.has(editor.tools.active())) return;
    const canvasRoot = view.current?.root;
    if (!canvasRoot || !(event.target instanceof Node) || !canvasRoot.contains(event.target))
      return;
    const root = canvasRoot.getBoundingClientRect();
    const screen = { x: event.clientX - root.left, y: event.clientY - root.top };
    const timer = window.setTimeout(() => {
      press.current = null;
      const world = editor.viewport.screenToWorld(screen);
      ping(world.x, world.y, pingColor);
    }, LONG_PRESS);
    press.current = { timer, x: event.clientX, y: event.clientY };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const pressed = press.current;
    if (!pressed) return;
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > PRESS_TOLERANCE) {
      cancelPress();
    }
  };

  return (
    <div
      className="fumble-board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <DefaultEditor
        editor={editor}
        theme={theme}
        onThemeChange={setTheme}
        locale={translation.resolvedLanguage ?? 'en-US'}
        onLocaleChange={(locale) => {
          const picked = LANGUAGES.find((language) => language.startsWith(locale));
          if (picked) void translation.changeLanguage(picked);
        }}
        registry={registry}
        hidden={isRoomAdmin(role) ? [] : PLAYER_HIDDEN}
        gridPlacements={[
          { placement: 'background', label: t('board.grid.belowAll') },
          {
            placement: { aboveLayer: BoardLayer.Background },
            label: t('board.grid.aboveBackground'),
          },
          {
            placement: { aboveLayer: BoardLayer.GM },
            label: t('board.grid.aboveGm'),
          },
          { placement: 'overlay', label: t('board.grid.aboveAll') },
        ]}
        canvas={{ renderers, overlayRenderers: [pingRenderer] }}
        minimapRenderers={renderers}
        slots={{ topRight: <RenderTopRightUI roomId={roomId} /> }}
        fileName={`scene-${sceneId}`}
        onOpenFile={openFile}
        onMount={(mounted) => {
          view.current = mounted;
          onMount(mounted);
        }}
      />
    </div>
  );
}

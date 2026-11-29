import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import i18n from '@client/lib/i18n';
import { useResolvedTheme, useThemeStore } from '@client/stores/theme';
import { isRoomAdmin, TOKEN_TYPE } from '@fumblevtt/shared';
import type { CanvasView } from '@neo-excalidraw/canvas';
import type { Rgb } from '@fumblevtt/shared';
import { createUiRegistry, DefaultEditor } from '@neo-excalidraw/ui';
import '@neo-excalidraw/ui/styles.css';
import { PersonCircleRegular } from '@fluentui/react-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardEditor } from '../neo/boardEditor';
import { OwnerProperties } from '../neo/OwnerProperties';
import { pingRenderer } from '../neo/pings';
import { createTokenRenderer } from '../neo/tokenRenderer';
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
const PLAYER_HIDDEN = ['menu:open', 'menu:save', 'menu:saveBundle', 'menu:reset', 'menu:canvas'];
const ADMIN_HIDDEN = ['menu:open', 'menu:save', 'menu:saveBundle', 'menu:reset', 'layers:add'];

export const elementLink = (roomId: string, sceneId: string, elementId: string) => {
  const url = new URL(`/room/${roomId}/scene/${sceneId}`, window.location.origin);
  url.searchParams.set('element', elementId);
  return url.toString();
};

function createBoardRegistry(roomId: string, sceneId: string, copied: () => void) {
  const registry = createUiRegistry();
  for (const type of OWNED_TYPES) registry.propertyEditors.register(type, OwnerProperties);
  registry.icons.register('token', ({ size }) => <PersonCircleRegular fontSize={size} />);
  registry.contextMenu.register({
    id: 'fumble.copyElementLink',
    group: 'edit',
    order: 900,
    label: () => i18n.t('board.link.copy'),
    when: (context) => context.element !== undefined,
    run: (context) => {
      if (!context.element) return;
      void navigator.clipboard
        .writeText(elementLink(roomId, sceneId, context.element.id))
        .then(copied);
    },
  });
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
  const { t } = useTranslation();
  const theme = useResolvedTheme();
  const setTheme = useThemeStore((state) => state.setTheme);
  const [registry] = useState(() =>
    createBoardRegistry(roomId, sceneId, () =>
      showToast({ intent: 'success', title: t('board.link.copied') }),
    ),
  );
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
    const root = view.current?.root.getBoundingClientRect();
    if (!root) return;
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
        registry={registry}
        hidden={isRoomAdmin(role) ? ADMIN_HIDDEN : PLAYER_HIDDEN}
        canvas={{ renderers, overlayRenderers: [pingRenderer] }}
        minimapRenderers={renderers}
        slots={{ topRight: <RenderTopRightUI roomId={roomId} /> }}
        fileName={`scene-${sceneId}`}
        onMount={(mounted) => {
          view.current = mounted;
          onMount(mounted);
        }}
      />
    </div>
  );
}

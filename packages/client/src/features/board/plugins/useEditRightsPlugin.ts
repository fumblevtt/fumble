import { showToast } from '@client/components/Toast/toast.service';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { LayeredElement } from '@fumblevtt/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardPlugin } from '../excalidraw/plugin';
import { type BoardViewer, editRightOf, mayChange } from './editRights';

const HARMLESS_ACTIONS: ReadonlySet<string> = new Set([
  'copy',
  'copyAsPng',
  'copyAsSvg',
  'copyText',
  'selectAll',
  'deselect',
  'finalize',
  'undo',
  'redo',
  'zoomIn',
  'zoomOut',
  'resetZoom',
  'zoomToFit',
  'zoomToFitSelection',
  'zoomToFitSelectionInViewport',
  'zenMode',
  'viewMode',
  'gridMode',
  'objectsSnapMode',
  'stats',
  'toggleTheme',
  'minimap',
  'searchMenu',
  'toggleShortcuts',
]);

export function useEditRightsPlugin({
  viewer,
  stored,
  api,
}: {
  viewer: BoardViewer;
  stored: (id: string) => LayeredElement | undefined;
  api: ExcalidrawImperativeAPI | null;
}): BoardPlugin {
  const { t } = useTranslation();

  return useMemo<BoardPlugin>(() => {
    const rightOf = (id: string) => {
      const element = stored(id);
      return element ? editRightOf(element, viewer) : 'none';
    };
    const mayCreate = (element: { customData?: LayeredElement['customData'] }) =>
      element.customData?.token ? viewer.canManageTokens : viewer.canDraw;

    return {
      name: 'editRights',
      toBoard: (element) =>
        !element.locked && editRightOf(element, viewer) === 'none'
          ? { ...element, locked: true }
          : element,
      accepts: (change) => {
        const before = change.type === 'create' ? undefined : stored(change.id);
        if (mayChange(change, before, viewer)) return true;
        const isToken =
          !!before?.customData?.token ||
          (change.type === 'create' && !!change.element.customData?.token);
        showToast({
          id: 'not-allowed',
          intent: 'error',
          title: isToken ? t('tokens.control.moveOnly') : t('board.notAllowed'),
        });
        return false;
      },
      props: {
        isElementMoveOnly: (element) => rightOf(element.id) === 'move',
        isActionAllowed: (action) =>
          HARMLESS_ACTIONS.has(action.name) ||
          !Object.keys(api?.getAppState().selectedElementIds ?? {}).some(
            (id) => rightOf(id) !== 'edit',
          ),
        // Duplicates the viewer may not create are left out, so an alt-drag moves the original instead.
        onDuplicate: (nextElements, _prevElements, { duplicateElements }) => {
          const kept = nextElements.filter(
            (element) => !duplicateElements.has(element.id) || mayCreate(element),
          );
          return kept.length === nextElements.length ? undefined : kept;
        },
      },
    };
  }, [viewer, stored, api, t]);
}

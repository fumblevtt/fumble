import { showToast } from '@client/components/Toast/toast.service';
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import { type SyntheticEvent, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardPlugin } from '../excalidraw/plugin';

const MOVE_TOOLS: ReadonlySet<string> = new Set(['selection', 'hand', 'laser']);

// Griffel takes !important, its types do not.
const important = <T extends string>(value: T) => `${value} !important` as T;

// Excalidraw has no prop for these parts of its UI.
const useStyles = makeStyles({
  player: {
    '& .App-menu_top__left, & .App-menu_top__left *': {
      visibility: important('hidden'),
      pointerEvents: important('none'),
    },
    '& .sidebar-trigger__label-element, & .undo-redo-buttons': { display: important('none') },
  },
  moveOnly: {
    '& .App-toolbar-container, & .App-menu__left': { display: 'none' },
  },
});

const hasFiles = (data: DataTransfer | null) =>
  !!data && [...data.items].some((item) => item.kind === 'file');

export function useRoleUiPlugin({
  isAdmin,
  canDraw,
}: {
  isAdmin: boolean;
  canDraw: boolean;
}): BoardPlugin {
  const classes = useStyles();
  const { t } = useTranslation();

  return useMemo<BoardPlugin>(() => {
    // Stopped before Excalidraw, which would otherwise show its "images are not enabled" dialog.
    const refuse = (event: SyntheticEvent) => {
      event.preventDefault();
      event.stopPropagation();
      showToast({ id: 'not-allowed', intent: 'error', title: t('board.notAllowed') });
    };
    const refusesFiles = (data: DataTransfer | null) => !canDraw || (!isAdmin && hasFiles(data));

    return {
      name: 'roleUi',
      props: {
        UIOptions: {
          canvasActions: {
            clearCanvas: isAdmin,
            loadScene: isAdmin,
            saveAsImage: isAdmin,
            export: isAdmin ? undefined : false,
            changeViewBackgroundColor: isAdmin,
            saveToActiveFile: isAdmin,
            toggleTheme: true,
          },
          tools: { image: isAdmin },
        },
      },
      container: {
        className: mergeClasses(!isAdmin && classes.player, !canDraw && classes.moveOnly),
        onPasteCapture: (event) => {
          if (refusesFiles(event.clipboardData)) refuse(event);
        },
        onDropCapture: (event) => {
          if (refusesFiles(event.dataTransfer)) refuse(event);
        },
        // A double-click on the canvas creates text.
        ...(!canDraw && { onDoubleClickCapture: (event) => event.stopPropagation() }),
      },
      ...(!canDraw && {
        attach: (api) =>
          api.onStateChange('activeTool', (tool) => {
            if (!MOVE_TOOLS.has(tool.type)) api.setActiveTool({ type: 'selection' });
          }),
      }),
    };
  }, [isAdmin, canDraw, classes, t]);
}

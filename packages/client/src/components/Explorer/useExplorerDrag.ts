import { makeStyles, tokens } from '@fluentui/react-components';
import { type DragEvent, useEffect, useRef } from 'react';

type DragState<T> = {
  dragged: T | null;
  dropFolder: string | null | undefined;
  openFolders: string[];
  setDragged: (item: T | null) => void;
  setDropFolder: (folder: string | null | undefined) => void;
  openFolder: (folder: string) => void;
};

const useStyles = makeStyles({
  image: {
    position: 'fixed',
    top: '-1000px',
    left: '-1000px',
    paddingLeft: '7px',
    paddingRight: '7px',
    borderRadius: '10px',
    fontFamily: tokens.fontFamilyBase,
    fontSize: '12px',
    lineHeight: '18px',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForegroundOnBrand,
    backgroundColor: tokens.colorBrandBackground,
  },
});

export function useExplorerDrag<T extends { name: string; isFolder: boolean }>({
  dataType,
  attribute,
  items,
  getKey,
  getFolder,
  canMove,
  getState,
  onMove,
  enabled = true,
}: {
  dataType: string;
  attribute:
    | 'data-scene-item'
    | 'data-note-item'
    | 'data-token-item'
    | 'data-audio-item'
    | 'data-character-item';
  items: ReadonlyMap<string, T>;
  getKey: (item: T) => string;
  getFolder: (item: T | undefined) => string | null;
  canMove: (item: T, folder: string | null) => boolean;
  getState: () => DragState<T>;
  onMove: (item: T, folder: string | null) => void;
  enabled?: boolean;
}) {
  const classes = useStyles();
  const expandTimer = useRef<{ folder: string; timeout: number }>(undefined);
  const cancelExpand = () => {
    clearTimeout(expandTimer.current?.timeout);
    expandTimer.current = undefined;
  };
  useEffect(() => () => clearTimeout(expandTimer.current?.timeout), []);

  const itemAt = (eventTarget: EventTarget) => {
    const target =
      eventTarget instanceof Element
        ? eventTarget
        : eventTarget instanceof Node
          ? eventTarget.parentElement
          : null;
    const key = target?.closest(`[${attribute}]`)?.getAttribute(attribute);
    return key ? items.get(key) : undefined;
  };

  const endDrag = () => {
    cancelExpand();
    getState().setDragged(null);
    getState().setDropFolder(undefined);
  };

  return {
    onDragStart(event: DragEvent<HTMLElement>) {
      const item = itemAt(event.target);
      if (!enabled || !item) return;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(dataType, getKey(item));
      const image = document.createElement('div');
      image.className = classes.image;
      image.textContent = item.name;
      (event.currentTarget.closest('.fui-FluentProvider') ?? document.body).append(image);
      event.dataTransfer.setDragImage(image, -10, -10);
      setTimeout(() => image.remove());
      getState().setDragged(item);
    },
    onDragOver(event: DragEvent<HTMLElement>) {
      const { dragged, openFolders } = getState();
      if (!enabled || !dragged) return;
      const hovered = itemAt(event.target);
      const folder = getFolder(hovered);
      if (!canMove(dragged, folder)) {
        event.dataTransfer.dropEffect = 'none';
        cancelExpand();
        getState().setDropFolder(undefined);
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      getState().setDropFolder(folder);
      if (!hovered?.isFolder || openFolders.includes(getKey(hovered))) {
        cancelExpand();
      } else if (expandTimer.current?.folder !== getKey(hovered)) {
        cancelExpand();
        const key = getKey(hovered);
        expandTimer.current = {
          folder: key,
          timeout: window.setTimeout(() => getState().openFolder(key), 500),
        };
      }
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (
        event.relatedTarget instanceof Node &&
        event.currentTarget.contains(event.relatedTarget)
      ) {
        return;
      }
      cancelExpand();
      getState().setDropFolder(undefined);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      const { dragged, dropFolder } = getState();
      endDrag();
      if (enabled && dragged && dropFolder !== undefined) onMove(dragged, dropFolder);
    },
    onDragEnd: endDrag,
  };
}

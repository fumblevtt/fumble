import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  MenuDivider,
  MenuItem,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowUploadRegular,
  ClipboardPasteRegular,
  CopyRegular,
  CutRegular,
  DeleteRegular,
  DismissCircleRegular,
  EditRegular,
  OpenRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { showToast } from '@client/components/Toast/toast.service';
import type { TreeEntry } from '@fumblevtt/shared';
import { type DragEvent, Fragment, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '../ContextMenu';
import { CopyLinkMenuItem } from '../CopyLinkMenuItem';
import { ExplorerTree, openSectionsAround } from '../Explorer';
import { OpenInNewWindowMenuItem } from '../OpenInNewWindowMenuItem';
import { fileTypesOf } from '../files';
import { activeGuideLevel, folderAncestry, folderKey, isInFolder, openFoldersOf } from '../paths';
import {
  getTargetFolder,
  getVisibleTreeItems,
  isSearching,
  pendingCreateIndex,
  filterTreeItems,
  splitMatch,
  toggleItem,
  type TreeItemPosition,
} from '../tree';
import { focusAndSelectNameInput, focusNameInput, TreeRow, useRenameInputStyles } from '../TreeRow';
import {
  canPaste,
  canPlaceInto,
  itemKey,
  keyOf,
  type Located,
  rangeKeys,
  resolveClipboard,
  toggleKey,
} from './logic';
import type { ExplorerStore } from './store';
import type { ExplorerActions, ExplorerAdapter } from './useExplorerActions';

const DRAG_TYPE = 'application/x-fumblevtt-explorer';
export const ROW_ACTIONS_DISPLAY = '--explorer-row-actions';
const EXPAND_DELAY = 500;

const useStyles = makeStyles({
  dragImage: {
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
  row: {
    [ROW_ACTIONS_DISPLAY]: 'none',
    ':hover': { [ROW_ACTIONS_DISPLAY]: 'flex' },
    ':focus-within': { [ROW_ACTIONS_DISPLAY]: 'flex' },
  },
  name: {
    flex: '1 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  emphasized: {
    fontWeight: tokens.fontWeightBold,
  },
  match: {
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: `color-mix(in srgb, ${tokens.colorBrandBackground} 38%, transparent)`,
    color: 'inherit',
  },
  overlay: {
    position: 'absolute',
    zIndex: 3,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalMNudge,
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalMNudge}`,
    pointerEvents: 'none',
  },
  overlayBar: {
    right: '6px',
    bottom: '6px',
    left: '6px',
    border: `1px solid ${tokens.colorBrandStroke1}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorNeutralForeground1,
    boxShadow: tokens.shadow8,
  },
  overlayRejected: {
    inset: '6px',
    flexDirection: 'column',
    justifyContent: 'center',
    textAlign: 'center',
    border: `2px dashed ${tokens.colorStatusDangerBorder2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: `color-mix(in srgb, ${tokens.colorStatusDangerBackground1} 92%, transparent)`,
    color: tokens.colorNeutralForeground1,
  },
  overlayIcon: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '28px',
    height: '28px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: '16px',
  },
  overlayIconRejected: {
    width: '40px',
    height: '40px',
    backgroundColor: tokens.colorStatusDangerBackground3,
    fontSize: '22px',
  },
  overlayText: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  overlayTitle: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  overlayTitleRejected: { whiteSpace: 'normal', overflowWrap: 'anywhere' },
  overlayDescription: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    overflowWrap: 'anywhere',
  },
});

type Props<T extends TreeEntry> = {
  adapter: ExplorerAdapter<T>;
  actions: ExplorerActions<T>;
  tree: string;
  items: readonly T[];
  label: string;
  levelOffset?: number;
};

type Positioned<T> = T & TreeItemPosition;

export function FileExplorerTree<T extends TreeEntry>({
  adapter,
  actions,
  tree,
  items,
  label,
  levelOffset = 0,
}: Props<T>) {
  const { t } = useTranslation();
  const { store } = adapter;
  const treeRef = useRef<HTMLDivElement>(null);
  const byPath = new Set(items.map((item) => item.path));
  const openFolders = openFoldersOf(
    useStore(store, (state) => state.openFolders),
    tree,
  ).filter((path) => byPath.has(path));
  const pending = useStore(store, (state) =>
    state.pendingCreate?.tree === tree ? state.pendingCreate : null,
  );
  const isRootDropTarget = useStore(
    store,
    (state) => state.dropTarget?.tree === tree && state.dropTarget.folder === null,
  );
  const search = useStore(store, (state) => state.search);
  const searching = isSearching(search);
  const [menu, setMenu] = useState<{ position: ContextMenuPosition; items: Located<T>[] } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<Located<T>[] | null>(null);

  const filtered = searching ? filterTreeItems(items, search) : items;
  const shownFolders = searching
    ? filtered.filter((item) => item.isFolder).map((item) => item.path)
    : openFolders;
  const visible: Positioned<T>[] = getVisibleTreeItems(filtered, new Set(shownFolders));
  const visibleKeys = visible.map((item) => itemKey(tree, item));
  const locate = (item: T): Located<T> => ({ tree, item });

  const focusRow = (key: string) =>
    treeRef.current
      ?.querySelector<HTMLElement>(`[data-explorer-key="${CSS.escape(key)}"]`)
      ?.focus();

  const reveal = (item: T) => {
    const state = store.getState();
    const folder = item.isFolder ? item.path : item.parentPath;
    if (folder) state.openFolder(tree, folder);
    state.select([itemKey(tree, item)]);
    state.setSearch('');
    requestAnimationFrame(() => focusRow(itemKey(tree, item)));
  };

  const beginCreate = (kind: string, parentPath: string | null) =>
    store.getState().beginCreate({ tree, parentPath, kind });

  const menuItemsFor = (located: Located<T>[]) => {
    const single = located.length === 1 ? located[0] : undefined;
    const folder = single?.item.isFolder ? single.item.path : null;
    const clipboard = resolveClipboard(store.getState().clipboard, adapter.items);
    const pasteTarget = { tree, folder: single ? getTargetFolder(single.item) : null };
    return (
      <>
        {single &&
          single.item.isFolder &&
          adapter.createKinds.map((kind) => (
            <MenuItem
              key={kind.kind}
              icon={kind.icon}
              onClick={() => beginCreate(kind.kind, folder)}
            >
              {kind.label}
            </MenuItem>
          ))}
        {single && !single.item.isFolder && adapter.open && (
          <MenuItem
            icon={<OpenRegular />}
            onClick={() => adapter.open?.(single, { preview: false })}
          >
            {adapter.openLabel ?? t('explorer.open')}
          </MenuItem>
        )}
        {adapter.menuItems?.(located)}
        {single && !single.item.isFolder && single.item.id && adapter.linkKind && (
          <>
            <MenuDivider />
            <OpenInNewWindowMenuItem
              kind={adapter.linkKind}
              id={single.item.id}
            />
            <MenuDivider />
            <CopyLinkMenuItem
              kind={adapter.linkKind}
              id={single.item.id}
            />
          </>
        )}
        {single && searching && (
          <MenuItem
            icon={<TextBulletListTreeRegular />}
            onClick={() => reveal(single.item)}
          >
            {t('explorer.reveal')}
          </MenuItem>
        )}
        {adapter.clipboard.length > 0 && <MenuDivider />}
        {adapter.clipboard.includes('cut') && (
          <MenuItem
            icon={<CutRegular />}
            secondaryContent={t('common.keys.cut')}
            onClick={() => actions.setClipboard('cut', located)}
          >
            {t('common.cut')}
          </MenuItem>
        )}
        {adapter.clipboard.includes('copy') && (
          <MenuItem
            icon={<CopyRegular />}
            secondaryContent={t('common.keys.copy')}
            onClick={() => actions.setClipboard('copy', located)}
          >
            {t('common.copy')}
          </MenuItem>
        )}
        {adapter.clipboard.length > 0 && (
          <MenuItem
            icon={<ClipboardPasteRegular />}
            secondaryContent={t('common.keys.paste')}
            disabled={!single || !canPaste(clipboard, pasteTarget)}
            onClick={() => void actions.paste(pasteTarget)}
          >
            {t('common.paste')}
          </MenuItem>
        )}
        <MenuDivider />
        {single && adapter.canRename?.(single.item) !== false && (
          <MenuItem
            icon={<EditRegular />}
            secondaryContent="F2"
            onClick={() => store.getState().setRenaming(itemKey(tree, single.item))}
          >
            {t('common.rename')}
          </MenuItem>
        )}
        <MenuItem
          icon={<DeleteRegular />}
          secondaryContent={t('common.keys.delete')}
          onClick={() => setDeleting(located)}
        >
          {t('common.delete')}
        </MenuItem>
      </>
    );
  };

  const rootMenu = (
    <>
      {adapter.createKinds.map((kind) => (
        <MenuItem
          key={kind.kind}
          icon={kind.icon}
          onClick={() => beginCreate(kind.kind, null)}
        >
          {kind.label}
        </MenuItem>
      ))}
      {adapter.clipboard.length > 0 && (
        <MenuItem
          icon={<ClipboardPasteRegular />}
          secondaryContent={t('common.keys.paste')}
          disabled={
            !canPaste(resolveClipboard(store.getState().clipboard, adapter.items), {
              tree,
              folder: null,
            })
          }
          onClick={() => void actions.paste({ tree, folder: null })}
        >
          {t('common.paste')}
        </MenuItem>
      )}
    </>
  );

  const selectionOrRow = (item: T) => {
    const key = itemKey(tree, item);
    const selection = store.getState().selection;
    const visibleSet = new Set(visibleKeys);
    return selection.includes(key)
      ? actions
          .selected()
          .filter((located) => located.tree === tree && visibleSet.has(keyOf(located)))
      : [locate(item)];
  };

  const onRowClick = (event: React.MouseEvent, item: Positioned<T>) => {
    if (adapter.inert?.(item)) return;
    const key = itemKey(tree, item);
    const state = store.getState();
    if (event.shiftKey) {
      event.preventDefault();
      state.select(rangeKeys(visibleKeys, state.anchor, key), state.anchor);
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      state.select(toggleKey(state.selection, key), key);
      return;
    }
    state.select([key]);
    if (!item.isFolder) adapter.open?.(locate(item), { preview: true });
  };

  const openMenu = (item: T, position: ContextMenuPosition) => {
    if (adapter.inert?.(item)) return;
    const located = selectionOrRow(item);
    if (located.length === 1) store.getState().select([itemKey(tree, item)]);
    if (!adapter.readOnly) setMenu({ position, items: located });
  };

  const rowMenuPosition = (row: Element) => {
    const rect = row.getBoundingClientRect();
    return { x: rect.left + 24, y: rect.bottom };
  };

  const onRowContextMenu = (event: React.MouseEvent, item: T) => {
    event.preventDefault();
    const fromKeyboard = event.clientX === 0 && event.clientY === 0;
    openMenu(
      item,
      fromKeyboard ? rowMenuPosition(event.currentTarget) : { x: event.clientX, y: event.clientY },
    );
  };

  const moveFocus = (event: KeyboardEvent, key: string, offset: number) => {
    const next = visibleKeys[visibleKeys.indexOf(key) + offset];
    if (!next) return;
    const state = store.getState();
    if (event.ctrlKey || event.metaKey) {
      focusRow(next);
      return;
    }
    if (event.shiftKey)
      state.select(rangeKeys(visibleKeys, state.anchor ?? key, next), state.anchor ?? key);
    else state.select([next]);
    focusRow(next);
  };

  const isOpen = (item: T) => item.isFolder && (searching || openFolders.includes(item.path));

  const onRowKeyDown = (event: KeyboardEvent<HTMLDivElement>, item: T) => {
    if (event.target !== event.currentTarget || adapter.inert?.(item)) return;
    const key = itemKey(tree, item);
    const mod = event.ctrlKey || event.metaKey;
    const lower = event.key.toLowerCase();
    const state = store.getState();
    const located = selectionOrRow(item);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      moveFocus(event, key, event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'ArrowLeft' && !isOpen(item) && item.parentPath) {
      const parent = itemKey(tree, { id: null, path: item.parentPath });
      state.select([parent]);
      focusRow(parent);
    } else if (mod && event.key === ' ') {
      state.select(toggleKey(state.selection, key), key);
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      openMenu(item, rowMenuPosition(event.currentTarget));
    } else if (event.key === 'Enter' && !item.isFolder) {
      adapter.open?.(locate(item), { preview: false });
    } else if (mod && lower === 'a') {
      state.select(visibleKeys, key);
    } else if (adapter.readOnly) {
      return;
    } else if (event.key === 'F2') {
      if (adapter.canRename?.(item) !== false) state.setRenaming(key);
    } else if (event.key === 'Delete') {
      setDeleting(located);
    } else if (event.key === 'Escape' && state.clipboard?.action === 'cut') {
      state.setClipboard(null);
    } else if (mod && lower === 'x') {
      actions.setClipboard('cut', located);
    } else if (mod && lower === 'c') {
      actions.setClipboard('copy', located);
    } else if (mod && lower === 'v') {
      void actions.paste({ tree, folder: getTargetFolder(item) });
    } else if (mod && ((lower === 'z' && event.shiftKey) || lower === 'y')) {
      void actions.redo();
    } else if (mod && lower === 'z') {
      void actions.undo();
    } else {
      return;
    }
    event.preventDefault();
  };

  const removeAndRefocus = async (located: Located<T>[]) => {
    const gone = new Set(located.map(({ item }) => itemKey(tree, item)));
    const first = visibleKeys.findIndex((key) => gone.has(key));
    const next =
      visibleKeys.slice(first + 1).find((key) => !gone.has(key)) ??
      visibleKeys.slice(0, Math.max(first, 0)).findLast((key) => !gone.has(key));
    await actions.remove(located);
    if (next) {
      store.getState().select([next]);
      requestAnimationFrame(() => focusRow(next));
    } else {
      treeRef.current?.parentElement?.focus();
    }
  };

  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || adapter.readOnly) return;
    const mod = event.ctrlKey || event.metaKey;
    const lower = event.key.toLowerCase();
    if (mod && ((lower === 'z' && event.shiftKey) || lower === 'y')) void actions.redo();
    else if (mod && lower === 'z') void actions.undo();
    else if (mod && lower === 'v') void actions.paste({ tree, folder: null });
    else return;
    event.preventDefault();
  };

  const visibleWithPending = pending
    ? pendingCreateIndex(visible, {
        isFolder: adapter.createKinds.find((kind) => kind.kind === pending.kind)?.isFolder ?? false,
        parentPath: pending.parentPath,
      })
    : -1;
  const pendingRow = pending && (
    <CreateRow
      key={`${pending.kind}:${pending.parentPath ?? 'root'}`}
      adapter={adapter}
      actions={actions}
      tree={tree}
      levelOffset={levelOffset}
    />
  );

  return (
    <>
      <ExplorerTree
        ref={treeRef}
        onKeyDown={onTreeKeyDown}
        label={label}
        openItems={shownFolders}
        onOpenItemChange={(path, open) => {
          if (searching) return;
          store
            .getState()
            .setOpenFolders((folders) => toggleItem(folders, folderKey(tree, path), open));
        }}
        dropTarget={isRootDropTarget}
        indent={levelOffset}
        noMatches={searching && !visible.length}
        onDeselect={() => store.getState().select([])}
        rootMenu={adapter.readOnly ? undefined : rootMenu}
      >
        {visible.map((item, index) => (
          <Fragment key={itemKey(tree, item)}>
            {!searching && index === visibleWithPending && pendingRow}
            <Row
              adapter={adapter}
              actions={actions}
              tree={tree}
              item={item}
              search={search}
              levelOffset={levelOffset}
              onClick={(event) => onRowClick(event, item)}
              onContextMenu={(event) => onRowContextMenu(event, item)}
              onKeyDown={(event) => onRowKeyDown(event, item)}
              dragItems={() => selectionOrRow(item)}
            />
          </Fragment>
        ))}
        {!searching && visibleWithPending === visible.length && pendingRow}
      </ExplorerTree>
      {menu && (
        <ContextMenu
          position={menu.position}
          onClose={() => setMenu(null)}
        >
          {menuItemsFor(menu.items)}
        </ContextMenu>
      )}
      {deleting && (
        <DeleteDialog
          adapter={adapter}
          items={deleting}
          onClose={(confirmed) => {
            setDeleting(null);
            if (confirmed) void removeAndRefocus(deleting);
          }}
        />
      )}
    </>
  );
}

function Row<T extends TreeEntry>({
  adapter,
  actions,
  tree,
  item,
  search,
  levelOffset,
  onClick,
  onContextMenu,
  onKeyDown,
  dragItems,
}: {
  adapter: ExplorerAdapter<T>;
  actions: ExplorerActions<T>;
  tree: string;
  item: Positioned<T>;
  search: string;
  levelOffset: number;
  onClick: (event: React.MouseEvent) => void;
  onContextMenu: (event: React.MouseEvent) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  dragItems: () => Located<T>[];
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const inputClasses = useRenameInputStyles();
  const { store } = adapter;
  const key = itemKey(tree, item);
  const rowRef = useRef<HTMLDivElement>(null);
  const searching = isSearching(search);
  const open = useStore(
    store,
    (state) => searching || state.openFolders.includes(folderKey(tree, item.path)),
  );
  const pendingOperation = useStore(store, (state) => state.pending.includes(key));
  const selected = useStore(store, (state) => state.selection.includes(key));
  const renaming = useStore(store, (state) => state.renaming === key);
  const cut = useStore(
    store,
    (state) =>
      state.clipboard?.action === 'cut' &&
      (resolveClipboard(state.clipboard, adapter.items)?.items ?? []).some(
        (located) => located.tree === tree && isInFolder(item.path, located.item.path),
      ),
  );
  const guideLevel = useStore(store, (state) => {
    const last = state.selection.at(-1);
    const lastItem = last
      ? adapter.items.find(
          (located) => located.tree === tree && itemKey(tree, located.item) === last,
        )
      : undefined;
    return lastItem
      ? activeGuideLevel(item.path, lastItem.item.path, openFoldersOf(state.openFolders, tree))
      : undefined;
  });
  const dropTarget = useStore(store, (state) =>
    state.dropTarget?.tree === tree && state.dropTarget.folder
      ? isInFolder(item.path, state.dropTarget.folder)
      : false,
  );
  const dropTargetFolder = useStore(
    store,
    (state) => state.dropTarget?.tree === tree && state.dropTarget.folder === item.path,
  );
  const name = adapter.label?.(item) ?? item.name;
  const match = searching ? splitMatch(name, search) : null;
  const { RowExtras } = adapter;

  const commitRename = (value: string) => {
    store.getState().setRenaming(null);
    void actions.rename({ tree, item }, value.trim());
  };

  return (
    <TreeRow
      ref={rowRef}
      activeGuideLevel={guideLevel}
      value={item.path}
      stickyLabel={item.name}
      parentValue={item.parentPath ?? undefined}
      aria-posinset={item.siblingPos}
      aria-setsize={item.siblingCount}
      aria-selected={selected}
      data-explorer-key={key}
      data-explorer-item={adapter.id}
      level={item.level}
      indent={levelOffset}
      className={classes.row}
      aria-busy={pendingOperation || undefined}
      description={adapter.description?.(item)}
      fixedDescription={adapter.fixedDescription}
      badge={adapter.badge?.(item)}
      isFolder={item.isFolder}
      open={item.isFolder && open}
      current={!!item.id && item.id === adapter.currentId}
      icon={adapter.icon(item, open)}
      selected={selected}
      cut={cut || pendingOperation}
      dropTarget={dropTarget && !dropTargetFolder}
      dropTargetFolder={dropTargetFolder}
      rowProps={{
        draggable: !renaming && !searching && !adapter.readOnly && !adapter.inert?.(item),
        onDragStart: (event: DragEvent<HTMLDivElement>) => {
          const dragged = dragItems();
          event.dataTransfer.effectAllowed = 'copyMove';
          event.dataTransfer.setData(DRAG_TYPE, adapter.id);
          const image = document.createElement('div');
          image.className = classes.dragImage;
          image.textContent =
            dragged.length === 1 && dragged[0]
              ? (adapter.label?.(dragged[0].item) ?? dragged[0].item.name)
              : t('explorer.dragItems', { count: dragged.length });
          (event.currentTarget.closest('.fui-FluentProvider') ?? document.body).append(image);
          event.dataTransfer.setDragImage(image, -10, -10);
          setTimeout(() => image.remove());
          const extra = adapter.dragData?.(item);
          if (extra) event.dataTransfer.setData(extra.type, extra.value);
          store.getState().setDragged(dragged);
        },
        onDragEnd: () => {
          store.getState().setDragged(null);
          store.getState().setDropTarget(undefined);
        },
      }}
      onClick={onClick}
      onDoubleClick={() => {
        if (!item.isFolder && !adapter.inert?.(item)) {
          adapter.open?.({ tree, item }, { preview: false });
        }
      }}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
    >
      {renaming ? (
        <input
          className={inputClasses.input}
          type="text"
          ref={item.isFolder ? focusAndSelectNameInput : focusAndSelectStem}
          defaultValue={name}
          aria-label={t('explorer.renameLabel', { name })}
          onClick={(event) => event.stopPropagation()}
          onBlur={(event) => commitRename(event.currentTarget.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape') event.currentTarget.value = name;
            if (event.key === 'Enter' || event.key === 'Escape') rowRef.current?.focus();
          }}
        />
      ) : (
        <>
          <span
            className={mergeClasses(classes.name, adapter.emphasize?.(item) && classes.emphasized)}
          >
            {match ? (
              <>
                {match.before}
                <mark className={classes.match}>{match.match}</mark>
                {match.after}
              </>
            ) : (
              name
            )}
          </span>
          {RowExtras && <RowExtras item={item} />}
        </>
      )}
    </TreeRow>
  );
}

function focusAndSelectStem(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus();
  const dot = input.value.lastIndexOf('.');
  input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
}

function CreateRow<T extends TreeEntry>({
  adapter,
  actions,
  tree,
  levelOffset,
}: {
  adapter: ExplorerAdapter<T>;
  actions: ExplorerActions<T>;
  tree: string;
  levelOffset: number;
}) {
  const classes = useRenameInputStyles();
  const { store } = adapter;
  const pending = useStore(store, (state) => state.pendingCreate);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  if (!pending) return null;
  const kind = adapter.createKinds.find((candidate) => candidate.kind === pending.kind);
  const level = pending.parentPath ? folderAncestry(pending.parentPath).length + 1 : 1;

  const commit = async (value: string) => {
    const name = value.trim();
    if (!name) return store.getState().endCreate();
    setBusy(true);
    const created = await actions.create({ ...pending, tree }, name);
    if (created) return store.getState().endCreate();
    setBusy(false);
    setFailed(true);
    requestAnimationFrame(() => inputRef.current?.select());
  };

  return (
    <TreeRow
      value={`pending:${pending.kind}`}
      parentValue={pending.parentPath ?? undefined}
      aria-posinset={1}
      aria-setsize={1}
      level={level}
      indent={levelOffset}
      isFolder={kind?.isFolder ?? false}
      icon={kind?.icon}
    >
      <input
        className={classes.input}
        ref={(input) => {
          inputRef.current = input;
          if (input?.closest('[hidden]')) {
            requestAnimationFrame(() => {
              openSectionsAround(input);
              input.focus();
            });
          } else {
            focusNameInput(input);
          }
        }}
        type="text"
        aria-label={kind?.inputLabel}
        aria-invalid={failed || undefined}
        disabled={busy}
        onClick={(event) => event.stopPropagation()}
        onBlur={(event) => void commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') event.currentTarget.value = '';
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
        }}
      />
    </TreeRow>
  );
}

function DeleteDialog<T extends TreeEntry>({
  adapter,
  items,
  onClose,
}: {
  adapter: ExplorerAdapter<T>;
  items: readonly Located<T>[];
  onClose: (confirmed: boolean) => void;
}) {
  const { t } = useTranslation();
  const [first] = items;
  const name = first ? (adapter.label?.(first.item) ?? first.item.name) : '';
  return (
    <Dialog
      modalType="alert"
      open
      onOpenChange={(_, data) => {
        if (!data.open) onClose(false);
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{t('explorer.delete.title', { count: items.length, name })}</DialogTitle>
          <DialogContent>
            <p>{t('explorer.delete.body')}</p>
            {adapter.deleteDetails?.(items)}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              onClick={() => onClose(true)}
            >
              {t('explorer.delete.confirm')}
            </Button>
            <Button
              appearance="secondary"
              onClick={() => onClose(false)}
            >
              {t('common.cancel')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function useExplorerDropZone<T extends TreeEntry>(
  adapter: ExplorerAdapter<T>,
  actions: ExplorerActions<T>,
  tree: string,
  items: readonly T[],
  enabled = true,
) {
  const { t } = useTranslation();
  const { store } = adapter;
  const active = enabled && !adapter.readOnly;
  const expandTimer = useRef<{ folder: string; timeout: number }>(undefined);
  const cancelExpand = () => {
    clearTimeout(expandTimer.current?.timeout);
    expandTimer.current = undefined;
  };
  useEffect(() => () => clearTimeout(expandTimer.current?.timeout), []);

  const hovered = (target: EventTarget) => {
    const element = target instanceof Element ? target : null;
    const row = element?.closest<HTMLElement>('[data-explorer-key]');
    const key = row?.dataset.explorerKey;
    return key ? items.find((item) => itemKey(tree, item) === key) : undefined;
  };

  const isFileDrop = (event: DragEvent) =>
    !!adapter.upload && event.dataTransfer.types.includes('Files');

  const acceptsFile = adapter.acceptsFile ?? (() => true);

  const trackFiles = (event: DragEvent) => {
    const files = fileTypesOf(event.dataTransfer);
    const accepted = files.filter(acceptsFile).length;
    store.getState().setFileDrag({ count: files.length, accepted });
    return files.length === 0 || accepted > 0;
  };

  const accepts = (event: DragEvent, folder: string | null) => {
    if (isFileDrop(event)) return trackFiles(event);
    const { dragged } = store.getState();
    if (!dragged || !event.dataTransfer.types.includes(DRAG_TYPE)) return false;
    return dragged.some(
      (located) =>
        (adapter.crossTree || located.tree === tree) &&
        canPlaceInto('cut', located, { tree, folder }),
    );
  };

  const reset = () => {
    cancelExpand();
    store.getState().setDropTarget(undefined);
    store.getState().setFileDrag(null);
  };

  return {
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!active) return;
      const item = hovered(event.target);
      const folder = getTargetFolder(item);
      if (!accepts(event, folder)) {
        event.dataTransfer.dropEffect = 'none';
        cancelExpand();
        store.getState().setDropTarget(undefined);
        if (!isFileDrop(event)) store.getState().setFileDrag(null);
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = isFileDrop(event) ? 'copy' : 'move';
      store.getState().setDropTarget({ tree, folder });
      const openFolders = openFoldersOf(store.getState().openFolders, tree);
      if (!item?.isFolder || openFolders.includes(item.path)) return cancelExpand();
      if (expandTimer.current?.folder === item.path) return;
      cancelExpand();
      expandTimer.current = {
        folder: item.path,
        timeout: window.setTimeout(
          () => store.getState().openFolder(tree, item.path),
          EXPAND_DELAY,
        ),
      };
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (
        event.relatedTarget instanceof Node &&
        event.currentTarget.contains(event.relatedTarget)
      ) {
        return;
      }
      reset();
    },
    onDrop(event: DragEvent<HTMLElement>) {
      const target = store.getState().dropTarget;
      const { dragged } = store.getState();
      reset();
      store.getState().setDragged(null);
      if (!active || target?.tree !== tree) return;
      event.preventDefault();
      if (isFileDrop(event)) {
        const files = [...event.dataTransfer.files].filter((file) =>
          acceptsFile({ type: file.type, name: file.name }),
        );
        const skipped = event.dataTransfer.files.length - files.length;
        if (skipped) {
          showToast({
            intent: 'warning',
            title: t('explorer.drop.wereSkipped', { count: skipped }),
          });
        }
        if (files.length) void actions.upload(tree, files, target.folder);
      } else if (dragged) {
        void actions.move(dragged, target);
      }
    },
  };
}

const lastSegment = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function ExplorerDropOverlay<T extends TreeEntry>({
  store,
  rootLabel,
  describe,
  rejected,
}: {
  store: ExplorerStore<T>;
  rootLabel: (tree: string) => string;
  describe: (count: number) => string;
  rejected: string;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const fileDrag = useStore(store, (state) => state.fileDrag);
  const target = useStore(store, (state) => state.dropTarget);
  if (!fileDrag || fileDrag.count === 0) return null;

  if (fileDrag.accepted === 0) {
    return (
      <div
        className={mergeClasses(classes.overlay, classes.overlayRejected)}
        role="status"
        data-explorer-drop="rejected"
      >
        <span
          className={mergeClasses(classes.overlayIcon, classes.overlayIconRejected)}
          aria-hidden
        >
          <DismissCircleRegular />
        </span>
        <span className={mergeClasses(classes.overlayTitle, classes.overlayTitleRejected)}>
          {t('explorer.drop.rejected', { count: fileDrag.count })}
        </span>
        <span className={classes.overlayDescription}>{rejected}</span>
      </div>
    );
  }

  if (!target) return null;
  const name = target.folder ? lastSegment(target.folder) : rootLabel(target.tree);
  const skipped = fileDrag.count - fileDrag.accepted;
  return (
    <div
      className={mergeClasses(classes.overlay, classes.overlayBar)}
      role="status"
      data-explorer-drop="accepted"
    >
      <span
        className={classes.overlayIcon}
        aria-hidden
      >
        <ArrowUploadRegular />
      </span>
      <span className={classes.overlayText}>
        <span className={classes.overlayTitle}>{t('explorer.drop.into', { name })}</span>
        <span className={classes.overlayDescription}>
          {skipped > 0
            ? `${describe(fileDrag.accepted)} · ${t('explorer.drop.skipped', { count: skipped })}`
            : describe(fileDrag.accepted)}
        </span>
      </span>
    </div>
  );
}

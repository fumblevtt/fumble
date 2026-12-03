import { announce } from './announce';
import { showToast } from '@client/components/Toast/toast.service';
import type { TreeEntry } from '@fumblevtt/shared';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppLinkKind } from '@fumblevtt/shared';
import {
  canPlaceInto,
  type ClipboardAction,
  combine,
  copyTarget,
  type FileOps,
  itemKey,
  keyOf,
  type Located,
  type Op,
  opsOf,
  resolveClipboard,
  runBatch,
  toError,
  topLevel,
} from './logic';
import type { DroppedFile } from '../files';
import type { ExplorerStore, PendingCreate } from './store';

export type CreateKind = {
  kind: string;
  isFolder: boolean;
  label: string;
  inputLabel: string;
  icon: ReactElement;
};

export type ExplorerAdapter<T extends TreeEntry> = {
  id: string;
  store: ExplorerStore<T>;
  items: readonly Located<T>[];
  files: FileOps<T>;
  create: (tree: string, pending: PendingCreate & { name: string }) => Promise<T>;
  createKinds: readonly CreateKind[];
  clipboard: readonly ClipboardAction[];
  crossTree: boolean;
  linkKind?: AppLinkKind & ('scene' | 'character' | 'note');
  currentId?: string | null;
  icon: (item: T, open: boolean) => ReactNode;
  label?: (item: T) => string;
  canRename?: (item: T) => boolean;
  open?: (located: Located<T>, options: { preview: boolean }) => void;
  openLabel?: string;
  inert?: (item: T) => boolean;
  menuItems?: (items: readonly Located<T>[]) => ReactNode;
  dragData?: (item: T) => { type: string; value: string } | null;
  deleteDetails?: (items: readonly Located<T>[]) => ReactNode;
  afterDelete?: () => Promise<Located<T>[]>;
  upload?: (tree: string, files: readonly File[], folder: string | null) => Promise<T[]>;
  acceptsFile?: (file: DroppedFile) => boolean;
  readOnly?: boolean;
  emphasize?: (item: T) => boolean;
  description?: (item: T) => string | undefined;
  fixedDescription?: boolean;
  badge?: (item: T) => string | undefined;
  RowExtras?: ComponentType<{ item: T }>;
};

const queues = new WeakMap<object, Promise<unknown>>();
const trackers = new WeakMap<object, { touched: Located<TreeEntry>[] | null }>();

function trackerOf(key: object) {
  const existing = trackers.get(key);
  if (existing) return existing;
  const tracker: { touched: Located<TreeEntry>[] | null } = { touched: null };
  trackers.set(key, tracker);
  return tracker;
}

function serialize<A extends unknown[], R>(key: object, task: (...args: A) => Promise<R>) {
  return (...args: A) => {
    const next = (queues.get(key) ?? Promise.resolve()).then(() => task(...args));
    queues.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  };
}

export function useExplorerActions<T extends TreeEntry>(adapter: ExplorerAdapter<T>) {
  const { t } = useTranslation();
  const { store } = adapter;
  const labelOf = (item: T) => adapter.label?.(item) ?? item.name;
  const nameOf = (located: Located<T>) => labelOf(located.item);
  const tracking = trackerOf(store);
  const touch = (tree: string, item: T) => {
    tracking.touched?.push({ tree, item });
    return item;
  };

  const ops = opsOf<T>(
    {
      ...adapter.files,
      rename: async (tree, item, name) => {
        const renamed = await adapter.files.rename(tree, item, name);
        if (item.isFolder) store.getState().followPath(tree, item.path, renamed.path);
        return touch(tree, renamed);
      },
      move: async (from, tree, parentPath) => {
        const moved = await adapter.files.move(from, tree, parentPath);
        if (from.item.isFolder && from.tree === tree) {
          store.getState().followPath(tree, from.item.path, moved.path);
        }
        return touch(tree, moved);
      },
      copy: async (from, tree, parentPath) =>
        touch(tree, await adapter.files.copy(from, tree, parentPath)),
      restore: async (tree, trashId) => touch(tree, await adapter.files.restore(tree, trashId)),
    },
    labelOf,
  );

  const reveal = (items: readonly Located<TreeEntry>[]) => {
    const state = store.getState();
    state.setSearch('');
    for (const { tree, item } of items) {
      if (item.parentPath) state.openFolder(tree, item.parentPath);
    }
    state.select(items.map(keyOf));
  };

  const report = (action: string, failures: readonly { name: string; error: Error }[]) => {
    if (!failures.length) return;
    showToast({
      intent: 'error',
      title: t(`explorer.errors.${action}`, { count: failures.length }),
      text: failures.map(({ name, error }) => `${name}: ${error.message}`).join('\n'),
    });
  };

  const step = async (
    action: string,
    items: readonly Located<T>[],
    run: (item: Located<T>) => Promise<Op>,
  ) => {
    const keys = items.map(keyOf);
    store.getState().setPending(keys, true);
    try {
      const result = await runBatch(items, nameOf, run);
      const done = items.length - result.failures.length;
      if (done > 0) {
        store.getState().record(result.op);
        announce(t(`explorer.announce.${action}`, { count: done }));
      }
      report(action, result.failures);
      return result;
    } finally {
      store.getState().setPending(keys, false);
    }
  };

  const select = (located: readonly Located<T>[]) => store.getState().select(located.map(keyOf));

  const history = async (direction: 'undo' | 'redo') => {
    const state = store.getState();
    const op = direction === 'undo' ? state.takeUndo() : state.takeRedo();
    if (!op) return;
    const touched: Located<TreeEntry>[] = [];
    tracking.touched = touched;
    try {
      const inverse = await op();
      reveal(touched);
      announce(t(`explorer.announce.${direction}`));
      if (direction === 'undo') store.getState().pushRedo(inverse);
      else store.getState().pushUndo(inverse);
    } catch (error) {
      showToast({
        intent: 'error',
        title: t(`explorer.errors.${direction}`),
        text: error instanceof Error ? error.message : undefined,
      });
    } finally {
      tracking.touched = null;
    }
  };

  const selected = (): Located<T>[] => {
    const keys = new Set(store.getState().selection);
    return adapter.items.filter((located) => keys.has(keyOf(located)));
  };

  const remove = async (items: readonly Located<T>[]) => {
    await step('delete', topLevel(items), ({ tree, item }) => ops.trashed(tree, item)());
    store.getState().select([]);
    const extra = (await adapter.afterDelete?.()) ?? [];
    if (extra.length) {
      await step('delete', extra, ({ tree, item }) => ops.trashed(tree, item)());
    }
  };

  const place = async (
    action: ClipboardAction,
    items: readonly Located<T>[],
    target: { tree: string; folder: string | null },
  ) => {
    const placeable = topLevel(items).filter(
      (located) =>
        canPlaceInto(action, located, target) &&
        (adapter.crossTree || located.tree === target.tree),
    );
    if (!placeable.length) return null;
    if (target.folder) store.getState().openFolder(target.tree, target.folder);
    return step(action === 'cut' ? 'move' : 'copy', placeable, (located) => {
      if (action === 'cut') return ops.moved(located, target.tree, target.folder)();
      const { tree, folder } = copyTarget(located, target);
      return ops.copied(located, tree, folder)();
    });
  };

  return {
    selected,
    select,
    keyOf,
    itemKey,

    create: serialize(store, async (pending: PendingCreate, name: string) => {
      try {
        const item = await adapter.create(pending.tree, { ...pending, name });
        store.getState().record(ops.created(pending.tree, item));
        const located = { tree: pending.tree, item };
        select([located]);
        announce(t('explorer.announce.create', { name: labelOf(item) }));
        if (!item.isFolder) adapter.open?.(located, { preview: false });
        return true;
      } catch (error) {
        report('create', [{ name, error: toError(error) }]);
        return false;
      }
    }),

    rename: serialize(store, async (located: Located<T>, name: string) => {
      if (!name || name === labelOf(located.item)) return;
      await step('rename', [located], ({ tree, item }) => ops.renamed(tree, item, name)());
    }),

    remove: serialize(store, remove),
    move: serialize(
      store,
      async (items: readonly Located<T>[], target: { tree: string; folder: string | null }) => {
        await place('cut', items, target);
      },
    ),

    setClipboard(action: ClipboardAction, items: readonly Located<T>[]) {
      if (!adapter.clipboard.includes(action) || !items.length) return;
      store.getState().setClipboard({ action, items: topLevel(items) });
    },

    paste: serialize(store, async (target: { tree: string; folder: string | null }) => {
      const clipboard = resolveClipboard(store.getState().clipboard, adapter.items);
      store.getState().setClipboard(clipboard);
      if (!clipboard) return;
      const result = await place(clipboard.action, clipboard.items, target);
      if (clipboard.action !== 'cut' || !result) return;
      const failed = result.failures.map((failure) => failure.item);
      store.getState().setClipboard(failed.length ? { action: 'cut', items: failed } : null);
    }),

    upload: serialize(
      store,
      async (tree: string, files: readonly File[], folder: string | null) => {
        if (!adapter.upload || !files.length) return;
        if (folder) store.getState().openFolder(tree, folder);
        try {
          const uploaded = await adapter.upload(tree, files, folder);
          if (uploaded.length) {
            store.getState().record(combine(uploaded.map((item) => ops.created(tree, item))));
            announce(t('explorer.announce.upload', { count: uploaded.length }));
          }
        } catch (error) {
          report('upload', [
            { name: files.map((file) => file.name).join(', '), error: toError(error) },
          ]);
        }
      },
    ),

    undo: serialize(store, () => history('undo')),
    redo: serialize(store, () => history('redo')),
  };
}

export type ExplorerActions<T extends TreeEntry> = ReturnType<typeof useExplorerActions<T>>;

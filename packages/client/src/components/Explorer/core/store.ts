import type { TreeEntry } from '@fumblevtt/shared';
import { createStore, type StoreApi } from 'zustand';
import { persist } from 'zustand/middleware';
import { folderAncestry, folderKey, followPath, isInFolder } from '../paths';
import type { ExplorerClipboard, Located, Op } from './logic';

const HISTORY_LIMIT = 100;

export type PendingCreate = { tree: string; parentPath: string | null; kind: string };
export type ExplorerDropTarget = { tree: string; folder: string | null };
export type ExplorerFileDrag = { count: number; accepted: number };

export type ExplorerState<T extends TreeEntry> = {
  openFolders: string[];
  selection: string[];
  anchor: string | null;
  renaming: string | null;
  pendingCreate: PendingCreate | null;
  dragged: Located<T>[] | null;
  dropTarget: ExplorerDropTarget | undefined;
  fileDrag: ExplorerFileDrag | null;
  search: string;
  clipboard: ExplorerClipboard<T> | null;
  undo: Op[];
  redo: Op[];
  pending: string[];

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (tree: string, folder: string) => void;
  followPath: (tree: string, from: string, to: string) => void;
  select: (selection: string[], anchor?: string | null) => void;
  setRenaming: (key: string | null) => void;
  beginCreate: (pending: PendingCreate) => void;
  endCreate: () => void;
  setDragged: (dragged: Located<T>[] | null) => void;
  setDropTarget: (target: ExplorerDropTarget | undefined) => void;
  setFileDrag: (fileDrag: ExplorerFileDrag | null) => void;
  setSearch: (search: string) => void;
  setClipboard: (clipboard: ExplorerClipboard<T> | null) => void;
  record: (inverse: Op) => void;
  takeUndo: () => Op | undefined;
  takeRedo: () => Op | undefined;
  pushRedo: (op: Op) => void;
  pushUndo: (op: Op) => void;
  setPending: (keys: readonly string[], pending: boolean) => void;
};

export function createExplorerStore<T extends TreeEntry>(name: string) {
  return createStore<ExplorerState<T>>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selection: [],
        anchor: null,
        renaming: null,
        pendingCreate: null,
        dragged: null,
        dropTarget: undefined,
        fileDrag: null,
        search: '',
        clipboard: null,
        undo: [],
        redo: [],
        pending: [],

        setOpenFolders: (update) =>
          set((state) => ({ openFolders: [...new Set(update(new Set(state.openFolders)))] })),
        openFolder: (tree, folder) =>
          get().setOpenFolders((open) => [
            ...open,
            ...folderAncestry(folder).map((path) => folderKey(tree, path)),
          ]),
        followPath: (tree, from, to) => {
          const prefix = folderKey(tree, '');
          const follow = (key: string) =>
            key.startsWith(prefix) && isInFolder(key.slice(prefix.length), from)
              ? folderKey(tree, followPath(key.slice(prefix.length), from, to))
              : key;
          set((state) => ({
            openFolders: [...new Set([...state.openFolders, ...state.openFolders.map(follow)])],
            selection: state.selection.map(follow),
            anchor: state.anchor === null ? null : follow(state.anchor),
            clipboard: state.clipboard && {
              ...state.clipboard,
              items: state.clipboard.items.map((located) =>
                located.tree === tree && isInFolder(located.item.path, from)
                  ? {
                      tree,
                      item: {
                        ...located.item,
                        path: followPath(located.item.path, from, to),
                        parentPath:
                          located.item.parentPath === null
                            ? null
                            : followPath(located.item.parentPath, from, to),
                      },
                    }
                  : located,
              ),
            },
          }));
        },
        select: (selection, anchor = selection.at(-1) ?? null) => set({ selection, anchor }),
        setRenaming: (renaming) => set({ renaming }),
        beginCreate: (pendingCreate) => {
          if (pendingCreate.parentPath)
            get().openFolder(pendingCreate.tree, pendingCreate.parentPath);
          set({ pendingCreate, search: '' });
        },
        endCreate: () => set({ pendingCreate: null }),
        setDragged: (dragged) => set({ dragged }),
        setDropTarget: (dropTarget) => set({ dropTarget }),
        setFileDrag: (fileDrag) =>
          set((state) =>
            state.fileDrag?.count === fileDrag?.count &&
            state.fileDrag?.accepted === fileDrag?.accepted
              ? state
              : { fileDrag },
          ),
        setSearch: (search) => set({ search }),
        setClipboard: (clipboard) => set({ clipboard }),
        record: (inverse) =>
          set((state) => ({ undo: [...state.undo, inverse].slice(-HISTORY_LIMIT), redo: [] })),
        takeUndo: () => {
          const op = get().undo.at(-1);
          set((state) => ({ undo: state.undo.slice(0, -1) }));
          return op;
        },
        takeRedo: () => {
          const op = get().redo.at(-1);
          set((state) => ({ redo: state.redo.slice(0, -1) }));
          return op;
        },
        pushRedo: (op) => set((state) => ({ redo: [...state.redo, op] })),
        pushUndo: (op) => set((state) => ({ undo: [...state.undo, op].slice(-HISTORY_LIMIT) })),
        setPending: (keys, pending) =>
          set((state) => ({
            pending: pending
              ? [...state.pending, ...keys]
              : state.pending.filter((key) => !keys.includes(key)),
          })),
      }),
      {
        name,
        version: 1,
        migrate: () => ({ openFolders: [] }),
        partialize: (state) => ({ openFolders: state.openFolders }),
      },
    ),
  );
}

export type ExplorerStore<T extends TreeEntry> = StoreApi<ExplorerState<T>>;

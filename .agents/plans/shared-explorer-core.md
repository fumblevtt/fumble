# Plan: shared explorer core, clipboard, multi-select, undo/trash

Status: all decisions, assumptions and risks below are confirmed by the user. Nothing is committed unless the user asks.

## Goal

Scenes, characters, notes, audio and tokens behave identically as explorers (like VSCode's explorer). They differ only in:
header and section actions, item rendering (icon, row extras), sub-sections, and extra context-menu items.

## Current state (before this plan)

- Server: all five explorers use the shared file tree (`packages/server/src/storage/file-tree.ts`, `createFileTree`), including `copy` and `move`.
- Client shares only layout and helpers: `Explorer`, `ExplorerTree`, `TreeRow`, `ContextMenu`, `useExplorerDrag`, `revealTreeRow`, `components/Explorer/tree.ts` (incl. `pendingCreateIndex`), `paths.ts`.
- Each feature has its own store, item component, create-row component and drawer wiring (~3,000 lines of near-copies), which is why behaviour drifted (placement of new items, clipboard availability, keyboard handling).
- Scenes identify items by `id ?? path` (scene id for files, path for folders), have their own `toSceneTreeItems` / `getVisibleSceneItems` and name the parent `parentId` (same value as `parentPath`). The others identify items by path and need `followPath` bookkeeping after renames/moves.

## Shared core (client, `packages/client/src/components/Explorer/`)

- **Identity**: every item is identified by `id ?? path` (scenes' scheme); open folders are tracked by path.
- **Item shape**: `id`, `path`, `parentPath`, `isFolder`, `name` (the server's tree-entry shape).
- **`createExplorerStore`**: open folders, selection set + anchor, pending new item, search, drop target, drag state, clipboard, undo/redo history (in memory, per explorer, per tab). Every key includes a tree key: player id for characters and notes, one fixed key for the others. Persisted per room (except history and clipboard).
- **`FileExplorerTree`** owns all shared behaviour:
  - Selection: click, Ctrl/Cmd+click, Shift+click (range in visible order), arrow keys, Shift+arrows, Ctrl+A.
  - Keyboard (only while the tree has focus): F2 rename, Delete, Enter open, Ctrl+X/C/V, Escape (cancel cut), Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo.
  - Inline create row placed with `pendingCreateIndex` (new files after subfolders, before the first file; new folders first) and inline rename.
  - Delete: confirmation dialog first ("Move N items to trash?"), then items go to the trash; Ctrl+Z restores them. Slot for feature content (notes' "also delete N unused images?" prompt).
  - Drag-to-move (also whole selections, across trees where allowed); files dropped from the computer land in the folder under the pointer (or the root).
  - Clipboard handles selections; pasting a cut item into its own parent does nothing; a folder can't be pasted into itself; cut items are dimmed until pasted or Escape.
  - Reveal, search with folder name, sticky folders, collapse all.
  - Context menu order: item actions | Open in new window | Copy link, Reveal | Cut, Copy, Paste | Rename, Delete. Single-item actions (Rename, Open) hidden for multi-selections. Right-click inside the selection acts on it; elsewhere selects only that item first.
  - When a selected folder contains other selected items, only the folder is acted on.
- **Adapter per explorer**: operations (create, rename, move, copy, delete, restore, open, upload), capabilities (inline-creatable kinds, clipboard mode, cross-tree moves, accepted upload types), render slots (icon, row extras, extra menu items, root menu items). Header actions and bottom sections stay on `Explorer`.

## Capabilities

|            | Create inline          | Clipboard | Cross-tree | Upload by drop      |
| ---------- | ---------------------- | --------- | ---------- | ------------------- |
| Scenes     | scene, folder          | cut, copy | –          | –                   |
| Characters | character, folder      | cut, copy | GMs        | import              |
| Notes      | note/text file, folder | cut, copy | GMs        | images + text files |
| Audio      | folder                 | cut       | –          | audio               |
| Tokens     | folder                 | cut, copy | –          | images              |

## Undo/redo

- Undoable steps: create, rename, move, paste (cut or copy), delete. Each step records its reverse: move/rename back; copy/create → items to trash; delete → restore from trash.
- A multi-selection action is one step.
- If someone else changed/moved/deleted the item meanwhile, that undo step fails with a toast and is dropped.
- Batches send one request per item (no batch routes); not all-or-nothing; failures reported in one toast; undo reverts only the items that succeeded.

## Trash (server, in the shared file tree)

- Deleting moves the file/folder to `<kind root>/_trash/<trashId>/…` (e.g. `notes/<owner>/_trash/…`, `scenes/_trash/…`). `_trash` is a reserved name: never listed, never sent to clients, never indexed, can't be created by users.
- Database rows stay and point into the trash, so restore keeps the same id (tabs, `fumble://` links, backlinks work again).
- Notes: trashing removes the note's outgoing links from the index; links to it show as unresolved and it leaves backlinks. Restore re-indexes the owner's tree.
- Restore returns to the original path; if the name is taken, the server's "copy" suffix is used.
- Ownership: each trashed item belongs to the tab that deleted it (tab id sent with the socket handshake). If no connection with that tab id returns within ~2 minutes, the server deletes that tab's trash permanently. A reload counts as a new tab (history is in memory). All `_trash` folders are cleared on server start.
- Routes: each kind gets `POST /restore` (used by undo); `DELETE` now means "move to trash".
- Per-kind effects while an item is in the trash:
  - Scenes: deleting moves players away and closes tabs as today; restore doesn't move anyone back; the players' active scene can't be deleted.
  - Audio: a playing or scene-assigned track stops; restore brings back scene assignments but doesn't restart playback.
  - Characters: links and board tokens show as unavailable; restore makes them work again (same id).
  - Tokens: placed board tokens keep their look (image is copied into board assets) and stay linked to the trashed library token; they're unlinked (`templateId` cleared, as `reprojectTokens` does for missing templates) only when the trash is purged. Undo leaves them fully linked.
  - Open tabs of trashed items close; undo doesn't reopen them.

## Other server work

- Notes: `POST /notes/copy` (copies get new ids and are indexed; embedded images are not copied — the copy points at the originals).
- Notes cross-tree move/copy for GMs: target `playerId`, edit access checked on both trees, links rewritten in the source tree; wiki links inside a moved note may stop resolving in the new tree (accepted).
- Notes text files: allowed extensions = CodeMirror's language list, kept as a list in shared with a client test asserting it matches `@codemirror/language-data`. Server checks UTF-8 and rejects NUL bytes. Text files open in the editor with syntax highlighting by extension and live co-editing, no live preview, no link scanning. `isNoteAttachment` splits into markdown / image / text.
- Notes inline create: the typed extension decides the type (no extension or `.md` → note; any supported extension → that text file).
- Notes upload: one route `POST /notes/files` for images and text files; optional target folder — paste into a note lands in `/_assets`, panel drops land in the folder under the pointer.
- Tokens: `POST /tokens/copy` (verify token metadata copies correctly).
- Audio cut/paste uses the existing move route.

## Confirmed assumptions

- One clipboard per explorer (no cross-explorer paste).
- The explorer clipboard doesn't touch the OS clipboard; "Copy link" stays separate.
- Shortcuts only act while the tree has focus (note editor and board keep their own undo/clipboard).
- Copy names: "X copy", "X copy 2", …
- Players use clipboard, moves and deletes only in their own notes/characters trees; GMs in all. Scenes, audio, tokens stay GM-only.
- Drag-and-drop between explorers and the board is out of scope and unchanged.

## Accepted risks

- Phase 1 is large (core + server trash + notes migration + Playwright) before anything runs in parallel.
- Trash is lost with the session (server restart, or tab gone > ~2 min).
- Multi-item operations are not atomic.
- Playwright tests make the test run noticeably longer.

## Phases

1. **Core + trash (sequential, reviewed)**: client core (store, selection, keyboard, clipboard, undo stack, `FileExplorerTree`, adapter); server trash in the file tree with tab ids, purge and restore; **notes** migrated onto both, including notes clipboard and cross-tree support. Tests: unit tests for core logic (selection, paste rules, placement, undo reversal), server tests for trash/restore/purge and notes copy/cross-tree, Playwright tests for core flows on notes (create, rename, multi-select, cut/copy/paste, drag, delete + undo/redo).
2. **Parallel sub-agents** (separate feature folders): audio (+ cut), characters, tokens (+ clipboard, copy route, trash link rule), notes text files + panel drops. Each ships its per-kind trash effects and a Playwright smoke test.
3. **Scenes**: rename `parentId` → `parentPath`, drop `toSceneTreeItems`/`getVisibleSceneItems` in favour of shared helpers, scene trash rules (active scene undeletable, players moved).
4. **Cleanup**: remove old per-feature item/create components and stores; parity check per explorer (keyboard, rename, create, delete, drag, clipboard, reveal, search, undo).

Every phase ends with `bun run typecheck`, `bun run lint`, `bun test` in shared, server and client, plus the Playwright suite. Follow `AGENTS.md` (no explanatory comments, strict types, no unsafe casts, bun tooling).

---

# Progress

- **Phase 1 done** (uncommitted): server trash (`storage/trash.ts` registry per tab id, `createFileTree` `trash`/`restore`/sweep of `_trash`, notes `DELETE` with `tabId` → trash, `POST /notes/restore`, `POST /notes/copy`, `targetPlayerId` on move/copy, socket handshake `tabId`); client core in `components/Explorer/core/` (`logic.ts` ops/undo/paste rules, `store.ts` `createExplorerStore`, `useExplorerActions.ts` adapter type + actions, `FileExplorerTree.tsx` tree/rows/menu/delete dialog/`useExplorerDropZone`); notes migrated (`features/notes/hooks/useNotesExplorer.tsx`, old `NoteTree`/`NoteItem`/`NoteItemCreate` removed); `utils/tabId.ts`; e2e `e2e/notes-explorer.spec.ts`.
- **Phase 2 done**: audio, characters, tokens and notes text files on the core, each with server trash/restore and an e2e spec. Core gained optional adapter fields `readOnly`, `emphasize`, `RowExtras`, `dragData`, `canRename`, `inert`, `openLabel`. File actions run one after another per explorer (queue in `useExplorerActions`).
- **Phase 3 done**: scenes use `TreeEntry` directly (`parentPath`, `useScenes`), `useScenesExplorer`, scene trash (active scene refused, players sent to the active scene, restore keeps the id).
- **Phase 4 done**: old per-feature components/stores, `useExplorerDrag`, `scenesTree` utils and unused explorer translation keys removed. All unit tests and all 13 Playwright specs pass (2026-12-01).

# UX review follow-up (2026-12-01)

Fixed (with e2e `e2e/explorer-review.spec.ts`): actions use only the visible part of the selection; drag label with item count; undo/redo reveal and select what they touched (tracker kept per store, since recorded steps outlive renders); cut items that fail to paste stay on the clipboard; rename shows the full file name (stem preselected) and notes can change a file's type by extension (`NoteService.rename`, `fileExtension` on `tree.rename`); tree is `aria-multiselectable`. Adapters now read fresh query data when closing tabs of trashed items.

Decided, not yet implemented:

- Text-file extensions: ignore purely numeric and single-letter extensions, match case-insensitively, add `.txt`.
- Delete: keep only the confirm dialog, worded like VSCode ("Are you sure you want to delete …?"); no undo toast or extra buttons.
- Shift ranges stay inside one owner tree.
- Clipboard follows remote renames/moves by id and drops items deleted remotely.
- Failed inline create keeps the input open with the typed name and shows the error.
- Pending operations dim their rows until the server answers; no progress toasts.
- Keyboard: Shift+F10 / context-menu key opens the row menu at the row; Ctrl+Up/Down moves focus without selecting, Ctrl+Space toggles; Left on a file or collapsed folder focuses the parent.
- Search becomes a filtered tree (matches with their ancestor folders expanded) instead of a flat list.
- Undo of a create stays literal (removes it, closes its tab).
- Mixed delete deletes what's allowed and reports the rest in one toast (as now).
- Disabled menu items stay without a reason.
- Completed operations are announced to screen readers via a polite live region.

# Resuming this later

## State when the plan was written (2026-12-01)

- Branch `main`, last commit `fc43cda` ("feat: enhance note management…"), which contains the whole notes rework below. The working tree was clean apart from this plan file.
- No code for this plan exists yet. Start at phase 1.

## Earlier decisions this plan builds on (already implemented)

- **Notes are per owner**: `notes/<ownerId>/…` on disk, `note.owner_id` in the DB, file tree keyed by `{ roomId, ownerId }` (mirrors characters). One access rule `NoteService.mayAccess(roomId, ownerId, userId, 'view' | 'edit')` = owner or GM; `access`/`canAccess`/`treeOf` build on it. GMs see every player's tree as a section in the notes panel (like characters).
- **Live co-editing** of notes is kept (`store/notes.ts` `NoteStore`, socket `NOTE_OPEN/PUSH/PULL`), with `NoteStore.edit` for small server-side edits (used by link rewriting).
- **Link index**: `note_link(source_id, target_id, kind link|embed)`, filled on every `NoteService.save`, full re-index per tree on tree changes, room-wide on first backlinks request. Parsing/resolution/formatting live in `packages/shared/src/utils/noteLinks` (`parseNoteLinks`, `resolveNoteLink`, `formatNoteLink`, `isNoteAttachment`, `NOTE_ASSETS_FOLDER`).
- **Link rewriting** on rename/move like Obsidian (`modules/note/rewrite.ts`, `relocateWithLinks`). Images are written with their full path from the tree root (`![[/_assets/x.png]]`, `![](/_assets/x.png)`), notes with the shortest unambiguous name.
- **Images in notes** are files in the tree; pasted/dropped into the editor they go to `/_assets` (created on demand). Deleting notes returns images only they embedded and the client asks whether to delete them too (`OrphanAttachmentsDialog`).
- **Linked mentions** is the bottom section of the notes panel and follows the active tab.
- **Live preview** (`features/notes/utils/livePreview.ts`) hides markdown marks off the cursor line.
- **Pending-create placement** is already shared (`pendingCreateIndex` in `components/Explorer/tree.ts`) and used by notes, characters and scenes.
- Board links accept `obsidian://` (`features/board/neo/useBoardLinks.ts`).

## File map

Client (`packages/client/src`):

- Shared explorer pieces: `components/Explorer/` — `Explorer.tsx` (panel shell, `ExplorerTree`, `ExplorerSection` with `actions`/`menu`, `PanelHeader`, `revealTreeRow`), `TreeRow.tsx`, `ContextMenu.tsx`, `CopyLinkMenuItem.tsx`, `OpenInNewWindowMenuItem.tsx`, `useExplorerDrag.ts`, `tree.ts` (+ `pendingCreateIndex`), `paths.ts` (`folderKey`, `openFoldersOf`, `TreeLocation`, `DropTarget`).
- Scenes: `features/scenes/` — `components/{ScenesDrawer,SceneItem,SceneItemRename,SceneActionMenuItems,SceneAudioSection}.tsx`, `stores/sceneTree.ts` (clipboard, `selectedId`), `utils/scenesTree.ts` (`FlatSceneTreeItem`, `toSceneTreeItems`, `getVisibleSceneItems`), `api/scenes.ts` (live query collection), `hooks/useSceneTreeMutations`.
- Characters: `features/characters/` — `components/{CharactersDrawer,CharacterTree,CharacterItem,CharacterItemCreate,CharacterContextMenu,OtherPlayerCharacters,DeleteEntryDialog}.tsx`, `stores/characterTree.ts` (clipboard, per-player keys), `utils/clipboard`.
- Notes: `features/notes/` — `components/{NotesDrawer,NoteTree,NoteItem,NoteItemCreate,NoteDocument,NoteTabs,LinkedMentions,OrphanAttachmentsDialog}.tsx`, `stores/notes.ts`, `utils/{noteAttachments,editorExtensions,livePreview,render,notesTree}.ts`, `api/notes.ts` (in `src/api`).
- Audio: `features/audio/` — `components/{AudioDrawer,AudioTreeItem,AudioFolderCreate,AudioUploadRow,AudioDeleteDialog,PlaybackSection}.tsx`, `stores/audioTree.ts`, `api/audio.ts` (in `src/api`, XHR upload with progress).
- Tokens: `features/tokens/` — `components/{TokensDrawer,TokenItem,TokenFolderCreate,TokenDeleteDialog,PlayerTokensSection,PlayerTokenItem}.tsx`, `stores/tokens.ts`.
- Tabs and reveal: `stores/tabs.ts`, `features/board/components/TabBar.tsx`, `features/board/hooks/useRevealTab.ts`.

Server (`packages/server/src`):

- Shared file tree: `storage/file-tree.ts` (`createFileTree`: list, create, write, rename, move, copy, delete, `freeName`, `pruneRows`, `afterDelete`, multiple extensions).
- Kinds: `modules/scene/{index,service}.ts`, `modules/character/{index,service,socket}.ts`, `modules/note/{index,service,rewrite}.ts`, `modules/audio/{index,service}.ts` + `storage/audio-library.ts`, `modules/token/{index,service}.ts` + `storage/token-library.ts`.
- Tokens on boards: `board/tokens.ts` (`reprojectTokens` clears `templateId` when a template is missing — the trash must treat trashed templates as existing until purge).
- Sockets: `socket.ts` (handshake schema `handshakeAuth` — add the tab id here), `socket-server.ts` (`SocketData`), `store/socket.ts` (`SocketStore`).
- Storage paths: `config/storage.ts`.

E2E: `e2e/playwright.config.ts`, `e2e/board.spec.ts`; run with `bun run test:e2e` from `fumble/`.

## Known gaps from earlier work (not part of this plan unless picked up)

- Role-change closing of notes (`closeForbiddenNotes`) has no test.
- `data-note-item` / `data-character-item` hold only the path, so two owners with the same path can confuse reveal-focus.
- Live preview doesn't hide `![[…]]` embed text; images render below the raw line.
- Unused images aren't dimmed in the tree.
- Links edited outside fumble (e.g. Obsidian) while the server runs are only indexed at the next tree change or restart.
- An upload interrupted by closing the tab leaves an unembedded image.
- Linked mentions section open/closed state isn't persisted.
- Board pins for notes (drag a note onto the board) wait for drawback's sticky notes.

## Conventions and commands

- Follow `fumble/AGENTS.md`: no explanatory comments, strict types, no `any`/unsafe casts/non-null assertions, avoid `useEffect` for derived state, bun tooling.
- Per package (`packages/shared`, `packages/server`, `packages/client`): `bun run typecheck`, `bun run lint`, `bun test`, `bun run format` (formats with the project config; don't use `bunx oxfmt` directly).
- Client route tree: `bun run generate-routes` in `packages/client` after adding route files.
- Translations: `packages/client/public/locales/{en-US,de-DE}/translation.json` (flat keys, not sorted; keep both in sync).
- Never commit or push unless the user asks; when asked, use conventional commits on `main`.

## How to restart

1. Read this file and `AGENTS.md`.
2. Phase 1 sequentially (one agent or inline), review, run all checks + Playwright.
3. Phase 2 as parallel sub-agents in the same working tree, each limited to its feature folder plus its server module; give each this file as the spec and require typecheck/lint/tests before reporting.
4. Phase 3 (scenes), then phase 4 (cleanup + parity check).
5. Re-confirm with the user before changing any decision recorded above.

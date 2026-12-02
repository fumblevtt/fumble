# Notes

## Code organization

- The client follows the [bulletproof-react project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md):
  [app](packages/client/src/app/) holds routes, providers and the router;
  [features](packages/client/src/features/) holds feature modules; `api`, `components`, `config`,
  `hooks`, `lib`, `stores` and `utils` are shared. Code flows shared → features → app, features
  only import the features they declare in [.oxlintrc.json](.oxlintrc.json), and files are imported
  directly rather than through barrel files.
- The room workspace is composed in [App](packages/client/src/features/board/components/App.tsx).
  The board runs on [drawback](../neo-excalidraw), linked with `bun link` (build it with
  `bun run build` there first). [BoardWorkspace](packages/client/src/features/board/components/BoardWorkspace.tsx)
  keeps one editor per recently shown scene ([sceneEditors](packages/client/src/features/board/neo/sceneEditors.ts));
  [useBoardSync](packages/client/src/features/board/neo/useBoardSync.ts) connects the shown one to the
  socket, and [Board](packages/client/src/features/board/components/Board.tsx) mounts the themed default UI.
  The room-wide [Tokens library](packages/client/src/features/tokens/) is separate from participant avatars.
- Scenes, notes and tokens share [explorer UI, search and drag behavior](packages/client/src/components/Explorer/),
  while their domain operations and stores stay separate.
- [NoteTabs](packages/client/src/features/notes/components/NoteTabs.tsx) retains note instances;
  [NoteDocument](packages/client/src/features/notes/components/NoteDocument.tsx) owns editing and view behavior,
  with serialized saves in [useAutosave](packages/client/src/features/notes/hooks/useAutosave.ts).
- [API response handling](packages/client/src/api/response.ts) preserves inferred Eden data types
  and surfaces request failures rather than treating them as empty results.
- Board rules live in [@fumblevtt/shared/board](packages/shared/src/board/): the `fumble.token`
  element, the three fixed layers and one permission resolver that client and server both run. The
  server keeps a headless editor per loaded scene ([scene-host](packages/server/src/board/scene-host.ts)),
  applies each client's changes as that client and sends every viewer only what they may see.
  Scene and note persistence continue to use the shared [file tree](packages/server/src/storage/file-tree.ts).
- Packages: `@fumblevtt/sdk` ([packages/sdk](packages/sdk/)) is the public API for module authors and is
  published to npm; `@fumblevtt/shared` holds the internal types and utilities of client and server.

## Standalone executable

- `bun run build:binary` builds the client and compiles it with the server into
  `dist/bin/fumblevtt-<platform>` (Windows x64, Linux x64/arm64, macOS arm64); pass targets such
  as `bun-linux-x64` to build only those. The [build script](packages/server/scripts/build-binary.ts)
  embeds every file of `packages/client/dist`, and the server serves them, the API and Socket.IO on
  one port.
- It runs without any configuration: port 30000, data in `data/` next to the executable, and token
  secrets generated into `data/secrets.json` on the first start. A `.env` in the working directory
  or environment variables override these, as in development.
- While there is no administrator, the console prints a setup code once per start; enter it at
  `/setup` with the administrator's details, or with it continue with a configured sign-in
  provider (Google, OIDC, …) to make that account the administrator. `ADMIN_EMAIL` and
  `ADMIN_PASSWORD` create one instead.
- Cookies are `Secure` only on https requests (directly or `x-forwarded-proto` from a reverse
  proxy), so players can also join over plain http in the local network. For sign-in providers,
  set `PUBLIC_URL` to the address players open.

## Board behavior

- Every scene has the layers Background, GM and Token (Ctrl+3/2/1 switch the layer for new
  elements). Nobody adds, removes or reorders layers.
- Gamemasters and Assistants edit everything. Players draw and edit their own elements (with the
  _Draw_ permission; without it they only move them) and only move their own tokens. Viewers only view.
- The GM layer, its images and links players may not open never reach players: the server projects
  every change, preview and snapshot per viewer.
- Images are uploaded to `<room>/board-assets` and served only to users who can see an element
  using them. Scenes are stored as `.board.json` files.
- Long press pings; cursors and lasers follow _Show pointer_.

## Rooms

### Overview

- Create new Room Button with Dialog
- List of rooms with:
  - Room Name
  - Description
  - Number of Users
  - Next Game At
  - Edit Button (Dialog)\*
  - Delete Button (Confirmation)\*

[*] Edit and Delete only visible to Server Owner.

### User Management

- Table of users with:
  - Name Field
  - Password Field
  - Role Dropdown
  - Delete Button

- Create new User:
  - Empty row at the bottom, or
  - "Create New User" button that adds a new empty row.

### User Roles

- Gamemaster - Full access to everything.
- Assistant - Can do everything but manage other users and change server settings.
- Player - Can interact with elements they have access to.
- Viewer - Can only view elements they have access to.

## Scenes

- Create new Scene (Dialog)
- Delete Scene (Confirmation)
- Rename Scene (Dialog)
- Set active scene (player only) (Context Menu)
- Reorder Scenes (drag and drop)
- Move players to Scene (Context Menu)
- Set Scene as landing page (Context Menu)

### Tokens

- Gamemasters and Assistants manage a private, room-wide token library from the Tokens sidebar.
  Create folders, add portraits, adjust their circular crop and ring, then drag entries onto a
  scene (or use Enter / the context menu to place them at the viewport center).
- The **Players** section of the Tokens sidebar lists every player and assistant. Drag a player onto a scene (or
  use Enter / the context menu) to place their token; it is created on first use from their name,
  avatar, and color, showing their initials when they have no avatar. It belongs to that player and
  keeps its own appearance if their account avatar later changes.
- New placements use the template's default dimensions in grid cells and the active board layer, and
  belong to whoever places them unless they are a player's token. Use the selected element's VTT
  properties to change the owner; Gamemasters and Assistants can always change every element.
  Players can move tokens they own, but cannot create, resize, rotate, restyle, duplicate, or delete them.
- Library image, name, crop, and ring edits update linked tokens across all scenes. Position,
  dimensions, rotation, control, and layer belong to each placement and are not overwritten.
- Deleting an entry or folder detaches placed tokens at their latest appearance, including tokens
  in unopened scenes. These independent copies retain their control restrictions and survive reloads.
- Templates are JSON files in each room's `tokens` folder, with database IDs that survive folder
  moves and renames. Placed tokens embed their appearance and reference their portrait as a board
  asset, so players receive only visible scene tokens and never need access to the private library.

## Characters, chat and dice

- **Characters** (rail item): each player keeps their characters in folders; gamemasters and
  assistants also see every other player's tree, and copy, move, paste and delete across trees. A
  character opens as a tab next to scenes and notes. Its sheet comes from the room's module that
  created it; edits are sent as JSON Merge Patches.
  - Players without _Navigate scenes_ get a tab bar too: one tab for the scene they are on, plus
    their sheets.
  - _Export_ saves `{ "module": "<id>", "data": {…} }`; _Import characters_ reads such files with
    that module.
- **Chat** (rail item, on the right by default): `/r 2d6+1` (or `/roll`) rolls dice. Dice are rolled
  on the server. With _Whisper rolls_ on, rolls are seen only by the roller and the gamemasters and
  assistants. A roll from a sheet renders with its module; while the chat is hidden, rolls show as
  toasts.
- **Dice** (rail item): click dice to build a pool (right-click removes one), add a modifier or type
  a formula; recent formulas can be rolled again.
- Permissions: _Create characters_ and _Chat and roll_ (Players yes, Viewers no by default).

## Modules

- A room's modules (e.g. sheet-delta-green) are installed from a GitHub link
  when the room is created, or at any time in _Users → Modules_ by gamemasters and assistants. The
  server downloads the ZIP GitHub serves once and serves the files itself under `/api/modules/`.
  Outside production a local folder can be linked instead, relative to `packages/server`.
- A module's id is the `id` in its `module.json`. Installing the same id again updates the module;
  _Update_ downloads it again from its link.
- Removing a module keeps its characters: they show a warning sign, can be exported, moved and
  deleted, but not opened until a module with that id is installed again. Its rolls in the chat
  render with the default.
- Modules import the app's React through the import map in [index.html](packages/client/index.html)
  and [public/shims](packages/client/public/shims/). See [the SDK](packages/sdk/README.md) for
  writing one.
- **Only install modules you trust.** A module's JavaScript runs in the browser of everyone in the
  room, with their permissions in the app.

### Storage

- `<room>/characters/<player>/<folders…>/<name>.json`: one file per character; the `character`
  table gives each an id that survives renames and moves. Renaming a character on its sheet renames
  the file.
- `<room>/modules/<install id>/`: a downloaded module. Each install gets a new id, so browsers never
  mix versions.
- `chat_message`: the latest 500 messages and rolls of a room.

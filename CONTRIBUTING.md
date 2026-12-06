# Contributing

## Development setup

FumbleVTT uses [Bun](https://bun.sh) and needs [drawback](https://github.com/johannes-z/drawback),
the board editor, checked out and linked next to it:

```sh
git clone https://github.com/johannes-z/drawback.git
cd drawback && bun install && bun run build
for pkg in core canvas fonts react ui; do (cd "packages/$pkg" && bun link); done
cd ..

git clone https://github.com/johannes-z/excali-vtt.git fumblevtt
cd fumblevtt && bun install
cp packages/server/.env.example packages/server/.env
bun run dev
```

`bun run dev` starts the client (Vite) and the server together. Outside production,
`admin@example.com` is created as the administrator.

| Command             | What it does                      |
| ------------------- | --------------------------------- |
| `bun run dev`       | Client and server with hot reload |
| `bun run test`      | Unit tests of all packages        |
| `bun run test:e2e`  | Playwright end-to-end tests       |
| `bun run typecheck` | Type checks                       |
| `bun run lint`      | oxlint                            |
| `bun run format`    | Formatter                         |

## Building the executable

`bun run build:binary` builds the client and compiles it with the server into
`dist/bin/fumblevtt-<platform>` (Windows x64, Linux x64/arm64, macOS arm64). Pass targets such as
`bun-linux-x64` to build only those. The [build script](packages/server/scripts/build-binary.ts)
embeds every file of `packages/client/dist`, and the server serves them, the API and Socket.IO on
one port.

- It runs without any configuration: port 30000, data in `data/` next to the executable, and token
  secrets generated into `data/secrets.json` on the first start. A `.env` in the working directory
  or environment variables override these, as in development.
- Cookies are `Secure` only on https requests (directly or `x-forwarded-proto` from a reverse
  proxy), so players can also join over plain http in the local network.

## Code organization

- Packages: `@fumblevtt/client`, `@fumblevtt/server`, `@fumblevtt/shared` (internal types and
  utilities of client and server) and `@fumblevtt/sdk` ([packages/sdk](packages/sdk/)), the public
  API for module authors, published to npm.
- The client follows the [bulletproof-react project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md):
  [app](packages/client/src/app/) holds routes, providers and the router;
  [features](packages/client/src/features/) holds feature modules; `api`, `components`, `config`,
  `hooks`, `lib`, `stores` and `utils` are shared. Code flows shared → features → app, features
  only import the features they declare in [.oxlintrc.json](.oxlintrc.json), and files are imported
  directly rather than through barrel files.
- The room workspace is composed in [App](packages/client/src/features/board/components/App.tsx).
  [BoardWorkspace](packages/client/src/features/board/components/BoardWorkspace.tsx) keeps one
  editor per recently shown scene ([sceneEditors](packages/client/src/features/board/neo/sceneEditors.ts));
  [useBoardSync](packages/client/src/features/board/neo/useBoardSync.ts) connects the shown one to
  the socket, and [Board](packages/client/src/features/board/components/Board.tsx) mounts the themed
  default UI. The room-wide [Tokens library](packages/client/src/features/tokens/) is separate from
  participant avatars.
- Scenes, notes and tokens share [explorer UI, search and drag behavior](packages/client/src/components/Explorer/),
  while their domain operations and stores stay separate.
- [NoteTabs](packages/client/src/features/notes/components/NoteTabs.tsx) retains note instances;
  [NoteDocument](packages/client/src/features/notes/components/NoteDocument.tsx) owns editing and
  view behavior.
- [API response handling](packages/client/src/api/response.ts) preserves inferred Eden data types
  and surfaces request failures rather than treating them as empty results.
- Board rules live in [@fumblevtt/shared/board](packages/shared/src/board/): the `fumble.token`
  element, the three fixed layers and one permission resolver that client and server both run. The
  server keeps a headless editor per loaded scene ([scene-host](packages/server/src/board/scene-host.ts)),
  applies each client's changes as that client and sends every viewer only what they may see.
  Scene and note persistence use the shared [file tree](packages/server/src/storage/file-tree.ts).

## Behavior notes

### Board

- Every scene has the layers Background, GM and Token (Ctrl+3/2/1 switch the layer for new
  elements). Nobody adds, removes or reorders layers.
- Gamemasters and Assistants edit everything. Players draw and edit their own elements (with the
  _Draw_ permission; without it they only move them) and only move their own tokens. Viewers only view.
- The GM layer, its images and links players may not open never reach players: the server projects
  every change, preview and snapshot per viewer.
- Images are uploaded to `<room>/board-assets` and served only to users who can see an element
  using them. Scenes are stored as `.board.json` files.
- Long press pings; cursors and lasers follow _Show pointer_.

### Tokens

- New placements use the template's default dimensions in grid cells and the active board layer,
  and belong to whoever places them unless they are a player's token. Players can move tokens they
  own, but cannot create, resize, rotate, restyle, duplicate, or delete them.
- A player's token is created on first use from their name, avatar and color, and keeps its own
  appearance if their account avatar later changes.
- Library image, name, crop, and ring edits update linked tokens across all scenes. Position,
  dimensions, rotation, control, and layer belong to each placement and are not overwritten.
- Deleting an entry or folder detaches placed tokens at their latest appearance, including tokens
  in unopened scenes. These independent copies retain their control restrictions and survive reloads.
- Templates are JSON files in each room's `tokens` folder, with database IDs that survive folder
  moves and renames. Placed tokens embed their appearance and reference their portrait as a board
  asset, so players receive only visible scene tokens and never need access to the private library.

### Characters, chat and modules

- Character edits are sent as JSON Merge Patches. _Export_ saves
  `{ "module": "<id>", "data": {…} }`; _Import characters_ reads such files with that module.
- Players without _Navigate scenes_ get a tab bar with one tab for the scene they are on, plus
  their sheets.
- The server downloads a module's GitHub ZIP once and serves the files itself under
  `/api/modules/`. Outside production a local folder can be linked instead, relative to
  `packages/server`. A module's id is the `id` in its `module.json`; installing the same id again
  updates it.
- Modules import the app's React through the import map in [index.html](packages/client/index.html)
  and [public/shims](packages/client/public/shims/).

### Storage

- `<room>/characters/<player>/<folders…>/<name>.json`: one file per character; the `character`
  table gives each an id that survives renames and moves. Renaming a character on its sheet renames
  the file.
- `<room>/modules/<install id>/`: a downloaded module. Each install gets a new id, so browsers never
  mix versions.
- `chat_message`: the latest 500 messages and rolls of a room.

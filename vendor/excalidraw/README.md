# Patched Excalidraw

The board uses Excalidraw built from a pinned upstream commit, with a small set of patches for what
its public API does not offer yet. Nothing else is changed: everything app-specific lives in
`packages/client/src/features/board` (see "Where the app meets Excalidraw" below).

| File            | What it is                                                              |
| --------------- | ----------------------------------------------------------------------- |
| `upstream.json` | The repository, the pinned commit and the packages to build             |
| `patches/`      | Patches applied in file name order, each with its upstream test         |
| `build.ts`      | Fetches, patches and builds the packages into `packages/`               |
| `packages/`     | Workspace packages; `package.json` files are generated, `dist/` ignored |

## How it builds

`bun install` runs `bun vendor/excalidraw/build.ts --if-needed` afterwards. It builds only when
`upstream.json`, a patch or `build.ts` changed since the last build (see `packages/.build-stamp`).
Building needs `git`, network access to GitHub and about a minute:

1. A partial clone of the repository is kept in `~/.cache/fumblevtt/excalidraw-source` (or under
   `$XDG_CACHE_HOME`), outside the repo, and checked out at the pinned commit.
2. The patches are applied with `git apply`.
3. Upstream's dependencies are installed and each package is built as its `build:esm` script does.
4. `dist/`, the license and a trimmed `package.json` go to `packages/<name>`, where the client,
   server and shared packages use them as `workspace:*` dependencies.

Run `bun run excalidraw:build` to rebuild regardless.

## Patches

| Patch                          | Adds                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `0001-onBeforeIncrement.patch` | `onBeforeIncrement`: refuse a local change before it is committed; it is rolled back                           |
| `0002-moveOnlyElements.patch`  | `isElementMoveOnly` and `isActionAllowed`: elements that can only be moved, and which actions the user may run |
| `0003-linkEditCapture.patch`   | A link set or removed in the link editor is committed at once, sent and undoable, not with the next change     |

## Updating Excalidraw

1. Set `commit` in `upstream.json` to the new commit, e.g. the one of the `next` tag on npm
   (`npm view @excalidraw/excalidraw@next version` ends with its short hash) or of a release tag.
2. Run `bun run excalidraw:build`. A patch that no longer applies stops the build: rebase it as
   below.
3. Read the "Unreleased" section of `packages/excalidraw/CHANGELOG.md` in the clone for breaking
   changes, then run `bun install`, `bun run typecheck`, `bun lint` and the tests.
4. Check whether a new public API covers a patch, and drop the patch if so.

## Changing or adding a patch

Work in the clone, which the build leaves checked out with all patches applied:

```sh
cd ~/.cache/fumblevtt/excalidraw-source
# edit, then check with upstream's own tools
bun node_modules/typescript/bin/tsc --noEmit
node_modules/.bin/vitest run packages/excalidraw/tests/onBeforeIncrement.test.tsx
```

Write the result back as one patch per feature, including its test:

```sh
git add -A packages && git diff --cached > /path/to/repo/vendor/excalidraw/patches/0002-name.patch
git reset
```

To rebase a patch that no longer applies, check out the new commit, apply it with
`git apply --3way`, resolve, and write it back the same way.

## Dropping the patch set

Once a release has public APIs for every patch: replace `workspace:*` with that version of
`@excalidraw/excalidraw` in `packages/client`, `packages/server` and `packages/shared`, remove the
`vendor/excalidraw/packages/*` workspace, the `postinstall` and `excalidraw:build` scripts from the
root `package.json`, and this folder.

## Where the app meets Excalidraw

- `features/board/excalidraw/` wraps Excalidraw as a library: `ExcalidrawPlus` wires its props
  and turns its increments into element changes (`elementChanges.ts`) for plugins
  (`plugin.ts`). An API change usually lands here.
- `features/board/plugins/` holds the board's features as plugins. Only `useRoleUiPlugin` relies
  on Excalidraw's CSS class names, for parts of its UI it has no prop for.

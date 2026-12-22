# @fumblevtt/sdk

Types and helpers for writing [fumblevtt](https://github.com/fumblevtt/fumble) modules. A module adds character
sheets to a room: their look and feel, their rolls, and how roll results appear in the chat.
sheet-delta-green is a complete example.

```sh
bun add @fumblevtt/sdk
```

## A module

A module is a folder with a `module.json`:

```json
{
  "id": "delta-green",
  "title": "Delta Green",
  "version": "0.4.0",
  "esmodule": "dist/index.js",
  "styles": ["dist/index.css"],
  "languages": [
    { "lang": "en", "name": "English", "path": "lang/en.json" },
    { "lang": "de", "name": "Deutsch", "path": "lang/de.json" }
  ]
}
```

- `id` identifies the module in a room (letters, digits, `.`, `_`, `-`). Characters remember it:
  installing a module with the same id updates it, and characters of a removed module wait until
  it is installed again. Keep it stable across versions.
- Paths are relative to the folder. `languages` are flat JSON files of key → text.

The ESM entry default-exports `defineSheetModule(…)`:

```tsx
import { defineSheetModule, type SheetProps } from '@fumblevtt/sdk';

type Data = { name: string; hp: number };

function Sheet({ data, onChange, roll, readOnly, localize }: SheetProps<Data>) {
  return (
    <section className="my-sheet">
      <input
        value={data.name}
        readOnly={readOnly}
        onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))}
      />
      <button onClick={() => roll({ formula: '1d100', label: localize('hp') })}>{data.hp}</button>
    </section>
  );
}

export default defineSheetModule<Data>({
  parse: (raw) => ({ name: '', hp: 10, ...(raw as Partial<Data>) }),
  createData: (name) => ({ name, hp: 10 }),
  getName: (data) => data.name,
  Sheet,
});
```

- `parse` turns stored JSON (possibly old or hand-edited) into valid data. Validate it, e.g. with
  TypeBox; the cast above is for brevity.
- `createData(name)` makes a new character; `getName` returns the name on the sheet, which is also
  its file name.
- `Sheet` changes data with `onChange(current => next)` and rolls with
  `roll({ formula, label, data })`. The server rolls the dice; `data` is passed along to the chat
  untouched, e.g. a target number. If a roll fails, the host shows the error and the promise
  rejects, so code after `await roll(…)` only runs for rolls that happened.
- Formulas add and subtract dice and constants: `2d6 + 1d4 - 1`. A dice term can reroll
  low results once (`2d6r2`, results up to 2), explode on its maximum (`3d6!`), and keep or drop its
  highest or lowest dice (`4d6kh3`, `2d20kl1`, `4d6dl1`, `3d6dh1`), in that order: `5d10r1!kh2`.
  Every count defaults to 1. The roll's `dice` holds every die rolled, rerolled and exploded ones
  included; `dropped` lists the indices of the dice left out of `total`.
- `ChatRoll` (optional) renders the body of the module's rolls, e.g. a roll's outcome from its `data`.
  The host renders the name, player and time above it, and renders plain text messages itself.
  The host uses it for rolls made from the module's sheets. Its `children` are the host's plain
  rendering (formula, dice and total): return them for rolls the module has nothing to add to.
  On a character's newest roll, and only for whoever rolled it, `sheet` holds the character's
  `data`, `onChange` and `roll`, as the sheet gets them, to follow up on the roll (a re-roll, say).
- `importCharacter` (optional) reads a character exported from another tool, e.g. a Roll20 export,
  imported with the module picked in the import menu. Return `null` for a file it does not know.
  fumblevtt's own exports name their module and need no code.
- `localize(key, { name })`, or `useLocalize()` inside the module's components, looks the key up in
  the language file for the user's language, falling back to English, then to the key.

## Building blocks

Optional, unstyled and independent of any game system. What a module does not import is left out of
its bundle.

| Export                                             | What it is                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `SectionProps<Data>`                               | `data`, `onChange` and `readOnly`, for a component showing one part of the sheet                 |
| `TextInput`, `TextArea`, `NumberInput`, `CheckBox` | Fields with `value`, `onChange(value)`, `disabled`, `label` (accessible name) and `className`    |
| `RollButton`, `DiceIcon`                           | A dice button named by its `label`; repeat the icon's credit from [NOTICE.md](NOTICE.md)         |
| `ModalDialog`                                      | A native modal dialog, open while rendered; give it `onClose` and `aria-labelledby`              |
| `patchAt(rows, index, patch)`                      | The rows with one of them changed, for `onChange`                                                |
| `signed(2)`, `formulaConstant(2)`                  | `+2` for display, and a constant to append to a roll formula (nothing for 0)                     |
| `wholeNumber(text, min, max)`, `clamp`, `isRecord` | Typed text as a whole number in a range, a number in a range, and a guard for plain JSON objects |

## Building

React is not bundled: the app hands its own React to modules through an import map. Build with
React external, e.g.

```sh
bun build src/index.tsx --outdir dist --format esm --production \
  --external react --external react/jsx-runtime
```

`--production` matters: without it, Bun compiles JSX for React's development runtime, which a
production server does not have.

With TypeBox, write `import * as Type from '@sinclair/typebox'` and
`import * as Value from '@sinclair/typebox/value'`. The bundler can then leave out what you do not
use, about 35 kB; the `Type` and `Value` objects always come whole.

The app sets `data-theme="light"` or `data-theme="dark"` on `<html>`. Style a dark variant with
`:root[data-theme='dark'] .my-sheet { … }`; otherwise the sheet keeps its own colors.

## Publishing

Push the module, **built files included**, to a public GitHub repository. Gamemasters install it by
pasting a link in the room's _Modules_ tab or when creating a room; the server downloads the ZIP
GitHub serves for it, once, and serves the files itself.

| Link                                                               | Downloads                                     |
| ------------------------------------------------------------------ | --------------------------------------------- |
| `https://github.com/owner/repo`                                    | the default branch                            |
| `https://github.com/owner/repo/tree/<branch or tag>/<folder>`      | that branch or tag; the module in that folder |
| `https://github.com/owner/repo/releases/tag/<tag>`                 | the tag's source                              |
| `https://github.com/owner/repo/releases/download/<tag>/<file>.zip` | a release asset                               |

The module is the folder holding the shallowest `module.json` (within the linked folder, if any).

While developing, link the module's folder instead (outside production only), and rebuild on save
with `bun build … --watch`: changes show up on reload.

## Releasing this package

`bun run build` writes `dist/` (JavaScript and type declarations); `npm publish` runs it first.
Inside the fumblevtt workspace, the `source` export condition points at the TypeScript sources.

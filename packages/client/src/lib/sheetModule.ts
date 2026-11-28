import type { Localize, SheetModule } from '@fumblevtt/sdk';

export type ModuleFiles = {
  moduleId: string;
  esmodule: string;
  styles: string[];
  languages: { lang: string; path: string }[];
};

export type Translations = Record<string, Record<string, string>>;

export type LoadedSheetModule = SheetModule & { translations: Translations };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isComponent = (value: unknown) =>
  typeof value === 'function' || (isRecord(value) && '$$typeof' in value);

function isSheetModule(value: unknown): value is SheetModule {
  return (
    isRecord(value) &&
    typeof value.parse === 'function' &&
    typeof value.createData === 'function' &&
    typeof value.getName === 'function' &&
    isComponent(value.Sheet) &&
    (value.ChatRoll === undefined || isComponent(value.ChatRoll))
  );
}

async function loadLanguage(path: string): Promise<Record<string, string>> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`The module's language file ${path} could not be loaded.`);
  const raw: unknown = await response.json();
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

/** `language` is the app's (`de-DE`) but modules name theirs like FoundryVTT (`de`); missing keys fall back to English, then the key. */
export function createLocalize(translations: Translations, language: string): Localize {
  const texts = translations[language] ?? translations[language.split('-')[0] ?? ''] ?? {};
  const fallback = translations.en ?? {};
  return (key, data) =>
    (texts[key] ?? fallback[key] ?? key).replace(/\{(\w+)\}/g, (match, name: string) =>
      data && name in data ? String(data[name]) : match,
    );
}

export async function loadSheetModule(system: ModuleFiles): Promise<LoadedSheetModule> {
  // An updated module's old styles go; its old script stays cached by the browser, but unused.
  const links = document.querySelectorAll<HTMLLinkElement>('link[data-sheet-module]');
  for (const link of links) {
    if (link.dataset.sheetModule !== system.moduleId) continue;
    if (!system.styles.includes(link.getAttribute('href') ?? '')) link.remove();
  }
  for (const href of system.styles) {
    if (document.querySelector(`link[data-sheet-module][href="${CSS.escape(href)}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.sheetModule = system.moduleId;
    document.head.append(link);
  }

  const languages = Promise.all(
    system.languages.map(async ({ lang, path }) => [lang, await loadLanguage(path)] as const),
  );
  const loaded: unknown = await import(/* @vite-ignore */ system.esmodule);
  const sheetModule = isRecord(loaded) ? loaded.default : undefined;
  if (!isSheetModule(sheetModule)) {
    throw new Error('The module does not export a sheet module (see defineSheetModule).');
  }
  return { ...sheetModule, translations: Object.fromEntries(await languages) };
}

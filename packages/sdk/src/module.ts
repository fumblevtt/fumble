import { createContext, createElement, use, type ComponentType, type ReactNode } from 'react';
import type { Roll, RollRequest } from './chat';
import { isRecord } from './values';

export type Localize = (key: string, data?: Record<string, string | number>) => string;

export type SheetRollRequest = Omit<RollRequest, 'characterId' | 'whisper'>;

export type SheetProps<T> = {
  data: T;
  /** Applied to the latest data, so it is safe after an awaited roll. */
  onChange: (update: (current: T) => T) => void;
  roll: (request: SheetRollRequest) => Promise<Roll>;
  readOnly: boolean;
  localize: Localize;
};

/** What a part of the sheet needs to show and change the character. */
export type SectionProps<T> = Pick<SheetProps<T>, 'data' | 'onChange' | 'readOnly'>;

export type ChatRollProps<T = unknown> = {
  roll: Roll;
  localize: Localize;
  children: ReactNode;
  sheet?: {
    data: T;
    // A method, so a ChatRoll typed as plain ChatRollProps still fits any module's data.
    onChange(this: void, update: (current: T) => T): void;
    roll: SheetProps<T>['roll'];
  };
};

// Bundled into each module with defineSheetModule, so the module's components share it.
const LocalizeContext = createContext<Localize>((key) => key);

export const useLocalize = () => use(LocalizeContext);

/** The host stores character data as opaque JSON, so `parse` must turn anything into valid data. */
export type SheetModuleDefinition<T> = {
  parse: (raw: unknown) => T;
  createData: (name: string) => T;
  getName: (data: T) => string;
  Sheet: ComponentType<SheetProps<T>>;
  ChatRoll?: ComponentType<ChatRollProps<T>>;
  /** Reads another tool's export, e.g. Roll20's; null for a file it does not know. */
  importCharacter?: (content: unknown) => T | null;
};

export type CharacterFile = { module: string; data: unknown };

/** The module that exported this file; null for another tool's file. */
export const characterFileModule = (content: unknown): string | null =>
  isRecord(content) && typeof content.module === 'string' ? content.module : null;

export type SheetModule = {
  parse: (raw: unknown) => unknown;
  createData: (name: string) => unknown;
  getName: (raw: unknown) => string;
  Sheet: ComponentType<SheetProps<unknown>>;
  ChatRoll?: ComponentType<ChatRollProps>;
  exportCharacter: (moduleId: string, raw: unknown) => CharacterFile;
  /** The character's data, or null for a file the module cannot read. */
  importCharacter: (content: unknown) => unknown;
};

export function defineSheetModule<T>(definition: SheetModuleDefinition<T>): SheetModule {
  const parsed =
    (onChange: (update: (current: unknown) => unknown) => void) => (update: (current: T) => T) =>
      onChange((current) => update(definition.parse(current)));
  const Sheet: ComponentType<SheetProps<unknown>> = ({
    data,
    onChange,
    roll,
    readOnly,
    localize,
  }) =>
    createElement(
      LocalizeContext,
      { value: localize },
      createElement(definition.Sheet, {
        data: definition.parse(data),
        onChange: parsed(onChange),
        roll,
        readOnly,
        localize,
      }),
    );
  const { ChatRoll } = definition;

  return {
    parse: definition.parse,
    createData: definition.createData,
    getName: (raw) => definition.getName(definition.parse(raw)),
    Sheet,
    exportCharacter: (module, raw) => ({ module, data: definition.parse(raw) }),
    importCharacter: (content) =>
      characterFileModule(content) !== null && isRecord(content)
        ? definition.parse(content.data)
        : (definition.importCharacter?.(content) ?? null),
    ...(ChatRoll
      ? {
          ChatRoll: ({ sheet, ...props }: ChatRollProps) =>
            createElement(
              LocalizeContext,
              { value: props.localize },
              createElement(ChatRoll, {
                ...props,
                ...(sheet && {
                  sheet: {
                    data: definition.parse(sheet.data),
                    onChange: parsed(sheet.onChange),
                    roll: sheet.roll,
                  },
                }),
              }),
            ),
        }
      : {}),
  };
}

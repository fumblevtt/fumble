import { createContext, createElement, use, type ComponentType, type ReactNode } from 'react';
import type { Roll, RollRequest } from './chat';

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
};

export type SheetModule = {
  parse: (raw: unknown) => unknown;
  createData: (name: string) => unknown;
  getName: (raw: unknown) => string;
  Sheet: ComponentType<SheetProps<unknown>>;
  ChatRoll?: ComponentType<ChatRollProps>;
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

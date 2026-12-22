import { type ComponentType, type ReactNode } from 'react';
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
/** What a part of the sheet needs to show and change the character. */
export type SectionProps<T> = Pick<SheetProps<T>, 'data' | 'onChange' | 'readOnly'>;
export type ChatRollProps<T = unknown> = {
  roll: Roll;
  localize: Localize;
  children: ReactNode;
  sheet?: {
    data: T;
    onChange(this: void, update: (current: T) => T): void;
    roll: SheetProps<T>['roll'];
  };
};
export declare const useLocalize: () => Localize;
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
export type CharacterFile = {
  module: string;
  data: unknown;
};
/** The module that exported this file; null for another tool's file. */
export declare const characterFileModule: (content: unknown) => string | null;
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
export declare function defineSheetModule<T>(definition: SheetModuleDefinition<T>): SheetModule;

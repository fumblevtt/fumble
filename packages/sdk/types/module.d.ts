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
};
export type SheetModule = {
    parse: (raw: unknown) => unknown;
    createData: (name: string) => unknown;
    getName: (raw: unknown) => string;
    Sheet: ComponentType<SheetProps<unknown>>;
    ChatRoll?: ComponentType<ChatRollProps>;
};
export declare function defineSheetModule<T>(definition: SheetModuleDefinition<T>): SheetModule;

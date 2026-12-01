import { t } from 'elysia';

export type CharacterData = Record<string, unknown>;

const path = t.String({ minLength: 1, maxLength: 4096 });
const name = t.String({ minLength: 1, maxLength: 200 });
const playerId = t.String({ minLength: 1, maxLength: 64 });
const moduleId = t.String({ minLength: 1, maxLength: 128 });

export namespace CharacterModel {
  export const data = t.Record(t.String(), t.Unknown());

  export const treeEntry = t.Object({
    id: t.Nullable(t.String()),
    path: t.String(),
    parentPath: t.Nullable(t.String()),
    name: t.String(),
    isFolder: t.Boolean(),
    updatedAt: t.Number(),
    moduleId: t.Nullable(t.String()),
    disabled: t.Boolean(),
  });

  export const treeModel = t.Object({
    playerId: t.String(),
    playerName: t.String(),
    entries: t.Array(treeEntry),
  });

  export const createModel = t.Object({
    name,
    parentPath: t.Optional(t.Nullable(path)),
    isFolder: t.Optional(t.Boolean()),
    moduleId: t.Optional(moduleId),
    data: t.Optional(data),
    playerId: t.Optional(playerId),
  });

  export const renameModel = t.Object({ path, name, playerId: t.Optional(playerId) });
  export const relocateModel = t.Object({
    path,
    parentPath: path,
    fromPlayerId: t.Optional(playerId),
    toPlayerId: t.Optional(playerId),
  });
  export const deleteModel = t.Object({
    path,
    playerId: t.Optional(playerId),
    tabId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  });
  export const deleteResult = t.Object({ trashId: t.Nullable(t.String()) });
  export const restoreModel = t.Object({
    trashId: t.String({ format: 'uuid' }),
    playerId: t.Optional(playerId),
  });

  export const characterModel = t.Object({
    id: t.String(),
    playerId: t.String(),
    name: t.String(),
    path: t.String(),
    moduleId: t.Nullable(t.String()),
    disabled: t.Boolean(),
    data,
  });
}

export type CharacterTreeEntry = typeof CharacterModel.treeEntry.static;
export type CharacterTreeDTO = typeof CharacterModel.treeModel.static;
export type CharacterDTO = typeof CharacterModel.characterModel.static;
export type CharacterCreateInput = typeof CharacterModel.createModel.static;
export type CharacterRenameInput = typeof CharacterModel.renameModel.static;
export type CharacterRelocateInput = typeof CharacterModel.relocateModel.static;
export type CharacterDeleteInput = typeof CharacterModel.deleteModel.static;
export type CharacterRestoreInput = typeof CharacterModel.restoreModel.static;

export type CharacterFile = { module: string; data: CharacterData };

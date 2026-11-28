import type { BinaryFiles } from '@excalidraw/excalidraw/types';
import type { LayeredElement } from '@fumblevtt/shared';
import { t } from 'elysia';

export namespace SceneModel {
  export type Entity = {
    id: string;
    room_id: string;
    name: string;
    filePath: string;
    created_at: Date;
    updated_at: Date;
  };

  export const model = t.Object({
    id: t.String(),
    roomId: t.String(),
    name: t.String(),
    filePath: t.String(),
  });

  export function fromDB(dbModel: Entity): SceneDTO {
    return {
      id: dbModel.id,
      roomId: dbModel.room_id,
      name: dbModel.name,
      filePath: dbModel.filePath,
    };
  }
}

export type SceneDTO = typeof SceneModel.model.static;

export type SceneFile = {
  elements: LayeredElement[];
  files: BinaryFiles;
  appState?: { gridModeEnabled?: boolean; gridStep?: number };
};

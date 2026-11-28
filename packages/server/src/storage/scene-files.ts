import type { SceneFile } from '@server/modules/scene/model';

export function readSceneJson(path: string): Promise<SceneFile> {
  return Bun.file(path).json();
}

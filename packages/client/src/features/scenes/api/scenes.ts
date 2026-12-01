import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';
import type { TreeEntry } from '@fumblevtt/shared';
import { useQuery } from '@tanstack/react-query';

export type SceneEntry = TreeEntry;
export type SceneItems = ReadonlyMap<string, SceneEntry>;

export const scenesQuery = (roomId: string) => ({
  queryKey: queryKeys.room(roomId).scenes,
  queryFn: async (): Promise<SceneEntry[]> =>
    responseData(await playerClient.rooms({ id: roomId }).scenes.get()),
});

const itemMaps = new WeakMap<readonly SceneEntry[], SceneItems>();
const toItemMap = (items: readonly SceneEntry[]): SceneItems => {
  let map = itemMaps.get(items);
  if (!map) {
    map = new Map(items.map((item) => [item.id ?? item.path, item]));
    itemMaps.set(items, map);
  }
  return map;
};
const noItems: SceneItems = new Map();

export function useScenes(roomId: string, { enabled = true } = {}) {
  return useQuery({ ...scenesQuery(roomId), enabled });
}

export function useSceneItems(roomId: string, { enabled = true } = {}): SceneItems {
  const { data } = useQuery({ ...scenesQuery(roomId), select: toItemMap, enabled });
  return data ?? noItems;
}

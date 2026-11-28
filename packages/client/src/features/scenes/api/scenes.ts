import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';
import { toSceneTreeItems } from '@client/features/scenes/utils/scenesTree';
import { queryClient } from '@client/lib/queryClient';
import type { SceneItems } from '@client/features/scenes/stores/sceneTree';
import { createCollection } from '@tanstack/db';
import { queryCollectionOptions } from '@tanstack/query-db-collection';
import { useQuery } from '@tanstack/react-query';

export const scenesQuery = (roomId: string) => ({
  queryKey: queryKeys.room(roomId).scenes,
  queryFn: async () => {
    const response = await playerClient.rooms({ id: roomId }).scenes.get();
    return toSceneTreeItems(responseData(response), roomId);
  },
});

export const createScenesCollection = (roomId: string) =>
  createCollection(
    queryCollectionOptions({
      ...scenesQuery(roomId),
      queryClient,
      getKey: (item) => item.value,
    }),
  );

type SceneTreeItems = Awaited<ReturnType<ReturnType<typeof scenesQuery>['queryFn']>>;

/** Shared across observers, so each row asking for the items does not build its own map. */
const itemMaps = new WeakMap<SceneTreeItems, SceneItems>();
const toItemMap = (items: SceneTreeItems): SceneItems => {
  let map = itemMaps.get(items);
  if (!map) {
    map = new Map(items.map((item) => [item.id, item]));
    itemMaps.set(items, map);
  }
  return map;
};
const noItems: SceneItems = new Map();

export function useSceneItems(roomId: string, { enabled = true } = {}): SceneItems {
  const { data } = useQuery({ ...scenesQuery(roomId), select: toItemMap, enabled });
  return data ?? noItems;
}

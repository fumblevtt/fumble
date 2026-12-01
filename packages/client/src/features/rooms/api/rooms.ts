import { apiError } from '@client/api/response';
import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { createCollection, createOptimisticAction } from '@tanstack/db';
import { queryCollectionOptions } from '@tanstack/query-db-collection';

const deleteRooms = async (ids: string[]) => {
  const responses = await Promise.all(
    ids.map((id) => accountClient.account.rooms({ id }).delete()),
  );
  for (const { error } of responses) if (error) throw apiError(error);
};

export const roomsCollection = createCollection(
  queryCollectionOptions({
    queryKey: queryKeys.account.rooms,
    queryFn: async () => {
      const response = await accountClient.account.rooms.get();
      if (response.status !== 200) throw response.error;
      return response.data ?? [];
    },
    retry: false,
    queryClient,
    getKey: (item) => item.id,

    onDelete: async ({ transaction, collection }) => {
      const ids = transaction.mutations.map((mutation) => mutation.original.id);
      await deleteRooms(ids);
      await collection.utils.writeDelete(ids);
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.rooms });
    },
  }),
);

export const allRoomsCollection = createCollection(
  queryCollectionOptions({
    queryKey: queryKeys.admin.rooms,
    queryFn: async () => {
      const response = await accountClient.admin.rooms.get();
      if (response.status !== 200) throw response.error;
      return response.data ?? [];
    },
    retry: false,
    queryClient,
    getKey: (item) => item.id,

    onDelete: async ({ transaction, collection }) => {
      const ids = transaction.mutations.map((mutation) => mutation.original.id);
      await deleteRooms(ids);
      await collection.utils.writeDelete(ids);
      await queryClient.invalidateQueries({ queryKey: queryKeys.account.rooms });
    },
  }),
);

export const invalidateRoomLists = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.account.rooms }),
    queryClient.invalidateQueries({ queryKey: queryKeys.admin.rooms }),
  ]);

type CreateRoomInput = {
  name: string;
  description: string;
  image?: File;
  modules?: string[];
};

export const createRoom = createOptimisticAction<CreateRoomInput>({
  onMutate: ({ name, description, image }) => {
    const tempId = crypto.randomUUID();
    roomsCollection.insert({
      id: tempId,
      name,
      description: description || null,
      image: image ? URL.createObjectURL(image) : null,
      ownerId: '',
      activeSceneId: '',
      nextGameAt: null,
      isCreator: true,
      canManage: true,
      creatorName: null,
    });

    return { tempId };
  },

  mutationFn: async ({ name, description, image, modules }) => {
    const response = await accountClient.account.rooms.post({
      name,
      description: description || undefined,
      image,
      // A form carrying the image cannot carry a list of objects.
      modules: modules?.length ? JSON.stringify(modules) : undefined,
    });

    if (response.error) throw apiError(response.error);

    await Promise.all([
      roomsCollection.utils.refetch(),
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.rooms }),
    ]);
  },
});

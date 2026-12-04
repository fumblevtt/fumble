import { queryKeys } from '@client/api/queryKeys';
import { type RoomModule, roomModulesQuery } from '@client/api/modules';
import { type LoadedSheetModule, loadSheetModule } from '@client/lib/sheetModule';
import { queryClient } from '@client/lib/queryClient';
import { queryOptions, skipToken, useQuery } from '@tanstack/react-query';

const sheetModuleQuery = (module: RoomModule) =>
  queryOptions({
    queryKey: queryKeys.sheetModule(module.installId),
    queryFn: () => loadSheetModule(module),
    staleTime: Infinity,
    retry: false,
  });

export function useSheetModule(module: RoomModule | undefined) {
  return useQuery({
    queryKey: queryKeys.sheetModule(module?.installId ?? ''),
    queryFn: module ? () => loadSheetModule(module) : skipToken,
    staleTime: Infinity,
    retry: false,
  });
}

export async function fetchSheetModule(
  roomId: string,
  moduleId: string,
): Promise<LoadedSheetModule | null> {
  const modules = await queryClient.query({ ...roomModulesQuery(roomId), staleTime: 'static' });
  const module = modules.find((candidate) => candidate.enabled && candidate.moduleId === moduleId);
  return module ? queryClient.fetchQuery(sheetModuleQuery(module)) : null;
}

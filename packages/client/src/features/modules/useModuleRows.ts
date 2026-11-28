import { type RoomModule, useKnownModules } from '@client/api/modules';
import { type ModuleSelection, moduleRows } from './moduleSelection';

export function useModuleRows(installed: RoomModule[], selection: ModuleSelection) {
  const known = useKnownModules();
  return moduleRows(installed, known.data ?? [], selection);
}

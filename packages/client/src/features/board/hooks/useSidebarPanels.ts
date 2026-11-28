import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { type DrawerSide, type SidePanel, useSidePanels } from '@client/lib/sidePanels';
import { panelsIn, useDrawerStore } from '@client/stores/drawer';
import { isRoomAdmin } from '@fumblevtt/shared';

export function useSidebarPanels(side: DrawerSide): SidePanel[] {
  const roomId = useRoomId();
  const { data: user } = usePlayerProfile(roomId);
  const can = useCan(roomId);
  const registered = useSidePanels();
  const leftPanels = useDrawerStore((state) => state.leftPanels);
  const rightPanels = useDrawerStore((state) => state.rightPanels);

  const access = { isAdmin: isRoomAdmin(user?.permission), can };
  const byId = new Map(registered.map((panel) => [panel.id, panel]));
  return panelsIn({ leftPanels, rightPanels }, side, registered).flatMap((id) => {
    const panel = byId.get(id);
    return panel && (panel.isAvailable?.(access) ?? true) ? [panel] : [];
  });
}

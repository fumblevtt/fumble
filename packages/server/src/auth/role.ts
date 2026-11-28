import type { Permission } from '@fumblevtt/shared';
import { db } from '@server/db/client';

/** The token's role is stale after a demotion. Null if the player is gone. */
export function getCurrentRole({
  userId,
  roomId,
}: {
  userId: string;
  roomId: string;
}): Permission | null {
  return (
    db
      .query<{ permission: Permission }, { $id: string; $roomId: string }>(
        `SELECT permission FROM player WHERE id = $id AND room_id = $roomId`,
      )
      .get({ $id: userId, $roomId: roomId })?.permission ?? null
  );
}

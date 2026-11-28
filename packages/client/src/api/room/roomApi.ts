import { accountClient } from '../clients/account';
import { playerClient } from '../clients/player';

/** In a room the player acts through its session; on the start page its creator acts through the account. */
export type RoomScope = 'player' | 'account';

export const roomApi = (roomId: string, scope: RoomScope) =>
  scope === 'account'
    ? accountClient.account.rooms({ id: roomId })
    : playerClient.rooms({ id: roomId });

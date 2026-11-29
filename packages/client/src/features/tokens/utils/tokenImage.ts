import { createTokenImage } from '@client/utils/userAppearance';
import type { Rgb, TokenAppearance } from '@fumblevtt/shared';
import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '@client/api/queryKeys';

export const TOKEN_DRAG_TYPE = 'application/x-fumblevtt-token';
export const PLAYER_TOKEN_DRAG_TYPE = 'application/x-fumblevtt-player-token';

export function tokenImageQuery(token: TokenAppearance, ringRgb: Rgb) {
  return queryOptions({
    queryKey: queryKeys.tokenImage(token, ringRgb),
    queryFn: () => createTokenImage(token, ringRgb),
    staleTime: Infinity,
    retry: false,
  });
}

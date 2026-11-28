import { createTokenImage } from '@client/utils/userAppearance';
import type { BinaryFileData } from '@excalidraw/excalidraw/types';
import { type Rgb, type TokenAppearance, tokenFileId } from '@fumblevtt/shared';
import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '@client/api/queryKeys';

export const TOKEN_DRAG_TYPE = 'application/x-fumblevtt-token';
export const PLAYER_TOKEN_DRAG_TYPE = 'application/x-fumblevtt-player-token';

export function tokenImageQuery(token: TokenAppearance, ringRgb: Rgb) {
  return queryOptions({
    queryKey: queryKeys.tokenImage(token, ringRgb),
    queryFn: async (): Promise<BinaryFileData> => {
      const { dataURL, mimeType } = await createTokenImage(token, ringRgb);
      return {
        id: tokenFileId(`render:${crypto.randomUUID()}`),
        dataURL: dataURL as BinaryFileData['dataURL'],
        mimeType,
        created: Date.now(),
      };
    },
    staleTime: Infinity,
    retry: false,
  });
}

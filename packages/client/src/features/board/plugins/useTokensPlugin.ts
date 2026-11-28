import type { LayeredElement } from '@fumblevtt/shared';
import { tokenFileId } from '@fumblevtt/shared';
import { useMemo } from 'react';
import type { BoardPlugin } from '../excalidraw/plugin';
import { showFiles, type TokenFiles } from '../utils/tokens';

export function useTokensPlugin({
  tokenFiles,
  stored,
}: {
  tokenFiles: TokenFiles;
  stored: (id: string) => LayeredElement | undefined;
}): BoardPlugin {
  return useMemo<BoardPlugin>(
    () => ({
      name: 'tokens',
      toBoard: (element) => {
        const file = tokenFiles[element.id];
        return file ? { ...element, fileId: file.id } : element;
      },
      prepare: (action) => {
        const [type, id] = action;
        if (type === 'create' && action[2].customData?.token) {
          return ['create', id, { ...action[2], fileId: tokenFileId(id) }];
        }
        if (type === 'update' && 'fileId' in action[2] && stored(id)?.customData?.token) {
          return ['update', id, { ...action[2], fileId: tokenFileId(id) }];
        }
        return action;
      },
      attach: (api) => showFiles(api, Object.values(tokenFiles)),
    }),
    [tokenFiles, stored],
  );
}

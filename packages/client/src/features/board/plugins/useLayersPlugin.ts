import type { CustomData, Layers } from '@fumblevtt/shared';
import { useMemo } from 'react';
import type { BoardPlugin } from '../excalidraw/plugin';

export function useLayersPlugin({
  activeLayer,
  userId,
}: {
  activeLayer: Layers;
  userId: string | undefined;
}): BoardPlugin {
  return useMemo<BoardPlugin>(
    () => ({
      name: 'layers',
      prepare: (action) => {
        if (action[0] !== 'create') return action;
        const [, id, element] = action;
        const { token, layerId, ownerId } = element.customData ?? {};
        // A placed token keeps its layer and owner, e.g. the player it stands for.
        const customData: CustomData = token
          ? { token, layerId: layerId ?? activeLayer, ownerId }
          : { layerId: activeLayer, ownerId: userId };
        return ['create', id, { ...element, customData }];
      },
    }),
    [activeLayer, userId],
  );
}

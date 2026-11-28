import type { ElementActions, LayeredElement } from '@fumblevtt/shared';
import type { ElementChange } from '../excalidraw/elementChanges';

export const touchesToken = (action: ElementActions, stored: LayeredElement | undefined) =>
  action[0] === 'delete' ? !!stored?.customData?.token : !!action[2].customData?.token;

export function toElementAction(
  change: ElementChange,
  stored: LayeredElement | undefined,
): ElementActions | null {
  switch (change.type) {
    case 'create':
      return ['create', change.id, change.element as LayeredElement];
    case 'delete':
      return ['delete', change.id];
    case 'update': {
      if (!stored) return null;
      const update = change.changes as Partial<LayeredElement>;
      // The server keeps custom data whole, so it is sent whole.
      return [
        'update',
        change.id,
        update.customData
          ? { ...update, customData: { ...stored.customData, ...update.customData } }
          : update,
      ];
    }
  }
}

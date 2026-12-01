import {
  type BoardActor,
  BoardLayer,
  boardLayerOf,
  isRoomAdmin,
  parseAppLink,
  parseElementLink,
  RolePermission,
} from '@fumblevtt/shared';
import { asElementId, asLayerId, type ProjectionTransform } from '@drawback/core';
import { CharacterService } from '@server/modules/character/service';
import { PermissionService } from '@server/modules/permission/service';
import { SceneHosts } from './scene-host';

function canSeeElementLink(
  roomId: string,
  target: { roomId: string; sceneId: string; elementId: string },
) {
  const host = SceneHosts.loaded(roomId, target.sceneId);
  if (target.roomId !== roomId || !host) return true;
  const element = host.editor.elements.get(asElementId(target.elementId));
  if (!element) return false;
  const lookup = (kind: string, id: string) =>
    kind === 'layer' ? host.editor.layers.get(asLayerId(id)) : undefined;
  return boardLayerOf(element.layerId, lookup) !== BoardLayer.GM;
}

export function canSeeLink(link: string, roomId: string, actor: BoardActor): boolean {
  if (isRoomAdmin(actor.role)) return true;
  const element = parseElementLink(link);
  if (element) return canSeeElementLink(roomId, element);
  const target = parseAppLink(link);
  if (!target) return true;
  if (target.kind === 'scene') {
    return !!actor.role && PermissionService.get(roomId)[actor.role][RolePermission.NavigateScenes];
  }
  if (target.kind !== 'character') return false;
  try {
    CharacterService.access(roomId, target.id, actor.userId);
    return true;
  } catch {
    return false;
  }
}

export function hideLinks(roomId: string, actor: BoardActor): ProjectionTransform | undefined {
  if (isRoomAdmin(actor.role)) return undefined;
  return (record) => {
    if (record.kind !== 'element' || typeof record.link !== 'string') return record;
    if (canSeeLink(record.link, roomId, actor)) return record;
    const { link: _link, ...rest } = record;
    return rest;
  };
}

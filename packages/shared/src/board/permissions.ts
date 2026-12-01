import type {
  CapabilitySet,
  ChangeSet,
  CommitContext,
  CommitHookResult,
  ElementRecord,
  JsonObject,
  JsonValue,
  PermissionResolver,
  RecordLookup,
} from '@drawback/core';
import { isRoomAdmin, Permission } from '../types/roles';
import { IMAGE_TYPE_ID, isToken, ownerOf } from './elements';
import { BOARD_LAYER_IDS, BoardLayer, boardLayerOf } from './layers';

export type BoardActor = {
  userId: string;
  role: Permission | null;
  canDraw: boolean;
};

const ELEMENT_VIEW = ['core.view', 'core.export'] as const;
const TOKEN_MOVE = [...ELEMENT_VIEW, 'core.select', 'core.move'] as const;
const OWNER_EDIT_DENIED = [
  'core.move-layer',
  'core.edit.data',
  'core.lock',
  'core.manage-permissions',
] as const;
// Admins may hide, lock and nest layers in the fixed layers, but not rename, delete or reorder them.
const BOARD_LAYER_DENIED = [
  'core.delete',
  'core.reorder',
  'core.edit.data',
  'core.manage-permissions',
] as const;
const SUBLAYER_DENIED = ['core.edit.data', 'core.manage-permissions'] as const;
const ADMIN_ONLY = [
  'core.manage-grid',
  'core.manage-canvas',
  'core.edit.assets',
  'core.manage-layers',
  'core.manage-permissions',
] as const;

const isJsonObject = (value: JsonValue | undefined): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function readBoardActor(value: JsonValue | undefined): BoardActor | null {
  if (!isJsonObject(value)) return null;
  const { userId, role, canDraw } = value;
  if (typeof userId !== 'string' || typeof canDraw !== 'boolean') return null;
  const known = Object.values(Permission).find((permission) => permission === role);
  return { userId, role: known ?? null, canDraw };
}

export const boardActorJson = (actor: BoardActor): JsonValue => ({ ...actor });

const keep = (computed: CapabilitySet, ids: readonly string[]) =>
  computed.minus(computed.without(...ids));

function elementPermissions(
  element: ElementRecord,
  computed: CapabilitySet,
  actor: BoardActor,
  get: RecordLookup,
): CapabilitySet {
  if (boardLayerOf(element.layerId, get) === BoardLayer.GM) return keep(computed, []);
  const owns = ownerOf(element) === actor.userId;
  if (actor.role !== Permission.Player || !owns) return keep(computed, ELEMENT_VIEW);
  if (isToken(element) || !actor.canDraw) return keep(computed, TOKEN_MOVE);
  return computed.without(...OWNER_EDIT_DENIED);
}

export const fumblePermissionResolver: PermissionResolver = (target, computed, context) => {
  const actor = readBoardActor(context.actor);
  const admin = isRoomAdmin(actor?.role);
  const record = target.record;

  if (record?.kind === 'layer') {
    if (admin) {
      return computed.without(
        ...(BOARD_LAYER_IDS.has(record.id) ? BOARD_LAYER_DENIED : SUBLAYER_DENIED),
      );
    }
    if (boardLayerOf(record.id, context.get) === BoardLayer.GM) return keep(computed, []);
    const mayCreate = actor?.role === Permission.Player && actor.canDraw;
    return keep(computed, mayCreate ? ['core.view', 'core.create'] : ['core.view']);
  }

  if (admin) return computed.without('core.manage-layers', 'core.manage-permissions');

  if (record?.kind === 'element') {
    return actor ? elementPermissions(record, computed, actor, context.get) : keep(computed, []);
  }

  if (record?.kind === 'group') return keep(computed, ['core.view']);

  const drawer = actor?.role === Permission.Player && actor.canDraw;
  const editor = computed.without(...ADMIN_ONLY);
  return drawer ? editor : editor.without('core.create', 'core.group');
};

const reject = (reason: string): CommitHookResult => ({ reject: reason });

function layerRejection(id: string, context: CommitContext): CommitHookResult {
  const layer = context.next('layer', id);
  if (layer?.kind !== 'layer') return undefined;
  if (!BOARD_LAYER_IDS.has(layer.id)) {
    return boardLayerOf(layer.id, context.next) === undefined
      ? reject('Layers belong inside a board layer')
      : undefined;
  }
  const before = context.previous('layer', id);
  const renamed = before?.kind === 'layer' && before.name !== layer.name;
  return renamed || layer.parentId !== undefined ? reject('Board layers are fixed') : undefined;
}

export function fumbleCommitRules(changeSet: ChangeSet, context: CommitContext): CommitHookResult {
  const actor = readBoardActor(context.actor);
  const admin = isRoomAdmin(actor?.role);

  for (const operation of changeSet.ops) {
    if (operation.op === 'patch' && operation.kind === 'layer') {
      const rejection = layerRejection(operation.id, context);
      if (rejection) return rejection;
    }
    if (operation.op !== 'put') continue;
    if (operation.record.kind === 'layer') {
      const rejection = layerRejection(operation.record.id, context);
      if (rejection) return rejection;
      continue;
    }
    if (operation.record.kind !== 'element') continue;
    const element = operation.record;
    if (boardLayerOf(element.layerId, context.next) === undefined) return reject('Unknown layer');
    if (admin || context.previous('element', element.id) !== undefined) continue;
    if (isToken(element)) return reject('Only gamemasters place tokens');
    if (element.type === IMAGE_TYPE_ID) return reject('Only gamemasters add images');
    if (ownerOf(element) !== actor?.userId) return reject('Elements belong to their creator');
  }

  return undefined;
}

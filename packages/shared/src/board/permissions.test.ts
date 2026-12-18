import { describe, expect, test } from 'bun:test';
import {
  asElementId,
  createChangeSet,
  createEditor,
  type ChangeOperation,
  type ElementId,
} from '@drawback/core';
import { Permission } from '../types/roles';
import { boardElements, OWNER_KEY, TOKEN_TYPE, tokenElement } from './elements';
import { BOARD_LAYERS, BoardLayer, createSceneDocument } from './layers';
import {
  type BoardActor,
  boardActorJson,
  fumbleCommitRules,
  fumblePermissionResolver,
} from './permissions';

const gm: BoardActor = { userId: 'gm', role: Permission.Gamemaster, canDraw: true };
const player: BoardActor = { userId: 'p1', role: Permission.Player, canDraw: true };
const otherPlayer: BoardActor = { userId: 'p2', role: Permission.Player, canDraw: true };
const mover: BoardActor = { userId: 'p1', role: Permission.Player, canDraw: false };
const viewer: BoardActor = { userId: 'v', role: Permission.Viewer, canDraw: false };

function board() {
  const editor = createEditor({ elements: boardElements, document: createSceneDocument('s1') });
  editor.permissions.setResolver(fumblePermissionResolver);
  editor.transactions.onBeforeCommit(fumbleCommitRules, { trusted: true });
  editor.permissions.setActor(boardActorJson(gm));
  const rect = (layerId: string, owner?: string) =>
    editor.elements.create({
      type: 'core.rectangle',
      layerId: layerId as never,
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      ...(owner === undefined ? {} : { data: { [OWNER_KEY]: owner } }),
    });
  const token = (owner: string) =>
    editor.elements.create({
      type: TOKEN_TYPE,
      layerId: BoardLayer.Token,
      x: 0,
      y: 0,
      w: 50,
      h: 50,
      data: { [OWNER_KEY]: owner },
    });
  const apply = (actor: BoardActor, ops: readonly ChangeOperation[]) =>
    editor.sync.applyChanges(
      createChangeSet(crypto.randomUUID(), { kind: 'remote', peerId: actor.userId }, ops),
      { trust: 'checked', actor: boardActorJson(actor) },
    ).status;
  const move = (actor: BoardActor, id: ElementId) =>
    apply(actor, [{ op: 'patch', kind: 'element', id, set: { x: Math.random() + 1 } }]);
  const resize = (actor: BoardActor, id: ElementId) =>
    apply(actor, [{ op: 'patch', kind: 'element', id, set: { w: 99 } }]);
  const create = (
    actor: BoardActor,
    layerId: string,
    type = 'core.rectangle',
    owner = actor.userId,
  ) =>
    apply(actor, [
      {
        op: 'put',
        record: {
          kind: 'element',
          id: asElementId(crypto.randomUUID()),
          type,
          typeVersion: 1,
          layerId: layerId as never,
          order: 'a0' as never,
          x: 0,
          y: 0,
          w: 10,
          h: 10,
          rotation: 0,
          flipX: false,
          flipY: false,
          hidden: false,
          locked: false,
          opacity: 1,
          props: type === TOKEN_TYPE ? tokenElement.defaults() : {},
          data: { [OWNER_KEY]: owner },
        },
      },
    ]);
  return { editor, rect, token, move, resize, create };
}

describe('scene documents', () => {
  test('have the three fixed layers and a hidden 50 px grid over the background', () => {
    const editor = createEditor({ elements: boardElements, document: createSceneDocument('s1') });
    expect(editor.document.id).toBe('s1');
    expect(editor.layers.list().map((layer) => layer.id)).toEqual(
      BOARD_LAYERS.map((layer) => layer.id),
    );
    expect(editor.grid.get()).toMatchObject({
      type: 'square',
      size: 50,
      majorEvery: 5,
      placement: { aboveLayer: BoardLayer.Background },
    });
    expect(editor.grid.visible()).toBe(false);
  });
});

describe('fumblePermissionResolver', () => {
  test('admins edit everything but cannot manage the fixed layers', () => {
    const { editor, rect, resize } = board();
    const secret = rect(BoardLayer.GM, 'p1');
    expect(resize(gm, secret)).toBe('applied');
    expect(editor.permissions.canAs(boardActorJson(gm), 'core.manage-layers')).toBe(false);
    expect(
      editor.permissions.canAs(boardActorJson(gm), 'core.delete', { layer: BoardLayer.GM }),
    ).toBe(false);
  });

  test('admins hide and lock the fixed layers; players cannot', () => {
    const { editor } = board();
    for (const layer of [BoardLayer.Background, BoardLayer.GM, BoardLayer.Token]) {
      expect(editor.permissions.canAs(boardActorJson(gm), 'core.lock', { layer })).toBe(true);
      expect(editor.permissions.canAs(boardActorJson(player), 'core.lock', { layer })).toBe(false);
    }
  });

  test('the GM layer is invisible to everyone else', () => {
    const { editor, rect, create } = board();
    const secret = rect(BoardLayer.GM);
    for (const actor of [player, viewer]) {
      expect(editor.permissions.canAs(boardActorJson(actor), 'core.view', secret)).toBe(false);
      expect(
        editor.permissions.canAs(boardActorJson(actor), 'core.view', { layer: BoardLayer.GM }),
      ).toBe(false);
    }
    expect(create(player, BoardLayer.GM)).toBe('rejected');
    expect(
      editor.document.snapshotFor(boardActorJson(player)).records.map((r) => r.id),
    ).not.toContain(secret);
  });

  test('players edit their own drawings and only see the others', () => {
    const { editor, rect, move, resize, create } = board();
    const mine = rect(BoardLayer.Token, 'p1');
    const theirs = rect(BoardLayer.Token, 'p2');
    expect(resize(player, mine)).toBe('applied');
    expect(move(player, theirs)).toBe('rejected');
    expect(editor.permissions.canAs(boardActorJson(player), 'core.select', theirs)).toBe(false);
    expect(editor.permissions.canAs(boardActorJson(player), 'core.view', theirs)).toBe(true);
    expect(create(player, BoardLayer.Background)).toBe('applied');
    expect(create(player, BoardLayer.Token, 'core.rectangle', 'p2')).toBe('rejected');
  });

  test('players without Draw only move their own elements', () => {
    const { rect, move, resize, create } = board();
    const mine = rect(BoardLayer.Token, 'p1');
    expect(move(mover, mine)).toBe('applied');
    expect(resize(mover, mine)).toBe('rejected');
    expect(create(mover, BoardLayer.Token)).toBe('rejected');
  });

  test('tokens: owners move them, nobody else but admins changes them', () => {
    const { token, move, resize, create } = board();
    const own = token('p1');
    expect(move(player, own)).toBe('applied');
    expect(resize(player, own)).toBe('rejected');
    expect(move(otherPlayer, own)).toBe('rejected');
    expect(resize(gm, own)).toBe('applied');
    expect(create(player, BoardLayer.Token, TOKEN_TYPE)).toBe('rejected');
    expect(create(gm, BoardLayer.Token, TOKEN_TYPE)).toBe('applied');
  });

  test('viewers only view; grid and canvas settings are admin only', () => {
    const { editor, rect, move, create } = board();
    const element = rect(BoardLayer.Token, 'v');
    expect(move(viewer, element)).toBe('rejected');
    expect(create(viewer, BoardLayer.Token)).toBe('rejected');
    expect(editor.permissions.canAs(boardActorJson(player), 'core.manage-grid')).toBe(false);
    expect(editor.permissions.canAs(boardActorJson(player), 'core.manage-canvas')).toBe(false);
    expect(editor.permissions.canAs(boardActorJson(gm), 'core.manage-grid')).toBe(true);
  });
});

describe('sublayers', () => {
  test('admins nest layers in the fixed layers but not at the root', () => {
    const { editor } = board();
    const nested = editor.layers.create({ name: 'Trees', parentId: BoardLayer.Background });
    expect(editor.layers.get(nested)?.parentId).toBe(BoardLayer.Background);
    editor.layers.rename(nested, 'Forest');
    expect(editor.layers.get(nested)?.name).toBe('Forest');
    expect(() => editor.layers.create({ name: 'Loose' })).toThrow();
    expect(() => editor.layers.move(nested, { parentId: null })).toThrow();
    expect(
      editor.permissions.canAs(boardActorJson(gm), 'core.rename', { layer: BoardLayer.GM }),
    ).toBe(false);
    expect(() => editor.layers.rename(BoardLayer.GM, 'Secret')).toThrow();
    expect(() => editor.layers.move(BoardLayer.GM, { parentId: BoardLayer.Token })).toThrow();
    editor.layers.delete(nested, { elements: 'delete' });
    expect(editor.layers.get(nested)).toBeUndefined();
  });

  test('a layer inside the GM layer stays hidden from everyone else', () => {
    const { editor, rect, create } = board();
    const notes = editor.layers.create({ name: 'Notes', parentId: BoardLayer.GM });
    const deeper = editor.layers.create({ name: 'Deeper', parentId: notes });
    const secret = rect(deeper);
    expect(editor.permissions.canAs(boardActorJson(player), 'core.view', secret)).toBe(false);
    expect(editor.permissions.canAs(boardActorJson(player), 'core.view', { layer: notes })).toBe(
      false,
    );
    expect(create(player, deeper)).toBe('rejected');
  });

  test('players draw on layers inside the token layer', () => {
    const { editor, create } = board();
    const party = editor.layers.create({ name: 'Party', parentId: BoardLayer.Token });
    expect(create(player, party)).toBe('applied');
    expect(
      editor.permissions.canAs(boardActorJson(player), 'core.manage-layers', { layer: party }),
    ).toBe(false);
  });
});

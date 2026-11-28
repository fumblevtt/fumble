import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { ElementActions, LayeredElement } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import type { ElementChange } from './elementChanges';
import { type BoardPlugin, composePlugins } from './plugin';

const element = { id: 'e', locked: false } as unknown as LayeredElement;
const remove: ElementChange = { type: 'delete', id: 'e' };

describe('composePlugins', () => {
  test('runs toBoard and prepare in order, and accepts only what every plugin accepts', () => {
    const plugins = composePlugins([
      {
        name: 'lock',
        toBoard: (next) => ({ ...next, locked: true }),
        accepts: () => false,
        prepare: ([, id]) => ['delete', `${id}1`],
      },
      {
        name: 'link',
        toBoard: (next) => ({ ...next, link: next.locked ? 'locked' : null }),
        accepts: () => true,
        prepare: ([, id]) => ['delete', `${id}2`],
      },
    ]);

    expect(plugins.toBoard(element)).toMatchObject({ locked: true, link: 'locked' });
    expect(plugins.prepare(['delete', 'e'])).toEqual(['delete', 'e12'] satisfies ElementActions);
    expect(plugins.accepts(remove)).toBe(false);
  });

  test('a prop has one owner, apart from the ones plugins share', () => {
    const theme = (name: string): BoardPlugin => ({ name, props: { theme: 'dark' } });
    expect(() => composePlugins([theme('a'), theme('b')])).toThrow(
      'Board plugins a and b both set theme',
    );

    const { props } = composePlugins([
      { name: 'a', props: { UIOptions: { canvasActions: { export: false } } } },
      {
        name: 'b',
        props: { UIOptions: { canvasActions: { loadScene: false }, tools: { image: false } } },
      },
    ]);
    expect(props.UIOptions).toEqual({
      canvasActions: { export: false, loadScene: false },
      tools: { image: false },
    });
  });

  test('a paste is refused once any plugin refuses it', async () => {
    const { props } = composePlugins([
      { name: 'a', props: { onPaste: () => true } },
      { name: 'b', props: { onPaste: () => false } },
    ]);
    expect(await props.onPaste?.({} as never, null)).toBe(false);
  });

  test('each duplicate filter sees what the one before kept', () => {
    const keepAllBut =
      (id: string): NonNullable<BoardPlugin['props']>['onDuplicate'] =>
      (next) =>
        next.filter((candidate) => candidate.id !== id);
    const { props } = composePlugins([
      { name: 'a', props: { onDuplicate: keepAllBut('x') } },
      { name: 'b', props: { onDuplicate: keepAllBut('y') } },
    ]);
    const elements = ['x', 'y', 'z'].map((id) => ({ id }) as ExcalidrawElement);
    const kept = props.onDuplicate?.(elements, [], {} as never);
    expect(kept && kept.map(({ id }) => id)).toEqual(['z']);
  });

  test('container classes and handlers are combined, attachments kept per plugin', () => {
    const clicks: string[] = [];
    const plugins = composePlugins([
      { name: 'a', container: { className: 'one', onAuxClickCapture: () => clicks.push('a') } },
      { name: 'b', container: { className: 'two' }, attach: () => undefined },
    ]);
    plugins.container.onAuxClickCapture({} as never);
    expect(plugins.container.className).toBe('one two');
    expect(clicks).toEqual(['a']);
    expect(plugins.attachments.map(({ name }) => name)).toEqual(['b']);
  });
});

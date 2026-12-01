import { afterEach, describe, expect, test } from 'bun:test';
import { Trash } from './trash';

afterEach(() => Trash.clearForTesting());

const item = (owner: string, purged: string[], id: string) => ({
  owner,
  purge: async () => {
    purged.push(id);
  },
});

describe('Trash', () => {
  test('purges only the items of the given owner', async () => {
    const purged: string[] = [];
    Trash.connect('a');
    Trash.connect('b');
    Trash.add('1', item('a', purged, '1'));
    Trash.add('2', item('b', purged, '2'));
    await Trash.purgeOwner('a');
    expect(purged).toEqual(['1']);
    expect(Trash.has('1')).toBe(false);
    expect(Trash.has('2')).toBe(true);
  });

  test('waits for the last connection of a tab to close', async () => {
    const purged: string[] = [];
    Trash.connect('tab');
    Trash.connect('tab');
    Trash.add('1', item('tab', purged, '1'));
    Trash.disconnect('tab', 0);
    await Bun.sleep(5);
    expect(purged).toEqual([]);
    Trash.disconnect('tab', 0);
    await Bun.sleep(5);
    expect(purged).toEqual(['1']);
  });

  test('a reconnect within the grace period keeps the trash', async () => {
    const purged: string[] = [];
    Trash.connect('tab');
    Trash.add('1', item('tab', purged, '1'));
    Trash.disconnect('tab', 20);
    Trash.connect('tab');
    await Bun.sleep(40);
    expect(purged).toEqual([]);
    expect(Trash.has('1')).toBe(true);
  });

  test('taking an item hands it over and forgets it', () => {
    const purged: string[] = [];
    Trash.connect('tab');
    Trash.add('1', item('tab', purged, '1'));
    expect(Trash.take('1')?.owner).toBe('tab');
    expect(Trash.take('1')).toBeUndefined();
  });

  test('one failing purge does not stop the others', async () => {
    const purged: string[] = [];
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void errors.push(args);
    Trash.connect('tab');
    Trash.add('1', {
      owner: 'tab',
      purge: async () => {
        throw new Error('disk full');
      },
    });
    Trash.add('2', item('tab', purged, '2'));
    await Trash.purgeOwner('tab');
    console.error = original;
    expect(purged).toEqual(['2']);
    expect(errors).toHaveLength(1);
  });
});

import { describe, expect, test } from 'bun:test';
import { createPatchSaver } from './patchSaver';

describe('createPatchSaver', () => {
  test('sends one patch with what changed once edits settle', async () => {
    const sent: unknown[] = [];
    const save = createPatchSaver((patch) => sent.push(patch), 10);
    save.schedule({ hp: 10, wp: 10 }, { hp: 9, wp: 10 });
    save.schedule({ hp: 9, wp: 10 }, { hp: 8, wp: 10 });
    await Bun.sleep(20);
    expect(sent).toEqual([{ hp: 8 }]);
  });

  test('flush sends right away, once; later patches build on it', () => {
    const sent: unknown[] = [];
    const save = createPatchSaver((patch) => sent.push(patch), 1000);
    save.schedule({ hp: 10 }, { hp: 9 });
    save.flush();
    save.flush();
    save.schedule({ hp: 9 }, { hp: 9, wp: 3 });
    save.flush();
    expect(sent).toEqual([{ hp: 9 }, { wp: 3 }]);
  });
});

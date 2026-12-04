import {
  type BoardWindow,
  boardElements,
  expect,
  gamemaster,
  openRoom,
  type Page,
  player,
  test,
} from './fixtures';

type ExportedRecord = {
  kind: string;
  id: string;
  name?: string;
  parentId?: string;
  layerId?: string;
};
type ExportedFile = { document: { records: ExportedRecord[] } };

const addRectangle = (page: Page, x: number, y: number, layerId = 'token') =>
  page.evaluate(
    ([x, y, layerId]) =>
      (window as unknown as BoardWindow).__fumbleBoard.elements.create({
        type: 'core.rectangle',
        layerId,
        x,
        y,
        w: 100,
        h: 100,
      }),
    [x, y, layerId] as const,
  );

const exportScene = (page: Page) =>
  page.evaluate(() => {
    const editor = (window as unknown as BoardWindow).__fumbleBoard;
    return editor.io.stringify(editor.io.exportDocument());
  });

/** The scene as drawback itself would save it: one layer of its own, no board layers. */
function asDrawbackFile(sceneFile: string) {
  const file = JSON.parse(sceneFile) as ExportedFile;
  const layer = file.document.records.find(
    (record) => record.kind === 'layer' && record.id === 'token',
  );
  const records = file.document.records
    .filter((record) => record.kind !== 'layer')
    .map((record) => (record.kind === 'element' ? { ...record, layerId: 'layer-1' } : record));
  records.push({ ...layer, kind: 'layer', id: 'layer-1', name: 'Layer 1' });
  return JSON.stringify({ ...file, document: { ...file.document, records } });
}

const open = (page: Page, name: string, json: string) =>
  page
    .getByTestId('open-file')
    .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(json) });

const layers = (page: Page) =>
  page.evaluate(() => (window as unknown as BoardWindow).__fumbleBoard.layers.list());

test('a scene opens on its content, not wherever the canvas starts', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Fit');
  await addRectangle(gm.page, 4000, 3000);
  const alice = await player(browser, gm, 'Alice');
  await alice.page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  await expect
    .poll(() =>
      alice.page.evaluate(() => {
        const bounds = (window as unknown as BoardWindow).__fumbleBoard.viewport.visibleBounds();
        return (
          bounds.minX <= 4000 && bounds.maxX >= 4100 && bounds.minY <= 3000 && bounds.maxY >= 3100
        );
      }),
    )
    .toBe(true);
});

test('a drawback drawing goes under GM, hidden from players', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Drawing');
  const alice = await player(browser, gm, 'Alice');
  await addRectangle(gm.page, 0, 0);
  const drawing = asDrawbackFile(await exportScene(gm.page));
  await addRectangle(gm.page, 300, 0);

  await open(gm.page, 'dungeon.json', drawing);
  const dialog = gm.page.getByRole('alertdialog', { name: 'Add this drawing to the scene?' });
  await expect(dialog).toContainText('dungeon.json');
  await dialog.getByRole('button', { name: 'Add to scene' }).click();

  await expect.poll(async () => (await boardElements(gm.page)).length).toBe(3);
  const imported = (await layers(gm.page)).find((layer) => layer.name === 'dungeon');
  expect(imported?.parentId).toBe('gm');
  expect(await gm.page.getByTestId('ui-error').count()).toBe(0);
  // Only what was there before reaches players.
  await expect.poll(async () => (await boardElements(alice.page)).length).toBe(2);
});

test('a saved scene replaces the scene, after asking', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Replace');
  const alice = await player(browser, gm, 'Alice');
  await addRectangle(gm.page, 0, 0);
  await addRectangle(gm.page, 200, 0, 'gm');
  const saved = await exportScene(gm.page);
  await addRectangle(gm.page, 400, 0);
  await addRectangle(gm.page, 600, 0);

  await open(gm.page, 'scene.json', saved);
  const dialog = gm.page.getByRole('alertdialog', { name: 'Replace this scene?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await boardElements(gm.page)).toHaveLength(4);

  await open(gm.page, 'scene.json', saved);
  await dialog.getByRole('button', { name: 'Replace scene' }).click();
  await expect
    .poll(async () =>
      (await boardElements(gm.page))
        .map((element) => [element.x, element.layerId])
        .sort(([left], [right]) => Number(left) - Number(right)),
    )
    .toEqual([
      [0, 'token'],
      [200, 'gm'],
    ]);
  expect(await gm.page.getByTestId('ui-error').count()).toBe(0);
  await expect.poll(async () => (await boardElements(alice.page)).map((e) => e.x)).toEqual([0]);

  // Saved on the server, not only here.
  await openRoom(gm.page, gm.roomId);
  await gm.page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  await expect.poll(async () => (await boardElements(gm.page)).length).toBe(2);
});

test('an empty scene takes a file without asking', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Empty');
  await addRectangle(gm.page, 0, 0);
  const saved = await exportScene(gm.page);
  await gm.page.evaluate(() => {
    const editor = (window as unknown as BoardWindow).__fumbleBoard;
    editor.elements.delete(editor.elements.query().map((element) => element.id));
  });
  await open(gm.page, 'scene.json', saved);
  await expect.poll(async () => (await boardElements(gm.page)).length).toBe(1);
  await expect(gm.page.getByRole('alertdialog')).toHaveCount(0);
});

test('resetting a scene leaves only the empty board layers', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Reset');
  await gm.page.evaluate(() => {
    const editor = (window as unknown as BoardWindow).__fumbleBoard;
    const drawing = editor.layers.create({ name: 'Drawing', parentId: 'gm' });
    const nested = editor.layers.create({ name: 'Layer 1', parentId: drawing });
    for (const layerId of ['token', 'background', nested]) {
      const shape = { type: 'core.rectangle', layerId, x: 0, y: 0, w: 100, h: 100 };
      editor.elements.create({ ...shape, locked: true });
    }
  });

  gm.page.once('dialog', (dialog) => void dialog.accept());
  await gm.page.getByTestId('main-menu').click();
  await gm.page.getByTestId('menu-item-reset').click();
  await expect.poll(async () => (await boardElements(gm.page)).length).toBe(0);
  const boardLayers = ['background', 'gm', 'token'];
  expect((await layers(gm.page)).map((layer) => layer.id).sort()).toEqual(boardLayers);

  await openRoom(gm.page, gm.roomId);
  await gm.page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  expect(await boardElements(gm.page)).toHaveLength(0);
  expect((await layers(gm.page)).map((layer) => layer.id).sort()).toEqual(boardLayers);
});

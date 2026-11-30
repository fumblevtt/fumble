import { type Browser, expect, type Page, test } from '@playwright/test';

type Session = { page: Page; roomId: string; userId: string };

async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(
    async ([method, path, body]) => {
      const init: RequestInit =
        body === undefined
          ? { method }
          : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
      const response = await fetch(path, init);
      const text = await response.text();
      return { status: response.status, text };
    },
    [method, path, body] as const,
  );
}

async function openBoard(page: Page, roomId: string) {
  await page.goto(`/room/${roomId}`);
  await page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  await page.locator('.fumble-board canvas').first().waitFor();
}

async function gamemaster(browser: Browser): Promise<Session> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  expect(
    (await api(page, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin' }))
      .status,
  ).toBe(204);
  const name = `Pilot ${crypto.randomUUID()}`;
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms: { id: string; name: string; ownerId: string }[] = JSON.parse(
    (await api(page, 'GET', '/api/account/rooms')).text,
  );
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error('room missing');
  expect((await api(page, 'POST', `/api/rooms/${room.id}/join`, { id: room.ownerId })).status).toBe(
    204,
  );
  await openBoard(page, room.id);
  return { page, roomId: room.id, userId: room.ownerId };
}

async function player(browser: Browser, gm: Session, name: string): Promise<Session> {
  expect(
    (await api(gm.page, 'POST', `/api/rooms/${gm.roomId}/users`, { name, permission: 'Player' }))
      .status,
  ).toBe(204);
  const users: { id: string; name: string }[] = JSON.parse(
    (await api(gm.page, 'GET', `/api/rooms/${gm.roomId}/users`)).text,
  );
  const userId = users.find((user) => user.name === name)?.id ?? '';
  const link = (await api(gm.page, 'GET', `/api/rooms/${gm.roomId}/invite`)).text;
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  expect((await api(page, 'POST', `/api${link}`)).status).toBe(200);
  expect((await api(page, 'POST', `/api/rooms/${gm.roomId}/join`, { id: userId })).status).toBe(
    204,
  );
  await openBoard(page, gm.roomId);
  return { page, roomId: gm.roomId, userId };
}

type BoardElement = { id: string; x: number; y: number; w: number; h: number; props?: unknown };
type BoardHandle = {
  elements: {
    query(options?: { includeHidden?: boolean }): BoardElement[];
    get(id: string): BoardElement | undefined;
    create(input: unknown): string;
    update(id: string, patch: unknown): void;
  };
  layers: {
    setActive(id: string): void;
    moveElements(ids: readonly string[], layerId: string): void;
  };
  images: { insert(input: { file: Blob; x: number; y: number }): Promise<string> };
  assets: { flush(): Promise<void>; get(id: string): { src?: string } | undefined };
  viewport: {
    worldToScreen(point: { x: number; y: number }): { x: number; y: number };
    visibleBounds(): { minX: number; minY: number; maxX: number; maxY: number };
  };
  interactions: { remotePreviews(): unknown[] };
  presence: { list(): { state: { cursor?: unknown } }[] };
  overlays: { list(filter: { kind: string }): unknown[] };
  links: { set(id: string, url: string): void };
  snapping: { gridActive(): boolean };
};
type BoardWindow = Window & { __fumbleBoard: BoardHandle };

const elementIds = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as BoardWindow).__fumbleBoard.elements
      .query({ includeHidden: true })
      .map((element) => element.id)
      .sort((left: string, right: string) => left.localeCompare(right)),
  );

async function createToken(gm: Session, owner: string, layerId: string) {
  return gm.page.evaluate(
    ([owner, layerId]) => {
      const editor = (window as unknown as BoardWindow).__fumbleBoard;
      return editor.elements.create({
        type: 'fumble.token',
        layerId: layerId,
        x: 100,
        y: 100,
        w: 100,
        h: 100,
        data: { 'fumble.owner': owner },
        props: {
          templateId: null,
          appearance: {
            name: 'Hero',
            crop: { x: 0.5, y: 0.5, zoom: 1 },
            ringColor: 'red',
            ringWidth: 10,
          },
        },
      });
    },
    [owner, layerId] as const,
  );
}

async function screenOf(page: Page, id: string) {
  const box = await page.locator('.fumble-board').boundingBox();
  const point = await page.evaluate((id) => {
    const editor = (window as unknown as BoardWindow).__fumbleBoard;
    const element = editor.elements.get(id);
    if (!element) throw new Error(`missing ${id}`);
    return editor.viewport.worldToScreen({
      x: element.x + element.w / 2,
      y: element.y + element.h / 2,
    });
  }, id);
  return { x: (box?.x ?? 0) + point.x, y: (box?.y ?? 0) + point.y };
}

test('the GM layer and its images never reach players', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const hero = await player(browser, gm, 'Hero player');
  const token = await createToken(gm, hero.userId, 'gm');
  const image = await gm.page.evaluate(async () => {
    const editor = (window as unknown as BoardWindow).__fumbleBoard;
    editor.layers.setActive('gm');
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#336699';
      context.fillRect(0, 0, 8, 8);
    }
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b as Blob), 'image/png'),
    );
    const id = await editor.images.insert({ file: blob, x: 300, y: 100 });
    await editor.assets.flush();
    const props = editor.elements.get(id)?.props as { assetId?: string } | undefined;
    const assetId = props?.assetId ?? '';
    return { id, src: editor.assets.get(assetId)?.src ?? '' };
  });
  expect(image.src).toMatch(/^\/api\/rooms\/.+\/board-assets\/[a-f0-9]{64}\.png$/);

  await hero.page.waitForTimeout(500);
  expect(await elementIds(hero.page)).toEqual([]);
  expect((await api(hero.page, 'GET', image.src)).status).toBe(404);

  await gm.page.evaluate(
    ([ids]) => {
      const editor = (window as unknown as BoardWindow).__fumbleBoard;
      editor.layers.moveElements(ids, 'token');
    },
    [[token, image.id]] as const,
  );
  await expect
    .poll(() => elementIds(hero.page))
    .toEqual([image.id, token].sort((left: string, right: string) => left.localeCompare(right)));
  expect((await api(hero.page, 'GET', image.src)).status).toBe(200);
});

test('players drag their own token, live; they cannot resize it', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const hero = await player(browser, gm, 'Mover');
  const token = await createToken(gm, hero.userId, 'token');
  await expect.poll(() => elementIds(hero.page)).toEqual([token]);

  const start = await screenOf(hero.page, token);
  await hero.page.mouse.move(start.x, start.y);
  await hero.page.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await hero.page.mouse.move(start.x + step * 15, start.y + step * 5);
    await hero.page.waitForTimeout(30);
  }
  await expect
    .poll(() =>
      gm.page.evaluate(
        () => (window as unknown as BoardWindow).__fumbleBoard.interactions.remotePreviews().length,
      ),
    )
    .toBeGreaterThan(0);
  await hero.page.mouse.up();
  await expect
    .poll(() =>
      gm.page.evaluate(
        (id) => (window as unknown as BoardWindow).__fumbleBoard.elements.get(id)?.x,
        token,
      ),
    )
    .toBeGreaterThan(200);

  const denied = await hero.page.evaluate((id) => {
    try {
      (window as unknown as BoardWindow).__fumbleBoard.elements.update(id, { w: 999 });
      return false;
    } catch {
      return true;
    }
  }, token);
  expect(denied).toBe(true);
  expect(
    await gm.page.evaluate(
      (id) => (window as unknown as BoardWindow).__fumbleBoard.elements.get(id)?.w,
      token,
    ),
  ).toBe(100);
});

test('cursors and pings appear for the others', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const hero = await player(browser, gm, 'Pinger');
  const box = await hero.page.locator('.fumble-board').boundingBox();
  const x = (box?.x ?? 0) + 500;
  const y = (box?.y ?? 0) + 400;
  await hero.page.mouse.move(x, y);
  await hero.page.mouse.move(x + 20, y + 10);
  await expect
    .poll(() =>
      gm.page.evaluate(() =>
        (window as unknown as BoardWindow).__fumbleBoard.presence
          .list()
          .some((entry) => entry.state.cursor),
      ),
    )
    .toBe(true);

  await hero.page.mouse.down();
  await hero.page.waitForTimeout(600);
  await hero.page.mouse.up();
  await expect
    .poll(() =>
      gm.page.evaluate(
        () =>
          (window as unknown as BoardWindow).__fumbleBoard.overlays.list({ kind: 'fumble.ping' })
            .length,
      ),
    )
    .toBeGreaterThan(0);
});

test('a fumble:// link opens a note', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const note: { id: string } = JSON.parse(
    (await api(gm.page, 'POST', `/api/rooms/${gm.roomId}/notes/`, { name: 'Lore' })).text,
  );
  const id = await gm.page.evaluate((noteId) => {
    const editor = (window as unknown as BoardWindow).__fumbleBoard;
    const created = editor.elements.create({
      type: 'core.rectangle',
      x: 100,
      y: 100,
      w: 120,
      h: 80,
      style: { fillStyle: 'solid', fillColor: '#ffec99' },
    });
    editor.links.set(created, `fumble://note/${noteId}`);
    return created;
  }, note.id);

  const center = await screenOf(gm.page, id);
  await gm.page.keyboard.down('Control');
  await gm.page.mouse.click(center.x, center.y);
  await gm.page.keyboard.up('Control');
  await expect(gm.page.getByRole('tab', { name: /Lore/ })).toBeVisible();
});

async function centerOfView(page: Page) {
  return page.evaluate(() => {
    const editor = (window as unknown as Partial<BoardWindow>).__fumbleBoard;
    if (!editor) return null;
    const bounds = editor.viewport.visibleBounds();
    return {
      x: Math.round((bounds.minX + bounds.maxX) / 2),
      y: Math.round((bounds.minY + bounds.maxY) / 2),
    };
  });
}

test('element links open their scene centered on the element', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const created: { id: string } = JSON.parse(
    (await api(gm.page, 'POST', `/api/rooms/${gm.roomId}/scenes/`, { name: 'Cave' })).text,
  );
  const sceneId = await gm.page.evaluate(() => location.pathname.split('/').at(-1) ?? '');

  await gm.page.goto(`/room/${gm.roomId}/scene/${created.id}`);
  await gm.page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  const target = await gm.page.evaluate(() =>
    (window as unknown as BoardWindow).__fumbleBoard.elements.create({
      type: 'core.rectangle',
      x: 2000,
      y: 1500,
      w: 100,
      h: 100,
    }),
  );

  const linkPage = await gm.page.context().newPage();
  await linkPage.goto(`/room/${gm.roomId}/scene/${created.id}?element=${target}`);
  await linkPage.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  await expect.poll(() => centerOfView(linkPage)).toEqual({ x: 2050, y: 1550 });
  await linkPage.close();

  await gm.page.goto(`/room/${gm.roomId}/scene/${sceneId}`);
  await gm.page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  const source = await gm.page.evaluate(
    ([roomId, scene, element]) => {
      const editor = (window as unknown as BoardWindow).__fumbleBoard;
      const id = editor.elements.create({
        type: 'core.rectangle',
        x: 100,
        y: 100,
        w: 120,
        h: 80,
        style: { fillStyle: 'solid', fillColor: '#ffec99' },
      });
      editor.links.set(id, `${location.origin}/room/${roomId}/scene/${scene}?element=${element}`);
      return id;
    },
    [gm.roomId, created.id, target] as const,
  );
  const center = await screenOf(gm.page, source);
  await gm.page.keyboard.down('Control');
  await gm.page.mouse.click(center.x, center.y);
  await gm.page.keyboard.up('Control');
  await expect.poll(() => gm.page.evaluate(() => location.pathname)).toContain(created.id);
  await expect.poll(() => centerOfView(gm.page)).toEqual({ x: 2050, y: 1550 });
});

test('grid snapping follows the grid toggle', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const active = () =>
    gm.page.evaluate(() => (window as unknown as BoardWindow).__fumbleBoard.snapping.gridActive());
  expect(await active()).toBe(false);
  await gm.page.getByTestId('grid-toggle').click();
  expect(await active()).toBe(true);
});

test('the viewport survives a reload', async ({ browser }) => {
  const gm = await gamemaster(browser);
  const viewport = () =>
    gm.page.evaluate(() => {
      const board = Reflect.get(window, '__fumbleBoard') as {
        viewport: { get(): { x: number; y: number; zoom: number } };
      };
      const { x, y, zoom } = board.viewport.get();
      return { x: Math.round(x), y: Math.round(y), zoom: Math.round(zoom * 100) };
    });
  const canvas = gm.page.locator('.fumble-board canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas missing');
  await gm.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await gm.page.mouse.wheel(300, 200);
  await gm.page.keyboard.down('Control');
  await gm.page.mouse.wheel(0, -300);
  await gm.page.keyboard.up('Control');
  await gm.page.waitForTimeout(500);
  const before = await viewport();
  expect(before.zoom).not.toBe(100);

  await openBoard(gm.page, gm.roomId);
  await expect.poll(viewport).toEqual(before);
});

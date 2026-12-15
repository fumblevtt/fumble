import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test as base,
} from '@playwright/test';

export { expect, type Locator, type Page };

export type Session = { page: Page; roomId: string; userId: string };

export const ADMIN = { email: 'admin@example.com', password: 'admin' };

const openContexts = new Set<BrowserContext>();

export async function newPage(browser: Browser) {
  const context = await browser.newContext();
  openContexts.add(context);
  return context.newPage();
}

export const test = base.extend<{ closeContexts: void }>({
  closeContexts: [
    async ({ browser }, use) => {
      await use();
      for (const context of browser.contexts()) {
        if (openContexts.delete(context)) await context.close();
      }
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      let state = 0x2f6b1d;
      Math.random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    });
    await use(page);
  },
});

export async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(
    async ([method, path, body]) => {
      const init: RequestInit =
        body === undefined
          ? { method }
          : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
      const response = await fetch(path, init);
      return { status: response.status, text: await response.text() };
    },
    [method, path, body] as const,
  );
}

export async function apiJson<T>(page: Page, method: string, path: string, body?: unknown) {
  const { status, text } = await api(page, method, path, body);
  if (status >= 400) throw new Error(`${method} ${path} answered ${status}: ${text}`);
  const parsed: T = JSON.parse(text);
  return parsed;
}

export async function uploadFile(
  page: Page,
  path: string,
  fields: Record<string, string>,
  file: { name: string; type: string; bytes: number[] | string },
) {
  return page.evaluate(
    async ([path, fields, file]) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      const content = typeof file.bytes === 'string' ? file.bytes : new Uint8Array(file.bytes);
      form.append('file', new File([content], file.name, { type: file.type }));
      const response = await fetch(path, { method: 'POST', body: form });
      return { status: response.status, text: await response.text() };
    },
    [path, fields, file] as const,
  );
}

export const PNG_BYTES = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1,
  0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78,
  0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0, 0x1f, 0, 0x05, 0, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0, 0, 0,
  0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
];

export async function login(page: Page, credentials = ADMIN) {
  await page.goto('/login');
  expect((await api(page, 'POST', '/api/auth/login', credentials)).status).toBe(204);
}

export async function createRoom(page: Page, prefix = 'Room') {
  const name = `${prefix} ${crypto.randomUUID()}`;
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms = await apiJson<{ id: string; name: string; ownerId: string }[]>(
    page,
    'GET',
    '/api/account/rooms',
  );
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error('room missing');
  expect((await api(page, 'POST', `/api/rooms/${room.id}/join`, { id: room.ownerId })).status).toBe(
    204,
  );
  return { roomId: room.id, userId: room.ownerId, name };
}

export async function openRoom(page: Page, roomId: string) {
  await page.goto(`/room/${roomId}`);
  await page.waitForFunction(() => Reflect.get(window, '__fumbleBoard') !== undefined);
  await page.locator('.fumble-board canvas').first().waitFor();
}

export async function gamemasterOn(page: Page, prefix?: string): Promise<Session> {
  await login(page);
  const { roomId, userId } = await createRoom(page, prefix);
  await openRoom(page, roomId);
  return { page, roomId, userId };
}

export async function gamemaster(browser: Browser, prefix?: string): Promise<Session> {
  return gamemasterOn(await newPage(browser), prefix);
}

export async function addUser(gm: Session, name: string, permission = 'Player') {
  expect(
    (await api(gm.page, 'POST', `/api/rooms/${gm.roomId}/users`, { name, permission })).status,
  ).toBe(204);
  const users = await apiJson<{ id: string; name: string }[]>(
    gm.page,
    'GET',
    `/api/rooms/${gm.roomId}/users`,
  );
  const user = users.find((candidate) => candidate.name === name);
  if (!user) throw new Error(`user ${name} missing`);
  return user.id;
}

export async function player(
  browser: Browser,
  gm: Session,
  name: string,
  permission = 'Player',
): Promise<Session> {
  const userId = await addUser(gm, name, permission);
  const link = (await api(gm.page, 'GET', `/api/rooms/${gm.roomId}/invite`)).text;
  const page = await newPage(browser);
  await page.goto('/login');
  expect((await api(page, 'POST', `/api${link}`)).status).toBe(200);
  expect((await api(page, 'POST', `/api/rooms/${gm.roomId}/join`, { id: userId })).status).toBe(
    204,
  );
  await openRoom(page, gm.roomId);
  return { page, roomId: gm.roomId, userId };
}

export function panelButton(page: Page, title: string) {
  return page
    .getByRole('button', { name: title, exact: true })
    .and(page.locator('[data-drawer-panel]'));
}

export async function openPanel(page: Page, title: string) {
  const button = panelButton(page, title).first();
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

export async function closePanel(page: Page, title: string) {
  const button = panelButton(page, title).first();
  if ((await button.getAttribute('aria-pressed')) === 'true') await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
}

export function explorer(page: Page, treeName: string) {
  const tree = page.getByRole('tree', { name: treeName, exact: true });
  const row = (name: string) =>
    tree.getByRole('treeitem').filter({ has: page.getByText(name, { exact: true }) });
  const names = async () =>
    (await tree.getByRole('treeitem').allInnerTexts()).map(
      (text) => text.trim().split('\n')[0]?.trim() ?? '',
    );
  const createInline = async (menuItem: string, name: string, parent?: string) => {
    if (parent) await row(parent).click({ button: 'right' });
    else {
      const height = (await tree.boundingBox())?.height ?? 0;
      await tree.click({ button: 'right', position: { x: 5, y: Math.min(200, height - 12) } });
    }
    await page.getByRole('menuitem', { name: menuItem, exact: true }).click();
    const input = tree.getByRole('textbox');
    await input.fill(name);
    await input.press('Enter');
    await expect(input).toHaveCount(0);
  };
  const confirmDelete = async () => {
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
  };
  return { tree, row, names, createInline, confirmDelete };
}

/** The tabs atop the content, and the menu after them that lists the open and lately closed ones. */
export function openItems(page: Page) {
  const tablist = page.getByRole('tablist', { name: 'Open scenes and notes' });
  const named = (name: string) => ({ name: new RegExp(`^${name}`) });
  const tabs = tablist.getByRole('tab');
  const tab = (name: string) => tablist.getByRole('tab', named(name));
  const current = tablist.getByRole('tab', { selected: true });
  const menuButton = page.getByRole('button', { name: 'Show all tabs' });
  const menu = page.getByRole('menu', { name: 'Show all tabs' });
  const group = (name: string) => menu.getByRole('group', { name, exact: true });
  const listed = (name: string) => group('Open').getByRole('menuitem', named(name));
  const recent = (name: string) => group('Recently closed').getByRole('menuitem', named(name));
  const showMenu = async () => {
    if (!(await menu.isVisible())) await menuButton.click();
    await expect(menu).toBeVisible();
  };
  const expectOpen = async (...names: string[]) => {
    for (const name of names) await expect(tab(name)).toBeVisible();
  };
  const expectClosed = async (...names: string[]) => {
    for (const name of names) await expect(tab(name)).toHaveCount(0);
  };
  const actions = async (name: string) => {
    await tab(name).click({ button: 'right' });
  };
  const close = async (name: string) => {
    await tab(name)
      .getByRole('button', { name: `Close ${name}`, exact: true })
      .click();
  };
  return {
    tablist,
    tabs,
    tab,
    current,
    menu,
    listed,
    recent,
    showMenu,
    expectOpen,
    expectClosed,
    actions,
    close,
  };
}

export async function toast(page: Page, text: string | RegExp) {
  await expect(page.getByText(text).first()).toBeVisible();
}

export type BoardElement = {
  id: string;
  type: string;
  layerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  props?: unknown;
  data?: Record<string, unknown>;
};

export type BoardHandle = {
  elements: {
    query(options?: { includeHidden?: boolean }): BoardElement[];
    get(id: string): BoardElement | undefined;
    create(input: unknown): string;
    update(id: string, patch: unknown): void;
    delete(ids: readonly string[]): void;
  };
  layers: {
    list(): { id: string; name: string; parentId?: string }[];
    create(options: { name: string; parentId: string }): string;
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
  io: { exportDocument(): unknown; stringify(file: unknown): string };
  snapping: { gridActive(): boolean };
};

export type BoardWindow = Window & { __fumbleBoard: BoardHandle };

export const boardElementIds = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as BoardWindow).__fumbleBoard.elements
      .query({ includeHidden: true })
      .map((element) => element.id)
      .sort((left: string, right: string) => left.localeCompare(right)),
  );

export const boardElements = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as BoardWindow).__fumbleBoard.elements.query({ includeHidden: true }),
  );

export const unique = (name: string) => `${name} ${crypto.randomUUID().slice(0, 8)}`;

export async function registerAccount(page: Page, name = 'Tester') {
  await page.goto('/login');
  const password = 'a-long-password';
  const { status } = await api(page, 'POST', '/api/auth/register', {
    name,
    email: `${crypto.randomUUID()}@example.com`,
    password,
    confirmPassword: password,
  });
  expect(status).toBe(201);
}

export async function createAccountRoom(page: Page, name: string, nextGameAt?: string) {
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms = await apiJson<{ id: string; name: string }[]>(page, 'GET', '/api/account/rooms');
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error(`room ${name} missing`);
  if (nextGameAt) {
    const { status } = await api(page, 'PATCH', `/api/account/rooms/${room.id}`, {
      name,
      nextGameAt,
    });
    expect(status).toBe(204);
  }
  return room;
}

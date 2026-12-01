import { expect, type Page, test } from '@playwright/test';

async function api(page: Page, method: string, path: string, body?: unknown) {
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

const token = (name: string) => ({
  name,
  image: null,
  crop: { x: 0.5, y: 0.5, zoom: 1 },
  ringColor: '#bd425b',
  ringWidth: 10,
  playerId: null,
  width: 1,
  height: 1,
});

async function openTokens(page: Page) {
  await page.goto('/login');
  expect(
    (await api(page, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin' }))
      .status,
  ).toBe(204);
  const name = `Tokens ${crypto.randomUUID()}`;
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms: { id: string; name: string; ownerId: string }[] = JSON.parse(
    (await api(page, 'GET', '/api/account/rooms')).text,
  );
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error('room missing');
  expect((await api(page, 'POST', `/api/rooms/${room.id}/join`, { id: room.ownerId })).status).toBe(
    204,
  );
  for (const tokenName of ['Goblin', 'Ogre']) {
    expect(
      (
        await api(page, 'POST', `/api/rooms/${room.id}/tokens`, {
          name: tokenName,
          token: token(tokenName),
        })
      ).status,
    ).toBe(200);
  }
  await page.goto(`/room/${room.id}`);
  await page.getByRole('button', { name: 'Tokens', exact: true }).first().click();
}

const tree = (page: Page) => page.getByRole('tree', { name: 'Tokens', exact: true });
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });
const names = async (page: Page) =>
  (await tree(page).getByRole('treeitem').allInnerTexts()).map((text) => text.trim());

test('tokens explorer: create folder, cut and paste, copy and paste, delete and undo', async ({
  page,
}) => {
  await openTokens(page);
  await expect(row(page, 'Goblin')).toBeVisible();

  await tree(page).click({ button: 'right', position: { x: 5, y: 300 } });
  await page.getByRole('menuitem', { name: 'New folder' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill('Monsters');
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await expect.poll(() => names(page)).toEqual(['Monsters', 'Goblin', 'Ogre']);

  await row(page, 'Ogre').click();
  await row(page, 'Ogre').press('ControlOrMeta+x');
  await row(page, 'Monsters').click();
  await row(page, 'Monsters').press('ControlOrMeta+v');
  await expect(row(page, 'Monsters')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 'Ogre')).toHaveAttribute('aria-level', '2');

  await row(page, 'Goblin').click();
  await row(page, 'Goblin').press('ControlOrMeta+c');
  await row(page, 'Goblin').press('ControlOrMeta+v');
  await expect(row(page, 'Goblin copy')).toBeVisible();

  await row(page, 'Goblin copy').click();
  await row(page, 'Goblin copy').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Goblin copy')).toHaveCount(0);
  await tree(page).getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row(page, 'Goblin copy')).toBeVisible();
});

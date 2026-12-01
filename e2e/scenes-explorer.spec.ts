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

async function openScenes(page: Page) {
  await page.goto('/login');
  expect(
    (await api(page, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin' }))
      .status,
  ).toBe(204);
  const name = `Scenes ${crypto.randomUUID()}`;
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms: { id: string; name: string; ownerId: string }[] = JSON.parse(
    (await api(page, 'GET', '/api/account/rooms')).text,
  );
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error('room missing');
  expect((await api(page, 'POST', `/api/rooms/${room.id}/join`, { id: room.ownerId })).status).toBe(
    204,
  );
  await page.goto(`/room/${room.id}`);
  const tree = page.getByRole('tree', { name: 'Scenes', exact: true });
  if (!(await tree.isVisible())) {
    await page.getByRole('button', { name: 'Scenes', exact: true }).first().click();
  }
}

const tree = (page: Page) => page.getByRole('tree', { name: 'Scenes', exact: true });
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });

async function create(page: Page, kind: 'New scene...' | 'New folder...', name: string) {
  await tree(page).click({ button: 'right', position: { x: 5, y: 200 } });
  await page.getByRole('menuitem', { name: kind }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill(name);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await expect(row(page, name)).toBeVisible();
}

test('scenes explorer: create, cut and paste, delete and undo', async ({ page }) => {
  await openScenes(page);
  await create(page, 'New folder...', 'Dungeon');
  await create(page, 'New scene...', 'Crypt');

  await row(page, 'Crypt').click();
  await row(page, 'Crypt').press('ControlOrMeta+x');
  await row(page, 'Dungeon').click();
  await row(page, 'Dungeon').press('ControlOrMeta+v');
  await expect(row(page, 'Crypt')).toHaveAttribute('aria-level', '2');

  await row(page, 'Dungeon').click();
  await row(page, 'Dungeon').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Dungeon')).toHaveCount(0);
  await tree(page).getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row(page, 'Dungeon')).toBeVisible();
});

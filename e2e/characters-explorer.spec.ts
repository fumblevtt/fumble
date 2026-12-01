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

async function openCharacters(page: Page) {
  await page.goto('/login');
  expect(
    (await api(page, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin' }))
      .status,
  ).toBe(204);
  const name = `Characters ${crypto.randomUUID()}`;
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
  await page.getByRole('button', { name: 'Characters', exact: true }).first().click();
  return { roomId: room.id };
}

const tree = (page: Page) => page.getByRole('tree', { name: 'Characters', exact: true });
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });
const names = async (page: Page) =>
  (await tree(page).getByRole('treeitem').allInnerTexts()).map((text) => text.trim());

async function createFolder(page: Page, name: string) {
  await tree(page).click({ button: 'right', position: { x: 5, y: 200 } });
  await page.getByRole('menuitem', { name: 'New folder' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill(name);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await expect(row(page, name)).toBeVisible();
}

test('characters explorer: create, copy and paste, delete and undo', async ({ page }) => {
  await openCharacters(page);
  await createFolder(page, 'Party');
  await createFolder(page, 'Villains');
  expect(await names(page)).toEqual(['Party', 'Villains']);

  await row(page, 'Party').click();
  await row(page, 'Party').press('ControlOrMeta+c');
  await row(page, 'Party').press('ControlOrMeta+v');
  await expect(row(page, 'Party copy')).toBeVisible();

  await row(page, 'Villains').click();
  await row(page, 'Villains').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Villains')).toHaveCount(0);
  await tree(page).getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row(page, 'Villains')).toBeVisible();
  await expect.poll(() => names(page)).toEqual(['Party', 'Party copy', 'Villains']);
});

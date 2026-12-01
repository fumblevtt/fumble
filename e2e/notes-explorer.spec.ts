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

async function openNotes(page: Page) {
  await page.goto('/login');
  expect(
    (await api(page, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin' }))
      .status,
  ).toBe(204);
  const name = `Notes ${crypto.randomUUID()}`;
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
  await page.getByRole('button', { name: 'Notes', exact: true }).first().click();
  return { roomId: room.id };
}

const tree = (page: Page) => page.getByRole('tree', { name: 'Notes', exact: true });
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });
const names = async (page: Page) =>
  (await tree(page).getByRole('treeitem').allInnerTexts()).map((text) => text.trim());

async function create(page: Page, kind: 'New note...' | 'New folder...', name: string) {
  await tree(page).click({ button: 'right', position: { x: 5, y: 200 } });
  await page.getByRole('menuitem', { name: kind }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill(name);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await expect(row(page, name)).toBeVisible();
}

test('notes explorer: create, rename, multi-select, clipboard, drag, delete and undo', async ({
  page,
}) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await create(page, 'New note...', 'Gods');
  await create(page, 'New note...', 'Places');
  expect(await names(page)).toEqual(['Lore', 'Gods', 'Places']);

  await row(page, 'Gods').click();
  await row(page, 'Gods').press('F2');
  const rename = tree(page).getByRole('textbox');
  await rename.fill('Deities');
  await rename.press('Enter');
  await expect(rename).toHaveCount(0);
  await expect(row(page, 'Deities')).toBeVisible();

  await row(page, 'Deities').click();
  await row(page, 'Places').click({ modifiers: ['ControlOrMeta'] });
  await row(page, 'Places').press('ControlOrMeta+x');
  await row(page, 'Lore').click();
  await row(page, 'Lore').press('ControlOrMeta+v');
  await expect(row(page, 'Lore')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => names(page)).toEqual(['Lore', 'Deities', 'Places']);
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '2');

  await row(page, 'Lore').press('ControlOrMeta+z');
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '1');
  await row(page, 'Lore').press('ControlOrMeta+y');
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '2');

  await row(page, 'Deities').click();
  await row(page, 'Deities').press('ControlOrMeta+c');
  await row(page, 'Deities').press('ControlOrMeta+v');
  await expect(row(page, 'Deities copy')).toBeVisible();

  await row(page, 'Deities copy').dragTo(tree(page), { targetPosition: { x: 5, y: 300 } });
  await expect(row(page, 'Deities copy')).toHaveAttribute('aria-level', '1');

  await row(page, 'Lore').click();
  await row(page, 'Lore').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Lore')).toHaveCount(0);
  await tree(page).getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row(page, 'Lore')).toBeVisible();
  await row(page, 'Lore').click();
  await expect.poll(() => names(page)).toEqual(['Lore', 'Deities', 'Places', 'Deities copy']);
});

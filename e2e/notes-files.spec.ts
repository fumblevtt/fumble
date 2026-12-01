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
  const name = `Note files ${crypto.randomUUID()}`;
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
}

const tree = (page: Page) => page.getByRole('tree', { name: 'Notes', exact: true });
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });

async function create(page: Page, kind: 'New note...' | 'New folder...', name: string) {
  await tree(page).click({ button: 'right', position: { x: 5, y: 200 } });
  await page.getByRole('menuitem', { name: kind }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill(name);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await expect(row(page, name)).toBeVisible();
}

test('notes: text files are created inline, open in the editor and can be dropped in', async ({
  page,
}) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Scripts');
  await create(page, 'New note...', 'script.lua');
  await expect(page.locator('.cm-editor')).toBeVisible();
  await page.locator('.cm-content').click();
  await page.keyboard.type('print("hi")');
  await expect(page.locator('.cm-content')).toContainText('print("hi")');
  await expect(page.getByRole('button', { name: 'Reading view' })).toHaveCount(0);

  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['return 1\n'], 'dropped.lua', { type: 'text/plain' }));
    return data;
  });
  await row(page, 'Scripts').dispatchEvent('dragover', { dataTransfer: transfer });
  await row(page, 'Scripts').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(row(page, 'Scripts')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 'dropped.lua')).toBeVisible();
  await expect(row(page, 'dropped.lua')).toHaveAttribute('aria-level', '2');

  await row(page, 'dropped.lua').click();
  await row(page, 'dropped.lua').press('ControlOrMeta+z');
  await expect(row(page, 'dropped.lua')).toHaveCount(0);
});

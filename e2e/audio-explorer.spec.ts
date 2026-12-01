import { expect, type Page, test } from '@playwright/test';

const MP3 = [0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64, 0, 0];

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

async function uploadTrack(page: Page, roomId: string, fileName: string) {
  return page.evaluate(
    async ([roomId, fileName, bytes]) => {
      const form = new FormData();
      form.append('file', new File([new Uint8Array([...bytes, 7, 7, 7, 7])], fileName));
      const response = await fetch(`/api/rooms/${roomId}/audio`, { method: 'POST', body: form });
      return response.status;
    },
    [roomId, fileName, MP3] as const,
  );
}

async function openAudio(page: Page) {
  await page.goto('/login');
  expect(
    (await api(page, 'POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin' }))
      .status,
  ).toBe(204);
  const name = `Audio ${crypto.randomUUID()}`;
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
  await page.getByRole('button', { name: 'Audio', exact: true }).first().click();
  return { roomId: room.id };
}

const tree = (page: Page) => page.getByRole('tree', { name: 'Audio', exact: true });
const row = (page: Page, name: string) =>
  tree(page).getByRole('treeitem').filter({ hasText: name }).first();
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

test('audio explorer: create folder, cut and paste a track, delete and undo', async ({ page }) => {
  const { roomId } = await openAudio(page);
  await createFolder(page, 'Taverns');
  expect(await uploadTrack(page, roomId, 'Night.mp3')).toBe(200);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(row(page, 'Night')).toBeVisible();
  expect(await names(page)).toEqual(['Taverns', 'Night']);

  await row(page, 'Night').click();
  await row(page, 'Night').press('ControlOrMeta+x');
  await row(page, 'Taverns').click();
  await row(page, 'Taverns').press('ControlOrMeta+v');
  await expect(row(page, 'Taverns')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 'Night')).toHaveAttribute('aria-level', '2');

  await row(page, 'Taverns').press('ControlOrMeta+z');
  await expect(row(page, 'Night')).toHaveAttribute('aria-level', '1');

  await row(page, 'Night').click();
  await row(page, 'Night').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Night')).toHaveCount(0);
  await tree(page).getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row(page, 'Night')).toBeVisible();
});

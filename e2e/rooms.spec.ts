import { apiJson, createRoom, expect, login, openPanel, test } from './fixtures';

type RoomSummary = { id: string; name: string; description?: string | null };

test('creates a room in the lobby and opens it', async ({ page }) => {
  await login(page);
  await page.goto('/');
  const name = `Campaign ${crypto.randomUUID()}`;
  await page.getByRole('button', { name: 'New room' }).click();
  const dialog = page.getByRole('dialog', { name: 'New room' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByRole('textbox', { name: 'Description' }).fill('Into the crypt');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);

  const card = page.getByRole('group', { name: `Open ${name}` });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByText('Into the crypt')).toBeVisible();
  await page.getByRole('group', { name: 'Join as Game Master' }).click();
  await page.locator('.fumble-board canvas').first().waitFor();
  await openPanel(page, 'Scenes');
  await expect(page.getByRole('tree', { name: 'Scenes' }).getByRole('treeitem')).toHaveCount(1);
});

test('searches rooms by name', async ({ page }) => {
  await login(page);
  const first = await createRoom(page, 'Alpha');
  const second = await createRoom(page, 'Beta');
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search rooms' }).fill(first.name);
  await expect(page.getByRole('group', { name: `Open ${first.name}` })).toBeVisible();
  await expect(page.getByRole('group', { name: `Open ${second.name}` })).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Search rooms' }).fill('no room is called this');
  await expect(page.getByText('No rooms match "no room is called this"')).toBeVisible();
});

test('edits a room from its menu', async ({ page }) => {
  await login(page);
  const room = await createRoom(page, 'Before');
  await page.goto('/');
  await page.getByRole('button', { name: `More options for ${room.name}` }).click();
  await page.getByRole('menuitem', { name: 'Edit room' }).click();
  const dialog = page.getByRole('dialog');
  const renamed = `After ${crypto.randomUUID()}`;
  await dialog.getByRole('textbox', { name: 'Name' }).fill(renamed);
  await dialog.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('group', { name: `Open ${renamed}` })).toBeVisible();

  const rooms = await apiJson<RoomSummary[]>(page, 'GET', '/api/account/rooms');
  expect(rooms.find((candidate) => candidate.id === room.roomId)?.name).toBe(renamed);
});

test('deletes a room from its menu after confirming', async ({ page }) => {
  await login(page);
  const room = await createRoom(page, 'Doomed');
  await page.goto('/');
  await page.getByRole('button', { name: `More options for ${room.name}` }).click();
  await page.getByRole('menuitem', { name: 'Delete room' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Delete/ })
    .click();
  await expect(page.getByRole('group', { name: `Open ${room.name}` })).toHaveCount(0);

  const rooms = await apiJson<RoomSummary[]>(page, 'GET', '/api/account/rooms');
  expect(rooms.some((candidate) => candidate.id === room.roomId)).toBe(false);
});

test('leaving a room returns to its join page, and the breadcrumb to the lobby', async ({
  page,
}) => {
  await login(page);
  const room = await createRoom(page, 'Leave');
  await page.goto(`/room/${room.roomId}`);
  await page.getByRole('button', { name: 'Leave room' }).click();
  await expect(page.getByRole('heading', { name: room.name, level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Join as Game Master' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Rooms' })
    .click();
  await expect(page.getByRole('heading', { name: /^Rooms/, level: 1 })).toBeVisible();
});

test('an unknown room sends you back to the lobby', async ({ page }) => {
  await login(page);
  await page.goto(`/room/${crypto.randomUUID()}/join`);
  await expect(page.getByRole('heading', { name: /^Rooms/, level: 1 })).toBeVisible();
});

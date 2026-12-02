import { type Page, apiJson, createRoom, expect, login, openPanel, test, toast } from './fixtures';

type RoomSummary = { id: string; name: string; description?: string | null };

const card = (page: Page, name: string) => page.getByRole('group', { name: `Open ${name}` });

async function recordCardPresence(page: Page, name: string) {
  await page.evaluate((label) => {
    const history: boolean[] = [];
    Reflect.set(window, '__cardPresence', history);
    const record = () => {
      const present = document.querySelector(`[aria-label="${label}"]`) !== null;
      if (history.at(-1) !== present) history.push(present);
    };
    record();
    new MutationObserver(record).observe(document.body, { subtree: true, childList: true });
  }, `Open ${name}`);
  return () => page.evaluate(() => Reflect.get(window, '__cardPresence'));
}

/** Deletes from room management, at the end of General. */
async function deleteFromMenu(page: Page, name: string, confirm = true) {
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const manage = page.getByRole('dialog', { name: 'Room management' });
  await manage.getByRole('button', { name: 'Delete room…' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Delete room?' });
  await dialog.getByRole('button', { name: confirm ? 'Delete' : 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // Deleted, it closes; kept, it stays for more changes.
  if (confirm) await expect(manage).toHaveCount(0);
  else await manage.getByRole('button', { name: 'Close', exact: true }).last().click();
}

async function accountRooms(page: Page) {
  return apiJson<RoomSummary[]>(page, 'GET', '/api/account/rooms');
}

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
  await expect(card(page, name)).toHaveCount(1);

  await page.reload();
  await expect(card(page, name)).toHaveCount(1);
  await card(page, name).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByText('Into the crypt')).toBeVisible();
  await page.getByRole('button', { name: 'Join as Game Master' }).click();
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
  // One click: the card's edit button opens room management.
  await page.getByRole('button', { name: `Edit ${room.name}` }).click();
  const dialog = page.getByRole('dialog');
  const renamed = `After ${crypto.randomUUID()}`;
  await dialog.getByRole('textbox', { name: 'Name' }).fill(renamed);
  await dialog.getByRole('textbox', { name: 'Description' }).fill('A new chapter');
  await dialog.getByRole('button', { name: /^Save/ }).click();
  await expect(card(page, renamed)).toContainText('A new chapter');
  await expect(card(page, room.name)).toHaveCount(0);

  await page.reload();
  await expect(card(page, renamed)).toContainText('A new chapter');
  const saved = (await accountRooms(page)).find((candidate) => candidate.id === room.roomId);
  expect(saved).toMatchObject({ name: renamed, description: 'A new chapter' });
});

test('deletes a room from its menu and it stays gone', async ({ page }) => {
  await login(page);
  const kept = await createRoom(page, 'Kept');
  const room = await createRoom(page, 'Doomed');
  await page.goto('/');
  await expect(card(page, room.name)).toBeVisible();
  const presence = await recordCardPresence(page, room.name);

  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' && response.url().endsWith(`/rooms/${room.roomId}`),
  );
  await deleteFromMenu(page, room.name);
  expect((await deleted).status()).toBe(204);
  await expect(card(page, room.name)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await presence()).toEqual([true, false]);
  await expect(card(page, kept.name)).toBeVisible();

  await page.reload();
  await expect(card(page, kept.name)).toBeVisible();
  await expect(card(page, room.name)).toHaveCount(0);
  expect((await accountRooms(page)).some((candidate) => candidate.id === room.roomId)).toBe(false);
});

test('cancelling the delete dialog keeps the room', async ({ page }) => {
  await login(page);
  const room = await createRoom(page, 'Spared');
  await page.goto('/');
  await deleteFromMenu(page, room.name, false);
  await expect(card(page, room.name)).toBeVisible();
  expect((await accountRooms(page)).some((candidate) => candidate.id === room.roomId)).toBe(true);
});

test('a refused delete brings the room back and says why', async ({ page }) => {
  await login(page);
  const room = await createRoom(page, 'Stubborn');
  await page.goto('/');
  await page.route(`**/api/account/rooms/${room.roomId}`, (route) =>
    route.request().method() === 'DELETE'
      ? route.fulfill({ status: 500, json: { message: 'Disk on fire' } })
      : route.fallback(),
  );
  await deleteFromMenu(page, room.name);
  await toast(page, 'Could not delete the room');
  await toast(page, 'Disk on fire');
  await expect(card(page, room.name)).toBeVisible();
});

test('deleting a room on the administration page removes it from the lobby too', async ({
  page,
}) => {
  await login(page);
  const room = await createRoom(page, 'Admin doomed');
  await page.goto('/admin');
  await expect(card(page, room.name)).toBeVisible();
  const presence = await recordCardPresence(page, room.name);
  await deleteFromMenu(page, room.name);
  await expect(card(page, room.name)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await presence()).toEqual([true, false]);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'All rooms', level: 1 })).toBeVisible();
  await expect(card(page, room.name)).toHaveCount(0);
});

test('leaving a room returns to its join page, and the home link to the lobby', async ({
  page,
}) => {
  await login(page);
  const room = await createRoom(page, 'Leave');
  await page.goto(`/room/${room.roomId}`);
  await page.getByRole('button', { name: 'Leave room' }).click();
  await expect(page.getByRole('heading', { name: room.name, level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join as Game Master' })).toBeVisible();
  await page.getByRole('link', { name: 'FumbleVTT home' }).click();
  await expect(page.getByRole('heading', { name: 'All rooms', level: 1 })).toBeVisible();
});

test('an unknown room sends you back to the lobby', async ({ page }) => {
  await login(page);
  await page.goto(`/room/${crypto.randomUUID()}/join`);
  await expect(page.getByRole('heading', { name: 'All rooms', level: 1 })).toBeVisible();
});

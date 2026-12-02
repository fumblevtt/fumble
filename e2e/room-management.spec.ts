import {
  addUser,
  api,
  apiJson,
  expect,
  gamemaster,
  newPage,
  openPanel,
  player,
  test,
} from './fixtures';

type RoomUser = { id: string; name: string; permission: string };

test('adds a user in room management and saves', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Users');
  const { page } = gm;
  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('button', { name: 'Add user' }).click();
  const names = dialog.getByRole('textbox', { name: 'Name' });
  await names.last().fill('Carol');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);

  const users = await apiJson<RoomUser[]>(page, 'GET', `/api/rooms/${gm.roomId}/users`);
  expect(users.map((user) => user.name)).toContain('Carol');
});

test('refuses to save without a gamemaster', async ({ browser }) => {
  const gm = await gamemaster(browser, 'No GM');
  const { page } = gm;
  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('combobox', { name: 'Role' }).first().click();
  await page.getByRole('option', { name: /^Player/ }).click();
  await expect(dialog.getByText('At least one user must be a gamemaster.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeDisabled();
});

test('players join through the invite link by picking their name', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Invite');
  await addUser(gm, 'Dana');
  const link = (await api(gm.page, 'GET', `/api/rooms/${gm.roomId}/invite`)).text;
  const page = await newPage(browser);
  await page.goto(link);
  await page.getByRole('button', { name: 'Join as Dana' }).click();
  await page.locator('.fumble-board canvas').first().waitFor();
  await expect(gm.page.getByRole('list', { name: 'Online players' })).toContainText('D');
});

test('a user with a password needs it to join', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Password');
  const { page } = gm;
  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('button', { name: 'Add user' }).click();
  await dialog.getByRole('textbox', { name: 'Name' }).last().fill('Eve');
  await dialog.getByRole('textbox', { name: 'Password' }).last().fill('open sesame');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);

  const link = (await api(page, 'GET', `/api/rooms/${gm.roomId}/invite`)).text;
  const guest = await newPage(browser);
  await guest.goto(link);
  await guest.getByRole('button', { name: 'Join as Eve' }).click();
  const join = guest.getByRole('form', { name: 'Join as Eve' });
  await join.getByRole('textbox', { name: 'Password for Eve' }).fill('wrong');
  await join.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(join.getByRole('alert')).toHaveText('Wrong password');
  await join.getByRole('textbox', { name: 'Password for Eve' }).fill('open sesame');
  await join.getByRole('button', { name: 'Join', exact: true }).click();
  await guest.locator('.fumble-board canvas').first().waitFor();
});

test('players do not get gamemaster tools', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Roles');
  const alice = await player(browser, gm, 'Alice');
  await expect(alice.page.getByRole('button', { name: 'Room management' })).toHaveCount(0);
  await expect(alice.page.locator('[data-drawer-panel="tokens"]')).toHaveCount(0);
  await expect(alice.page.locator('[data-drawer-panel="audio"]')).toHaveCount(0);
  await openPanel(alice.page, 'Notes');
  await expect(alice.page.getByRole('tree', { name: 'Notes' })).toBeVisible();
});

test('turning off chat for players removes their message input', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Permissions');
  const alice = await player(browser, gm, 'Alice');
  await openPanel(alice.page, 'Chat');
  const input = alice.page.getByRole('combobox', { name: 'Message' });
  await expect(input).toBeEnabled();

  await gm.page.getByRole('button', { name: 'Room management' }).click();
  const dialog = gm.page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Permissions' }).click();
  const box = dialog.getByRole('checkbox', { name: 'Chat: Player' });
  await expect(box).toBeChecked();
  await box.click();
  await expect(box).not.toBeChecked();
  await expect(input).toHaveCount(0);
  await box.click();
  await expect(input).toBeEnabled();
});

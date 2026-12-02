import {
  apiJson,
  expect,
  gamemaster,
  gamemasterOn,
  login,
  type Page,
  player,
  registerAccount,
  test,
} from './fixtures';

/** The menu behind the sidebar's Settings button: room profile, preferences, account. */
async function openSettingsMenu(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  return page.getByRole('menu');
}

async function choose(page: Page, preference: RegExp, option: string) {
  await (await openSettingsMenu(page)).getByRole('menuitem', { name: preference }).click();
  await page.getByRole('menuitemradio', { name: option }).click();
}

test('an alias is shown to the others in the room', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Alias');
  const alice = await player(browser, gm, 'Alice');
  await (
    await openSettingsMenu(alice.page)
  )
    .getByRole('menuitem', { name: 'Edit room profile…' })
    .click();
  const dialog = alice.page.getByRole('dialog', { name: 'Room profile' });
  await dialog.getByRole('textbox', { name: 'Alias' }).fill('Lady Ashwood');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    gm.page
      .getByRole('list', { name: 'Online players' })
      .getByRole('img', { name: 'Lady Ashwood' }),
  ).toBeVisible();
});

test('switching the language translates the interface', async ({ page }) => {
  await gamemasterOn(page, 'Language');
  await choose(page, /Language/, 'Deutsch');
  await expect(page.getByRole('button', { name: 'Einstellungen', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Einstellungen', exact: true })).toBeVisible();
});

test('the dark theme applies to the whole page', async ({ page }) => {
  await gamemasterOn(page, 'Theme');
  await choose(page, /Theme/, 'Dark');
  const background = () =>
    page.evaluate(() => {
      const [red = 255, green = 255, blue = 255] = (
        getComputedStyle(
          document.querySelector('.fui-FluentProvider') ?? document.body,
        ).backgroundColor.match(/\d+/g) ?? []
      ).map(Number);
      return (red + green + blue) / 3;
    });
  await expect.poll(background).toBeLessThan(80);
});

test('preferences in the header menu survive a reload', async ({ page }) => {
  await login(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('menuitem', { name: /Time format/ }).click();
  await page.getByRole('menuitemradio', { name: '12-hour' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('menuitem', { name: /Time format/ }).click();
  await expect(page.getByRole('menuitemradio', { name: '12-hour' })).toBeChecked();
});

test('the date format can be changed without leaving the room', async ({ page }) => {
  await gamemasterOn(page, 'Formats');
  await choose(page, /Date format/, 'YYYY-MM-DD');
  await page.keyboard.press('Escape');
  await page.reload();
  await (await openSettingsMenu(page)).getByRole('menuitem', { name: /Date format/ }).click();
  await expect(page.getByRole('menuitemradio', { name: 'YYYY-MM-DD' })).toBeChecked();
});

test('your own avatar in the room opens the same menu', async ({ page }) => {
  await gamemasterOn(page, 'Avatar');
  await page.getByRole('list', { name: 'Online players' }).getByRole('button').click();
  await expect(page.getByRole('menuitem', { name: 'Edit room profile…' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Time format/ })).toBeVisible();
});

test('anyone can change their name in the account dialog', async ({ page }) => {
  await registerAccount(page, 'Before');
  await page.goto('/');
  await page.getByRole('button', { name: 'Before', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Account…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Account' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('After');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'After', exact: true })).toBeVisible();
});

test('a new password needs the current one', async ({ page }) => {
  await registerAccount(page, 'Mover');
  await page.goto('/');
  await page.getByRole('button', { name: 'Mover', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Account…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Account' });
  await expect(dialog.getByRole('textbox', { name: 'Email' })).toHaveCount(0);
  await dialog.getByLabel('New password').fill('another-long-password');
  await dialog.getByLabel('Confirm password').fill('another-long-password');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Please enter your current password.')).toBeVisible();
  await dialog.getByLabel('Current password').fill('wrong');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Wrong current password.')).toBeVisible();
});

test('administrators see every room in the administration page', async ({ page }) => {
  const gm = await gamemasterOn(page, 'Listed');
  const rooms = await apiJson<{ id: string; name: string }[]>(page, 'GET', '/api/account/rooms');
  const name = rooms.find((room) => room.id === gm.roomId)?.name ?? '';
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'All rooms' })).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
});

import { apiJson, expect, gamemaster, gamemasterOn, login, player, test } from './fixtures';

test('an alias is shown to the others in the room', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Alias');
  const alice = await player(browser, gm, 'Alice');
  await alice.page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = alice.page.getByRole('dialog', { name: 'Settings' });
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
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Deutsch' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Einstellungen', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Einstellungen', exact: true })).toBeVisible();
});

test('the dark theme applies to the whole page', async ({ page }) => {
  await gamemasterOn(page, 'Theme');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('radio', { name: 'Dark' }).check();
  await dialog.getByRole('button', { name: 'Save' }).click();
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

test('administrators see every room in the administration page', async ({ page }) => {
  const gm = await gamemasterOn(page, 'Listed');
  const rooms = await apiJson<{ id: string; name: string }[]>(page, 'GET', '/api/account/rooms');
  const name = rooms.find((room) => room.id === gm.roomId)?.name ?? '';
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'All rooms' })).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
});

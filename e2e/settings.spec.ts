import {
  api,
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
import { OIDC_USER_COOKIE, type OidcUser } from './oidc';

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
  await openSettingsMenu(alice.page);
  await expect(alice.page.getByText('Played by Alice', { exact: true })).toBeVisible();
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

test('the account dialog opens from the room menu too', async ({ page }) => {
  await gamemasterOn(page, 'Account');
  await (await openSettingsMenu(page)).getByRole('menuitem', { name: 'Account…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Account' });
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Admin');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
});

test('the room menu leaves the room', async ({ page }) => {
  const { roomId } = await gamemasterOn(page, 'Leave');
  await (await openSettingsMenu(page)).getByRole('menuitem', { name: 'Leave room' }).click();
  await expect(page).toHaveURL(new RegExp(`/room/${roomId}/join$`));
});

test('a viewer has no room profile to edit and no account in the menu', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Viewer');
  const vera = await player(browser, gm, 'Vera', 'Viewer');
  const menu = await openSettingsMenu(vera.page);
  await expect(menu.getByRole('menuitem', { name: /Theme/ })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Edit room profile…' })).toHaveCount(0);
  // Joined by invite link, without signing in: there is no account to edit.
  await expect(menu.getByRole('menuitem', { name: 'Account…' })).toHaveCount(0);
});

test('a changed password is the one that signs in', async ({ page }) => {
  const email = `${crypto.randomUUID()}@example.com`;
  const oldPassword = 'a-long-password';
  const newPassword = 'another-long-password';
  await page.goto('/login');
  const registered = await api(page, 'POST', '/api/auth/register', {
    name: 'Changer',
    email,
    password: oldPassword,
    confirmPassword: oldPassword,
  });
  expect(registered.status).toBe(201);
  await page.goto('/');
  await page.getByRole('button', { name: 'Changer', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Account…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Account' });
  await dialog.getByLabel('New password').fill(newPassword);
  await dialog.getByLabel('Confirm password').fill(newPassword);
  await dialog.getByLabel('Current password').fill(oldPassword);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);

  expect(
    (await api(page, 'POST', '/api/auth/login', { email, password: oldPassword })).status,
  ).toBe(401);
  expect(
    (await api(page, 'POST', '/api/auth/login', { email, password: newPassword })).status,
  ).toBe(204);
});

test('an OIDC account can change its name, not its email, and keeps it', async ({
  page,
  context,
}) => {
  const id = crypto.randomUUID();
  const user: OidcUser = { sub: id, email: `${id}@sso.example.com`, name: 'Olivia Oidc' };
  await context.addCookies([
    {
      name: OIDC_USER_COOKIE,
      value: Buffer.from(JSON.stringify(user)).toString('base64url'),
      domain: 'localhost',
      path: '/',
    },
  ]);
  const signIn = async () => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Continue with E2E sign-on' }).click();
    await expect(page).toHaveURL(/\/$/);
  };

  await signIn();
  await page.getByRole('button', { name: 'Olivia Oidc', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Account…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Account' });
  await expect(dialog.getByText(user.email)).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(1);
  await expect(dialog.getByLabel('New password')).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Liv');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Liv', exact: true })).toBeVisible();

  // Signing in again does not bring back the provider's name.
  await page.getByRole('button', { name: 'Liv', exact: true }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Liv', exact: true })).toHaveCount(0);
  await signIn();
  await expect(page.getByRole('button', { name: 'Liv', exact: true })).toBeVisible();
});

test('administrators see every room in the administration page', async ({ page }) => {
  const gm = await gamemasterOn(page, 'Listed');
  const rooms = await apiJson<{ id: string; name: string }[]>(page, 'GET', '/api/account/rooms');
  const name = rooms.find((room) => room.id === gm.roomId)?.name ?? '';
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'All rooms' })).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
});

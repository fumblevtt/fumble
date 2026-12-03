import path from 'node:path';
import type { Browser } from '@playwright/test';
import {
  type Locator,
  type Page,
  api,
  apiJson,
  expect,
  newPage,
  openRoom,
  registerAccount,
  test,
} from './fixtures';
import { DEVICES, expectCleanLayout } from './layout';

// Every page, dialog, menu, tooltip and toast outside the room, checked for layout glitches
// (`expectCleanLayout`) and saved to e2e/screenshots/<device>/ for review. The screenshots are not
// compared with reference images: they differ between machines.

/** The clock is frozen, so relative dates ("in 19 days") and calendars stay the same. */
const NOW = new Date('2030-12-02T12:00:00Z');
const NEXT_GAME = '2030-12-21T19:00:00Z';
const PASSWORD = 'open sesame';
const DESCRIPTION =
  'A storm has cut Blackwood Manor off from the village. The lights fail at midnight, the ' +
  'portraits in the long gallery have started to change, and somewhere below the cellar a ' +
  'bell keeps ringing. Bring a lantern, a sharp knife and someone you trust. Sessions run ' +
  'about four hours, with a short break halfway through.';
const MODULES = ['Combat tracker', 'Weather and seasons', 'Handouts with a very long title'].map(
  (title, index) => ({
    id: `module-${index}`,
    title,
    description: `What ${title.toLowerCase()} adds to a room, in one longer sentence.`,
    url: `https://example.com/fumble-modules/a/very/long/path/to/${index}/module.json`,
  }),
);
const PROVIDERS = {
  signUpEnabled: true,
  providers: [
    { id: 'google', name: 'Google' },
    { id: 'github', name: 'GitHub' },
    { id: 'microsoft', name: 'Microsoft' },
    { id: 'oidc', name: 'Company login' },
  ],
};
const PLAYERS = [
  'Alice',
  'Bob',
  'Cleo',
  'Dorian',
  'Edda',
  'Finn',
  'Greta',
  'Hugo',
  'Ilse',
  'Jasper',
  'Kira',
  'Lorenz',
];

type RoomUser = { id: string; name: string; permission: string };
type NewUser = { name: string; permission: string; password?: string };

async function createRoom(
  page: Page,
  name: string,
  details: { nextGameAt?: string; description?: string } = {},
) {
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms = await apiJson<{ id: string; name: string }[]>(page, 'GET', '/api/account/rooms');
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error(`room ${name} missing`);
  if (details.nextGameAt || details.description) {
    const { status } = await api(page, 'PATCH', `/api/account/rooms/${room.id}`, {
      name,
      ...details,
    });
    expect(status).toBe(204);
  }
  return room;
}

/** Adds users next to the room's gamemaster. */
async function addUsers(page: Page, roomId: string, users: NewUser[]) {
  const [gamemaster] = await apiJson<RoomUser[]>(page, 'GET', `/api/account/rooms/${roomId}/users`);
  if (!gamemaster) throw new Error('the room has no gamemaster');
  const { status } = await api(page, 'PATCH', `/api/account/rooms/${roomId}/users`, {
    users: [
      { id: gamemaster.id, name: gamemaster.name, permission: gamemaster.permission },
      ...users,
    ],
  });
  expect(status).toBeLessThan(300);
  return apiJson<RoomUser[]>(page, 'GET', `/api/account/rooms/${roomId}/users`);
}

/** Maria's room, opened by the invite link in `page`. */
async function openJoinPage(
  browser: Browser,
  page: Page,
  users: NewUser[],
  details: { nextGameAt?: string; description?: string } = { nextGameAt: NEXT_GAME },
) {
  const owner = await newPage(browser);
  await registerAccount(owner, 'Maria');
  const room = await createRoom(owner, 'The Haunting of Blackwood Manor', details);
  const roomUsers = await addUsers(owner, room.id, users);
  const link = (await api(owner, 'GET', `/api/account/rooms/${room.id}/invite`)).text;
  await registerAccount(page);
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Who are you playing as?' })).toBeVisible();
  return { room, link, roomUsers };
}

const seat = (page: Page, name: string) => page.getByRole('button', { name: `Join as ${name}` });

/** Room management, opened by the room card's edit button. */
async function openManagement(page: Page, name: string) {
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Hovers `target` and waits for the tooltip that names `text`. */
async function showTooltip(page: Page, target: Locator, text: string) {
  await target.hover();
  await expect(page.getByRole('tooltip').filter({ hasText: text })).toBeVisible();
}

for (const [device, viewport] of DEVICES) {
  test.describe(`screens on ${device}`, () => {
    test.use({ viewport, timezoneId: 'UTC', locale: 'en-US' });
    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(NOW);
    });

    const shot = async (page: Page, name: string, options: { animations?: 'allow' } = {}) => {
      await expectCleanLayout(page);
      await page.screenshot({
        path: path.join(test.info().project.testDir, 'screenshots', device, `${name}.png`),
        animations: 'disabled',
        caret: 'hide',
        ...options,
      });
    };

    test.describe('signed out', () => {
      test('welcome page', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Fumble virtual tabletop' })).toBeVisible();
        await shot(page, 'welcome');
      });

      test('login page and its errors', async ({ page }) => {
        await page.goto('/login');
        await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
        await shot(page, 'login');

        await page.getByRole('textbox', { name: 'Email' }).fill('nobody@test.invalid');
        await page.getByRole('textbox', { name: 'Password' }).fill('not the password');
        await page.getByRole('button', { name: 'Log in' }).click();
        await expect(page.getByText('Wrong email or password.')).toBeVisible();
        await shot(page, 'login-wrong-credentials');

        await page.goto('/login?error=email_in_use');
        await expect(page.locator('.fui-MessageBar')).toBeVisible();
        await shot(page, 'login-oauth-error');
      });

      test('register page and its errors', async ({ page }) => {
        await page.goto('/register');
        await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
        await shot(page, 'register');

        const name = page.getByRole('textbox', { name: 'Name' });
        await name.fill('x');
        await name.fill('');
        await name.blur();
        await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a-long-password');
        await page.getByRole('textbox', { name: 'Confirm password' }).fill('a-different-one');
        await expect(page.getByText('Please enter a name.')).toBeVisible();
        await expect(page.getByText('The passwords do not match.')).toBeVisible();
        await shot(page, 'register-invalid');
      });

      test('sign-in providers on login and register', async ({ page }) => {
        await page.route('**/api/auth/options', (route) => route.fulfill({ json: PROVIDERS }));
        await page.goto('/login');
        await expect(page.getByText('Continue with Google')).toBeVisible();
        await shot(page, 'login-providers');

        await page.goto('/register');
        await expect(page.getByText('Continue with Google')).toBeVisible();
        await shot(page, 'register-providers');
      });

      test('setup page and its errors', async ({ page }) => {
        // The test server is set up already: pretend it is not.
        await page.route('**/api/setup', (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({ json: { required: true } })
            : route.fulfill({ status: 403, json: {} }),
        );
        await page.goto('/setup');
        await expect(page.getByRole('button', { name: 'Create administrator' })).toBeVisible();
        await shot(page, 'setup');

        await page.getByRole('textbox', { name: 'Setup code' }).fill('wrong-code');
        await page.getByRole('textbox', { name: 'Name' }).fill('Admin');
        await page.getByRole('textbox', { name: 'Email' }).fill('admin@test.invalid');
        await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a-long-password');
        await page.getByRole('textbox', { name: 'Confirm password' }).fill('a-long-password');
        await page.getByRole('button', { name: 'Create administrator' }).click();
        await expect(page.getByText('Wrong setup code.')).toBeVisible();
        await shot(page, 'setup-wrong-code');

        await page.route('**/api/auth/options', (route) => route.fulfill({ json: PROVIDERS }));
        await page.reload();
        await expect(page.getByText('Continue with Google')).toBeVisible();
        await shot(page, 'setup-providers');
      });
    });

    test.describe('lobby', () => {
      test('empty lobby and the new room dialog', async ({ page }) => {
        await page.route('**/module-registry', (route) => route.fulfill({ json: MODULES }));
        await registerAccount(page);
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'No rooms yet' })).toBeVisible();
        await shot(page, 'lobby-empty');

        await page.getByRole('button', { name: 'Create your first room' }).click();
        const dialog = page.getByRole('dialog', { name: 'New room' });
        await expect(dialog).toBeVisible();
        await shot(page, 'new-room');

        const name = dialog.getByRole('textbox', { name: 'Name' });
        await name.fill('x');
        await name.fill('');
        await name.blur();
        await expect(dialog.getByText('Enter a name')).toBeVisible();
        await shot(page, 'new-room-invalid');

        await dialog.getByRole('tab', { name: 'Modules' }).click();
        await expect(dialog.getByText('Combat tracker', { exact: true })).toBeVisible();
        await shot(page, 'new-room-modules');
      });

      test('rooms, views, search and the account menu', async ({ page, browser }) => {
        const owner = await newPage(browser);
        await registerAccount(owner, 'Maria');
        await registerAccount(page);
        await createRoom(page, 'Curse of the Crimson Throne', {
          nextGameAt: NEXT_GAME,
          description: DESCRIPTION,
        });
        await createRoom(page, 'Tomb of the Serpent Kings');
        const theirs = await createRoom(owner, 'The Haunting of Blackwood Manor');
        const link = (await api(owner, 'GET', `/api/account/rooms/${theirs.id}/invite`)).text;
        expect((await api(page, 'POST', `/api${link}`)).status).toBe(200);

        await page.goto('/');
        await expect(
          page.getByRole('group', { name: 'Open Tomb of the Serpent Kings' }),
        ).toBeVisible();
        await shot(page, 'lobby');

        await page.getByRole('radio', { name: 'List view' }).click();
        // Phones show a list, wider screens a table: the screenshot waits for it to settle.
        await expect(page.getByRole('radio', { name: 'List view' })).toBeChecked();
        await shot(page, 'lobby-list');
        await page.getByRole('radio', { name: 'Grid view' }).click();

        await page.getByRole('searchbox', { name: 'Search rooms' }).fill('no such room');
        await expect(page.getByText('No rooms match "no such room"')).toBeVisible();
        await shot(page, 'lobby-no-matches');
        await page.getByRole('button', { name: 'Clear search' }).click();

        await page.getByRole('banner').getByRole('button', { name: 'Tester' }).click();
        await expect(page.getByRole('menuitem', { name: /^Theme/ })).toBeVisible();
        await shot(page, 'account-menu');

        await page.getByRole('menuitem', { name: /^Theme/ }).click();
        await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeVisible();
        await shot(page, 'account-menu-theme');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');

        await page.getByRole('banner').getByRole('button', { name: 'Tester' }).click();
        await page.getByRole('menuitem', { name: 'Account…' }).click();
        const account = page.getByRole('dialog', { name: 'Account' });
        await account.getByLabel('New password').fill('another-long-password');
        await account.getByLabel('Confirm password').fill('another-long-password');
        await account.getByRole('button', { name: 'Save' }).click();
        await expect(account.getByText('Please enter your current password.')).toBeVisible();
        await shot(page, 'account-dialog');
        await account.getByRole('button', { name: 'Cancel' }).click();
      });

      test('room actions, their dialogs and toast', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await registerAccount(page);
        const name = 'Curse of the Crimson Throne';
        await createRoom(page, name, { nextGameAt: NEXT_GAME });
        await page.goto('/');

        let dialog = await openManagement(page, name);
        await dialog.getByRole('button', { name: 'Copy invite link' }).click();
        // The toast is shot over the lobby: over the dialog it would cover its buttons.
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
        await expect(dialog).toHaveCount(0);
        await expect(
          page.locator('.fui-ToastTitle', { hasText: 'Invite link copied' }),
        ).toBeVisible();
        // The toast fades in: otherwise the screenshot settles on its first, invisible frames.
        await expect
          .poll(() =>
            page
              .locator('.fui-Toast')
              .evaluate((toast) => getComputedStyle(toast.parentElement ?? toast).opacity),
          )
          .toBe('1');
        // Fluent closes a toast when its timer animation ends; disabled animations would end it at once.
        await shot(page, 'toast-invite-copied', { animations: 'allow' });
        // On phones the toast would cover the dialog's buttons: close it.
        await page.locator('.fui-Toast').getByRole('button', { name: 'Dismiss' }).click();
        await expect(page.locator('.fui-Toast')).toHaveCount(0);

        dialog = await openManagement(page, name);
        await dialog.getByRole('button', { name: 'Go to today' }).scrollIntoViewIfNeeded();
        await shot(page, 'manage-next-session');

        await dialog.getByRole('button', { name: 'More invite link options' }).click();
        await page.getByRole('menuitem', { name: 'New invite link' }).click();
        const reset = page.getByRole('alertdialog', { name: 'Create a new invite link?' });
        await expect(reset).toBeVisible();
        await shot(page, 'reset-invite-dialog');
        await reset.getByRole('button', { name: 'Cancel' }).click();

        await dialog.getByRole('button', { name: 'Delete room…' }).scrollIntoViewIfNeeded();
        await shot(page, 'manage-delete-room');
        await dialog.getByRole('button', { name: 'Delete room…' }).click();
        const remove = page.getByRole('alertdialog', { name: 'Delete room?' });
        await expect(remove).toBeVisible();
        await shot(page, 'delete-dialog');
        await remove.getByRole('button', { name: 'Cancel' }).click();
      });

      test('room management tabs and tooltips', async ({ page }) => {
        await page.route('**/module-registry', (route) => route.fulfill({ json: MODULES }));
        await registerAccount(page);
        const name = 'Curse of the Crimson Throne';
        const room = await createRoom(page, name, { description: DESCRIPTION });
        await addUsers(page, room.id, [
          { name: 'Alice', permission: 'Player' },
          { name: 'Bob', permission: 'Player', password: PASSWORD },
          { name: 'Cleo', permission: 'Assistant' },
        ]);
        await page.goto('/');
        const dialog = await openManagement(page, name);
        await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue(name);
        await shot(page, 'manage-general');

        // The crop field with a picture, its frame made smaller and moved.
        await dialog.locator('input[type=file]').setInputFiles({
          name: 'cover.png',
          mimeType: 'image/png',
          buffer: await page
            .evaluate(async () => {
              const canvas = document.createElement('canvas');
              canvas.width = 1200;
              canvas.height = 800;
              const context = canvas.getContext('2d');
              const gradient = context?.createLinearGradient(0, 0, 1200, 800);
              gradient?.addColorStop(0, '#3b2f4a');
              gradient?.addColorStop(1, '#d9a77f');
              if (context && gradient) {
                context.fillStyle = gradient;
                context.fillRect(0, 0, 1200, 800);
              }
              const blob = await new Promise<Blob>((resolve) =>
                canvas.toBlob((made) => resolve(made as Blob), 'image/png'),
              );
              return [...new Uint8Array(await blob.arrayBuffer())];
            })
            .then((bytes) => Buffer.from(bytes)),
        });
        const frame = dialog.getByRole('group', { name: 'Visible part of the room image' });
        await expect(frame).toBeVisible();
        await frame.focus();
        await page.keyboard.press('+');
        await page.keyboard.press('+');
        await page.keyboard.press('ArrowRight');
        await shot(page, 'manage-general-image');
        await dialog.getByRole('button', { name: 'Discard' }).click();

        await dialog.getByRole('tab', { name: 'Users' }).click();
        await expect(dialog.getByRole('button', { name: 'Add user' })).toBeVisible();
        await shot(page, 'manage-users');

        const users = dialog.getByRole('group', { name: 'Users' }).getByRole('button');
        await showTooltip(
          page,
          dialog.getByLabel('Gamemasters should have a password'),
          'Gamemasters should have a password',
        );
        await shot(page, 'tooltip-gamemaster-password');
        // The gamemaster, Alice, Bob and Cleo, in that order.
        await users.nth(2).click();
        await showTooltip(
          page,
          dialog.getByRole('button', { name: 'Remove password' }),
          'Remove password',
        );
        await shot(page, 'tooltip-remove-password');
        await page.mouse.move(0, 0);
        await expect(page.getByRole('tooltip')).toHaveCount(0);

        await users.nth(1).click();
        await dialog.getByRole('button', { name: 'Remove from room' }).click();
        await expect(dialog.getByRole('button', { name: 'Keep Alice' })).toBeVisible();
        await shot(page, 'manage-users-removed');

        await dialog.getByRole('tab', { name: 'Permissions' }).click();
        await dialog.getByRole('checkbox', { name: 'Chat: Player' }).click();
        await expect(dialog.getByText('Unsaved changes in Users and Permissions')).toBeVisible();
        await shot(page, 'manage-permissions');

        await dialog.getByRole('tab', { name: 'Modules' }).click();
        await expect(dialog.getByText('Combat tracker', { exact: true })).toBeVisible();
        await shot(page, 'manage-modules');
        await dialog.getByRole('button', { name: 'Add module' }).click();
        await expect(page.getByRole('textbox', { name: 'Module' })).toBeVisible();
        await shot(page, 'manage-modules-add');
      });
    });

    test.describe('join page', () => {
      test('seats, description and password prompt', async ({ browser, page }) => {
        await openJoinPage(
          browser,
          page,
          [
            { name: 'Alice', permission: 'Player' },
            { name: 'Bob', permission: 'Player', password: PASSWORD },
          ],
          { nextGameAt: NEXT_GAME, description: DESCRIPTION },
        );
        await expect(page.getByRole('button', { name: 'Show more' })).toBeVisible();
        await shot(page, 'join');

        await page.getByRole('button', { name: 'Show more' }).click();
        await expect(page.getByRole('button', { name: 'Show less' })).toBeVisible();
        await shot(page, 'join-description-expanded');

        await seat(page, 'Bob').click();
        const prompt = page.getByRole('form', { name: 'Join as Bob' });
        const password = prompt.getByLabel('Password for Bob');
        await expect(password).toBeFocused();
        await shot(page, 'join-password');

        await password.fill('wrong');
        await password.press('Enter');
        await expect(prompt.getByRole('alert')).toHaveText('Wrong password');
        await shot(page, 'join-wrong-password');
      });

      test('many players and search', async ({ browser, page }) => {
        await openJoinPage(
          browser,
          page,
          PLAYERS.map((name) => ({ name, permission: 'Player' })),
        );
        const search = page.getByRole('searchbox', { name: 'Find your character' });
        await expect(search).toBeVisible();
        await shot(page, 'join-many-players');

        await search.fill('zz');
        await expect(page.getByText('No one matches "zz"')).toBeVisible();
        await shot(page, 'join-no-matches');
      });

      test('players playing now', async ({ browser, page }) => {
        const { room, link, roomUsers } = await openJoinPage(browser, page, [
          { name: 'Alice', permission: 'Player' },
          { name: 'Bob', permission: 'Player' },
        ]);
        const alice = roomUsers.find((user) => user.name === 'Alice');
        if (!alice) throw new Error('Alice missing');
        const other = await newPage(browser);
        await registerAccount(other, 'Alices player');
        expect((await api(other, 'POST', `/api${link}`)).status).toBe(200);
        expect(
          (await api(other, 'POST', `/api/rooms/${room.id}/join`, { id: alice.id })).status,
        ).toBe(204);
        await openRoom(other, room.id);

        await expect(page.getByRole('group', { name: '1 playing now' })).toBeVisible();
        await expect(seat(page, 'Alice')).toHaveCount(0);
        await shot(page, 'join-playing-now');
      });
    });
  });
}

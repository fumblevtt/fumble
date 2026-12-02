import type { Browser } from '@playwright/test';
import {
  type Page,
  api,
  apiJson,
  createAccountRoom,
  expect,
  newPage,
  registerAccount,
  test,
  unique,
} from './fixtures';
import { DEVICES, box, expectNoHorizontalOverflow, expectWithinViewport } from './layout';

const PASSWORD = 'open sesame';

type RoomUser = { id: string; name: string; permission: string };

/** A room by someone else with a free seat (Alice) and a password-protected one (Bob). */
async function openJoinPage(browser: Browser, page: Page) {
  const owner = await newPage(browser);
  await registerAccount(owner, 'Maria');
  const room = await createAccountRoom(
    owner,
    unique('Join'),
    new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
  );
  const [gamemaster] = await apiJson<RoomUser[]>(
    owner,
    'GET',
    `/api/account/rooms/${room.id}/users`,
  );
  if (!gamemaster) throw new Error('the room has no gamemaster');
  const { status } = await api(owner, 'PATCH', `/api/account/rooms/${room.id}/users`, {
    users: [
      { id: gamemaster.id, name: gamemaster.name, permission: gamemaster.permission },
      { name: 'Alice', permission: 'Player' },
      { name: 'Bob', permission: 'Player', password: PASSWORD },
    ],
  });
  expect(status).toBeLessThan(300);
  const link = (await api(owner, 'GET', `/api/account/rooms/${room.id}/invite`)).text;

  await registerAccount(page);
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Who are you playing as?' })).toBeVisible();
  return room;
}

const seat = (page: Page, name: string) => page.getByRole('button', { name: `Join as ${name}` });

/** Relative luminance of the text color, 0 (black) to 1 (white). */
const textLuminance = (page: Page) =>
  page.getByRole('heading', { level: 1 }).evaluate((heading) => {
    const [r = 0, g = 0, b = 0] = (getComputedStyle(heading).color.match(/\d+/g) ?? []).map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  });

for (const [device, viewport] of DEVICES) {
  test.describe(`join page on ${device}`, () => {
    test.use({ viewport });

    test('follows the chosen theme', async ({ browser, page }) => {
      // Runs on every load, so only the first one starts out light.
      await page.addInitScript(() => {
        if (!localStorage.getItem('THEME')) {
          localStorage.setItem('THEME', JSON.stringify({ state: { theme: 'light' }, version: 0 }));
        }
      });
      await openJoinPage(browser, page);
      expect(await textLuminance(page), 'dark text on a light page').toBeLessThan(0.3);

      await page.evaluate(() =>
        localStorage.setItem('THEME', JSON.stringify({ state: { theme: 'dark' }, version: 0 })),
      );
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await textLuminance(page), 'light text on a dark page').toBeGreaterThan(0.7);
    });

    test('keeps the page visible under the account menu', async ({ browser, page }) => {
      await openJoinPage(browser, page);
      await page.getByRole('banner').getByRole('button', { name: 'Tester' }).click();
      await expect(page.getByRole('menuitem', { name: /^Theme/ })).toBeVisible();

      // Below the menu, the page must still show: nothing may lie over it.
      const pageShows = await page.evaluate(() => {
        const below = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 40);
        return !!below && !!document.querySelector('main')?.contains(below);
      });
      expect(pageShows, 'nothing covers the page').toBe(true);
    });

    test('goes back to the rooms through the home link, without a breadcrumb', async ({
      browser,
      page,
    }) => {
      await openJoinPage(browser, page);
      await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);
      await page.getByRole('link', { name: 'FumbleVTT home' }).click();
      await expect(page).toHaveURL(/\/$/);
    });

    test('lays out every seat on screen', async ({ browser, page }) => {
      await openJoinPage(browser, page);
      for (const name of ['Game Master', 'Alice', 'Bob']) {
        await expectWithinViewport(page, seat(page, name));
      }
      await expectNoHorizontalOverflow(page);
    });

    test('a wrong password is answered once, in place, ready for the next try', async ({
      browser,
      page,
    }) => {
      const room = await openJoinPage(browser, page);
      let joins = 0;
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().endsWith(`/rooms/${room.id}/join`)) {
          joins += 1;
        }
      });

      await seat(page, 'Bob').click();
      const prompt = page.getByRole('form', { name: 'Join as Bob' });
      const password = prompt.getByLabel('Password for Bob');
      await expect(password).toBeFocused();
      await expectNoHorizontalOverflow(page);
      const cancel = prompt.getByRole('button', { name: 'Cancel' });
      const cancelBefore = await box(cancel);
      expect(cancelBefore.height, 'Cancel is easy to tap').toBeGreaterThanOrEqual(40);
      expect(cancelBefore.width, 'Cancel is easy to tap').toBeGreaterThanOrEqual(64);

      await password.fill('wrong');
      await password.press('Enter');
      await expect(prompt.getByRole('alert')).toHaveText('Wrong password');
      expect(joins, 'a wrong password is sent once').toBe(1);
      await expect(password).toHaveValue('');
      await expect(password).toBeFocused();
      expect(await box(cancel), 'the message does not move the prompt').toEqual(cancelBefore);

      await password.fill('w');
      await expect(prompt.getByRole('alert')).toHaveText('');
      await password.fill(PASSWORD);
      await password.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/room/${room.id}$`));
    });

    test('cancelling the password closes the prompt', async ({ browser, page }) => {
      await openJoinPage(browser, page);
      await seat(page, 'Bob').click();
      await expect(seat(page, 'Bob')).toHaveAttribute('aria-pressed', 'true');
      await page
        .getByRole('form', { name: 'Join as Bob' })
        .getByRole('button', { name: 'Cancel' })
        .click();
      await expect(page.getByRole('form', { name: 'Join as Bob' })).toHaveCount(0);
      await expect(seat(page, 'Bob')).toHaveAttribute('aria-pressed', 'false');
    });
  });
}

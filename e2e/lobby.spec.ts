import { type Page, api, apiJson, expect, newPage, test } from './fixtures';

const DESKTOP = { width: 1400, height: 900 };
const TABLET = { width: 768, height: 1024 };
const MOBILE = { width: 390, height: 844 };

type Locator = ReturnType<Page['locator']>;

const MODULES = ['Combat tracker', 'Weather and seasons', 'Handouts with a very long title'].map(
  (title, index) => ({
    id: `module-${index}`,
    title,
    description: `What ${title.toLowerCase()} adds to a room, in one longer sentence.`,
    url: `https://example.com/fumble-modules/a/very/long/path/to/${index}/module.json`,
  }),
);

type Room = { id: string; name: string };

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
const unique = (name: string) => `${name} ${crypto.randomUUID().slice(0, 8)}`;
const card = (page: Page, name: string) => page.getByRole('group', { name: `Open ${name}` });
const filter = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: new RegExp(`^${name}`) });

async function registerAccount(page: Page, name = 'Tester') {
  await page.goto('/login');
  const password = 'a-long-password';
  const { status } = await api(page, 'POST', '/api/auth/register', {
    name,
    email: `${crypto.randomUUID()}@example.com`,
    password,
    confirmPassword: password,
  });
  expect(status).toBe(201);
}

async function createRoom(page: Page, name: string, nextGameAt?: string) {
  expect((await api(page, 'POST', '/api/account/rooms', { name })).status).toBe(201);
  const rooms = await apiJson<Room[]>(page, 'GET', '/api/account/rooms');
  const room = rooms.find((candidate) => candidate.name === name);
  if (!room) throw new Error(`room ${name} missing`);
  if (nextGameAt) {
    const { status } = await api(page, 'PATCH', `/api/account/rooms/${room.id}`, {
      name,
      nextGameAt,
    });
    expect(status).toBe(204);
  }
  return room;
}

async function joinOthersRoom(page: Page, ownerPage: Page, name: string) {
  const room = await createRoom(ownerPage, name);
  const link = (await api(ownerPage, 'GET', `/api/account/rooms/${room.id}/invite`)).text;
  expect((await api(page, 'POST', `/api${link}`)).status).toBe(200);
  return room;
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const scrollsSideways = (element: Element) => {
      const { overflowX } = getComputedStyle(element);
      return (
        (overflowX === 'auto' || overflowX === 'scroll') &&
        element.scrollWidth > element.clientWidth + 1
      );
    };
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      elements: [...document.querySelectorAll('body *')]
        .filter(scrollsSideways)
        .map((element) => `${element.tagName}.${String(element.className).split(' ')[0]}`),
    };
  });
  expect(overflow.page, 'the page scrolls sideways').toBeLessThanOrEqual(0);
  expect(overflow.elements, 'these scroll sideways').toEqual([]);
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error(`${locator.toString()} is not visible`);
  return found;
}

async function expectNoOverlap(locators: Locator[]) {
  const boxes = await Promise.all(locators.map(box));
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b, j) => {
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      expect(apart, `${String(locators[i])} overlaps ${String(locators[i + j + 1])}`).toBe(true);
    }),
  );
}

/** The field's value, or its placeholder when empty, is not cut off. */
async function expectTextFits(locator: Locator) {
  const { text, needed, available } = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const text =
      element instanceof HTMLInputElement
        ? element.value || element.placeholder
        : (element.textContent ?? '');
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('no canvas');
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return {
      text,
      needed: context.measureText(text).width,
      available:
        element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    };
  });
  expect(needed, `"${text}" fits in ${locator.toString()}`).toBeLessThanOrEqual(available);
}

async function expectWithinViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('not visible');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
}

async function openRoomMenu(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `More options for ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

for (const [device, viewport] of [
  ['desktop', DESKTOP],
  ['tablet', TABLET],
  ['mobile', MOBILE],
] as const) {
  test.describe(`lobby on ${device}`, () => {
    test.use({ viewport });

    test('lays out the header and the sidebar without overlaps', async ({ page }) => {
      await registerAccount(page);
      const room = await createRoom(page, unique('Layout'), inDays(2));
      await page.goto('/');
      await expect(card(page, room.name)).toBeVisible();

      const header = page.getByRole('banner');
      await expectNoOverlap([
        header.getByRole('link', { name: 'FumbleVTT home' }),
        page.getByRole('searchbox', { name: 'Search rooms' }),
        header.getByRole('button', { name: 'Tester' }),
      ]);
      const sidebar = page.getByRole('navigation', { name: 'Rooms' });
      const upNext = page.getByRole('link', { name: /^Up next/ });
      if (device === 'mobile') {
        expect((await box(sidebar)).y, 'the filters sit above the rooms').toBeLessThan(
          (await box(upNext)).y,
        );
      } else {
        const side = await box(sidebar);
        const next = await box(upNext);
        expect(side.x + side.width, 'the sidebar sits beside the rooms').toBeLessThanOrEqual(
          next.x,
        );
        expect(Math.abs(side.y - next.y)).toBeLessThan(40);
      }
      await expectNoHorizontalOverflow(page);
    });

    test('changing a setting keeps the account menu open', async ({ page }) => {
      await registerAccount(page);
      await page.goto('/');
      await page.getByRole('banner').getByRole('button', { name: 'Tester' }).click();
      const timeFormat = page.getByRole('menuitem', { name: /^Time format/ });
      await expect(timeFormat).toContainText('24-hour');
      await expectWithinViewport(page, timeFormat);

      await timeFormat.click();
      await page.getByRole('menuitemradio', { name: '12-hour' }).click();
      await expect(page.getByRole('menuitemradio', { name: '12-hour' })).toHaveCount(0);
      await expect(timeFormat).toBeVisible();
      await expect(timeFormat).toContainText('12-hour');
      await expect(page.getByRole('menuitem', { name: /^Theme/ })).toBeVisible();
    });

    test('removing a user can be undone until the change is saved', async ({ page }) => {
      await registerAccount(page);
      const room = await createRoom(page, unique('Users'));
      await page.goto('/');
      await openRoomMenu(page, room.name, 'Edit room');
      const dialog = page.getByRole('dialog', { name: 'Room management' });
      await dialog.getByRole('tab', { name: 'Users' }).click();
      const names = dialog.getByRole('textbox', { name: 'Name' });
      await dialog.getByRole('button', { name: 'Add user' }).click();
      await names.last().fill('Player');
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await expect(dialog).toHaveCount(0);
      await openRoomMenu(page, room.name, 'Edit room');
      await dialog.getByRole('tab', { name: 'Users' }).click();
      await expect(names).toHaveCount(2);

      await dialog.getByRole('button', { name: 'Remove user' }).nth(1).click();
      await expect(names).toHaveCount(1);
      await expect(dialog.getByText('Removed when you save')).toBeVisible();
      await dialog.getByRole('button', { name: 'Keep Player' }).click();
      await expect(names).toHaveCount(2);
      await expect(names.nth(1)).toHaveValue('Player');

      await dialog.getByRole('button', { name: 'Remove user' }).nth(1).click();
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await expect(dialog).toHaveCount(0);
      const users = await apiJson<{ name: string }[]>(
        page,
        'GET',
        `/api/account/rooms/${room.id}/users`,
      );
      expect(users.map((user) => user.name)).toEqual(['Game Master']);
    });

    test('a new account sees an empty lobby and creates its first room', async ({ page }) => {
      await registerAccount(page);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'No rooms yet' })).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await page.getByRole('button', { name: 'Create your first room' }).click();
      const dialog = page.getByRole('dialog', { name: 'New room' });
      await expect(dialog).toBeVisible();
      await expectWithinViewport(page, dialog);
      await expectNoHorizontalOverflow(page);

      const name = unique('First');
      await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
      await dialog.getByRole('button', { name: 'Create' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(card(page, name)).toBeVisible();
      await expect(filter(page, 'Joined rooms')).toBeDisabled();
      await expectNoHorizontalOverflow(page);
    });

    test('filters the rooms you made and the rooms you joined', async ({ page, browser }) => {
      const owner = await newPage(browser);
      await registerAccount(owner, 'Maria');
      await registerAccount(page);
      const mine = await createRoom(page, unique('Mine'));
      const theirs = await joinOthersRoom(page, owner, unique('Theirs'));

      await page.goto('/');
      await expect(filter(page, 'All rooms')).toHaveAccessibleName(/All rooms\s*2/);
      await expect(filter(page, 'My rooms')).toHaveAccessibleName(/My rooms\s*1/);
      await expect(filter(page, 'Joined rooms')).toHaveAccessibleName(/Joined rooms\s*1/);
      await expectNoHorizontalOverflow(page);

      await filter(page, 'Joined rooms').click();
      await expect(filter(page, 'Joined rooms')).toHaveAttribute('aria-pressed', 'true');
      await expect(card(page, theirs.name)).toBeVisible();
      await expect(card(page, theirs.name)).toContainText('By Maria');
      await expect(card(page, mine.name)).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Joined rooms', level: 1 })).toBeVisible();

      await filter(page, 'My rooms').click();
      await expect(card(page, mine.name)).toBeVisible();
      await expect(card(page, theirs.name)).toHaveCount(0);
    });

    test('switches between grid and list and remembers the choice', async ({ page }) => {
      await registerAccount(page);
      const soon = await createRoom(page, unique('Soon'), inDays(2));
      await createRoom(page, unique('Later'));
      await page.goto('/');
      await expect(card(page, soon.name)).toBeVisible();

      await page.getByRole('radio', { name: 'List view' }).click();
      const list = page
        .getByRole('list')
        .filter({ has: page.getByRole('link', { name: soon.name }) });
      await expect(list.getByRole('listitem')).toHaveCount(2);
      await expect(card(page, soon.name)).toHaveCount(0);
      await expectNoHorizontalOverflow(page);

      await page.reload();
      await expect(page.getByRole('radio', { name: 'List view' })).toBeChecked();
      await expect(list.getByRole('listitem')).toHaveCount(2);

      await page.getByRole('radio', { name: 'Grid view' }).click();
      await expect(card(page, soon.name)).toBeVisible();
    });

    test('searches rooms and offers to clear a search without matches', async ({ page }) => {
      await registerAccount(page);
      const names = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(unique);
      for (const name of names) await createRoom(page, name);
      await page.goto('/');
      const search = page.getByRole('searchbox', { name: 'Search rooms' });

      await search.fill('alpha');
      await expect(card(page, names[0] ?? '')).toBeVisible();
      await expect(card(page, names[1] ?? '')).toHaveCount(0);

      await search.fill('no such room');
      await expect(page.getByText('No rooms match "no such room"')).toBeVisible();
      await page.getByRole('button', { name: 'Clear search' }).click();
      await expect(search).toHaveValue('');
      for (const name of names) await expect(card(page, name)).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });

    test('opens the next session from its card', async ({ page }) => {
      await registerAccount(page);
      const soon = await createRoom(page, unique('Soon'), inDays(3));
      await createRoom(page, unique('Later'), inDays(10));
      await page.goto('/');

      const upNext = page.getByRole('link', { name: new RegExp(`^Up next: ${soon.name}`) });
      await expect(upNext).toBeVisible();
      await expectWithinViewport(page, upNext);
      await upNext.click();
      await expect(page).toHaveURL(new RegExp(`/room/${soon.id}/join$`));
    });

    test('room management fits the screen on every tab', async ({ page }) => {
      await page.route('**/module-registry', (route) => route.fulfill({ json: MODULES }));
      await registerAccount(page);
      const room = await createRoom(page, unique('Managed'));
      await page.goto('/');
      await openRoomMenu(page, room.name, 'Edit room');
      const dialog = page.getByRole('dialog', { name: 'Room management' });
      await expect(dialog).toBeVisible();
      await expectWithinViewport(page, dialog);

      if (device === 'mobile') {
        // Polled: the dialog scales in.
        await expect
          .poll(() => box(dialog), { message: 'the dialog fills the screen' })
          .toEqual({ x: 0, y: 0, width: MOBILE.width, height: MOBILE.height });
      }
      const dialogBox = await box(dialog);
      for (const tab of ['General', 'Users', 'Permissions', 'Modules']) {
        await dialog.getByRole('tab', { name: tab }).click();
        await expect(dialog.getByRole('tab', { name: tab })).toHaveAttribute(
          'aria-selected',
          'true',
        );
        for (const each of await dialog.getByRole('tab').all()) {
          const box = await each.boundingBox();
          expect(box && box.x + box.width, 'every tab is inside the dialog').toBeLessThanOrEqual(
            dialogBox.x + dialogBox.width,
          );
        }
        await expectNoHorizontalOverflow(page);
      }

      await dialog.getByRole('tab', { name: 'Modules' }).click();
      for (const { title } of MODULES) {
        await expectWithinViewport(
          page,
          dialog.getByRole('checkbox', { name: `Use ${title} in this room` }),
        );
      }

      await dialog.getByRole('tab', { name: 'Users' }).click();
      for (const field of [
        dialog.getByRole('textbox', { name: 'Name' }).first(),
        dialog.getByRole('textbox', { name: 'Password' }).first(),
        dialog.getByRole('combobox', { name: 'Role' }).first(),
      ]) {
        await expectWithinViewport(page, field);
        await expectTextFits(field);
      }
    });

    test('asks before replacing the invite link', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await registerAccount(page);
      const room = await createRoom(page, unique('Invite'));
      await page.goto('/');
      const resets: string[] = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().endsWith(`/${room.id}/invite`)) {
          resets.push(request.url());
        }
      });

      await openRoomMenu(page, room.name, 'New invite link');
      const confirm = page.getByRole('alertdialog', { name: 'Create a new invite link?' });
      await expect(confirm).toContainText('stops working');
      expect((await box(confirm)).width, 'a confirmation stays a small dialog').toBeLessThan(
        viewport.width,
      );
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(confirm).toHaveCount(0);
      expect(resets).toHaveLength(0);

      await openRoomMenu(page, room.name, 'New invite link');
      await confirm.getByRole('button', { name: 'Create new link' }).click();
      await expect.poll(() => resets.length).toBe(1);
    });
  });
}

test.describe('lobby on mobile only', () => {
  test.use({ viewport: MOBILE });

  test('the floating search never covers the last room', async ({ page }) => {
    await registerAccount(page);
    const names = Array.from({ length: 4 }, (_, i) => unique(`Room ${i}`));
    for (const name of names) await createRoom(page, name);
    await page.goto('/');
    await expect(card(page, names[0] ?? '')).toBeVisible();

    const search = page.getByRole('searchbox', { name: 'Search rooms' });
    const searchBox = await search.boundingBox();
    expect(searchBox && searchBox.y + searchBox.height).toBeGreaterThan(MOBILE.height - 80);

    await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
    const cards = page.getByRole('group', { name: /^Open Room/ });
    const last = await cards.last().boundingBox();
    const field = await search.boundingBox();
    if (!last || !field) throw new Error('not visible');
    expect(last.y + last.height).toBeLessThanOrEqual(field.y);
  });

  test('new room is an icon button and all filters fit on screen', async ({ page }) => {
    await registerAccount(page);
    await createRoom(page, unique('Only'));
    await page.goto('/');
    const newRoom = page.getByRole('button', { name: 'New room' });
    await expect(newRoom).toHaveText('');
    await expectWithinViewport(page, newRoom);
    for (const name of ['All rooms', 'My rooms', 'Joined rooms']) {
      await expectWithinViewport(page, filter(page, name));
    }
    await expectNoHorizontalOverflow(page);
  });
});

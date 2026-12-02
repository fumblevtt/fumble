import {
  type Locator,
  type Page,
  api,
  apiJson,
  createAccountRoom as createRoom,
  expect,
  newPage,
  registerAccount,
  test,
  unique,
} from './fixtures';
import {
  DEVICES,
  MOBILE,
  box,
  expectNoHorizontalOverflow,
  expectNoOverlap,
  expectTextFits,
  expectWithinViewport,
} from './layout';

const MODULES = ['Combat tracker', 'Weather and seasons', 'Handouts with a very long title'].map(
  (title, index) => ({
    id: `module-${index}`,
    title,
    description: `What ${title.toLowerCase()} adds to a room, in one longer sentence.`,
    url: `https://example.com/fumble-modules/a/very/long/path/to/${index}/module.json`,
  }),
);

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
const card = (page: Page, name: string) => page.getByRole('group', { name: `Open ${name}` });
const filter = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Rooms' })
    .getByRole('button', { name: new RegExp(`^${name}`) });

async function joinOthersRoom(page: Page, ownerPage: Page, name: string) {
  const room = await createRoom(ownerPage, name);
  const link = (await api(ownerPage, 'GET', `/api/account/rooms/${room.id}/invite`)).text;
  expect((await api(page, 'POST', `/api${link}`)).status).toBe(200);
  return room;
}

/** Room management, opened from the room's card. */
async function manage(page: Page, name: string) {
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function save(dialog: Locator) {
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  // "Saving…" while it saves, then neither.
  await expect(dialog.getByRole('button', { name: /^Sav/ })).toHaveCount(0);
}

for (const [device, viewport] of DEVICES) {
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
      const dialog = await manage(page, room.name);
      const saveChanges = dialog.getByRole('button', { name: 'Save changes' });
      // "Saving…" while it saves: done once neither shows.
      const saving = dialog.getByRole('button', { name: /^Sav/ });
      await dialog.getByRole('tab', { name: 'Users' }).click();
      await dialog.getByRole('button', { name: 'Add user' }).click();
      await dialog.getByRole('textbox', { name: 'Name' }).fill('Player');
      await saveChanges.click();
      await expect(saving).toHaveCount(0);
      const list = dialog.getByRole('group', { name: 'Users' }).getByRole('button');
      await expect(list).toHaveCount(2);

      await list.nth(1).click();
      await dialog.getByRole('button', { name: 'Remove from room' }).click();
      await expect(list.nth(1)).toContainText('Removed when you save');
      await dialog.getByRole('button', { name: 'Keep Player' }).click();
      await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Player');
      await expect(list.nth(1)).not.toContainText('Removed when you save');
      // Restored, nothing is left to save.
      await expect(saveChanges).toHaveCount(0);

      await dialog.getByRole('button', { name: 'Remove from room' }).click();
      await saveChanges.click();
      await expect(saving).toHaveCount(0);
      await expect(list).toHaveCount(1);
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
      const dialog = await manage(page, room.name);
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
          dialog.getByRole('switch', { name: `Use ${title} in this room` }),
        );
      }

      await dialog.getByRole('tab', { name: 'Users' }).click();
      for (const field of [
        dialog.getByRole('textbox', { name: 'Name' }),
        dialog.getByLabel('Password', { exact: true }),
        dialog.getByText('Watches only'),
        dialog.getByRole('button', { name: 'Copy invite link' }),
      ]) {
        await expectWithinViewport(page, field);
        await expectTextFits(field);
      }
    });

    test('schedules the next session a week ahead, and takes it off again', async ({ page }) => {
      await registerAccount(page);
      const room = await createRoom(page, unique('Weekly'));
      await page.goto('/');
      const upNext = page.getByRole('link', { name: new RegExp(`^Up next: ${room.name}`) });
      await expect(upNext).toHaveCount(0);

      // In General, saved with the rest.
      let dialog = await manage(page, room.name);
      await expect(dialog.getByText('No session planned')).toBeVisible();
      await dialog.getByRole('button', { name: '+1 week' }).click();
      await expect(dialog.getByText('in 7 days')).toBeVisible();
      await expect(dialog.getByRole('status')).toContainText('Unsaved changes in General');
      await save(dialog);
      await expect(upNext).toBeVisible();
      await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
      await expect(dialog).toHaveCount(0);

      dialog = await manage(page, room.name);
      await expect(dialog.getByText('in 7 days')).toBeVisible();
      // Counted from the planned session now.
      await expect(dialog.getByText('From the planned session:')).toBeVisible();
      const picked = dialog.getByRole('gridcell', { selected: true });
      await expect(picked).toHaveCount(1);
      await dialog.getByRole('button', { name: 'Take off the calendar' }).click();
      // Cleared in the calendar too, not only beside it.
      await expect(picked).toHaveCount(0);
      await expect(dialog.getByText('No session planned')).toBeVisible();
      await expect(dialog.getByText('From today:')).toBeVisible();
      await save(dialog);
      // Saved without a date, it opens without one.
      await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
      dialog = await manage(page, room.name);
      await expect(dialog.getByText('No session planned')).toBeVisible();
      await expect(picked).toHaveCount(0);
      await expect(upNext).toHaveCount(0);

      // Or picked in the calendar, right there.
      await dialog.getByRole('button', { name: 'Next month' }).click();
      await dialog.getByRole('button', { name: /^15, / }).click();
      await expect(dialog.getByText(/\w+day, \w+ 15/)).toBeVisible();
      await expect(picked).toHaveCount(1);
      await save(dialog);
      await expect(upNext).toBeVisible();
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

      const dialog = await manage(page, room.name);
      const newLink = async () => {
        await dialog.getByRole('button', { name: 'More invite link options' }).click();
        await page.getByRole('menuitem', { name: 'New invite link' }).click();
      };
      await newLink();
      const confirm = page.getByRole('alertdialog', { name: 'Create a new invite link?' });
      await expect(confirm).toContainText('stops working');
      expect((await box(confirm)).width, 'a confirmation stays a small dialog').toBeLessThan(
        viewport.width,
      );
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(confirm).toHaveCount(0);
      expect(resets).toHaveLength(0);

      await newLink();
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

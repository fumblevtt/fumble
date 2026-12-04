import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addUser,
  api,
  apiJson,
  createAccountRoom,
  expect,
  gamemaster,
  type Locator,
  newPage,
  PNG_BYTES,
  openPanel,
  player,
  registerAccount,
  test,
} from './fixtures';
import { MOBILE } from './layout';

type RoomUser = { id: string; name: string; permission: string };

/** Saves every section; the dialog stays open, and the bar goes back to Close once saved. */
async function save(dialog: Locator) {
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  // "Saving…" while it saves, then neither.
  await expect(dialog.getByRole('button', { name: /^Sav/ })).toHaveCount(0);
}

test('adds a user in room management and saves', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Users');
  const { page } = gm;
  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Users' }).click();
  await dialog.getByRole('button', { name: 'Add user' }).click();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Carol');
  await save(dialog);
  await expect(dialog.getByRole('button', { name: /Carol/ })).toBeVisible();

  const users = await apiJson<RoomUser[]>(page, 'GET', `/api/rooms/${gm.roomId}/users`);
  expect(users.map((user) => user.name)).toContain('Carol');
});

test('the gamemaster edits the room in General, in the room as on the start page', async ({
  browser,
}) => {
  const gm = await gamemaster(browser, 'General');
  const { page } = gm;
  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await expect(dialog.getByRole('tab', { name: 'General' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Renamed in the room');
  await save(dialog);

  const room = await apiJson<{ name: string }>(page, 'GET', `/api/rooms/${gm.roomId}`);
  expect(room.name).toBe('Renamed in the room');
});

test('the last gamemaster can neither be removed nor step down', async ({ page }) => {
  // From the lobby, as the room's owner: the gamemaster there is not "you".
  await registerAccount(page);
  const room = await createAccountRoom(page, `Last GM ${crypto.randomUUID()}`);
  const [gm] = await apiJson<RoomUser[]>(page, 'GET', `/api/account/rooms/${room.id}/users`);
  if (!gm) throw new Error('no gamemaster');
  await api(page, 'PATCH', `/api/account/rooms/${room.id}/users`, {
    users: [
      { id: gm.id, name: gm.name, permission: gm.permission },
      { name: 'Bob', permission: 'Player' },
    ],
  });
  await page.goto('/');
  await page.getByRole('button', { name: `Edit ${room.name}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Users' }).click();
  await dialog.getByRole('button', { name: new RegExp(`^${gm.name}`) }).click();

  const remove = dialog.getByRole('button', { name: 'Remove from room' });
  await expect(remove).toBeDisabled();
  await remove.hover();
  await expect(page.getByRole('tooltip')).toContainText('A room needs a gamemaster');
  await expect(dialog.getByRole('radio', { name: /^Player/ })).toBeDisabled();
  await expect(dialog.getByText('The only gamemaster')).toBeVisible();
  // Nothing changed, so nothing to save.
  await expect(dialog.getByRole('button', { name: 'Save changes' })).toHaveCount(0);

  // With Bob made gamemaster, the first one may step down or go.
  await dialog.getByRole('button', { name: /^Bob/ }).click();
  await dialog.getByRole('radio', { name: /^Gamemaster/ }).check();
  await dialog.getByRole('button', { name: new RegExp(`^${gm.name}`) }).click();
  await expect(dialog.getByRole('button', { name: 'Remove from room' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Remove from room' }).click();
  await expect(dialog.getByText('Removed when you save').first()).toBeVisible();
  // Now Bob is the last one.
  await dialog.getByRole('button', { name: /^Bob/ }).click();
  await expect(dialog.getByRole('button', { name: 'Remove from room' })).toBeDisabled();
  await expect(dialog.getByRole('radio', { name: /^Player/ })).toBeDisabled();
  await save(dialog);
  const users = await apiJson<RoomUser[]>(page, 'GET', `/api/account/rooms/${room.id}/users`);
  expect(users.map((user) => [user.name, user.permission])).toEqual([['Bob', 'Gamemaster']]);
});

test('a save the server refuses says so, and keeps the changes', async ({ page }) => {
  await registerAccount(page);
  const room = await createAccountRoom(page, `Refused ${crypto.randomUUID()}`);
  await page.route('**/api/account/rooms/*/users', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 500, json: { message: 'The database is busy' } })
      : route.fallback(),
  );
  await page.goto('/');
  await page.getByRole('button', { name: `Edit ${room.name}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Users' }).click();
  await dialog.getByRole('button', { name: 'Add user' }).click();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Carol');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.fui-Toast')).toContainText('The database is busy');
  await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Carol/ })).toBeVisible();
});

for (const [device, viewport] of [
  ['desktop', { width: 1000, height: 560 }],
  ['mobile', MOBILE],
] as const) {
  test(`permissions: the sticky rows stay put while the rest scrolls (${device})`, async ({
    browser,
  }) => {
    const gm = await gamemaster(browser, 'Sticky');
    const { page } = gm;
    await page.setViewportSize(viewport);
    await page.getByRole('button', { name: 'Room management' }).click();
    const dialog = page.getByRole('dialog', { name: 'Room management' });
    await dialog.getByRole('tab', { name: 'Permissions' }).click();
    await expect(dialog.getByText('Manage the room')).toBeVisible();
    // Dialogs scale in: measured once they stand still.
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running'),
    );

    /** Tops and bottoms of the sticky parts, from the scroll area's top, at each scroll offset. */
    const measure = (offsets: number[]) =>
      page.evaluate(async (offsets) => {
        const panel = [...document.querySelectorAll<HTMLElement>('[role=tabpanel]')].find(
          (candidate) => candidate.offsetParent,
        );
        const scroller = [...(panel?.querySelectorAll<HTMLElement>('*') ?? [])].find(
          (element) =>
            /(auto|scroll)/.test(getComputedStyle(element).overflowY) &&
            element.scrollHeight > element.clientHeight,
        );
        if (!scroller) throw new Error('nothing scrolls');
        const sticky = [...scroller.querySelectorAll<HTMLElement>('*')].filter(
          (element) => getComputedStyle(element).position === 'sticky',
        );
        const frame = () =>
          new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const results = [];
        for (const offset of offsets) {
          scroller.scrollTop = offset;
          await frame();
          const top = scroller.getBoundingClientRect().top;
          results.push(
            sticky.map((element) => {
              const rect = element.getBoundingClientRect();
              return { top: Math.round(rect.top - top), bottom: Math.round(rect.bottom - top) };
            }),
          );
        }
        return results;
      }, offsets);

    if (device === 'desktop') {
      // The roles' head and the ROOM band: where they start is where they stay, with nothing
      // above or between them.
      const [start, a, b] = await measure([0, 2, 40]);
      const [head, room] = start ?? [];
      expect(head?.top).toBe(0);
      expect(room?.top).toBe(head?.bottom);
      expect(a?.slice(0, 2)).toEqual(start?.slice(0, 2));
      expect(b?.slice(0, 2)).toEqual(start?.slice(0, 2));
    } else {
      // Stacked: each group's title sticks to the very top once reached, and stays there.
      const [, , stuck, further] = await measure([0, 2, 60, 80]);
      expect(stuck?.[0]?.top).toBe(0);
      expect(further?.[0]?.top).toBe(0);
    }
  });
}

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
  await dialog.getByRole('tab', { name: 'Users' }).click();
  await dialog.getByRole('button', { name: 'Add user' }).click();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Eve');
  await dialog.getByLabel('Password', { exact: true }).fill('open sesame');
  await save(dialog);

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
  // Waits for Save, like every other change.
  await expect(input).toBeEnabled();
  await save(dialog);
  await expect(input).toHaveCount(0);
  await box.click();
  await save(dialog);
  await expect(input).toBeEnabled();
});

test('discarding keeps the section where it was scrolled to', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Discard');
  const { page } = gm;
  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: Buffer.from(PNG_BYTES) });
  await save(dialog);
  await page.setViewportSize({ width: 1400, height: 600 });
  const body = dialog.getByRole('tabpanel', { name: 'General' }).locator('[data-scroll-memory]');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Renamed');
  await body.evaluate((element) => (element.scrollTop = 300));
  const kept = await body.evaluate((element) => element.scrollTop);
  expect(kept).toBeGreaterThan(100);

  await dialog.getByRole('button', { name: 'Discard' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Name' })).not.toHaveValue('Renamed');
  expect(await body.evaluate((element) => element.scrollTop)).toBe(kept);
});

test('discarding and saving keep the selected user open', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Selected');
  await addUser(gm, 'Alice');
  await addUser(gm, 'Bob');
  await gm.page.getByRole('button', { name: 'Room management' }).click();
  const dialog = gm.page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Users' }).click();
  await dialog.getByRole('button', { name: /Bob/ }).click();
  const name = dialog
    .getByRole('tabpanel', { name: 'Users' })
    .getByRole('textbox', { name: 'Name' });

  await name.fill('Bobby');
  await dialog.getByRole('button', { name: 'Discard' }).click();
  await expect(name).toHaveValue('Bob');

  await name.fill('Bobby');
  await save(dialog);
  await expect(name).toHaveValue('Bobby');
});

test('turning a module off keeps it installed; removing it asks first', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Modules');
  const { page } = gm;
  const folder = mkdtempSync(join(tmpdir(), 'fumblevtt-e2e-module-'));
  const manifest = { id: 'sheet', title: 'Test Sheet', version: '1.0.0', esmodule: 'index.js' };
  writeFileSync(join(folder, 'module.json'), JSON.stringify(manifest));
  const url = `/api/rooms/${gm.roomId}/modules`;
  const added = await apiJson<{ downloadId: string }>(page, 'POST', `${url}/downloads`, { folder });
  await api(page, 'PUT', url, { install: [added.downloadId], remove: [] });
  const installed = async () =>
    (await apiJson<{ moduleId: string; enabled: boolean }[]>(page, 'GET', url)).map(
      (module) => [module.moduleId, module.enabled] as const,
    );

  await page.getByRole('button', { name: 'Room management' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Modules' }).click();
  const toggle = dialog.getByRole('switch', { name: 'Use Test Sheet in this room' });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(dialog.getByText('Turned off when saved')).toBeVisible();
  await save(dialog);
  expect(await installed()).toEqual([['sheet', false]]);
  await expect(toggle).not.toBeChecked();

  const confirm = page.getByRole('alertdialog', { name: 'Remove “Test Sheet”?' });
  await dialog.getByRole('button', { name: 'Remove Test Sheet' }).click();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toHaveCount(0);
  expect(await installed()).toEqual([['sheet', false]]);

  await dialog.getByRole('button', { name: 'Remove Test Sheet' }).click();
  await confirm.getByRole('button', { name: 'Remove' }).click();
  await expect(toggle).toHaveCount(0);
  expect(await installed()).toEqual([]);
  await expect(dialog.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
});

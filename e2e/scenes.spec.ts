import {
  api,
  apiJson,
  expect,
  explorer,
  gamemaster,
  gamemasterOn,
  openPanel,
  type Page,
  player,
  type Session,
  test,
} from './fixtures';

const scenes = (page: Page) => explorer(page, 'Scenes');

async function createScene(gm: Session, name: string, parentPath: string | null = null) {
  return apiJson<{ id: string; path: string }>(gm.page, 'POST', `/api/rooms/${gm.roomId}/scenes/`, {
    name,
    parentPath,
  });
}

const playerOn = (gm: Session, scene: string, name: string) =>
  scenes(gm.page).row(scene).getByRole('img', { name, exact: true });

const sceneTab = (page: Page, name: string) =>
  page
    .getByRole('tablist', { name: 'Open scenes and notes' })
    .getByRole('tab', { name: new RegExp(`^${name}`) });

test('scenes explorer: create, cut and paste, delete and undo', async ({ page }) => {
  await gamemasterOn(page, 'Scenes');
  await openPanel(page, 'Scenes');
  const { createInline, row, tree } = scenes(page);
  await createInline('New folder...', 'Dungeon');
  await createInline('New scene...', 'Crypt');
  await expect(sceneTab(page, 'Crypt')).toBeVisible();

  await row('Crypt').click();
  await row('Crypt').press('ControlOrMeta+x');
  await row('Dungeon').click();
  await row('Dungeon').press('ControlOrMeta+v');
  await expect(row('Crypt')).toHaveAttribute('aria-level', '2');

  await row('Dungeon').click();
  await row('Dungeon').press('Delete');
  await scenes(page).confirmDelete();
  await expect(row('Dungeon')).toHaveCount(0);
  await tree.getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row('Dungeon')).toBeVisible();
});

test('activating a scene moves every player there', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Activate');
  await player(browser, gm, 'Alice');
  await createScene(gm, 'Crypt');
  await openPanel(gm.page, 'Scenes');
  await scenes(gm.page).row('Crypt').click({ button: 'right' });
  await expect(playerOn(gm, 'Landing', 'Alice')).toBeVisible();
  await gm.page.getByRole('menuitem', { name: 'Activate' }).click();
  await expect(playerOn(gm, 'Crypt', 'Alice')).toBeVisible();
  await expect(playerOn(gm, 'Landing', 'Alice')).toHaveCount(0);
  await expect(scenes(gm.page).row('Crypt').getByText('Crypt', { exact: true })).toHaveCSS(
    'font-weight',
    '700',
  );
});

test('summoning moves only the chosen players', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Summon');
  await player(browser, gm, 'Alice');
  const bob = await player(browser, gm, 'Bob');
  await createScene(gm, 'Tavern');
  await openPanel(gm.page, 'Scenes');
  await scenes(gm.page).row('Tavern').click({ button: 'right' });
  await gm.page.getByRole('menuitem', { name: 'Summon players...' }).click();
  const dialog = gm.page.getByRole('dialog', { name: 'Summon to Tavern' });
  await dialog.getByRole('checkbox', { name: /Bob/ }).check();
  await dialog.getByRole('button', { name: 'Summon' }).click();
  await expect(playerOn(gm, 'Tavern', 'Bob')).toBeVisible();
  await expect(playerOn(gm, 'Landing', 'Alice')).toBeVisible();
  await expect(bob.page.locator('.fumble-board canvas').first()).toBeVisible();
});

test('deleting the scene a player is on sends them to the active scene', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Delete');
  const alice = await player(browser, gm, 'Alice');
  const crypt = await createScene(gm, 'Crypt');
  await api(gm.page, 'POST', `/api/rooms/${gm.roomId}/scenes/${crypt.id}/summon`, {
    userIds: [alice.userId],
  });
  await openPanel(gm.page, 'Scenes');
  await expect(playerOn(gm, 'Crypt', 'Alice')).toBeVisible();

  await scenes(gm.page).row('Crypt').click();
  await scenes(gm.page).row('Crypt').press('Delete');
  await scenes(gm.page).confirmDelete();
  await expect(playerOn(gm, 'Landing', 'Alice')).toBeVisible();
  await expect(alice.page.locator('.fumble-board canvas').first()).toBeVisible();
});

test('the active scene cannot be deleted', async ({ page }) => {
  await gamemasterOn(page, 'Active');
  await openPanel(page, 'Scenes');
  await scenes(page).row('Landing').click();
  await scenes(page).row('Landing').press('Delete');
  await scenes(page).confirmDelete();
  await expect(page.getByText('Unable to delete the item').first()).toBeVisible();
  await expect(scenes(page).row('Landing')).toBeVisible();
});

test('players allowed to navigate see the scenes but cannot change them', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Read only');
  const alice = await player(browser, gm, 'Alice');
  await createScene(gm, 'Crypt');
  await expect(alice.page.locator('[data-drawer-panel="scenes"]')).toHaveCount(0);

  await gm.page.getByRole('button', { name: 'Room management' }).click();
  const dialog = gm.page.getByRole('dialog', { name: 'Room management' });
  await dialog.getByRole('tab', { name: 'Permissions' }).click();
  const navigate = dialog.getByRole('checkbox', { name: 'Navigate scenes: Player' });
  await navigate.click();
  await expect(navigate).toBeChecked();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByRole('button', { name: /^Sav/ })).toHaveCount(0);
  await gm.page.keyboard.press('Escape');

  await openPanel(alice.page, 'Scenes');
  const { row } = scenes(alice.page);
  await expect(row('Crypt')).toBeVisible();
  await row('Crypt').click({ button: 'right' });
  await expect(alice.page.getByRole('menu')).toHaveCount(0);
  await row('Crypt').press('Delete');
  await expect(alice.page.getByRole('dialog')).toHaveCount(0);
});

test('activating another scene while viewing one moves the gamemaster along in the tree', async ({
  browser,
}) => {
  const gm = await gamemaster(browser, 'Viewing');
  await player(browser, gm, 'Alice');
  await createScene(gm, 'Dev');
  await openPanel(gm.page, 'Scenes');
  await scenes(gm.page).row('Dev').dblclick();
  await expect(playerOn(gm, 'Dev', 'Game Master')).toBeVisible();

  await scenes(gm.page).row('Landing').click({ button: 'right' });
  await gm.page.getByRole('menuitem', { name: 'Activate' }).click();
  await expect(sceneTab(gm.page, 'Landing')).toHaveAttribute('aria-selected', 'true');
  await expect(playerOn(gm, 'Landing', 'Game Master')).toBeVisible();
  await expect(playerOn(gm, 'Landing', 'Alice')).toBeVisible();
  await expect(playerOn(gm, 'Dev', 'Game Master')).toHaveCount(0);
});

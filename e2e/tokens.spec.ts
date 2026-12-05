import {
  api,
  boardElements,
  expect,
  explorer,
  gamemaster,
  gamemasterOn,
  openPanel,
  type Page,
  player,
  PNG_BYTES,
  type Session,
  test,
} from './fixtures';

const tokens = (page: Page) => explorer(page, 'Tokens');

const token = (name: string) => ({
  name,
  image: null,
  crop: { x: 0.5, y: 0.5, zoom: 1 },
  ringColor: '#bd425b',
  ringWidth: 10,
  playerId: null,
  width: 1,
  height: 1,
});

async function createTokens(gm: Session, ...names: string[]) {
  for (const name of names) {
    expect(
      (await api(gm.page, 'POST', `/api/rooms/${gm.roomId}/tokens`, { name, token: token(name) }))
        .status,
    ).toBe(200);
  }
}

async function openTokens(page: Page, ...names: string[]) {
  const gm = await gamemasterOn(page, 'Tokens');
  await createTokens(gm, ...names);
  await page.reload();
  await page.locator('.fumble-board canvas').first().waitFor();
  await openPanel(page, 'Tokens');
  return gm;
}

test('tokens explorer: create folder, cut and paste, copy and paste, delete and undo', async ({
  page,
}) => {
  await openTokens(page, 'Goblin', 'Ogre');
  const { createInline, names, row, tree, confirmDelete } = tokens(page);
  await expect(row('Goblin')).toBeVisible();
  await createInline('New folder', 'Monsters');
  await expect.poll(names).toEqual(['Monsters', 'Goblin', 'Ogre']);

  await row('Ogre').click();
  await row('Ogre').press('ControlOrMeta+x');
  await row('Monsters').click();
  await row('Monsters').press('ControlOrMeta+v');
  await expect(row('Monsters')).toHaveAttribute('aria-expanded', 'true');
  await expect(row('Ogre')).toHaveAttribute('aria-level', '2');

  await row('Goblin').click();
  await row('Goblin').press('ControlOrMeta+c');
  await row('Goblin').press('ControlOrMeta+v');
  await expect(row('Goblin copy')).toBeVisible();

  await row('Goblin copy').click();
  await row('Goblin copy').press('Delete');
  await confirmDelete();
  await expect(row('Goblin copy')).toHaveCount(0);
  await tree.getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row('Goblin copy')).toBeVisible();
});

test('dropping an image onto the panel creates a token', async ({ page }) => {
  await openTokens(page, 'Goblin');
  const { row } = tokens(page);
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'Wolf.png', { type: 'image/png' }));
    return data;
  }, PNG_BYTES);
  await row('Goblin').dispatchEvent('dragover', { dataTransfer: transfer });
  await row('Goblin').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(row('Wolf')).toBeVisible();
  await row('Wolf').click();
  await row('Wolf').press('ControlOrMeta+z');
  await expect(row('Wolf')).toHaveCount(0);
});

test('placing a token puts it on the board for everyone', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Place');
  const alice = await player(browser, gm, 'Alice');
  await createTokens(gm, 'Goblin');
  await openPanel(gm.page, 'Tokens');
  await tokens(gm.page).row('Goblin').click({ button: 'right' });
  await gm.page.getByRole('menuitem', { name: 'Place token' }).click();

  const placed = async (page: Page) =>
    (await boardElements(page)).filter((element) => element.type === 'fumble.token').length;
  await expect.poll(() => placed(gm.page)).toBe(1);
  await expect.poll(() => placed(alice.page)).toBe(1);
});

test('editing a token renames it in the library', async ({ page }) => {
  await openTokens(page, 'Goblin');
  const { row } = tokens(page);
  await row('Goblin').dblclick();
  const dialog = page.getByRole('dialog', { name: 'Edit token' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Hobgoblin');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(row('Hobgoblin')).toBeVisible();
});

test('the players section lists each player for their own token', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Player tokens');
  await player(browser, gm, 'Alice');
  await openPanel(gm.page, 'Tokens');
  await expect(gm.page.getByRole('region', { name: 'Players' })).toContainText('Alice');
});

test("editing a player's token changes the player's alias", async ({ browser }) => {
  const gm = await gamemaster(browser, 'Player token alias');
  await player(browser, gm, 'Alice');
  await openPanel(gm.page, 'Tokens');
  const players = gm.page.getByRole('region', { name: 'Players' });
  await players.getByText('Alice').dblclick();
  const dialog = gm.page.getByRole('dialog', { name: 'Token of Alice' });
  await dialog.getByRole('textbox', { name: 'Alias' }).fill('Lady Ashwood');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(players).toContainText('Lady Ashwood');
});

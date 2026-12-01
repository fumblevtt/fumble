import {
  expect,
  explorer,
  gamemaster,
  gamemasterOn,
  openPanel,
  type Page,
  player,
  test,
} from './fixtures';

const characters = (page: Page, tree = 'Characters') => explorer(page, tree);

test('characters explorer: create, copy and paste, delete and undo', async ({ page }) => {
  await gamemasterOn(page, 'Characters');
  await openPanel(page, 'Characters');
  const { createInline, names, row, tree, confirmDelete } = characters(page);
  await createInline('New folder', 'Party');
  await createInline('New folder', 'Villains');
  expect(await names()).toEqual(['Party', 'Villains']);

  await row('Party').click();
  await row('Party').press('ControlOrMeta+c');
  await row('Party').press('ControlOrMeta+v');
  await expect(row('Party copy')).toBeVisible();

  await row('Villains').click();
  await row('Villains').press('Delete');
  await confirmDelete();
  await expect(row('Villains')).toHaveCount(0);
  await tree.getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row('Villains')).toBeVisible();
  await expect.poll(names).toEqual(['Party', 'Party copy', 'Villains']);
});

test("gamemasters see each player's tree and paste into it", async ({ browser }) => {
  const gm = await gamemaster(browser, 'Cross tree');
  const alice = await player(browser, gm, 'Alice');
  await openPanel(alice.page, 'Characters');
  await characters(alice.page).createInline('New folder', 'Mine');

  await openPanel(gm.page, 'Characters');
  const own = characters(gm.page);
  const hers = characters(gm.page, "Alice's characters");
  await expect(hers.row('Mine')).toBeVisible();

  await own.createInline('New folder', 'Gift');
  await own.row('Gift').click();
  await own.row('Gift').press('ControlOrMeta+c');
  await hers.row('Mine').click();
  await hers.row('Mine').press('ControlOrMeta+v');
  await expect(hers.row('Gift')).toHaveAttribute('aria-level', '2');
  const mine = characters(alice.page).row('Mine');
  await mine.click();
  await mine.press('ArrowRight');
  await expect(characters(alice.page).row('Gift')).toHaveAttribute('aria-level', '2');
  await expect(own.row('Gift')).toBeVisible();
});

test('players only see their own characters', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Own');
  const alice = await player(browser, gm, 'Alice');
  const bob = await player(browser, gm, 'Bob');
  await openPanel(alice.page, 'Characters');
  await characters(alice.page).createInline('New folder', 'Alice only');
  await openPanel(bob.page, 'Characters');
  await expect(bob.page.getByText('Alice only')).toHaveCount(0);
  await expect(bob.page.getByRole('tree', { name: "Alice's characters" })).toHaveCount(0);
});

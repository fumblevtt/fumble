import {
  apiJson,
  closePanel,
  expect,
  explorer,
  gamemasterOn,
  openItems,
  openPanel,
  type Page,
  type Session,
  test,
} from './fixtures';

const notes = (page: Page) => explorer(page, 'Notes');

async function withNotes(page: Page, ...names: string[]): Promise<Session> {
  const gm = await gamemasterOn(page, 'Tabs');
  for (const name of names) {
    await apiJson(page, 'POST', `/api/rooms/${gm.roomId}/notes/`, { name, content: `# ${name}` });
  }
  await openPanel(page, 'Notes');
  return gm;
}

test('a single click opens a preview tab that the next click replaces', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  const items = openItems(page);
  await notes(page).row('Alpha').click();
  await items.expectOpen('Alpha');
  await notes(page).row('Beta').click();
  await items.expectOpen('Beta');
  await items.expectClosed('Alpha');
});

test('a double click keeps the tab open', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  await notes(page).row('Alpha').dblclick();
  await notes(page).row('Beta').click();
  await openItems(page).expectOpen('Alpha', 'Beta');
});

test('a double click on a preview tab keeps it', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  const items = openItems(page);
  await notes(page).row('Alpha').click();
  await expect(items.current).toContainText('Alpha');
  await items.tab('Alpha').dblclick();
  await notes(page).row('Beta').click();
  await items.expectOpen('Alpha', 'Beta');
});

test('editing a preview tab keeps it open', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  await notes(page).row('Alpha').click();
  await page.locator('.cm-content').last().click();
  await page.keyboard.type(' edited');
  await notes(page).row('Beta').click();
  await openItems(page).expectOpen('Alpha');
});

test('closes tabs from the tab, with a middle click and from its menu', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta', 'Gamma', 'Delta');
  const items = openItems(page);
  for (const name of ['Alpha', 'Beta', 'Gamma', 'Delta']) await notes(page).row(name).dblclick();
  await items.close('Delta');
  await items.expectClosed('Delta');
  await items.tab('Gamma').click({ button: 'middle' });
  await items.expectClosed('Gamma');

  await items.actions('Alpha');
  await page.getByRole('menuitem', { name: 'Close Others' }).click();
  await items.expectOpen('Alpha', 'Landing');
  await items.expectClosed('Beta');
});

test('arrow keys move between tabs, Delete closes one and Enter shows one', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta', 'Gamma');
  const items = openItems(page);
  for (const name of ['Alpha', 'Beta', 'Gamma']) await notes(page).row(name).dblclick();
  await items.tab('Gamma').focus();
  await page.keyboard.press('Home');
  await expect(items.tab('Landing')).toBeFocused();
  await page.keyboard.press('End');
  await expect(items.tab('Gamma')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(items.tab('Beta')).toBeFocused();
  await page.keyboard.press('Delete');
  await items.expectClosed('Beta');
  await expect(items.current).toContainText('Gamma');
  await items.tab('Alpha').focus();
  await page.keyboard.press('Enter');
  await expect(items.tab('Alpha')).toHaveAttribute('aria-selected', 'true');
});

test('a tab dragged onto another moves before it', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta', 'Gamma');
  const items = openItems(page);
  for (const name of ['Alpha', 'Beta', 'Gamma']) await notes(page).row(name).dblclick();
  await items.tab('Gamma').dragTo(items.tab('Alpha'));
  await expect(items.tabs).toHaveText([/^Landing/, /^Gamma/, /^Alpha/, /^Beta/]);
});

test('the menu after the tabs lists every tab, also those scrolled out of sight', async ({
  page,
}) => {
  const names = Array.from({ length: 16 }, (_, index) => `Entry ${String(index).padStart(2, '0')}`);
  await withNotes(page, ...names);
  const items = openItems(page);
  for (const name of names) await notes(page).row(name).dblclick();
  await expect(items.tab('Entry 15')).toBeInViewport();
  await expect(items.tab('Entry 00')).not.toBeInViewport();

  await items.showMenu();
  for (const name of ['Landing', ...names]) await expect(items.listed(name)).toBeVisible();
  await items.listed('Entry 00').click();
  await expect(items.tab('Entry 00')).toHaveAttribute('aria-selected', 'true');
  await expect(items.tab('Entry 00')).toBeInViewport();
});

test('a closed tab is listed as recently closed and reopens from there', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  const items = openItems(page);
  await notes(page).row('Alpha').dblclick();
  await notes(page).row('Beta').dblclick();
  await items.close('Alpha');
  await items.showMenu();
  await items.recent('Alpha').click();
  await expect(items.current).toContainText('Alpha');
  await items.expectOpen('Alpha', 'Beta');
  await items.showMenu();
  await expect(items.recent('Alpha')).toHaveCount(0);
});

test('a pinned tab stays when the others close', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  const items = openItems(page);
  await notes(page).row('Alpha').dblclick();
  await notes(page).row('Beta').dblclick();
  await items.actions('Alpha');
  await page.getByRole('menuitem', { name: 'Pin', exact: true }).click();
  await expect(items.tab('Alpha').getByRole('img', { name: 'Pinned' })).toBeVisible();
  await expect(items.tab('Alpha').getByRole('button', { name: 'Close Alpha' })).toHaveCount(0);
  await items.actions('Beta');
  await page.getByRole('menuitem', { name: 'Close All' }).click();
  await items.expectOpen('Alpha');
  await items.expectClosed('Beta');
  await items.actions('Alpha');
  await expect(page.getByRole('menuitem', { name: 'Unpin', exact: true })).toBeVisible();
});

test('reveal in sidebar opens the panel and selects the note', async ({ page }) => {
  await withNotes(page, 'Alpha');
  await notes(page).row('Alpha').dblclick();
  await closePanel(page, 'Notes');
  await openItems(page).actions('Alpha');
  await page.getByRole('menuitem', { name: 'Reveal in sidebar' }).click();
  await expect(notes(page).row('Alpha')).toHaveAttribute('aria-selected', 'true');
});

test('open tabs survive a reload', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  await notes(page).row('Alpha').dblclick();
  await notes(page).row('Beta').dblclick();
  await page.reload();
  const items = openItems(page);
  await items.expectOpen('Alpha', 'Beta');
  await expect(items.current).toContainText('Beta');
});

test('deleting a note closes its tab', async ({ page }) => {
  await withNotes(page, 'Alpha');
  const items = openItems(page);
  const { row, confirmDelete } = notes(page);
  await row('Alpha').dblclick();
  await items.expectOpen('Alpha');
  await row('Alpha').click();
  await row('Alpha').press('Delete');
  await confirmDelete();
  await items.expectClosed('Alpha');
  await items.showMenu();
  await expect(items.recent('Alpha')).toHaveCount(0);
});

import {
  apiJson,
  closePanel,
  expect,
  explorer,
  gamemasterOn,
  openPanel,
  type Page,
  type Session,
  test,
} from './fixtures';

const tablist = (page: Page) => page.getByRole('tablist', { name: 'Open scenes and notes' });
const tab = (page: Page, name: string) =>
  tablist(page).getByRole('tab', { name: new RegExp(`^${name}`) });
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
  await notes(page).row('Alpha').click();
  await expect(tab(page, 'Alpha')).toBeVisible();
  await notes(page).row('Beta').click();
  await expect(tab(page, 'Beta')).toBeVisible();
  await expect(tab(page, 'Alpha')).toHaveCount(0);
});

test('a double click keeps the tab open', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  await notes(page).row('Alpha').dblclick();
  await notes(page).row('Beta').click();
  await expect(tab(page, 'Alpha')).toBeVisible();
  await expect(tab(page, 'Beta')).toBeVisible();
});

test('editing a preview tab keeps it open', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  await notes(page).row('Alpha').click();
  await page.locator('.cm-content').last().click();
  await page.keyboard.type(' edited');
  await notes(page).row('Beta').click();
  await expect(tab(page, 'Alpha')).toBeVisible();
});

test('closes tabs from the tab and from its menu', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta', 'Gamma');
  for (const name of ['Alpha', 'Beta', 'Gamma']) await notes(page).row(name).dblclick();
  await tab(page, 'Gamma').getByRole('button', { name: 'Close Gamma' }).click();
  await expect(tab(page, 'Gamma')).toHaveCount(0);

  await tab(page, 'Alpha').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Close Others' }).click();
  await expect(tab(page, 'Alpha')).toBeVisible();
  await expect(tab(page, 'Beta')).toHaveCount(0);
  await expect(tab(page, 'Landing')).toBeVisible();
});

test('reveal in sidebar opens the panel and selects the note', async ({ page }) => {
  await withNotes(page, 'Alpha');
  await notes(page).row('Alpha').dblclick();
  await closePanel(page, 'Notes');
  await tab(page, 'Alpha').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Reveal in sidebar' }).click();
  await expect(notes(page).row('Alpha')).toHaveAttribute('aria-selected', 'true');
});

test('open tabs survive a reload', async ({ page }) => {
  await withNotes(page, 'Alpha', 'Beta');
  await notes(page).row('Alpha').dblclick();
  await notes(page).row('Beta').dblclick();
  await page.reload();
  await expect(tab(page, 'Alpha')).toBeVisible();
  await expect(tab(page, 'Beta')).toBeVisible();
  await expect(tab(page, 'Beta')).toHaveAttribute('aria-selected', 'true');
});

test('deleting a note closes its tab', async ({ page }) => {
  await withNotes(page, 'Alpha');
  const { row, confirmDelete } = notes(page);
  await row('Alpha').dblclick();
  await expect(tab(page, 'Alpha')).toBeVisible();
  await row('Alpha').click();
  await row('Alpha').press('Delete');
  await confirmDelete();
  await expect(tab(page, 'Alpha')).toHaveCount(0);
});

import { api, expect, explorer, gamemasterOn, openPanel, type Page, test } from './fixtures';

async function openNotes(page: Page) {
  const gm = await gamemasterOn(page, 'Explorer');
  await openPanel(page, 'Notes');
  return gm;
}

const tree = (page: Page) => explorer(page, 'Notes').tree;
const row = (page: Page, name: string) => explorer(page, 'Notes').row(name);
const names = (page: Page) => explorer(page, 'Notes').names();

async function create(page: Page, kind: 'New note...' | 'New folder...', name: string) {
  await explorer(page, 'Notes').createInline(kind, name);
  await expect(row(page, name)).toBeVisible();
}

test('notes explorer: create, rename, multi-select, clipboard, drag, delete and undo', async ({
  page,
}) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await create(page, 'New note...', 'Gods');
  await create(page, 'New note...', 'Places');
  expect(await names(page)).toEqual(['Lore', 'Gods', 'Places']);

  await row(page, 'Gods').click();
  await row(page, 'Gods').press('F2');
  const rename = tree(page).getByRole('textbox');
  await rename.fill('Deities');
  await rename.press('Enter');
  await expect(rename).toHaveCount(0);
  await expect(row(page, 'Deities')).toBeVisible();

  await row(page, 'Deities').click();
  await row(page, 'Places').click({ modifiers: ['ControlOrMeta'] });
  await row(page, 'Places').press('ControlOrMeta+x');
  await row(page, 'Lore').click();
  await row(page, 'Lore').press('ControlOrMeta+v');
  await expect(row(page, 'Lore')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => names(page)).toEqual(['Lore', 'Deities', 'Places']);
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '2');

  await row(page, 'Lore').press('ControlOrMeta+z');
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '1');
  await row(page, 'Lore').press('ControlOrMeta+y');
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '2');

  await row(page, 'Deities').click();
  await row(page, 'Deities').press('ControlOrMeta+c');
  await row(page, 'Deities').press('ControlOrMeta+v');
  await expect(row(page, 'Deities copy')).toBeVisible();

  await row(page, 'Deities copy').dragTo(tree(page), { targetPosition: { x: 5, y: 300 } });
  await expect(row(page, 'Deities copy')).toHaveAttribute('aria-level', '1');

  await row(page, 'Lore').click();
  await row(page, 'Lore').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Lore')).toHaveCount(0);
  await tree(page).getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row(page, 'Lore')).toBeVisible();
  await row(page, 'Lore').click();
  await expect.poll(() => names(page)).toEqual(['Lore', 'Deities', 'Places', 'Deities copy']);
});

test('only visible selected items are deleted', async ({ page }) => {
  await openNotes(page);
  await create(page, 'New note...', 'Alpha');
  await create(page, 'New note...', 'Beta');
  await row(page, 'Alpha').click();
  await row(page, 'Beta').click({ modifiers: ['Shift'] });
  await page.getByRole('searchbox', { name: 'Search' }).first().fill('Alpha');
  await row(page, 'Alpha').press('Delete');
  await expect(page.getByRole('alertdialog')).toContainText('delete "Alpha"?');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search' }).first().fill('');
  await expect(row(page, 'Beta')).toBeVisible();
  await expect(row(page, 'Alpha')).toHaveCount(0);
});

test('undo reveals and selects what it restored', async ({ page }) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await row(page, 'Lore').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New note...' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill('Gods');
  await input.press('Enter');
  await expect(row(page, 'Gods')).toBeVisible();
  await row(page, 'Gods').click();
  await row(page, 'Gods').press('Delete');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'Gods')).toHaveCount(0);
  await row(page, 'Lore').click();
  await row(page, 'Lore').press('ArrowLeft');
  await expect(row(page, 'Lore')).toHaveAttribute('aria-expanded', 'false');
  await row(page, 'Lore').press('ControlOrMeta+z');
  await expect(row(page, 'Gods')).toBeVisible();
  await expect(row(page, 'Gods')).toHaveAttribute('aria-selected', 'true');
});

test('a cut item that fails to paste stays on the clipboard', async ({ page }) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await create(page, 'New folder...', 'Other');
  await create(page, 'New note...', 'Gods');
  await row(page, 'Gods').click();
  await row(page, 'Gods').press('ControlOrMeta+x');
  await row(page, 'Lore').click();
  await row(page, 'Lore').press('ControlOrMeta+v');
  await expect(row(page, 'Gods')).toHaveAttribute('aria-level', '2');
  await tree(page).click({ button: 'right', position: { x: 5, y: 200 } });
  await page.getByRole('menuitem', { name: 'New note...' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill('Gods');
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  const gods = tree(page).getByRole('treeitem', { name: 'Gods', exact: true });
  await expect(gods).toHaveCount(2);
  await gods.nth(0).click();
  await gods.nth(0).press('ControlOrMeta+x');
  await gods.nth(1).click();
  await gods.nth(1).press('ControlOrMeta+v');
  await expect(page.getByText('Unable to move the item').first()).toBeVisible();
  await row(page, 'Other').click();
  await row(page, 'Other').press('ControlOrMeta+v');
  await expect.poll(() => names(page)).toEqual(['Lore', 'Other', 'Gods', 'Gods']);
  await expect(gods.nth(0)).toHaveAttribute('aria-level', '2');
});

test('renaming with an extension turns a note into a text file', async ({ page }) => {
  await openNotes(page);
  await expect(tree(page)).toHaveAttribute('aria-multiselectable', 'true');
  await create(page, 'New note...', 'Script');
  await row(page, 'Script').click();
  await row(page, 'Script').press('F2');
  const input = tree(page).getByRole('textbox');
  await input.fill('script.lua');
  await input.press('Enter');
  await expect(row(page, 'script.lua')).toBeVisible();
});

test('search shows matches inside their folders', async ({ page }) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await row(page, 'Lore').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New note...' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill('Gods');
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await create(page, 'New note...', 'Places');
  await row(page, 'Lore').click();
  await row(page, 'Lore').press('ArrowLeft');
  await page.getByRole('searchbox', { name: 'Search' }).first().fill('god');
  await expect.poll(() => names(page)).toEqual(['Lore', 'Gods']);
  await expect(row(page, 'Gods')).toHaveAttribute('aria-level', '2');
});

test('a failed create keeps its input with the typed name', async ({ page }) => {
  await openNotes(page);
  await create(page, 'New note...', 'Gods');
  await tree(page).click({ button: 'right', position: { x: 5, y: 200 } });
  await page.getByRole('menuitem', { name: 'New note...' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill('Gods');
  await input.press('Enter');
  await expect(input).toHaveValue('Gods');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await input.press('Escape');
  await expect(input).toHaveCount(0);
});

test('keyboard: parent, focus without selecting, toggle and menu key', async ({ page }) => {
  await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await row(page, 'Lore').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New note...' }).click();
  const input = tree(page).getByRole('textbox');
  await input.fill('Gods');
  await input.press('Enter');
  await expect(input).toHaveCount(0);
  await row(page, 'Gods').click();
  await row(page, 'Gods').press('ArrowLeft');
  await expect(row(page, 'Lore')).toBeFocused();
  await expect(row(page, 'Lore')).toHaveAttribute('aria-selected', 'true');
  await row(page, 'Lore').press('ControlOrMeta+ArrowDown');
  await expect(row(page, 'Gods')).toBeFocused();
  await expect(row(page, 'Gods')).toHaveAttribute('aria-selected', 'false');
  await row(page, 'Gods').press('ControlOrMeta+Space');
  await expect(row(page, 'Gods')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'Lore')).toHaveAttribute('aria-selected', 'true');
  await row(page, 'Gods').press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
});

test('the clipboard follows a rename by someone else, and actions are announced', async ({
  page,
}) => {
  const { roomId } = await openNotes(page);
  await create(page, 'New folder...', 'Lore');
  await create(page, 'New note...', 'Gods');
  await row(page, 'Gods').click();
  await row(page, 'Gods').press('ControlOrMeta+x');
  expect(
    (
      await api(page, 'POST', `/api/rooms/${roomId}/notes/rename`, {
        path: '/Gods.md',
        name: 'Deities',
      })
    ).status,
  ).toBe(200);
  await expect(row(page, 'Deities')).toBeVisible();
  await row(page, 'Lore').click();
  await row(page, 'Lore').press('ControlOrMeta+v');
  await expect(row(page, 'Deities')).toHaveAttribute('aria-level', '2');
  await expect(page.getByRole('status').filter({ hasText: 'Moved 1 item' })).toHaveCount(1);
});

import {
  apiJson,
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
  uploadFile,
} from './fixtures';

type Note = { id: string; path: string; name: string };

async function openNotes(page: Page) {
  const gm = await gamemasterOn(page, 'Notes');
  await openPanel(page, 'Notes');
  return gm;
}

const notes = (page: Page, tree = 'Notes') => explorer(page, tree);
const editor = (page: Page) => page.locator('.cm-content').last();

async function createNote(session: Session, name: string, content = '', playerId?: string) {
  return apiJson<Note>(session.page, 'POST', `/api/rooms/${session.roomId}/notes/`, {
    name,
    content,
    ...(playerId && { playerId }),
  });
}

async function openNote(page: Page, name: string, tree = 'Notes') {
  await notes(page, tree).row(name).dblclick();
  await expect(editor(page)).toBeVisible();
}

test('text files are created inline, open in the editor and can be dropped in', async ({
  page,
}) => {
  await openNotes(page);
  const { createInline, row } = notes(page);
  await createInline('New folder...', 'Scripts');
  await createInline('New note...', 'script.lua');
  await expect(page.locator('.cm-editor')).toBeVisible();
  await editor(page).click();
  await page.keyboard.type('print("hi")');
  await expect(editor(page)).toContainText('print("hi")');
  await expect(page.getByRole('button', { name: 'Reading view (Ctrl+E)' })).toHaveCount(0);

  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['return 1\n'], 'dropped.lua', { type: 'text/plain' }));
    return data;
  });
  await row('Scripts').dispatchEvent('dragover', { dataTransfer: transfer });
  await row('Scripts').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(row('Scripts')).toHaveAttribute('aria-expanded', 'true');
  await expect(row('dropped.lua')).toHaveAttribute('aria-level', '2');

  await row('dropped.lua').click();
  await row('dropped.lua').press('ControlOrMeta+z');
  await expect(row('dropped.lua')).toHaveCount(0);
});

test('typing saves the note', async ({ page }) => {
  const gm = await openNotes(page);
  const note = await createNote(gm, 'Journal');
  await openNote(page, 'Journal');
  await editor(page).click();
  await page.keyboard.type('Day one: the crypt.');
  await expect(page.getByText('Saved', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect
    .poll(
      async () =>
        (
          await apiJson<{ content: string }>(
            page,
            'GET',
            `/api/rooms/${gm.roomId}/notes/${note.id}`,
          )
        ).content,
    )
    .toBe('Day one: the crypt.');
});

test('two people edit the same note live', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Co-edit');
  const alice = await player(browser, gm, 'Alice');
  await createNote(alice, 'Diary', 'Dear diary,');
  await openPanel(alice.page, 'Notes');
  await openNote(alice.page, 'Diary');
  await openPanel(gm.page, 'Notes');
  await openNote(gm.page, 'Diary', "Alice's notes");

  await editor(alice.page).click();
  await alice.page.keyboard.press('ControlOrMeta+End');
  await alice.page.keyboard.type(' the goblins are back.');
  await expect(editor(gm.page)).toContainText('Dear diary, the goblins are back.');

  await editor(gm.page).click();
  await gm.page.keyboard.press('ControlOrMeta+End');
  await gm.page.keyboard.type(' (GM: they are)');
  await expect(editor(alice.page)).toContainText('(GM: they are)');
});

test('players see only their own notes, gamemasters everyone', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Owners');
  const alice = await player(browser, gm, 'Alice');
  const bob = await player(browser, gm, 'Bob');
  await createNote(alice, 'Alice secret');
  await createNote(bob, 'Bob secret');
  await createNote(gm, 'GM secret');

  await openPanel(alice.page, 'Notes');
  await expect(notes(alice.page).row('Alice secret')).toBeVisible();
  await expect(alice.page.getByText('Bob secret')).toHaveCount(0);
  await expect(alice.page.getByText('GM secret')).toHaveCount(0);

  await openPanel(gm.page, 'Notes');
  await expect(notes(gm.page, "Alice's notes").row('Alice secret')).toBeVisible();
  await expect(notes(gm.page, "Bob's notes").row('Bob secret')).toBeVisible();
});

test('a wiki link to a missing note creates it and lists the mention', async ({ page }) => {
  const gm = await openNotes(page);
  await createNote(gm, 'Index', 'See [[Gods]] for more.');
  await openNote(page, 'Index');
  await page.getByRole('button', { name: 'Reading view (Ctrl+E)' }).click();
  await page.getByRole('link', { name: 'Gods' }).click();
  await expect(notes(page).row('Gods')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Gods/ })).toBeVisible();
  const mentions = page.getByRole('region', { name: 'Linked mentions' });
  await expect(mentions).toContainText('Index');
  await expect(mentions).toContainText('1');
});

test('renaming a note rewrites the links to it', async ({ page }) => {
  const gm = await openNotes(page);
  const index = await createNote(gm, 'Index', 'See [[Gods]].');
  await createNote(gm, 'Gods');
  await openPanel(page, 'Notes');
  const { row } = notes(page);
  await row('Gods').click();
  await row('Gods').press('F2');
  const input = notes(page).tree.getByRole('textbox');
  await input.fill('Deities');
  await input.press('Enter');
  await expect(row('Deities')).toBeVisible();
  await expect
    .poll(
      async () =>
        (
          await apiJson<{ content: string }>(
            page,
            'GET',
            `/api/rooms/${gm.roomId}/notes/${index.id}`,
          )
        ).content,
    )
    .toBe('See [[Deities]].');
});

test('embedded images render in the reading view', async ({ page }) => {
  const gm = await openNotes(page);
  const upload = await uploadFile(
    page,
    `/api/rooms/${gm.roomId}/notes/files`,
    { name: 'Map' },
    { name: 'Map.png', type: 'image/png', bytes: PNG_BYTES },
  );
  expect(upload.status).toBe(200);
  await createNote(gm, 'Handout', '![[/_assets/Map.png]]');
  await openNote(page, 'Handout');
  await page.getByRole('button', { name: 'Reading view (Ctrl+E)' }).click();
  const image = page.locator('img[src*="/file"]').last();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
});

test('the note opens in its own window', async ({ page, context }) => {
  const gm = await openNotes(page);
  await createNote(gm, 'Handout', '# Big reveal');
  await openPanel(page, 'Notes');
  await notes(page).row('Handout').click({ button: 'right' });
  const popup = context.waitForEvent('page');
  await page.getByRole('menuitem', { name: 'Open in new window' }).click();
  const window = await popup;
  await expect(window.locator('.cm-content, .markdown-preview').first()).toContainText(
    'Big reveal',
    { timeout: 20_000 },
  );
});

test('the reading view renders highlights and callouts, and no scripts', async ({ page }) => {
  const gm = await openNotes(page);
  await createNote(
    gm,
    'Lore',
    [
      '==Important==',
      '',
      '> [!warning] Careful',
      '> Traps ahead',
      '',
      '> [!tip]',
      '> Use the back door',
      '',
      '<img src=x onerror="window.__pwned = true">',
    ].join('\n'),
  );
  await openNote(page, 'Lore');
  await page.getByRole('button', { name: 'Reading view (Ctrl+E)' }).click();
  const preview = page.locator('.callout').first().locator('..');
  await expect(preview.locator('mark')).toHaveText('Important');
  const [warning, tip] = [preview.locator('.callout').nth(0), preview.locator('.callout').nth(1)];
  await expect(warning).toHaveAttribute('data-callout', 'warning');
  await expect(warning.locator('.callout-title')).toHaveText('Careful');
  await expect(warning.locator('.callout-content')).toContainText('Traps ahead');
  await expect(tip.locator('.callout-title')).toHaveText('Tip');
  await expect(tip.locator('.callout-content')).toContainText('Use the back door');
  expect(await page.evaluate(() => Reflect.get(window, '__pwned'))).toBeUndefined();
});

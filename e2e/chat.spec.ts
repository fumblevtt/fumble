import {
  createRoom,
  expect,
  gamemaster,
  openPanel,
  openRoom,
  type Page,
  player,
  test,
} from './fixtures';
import { box } from './layout';

const chat = (page: Page) =>
  page.getByRole('complementary').filter({ has: page.getByRole('combobox', { name: 'Message' }) });
const messages = (page: Page) => chat(page).getByRole('list').first();

const message = (page: Page, text: string) =>
  messages(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('article').filter({ hasText: text }) })
    .last();

async function send(page: Page, text: string) {
  await openPanel(page, 'Chat');
  const input = chat(page).getByRole('combobox', { name: 'Message' });
  await input.fill(text);
  await input.press('Enter');
}

test('messages reach everyone in the room', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Chat');
  const alice = await player(browser, gm, 'Alice');
  await send(gm.page, 'Welcome to the table');
  await expect(messages(alice.page)).toContainText('Welcome to the table');
  await send(alice.page, 'Hello **there**');
  await expect(messages(gm.page).locator('strong', { hasText: 'there' })).toBeVisible();
});

test('rolls dice with /r and shows the result to everyone', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Dice');
  const alice = await player(browser, gm, 'Alice');
  await send(alice.page, '/r 1d2+1000');
  await expect(messages(alice.page)).toContainText(/100[12]/);
  await expect(messages(gm.page)).toContainText('1d2');
  await expect(messages(gm.page)).toContainText(/100[12]/);
});

test('whispers reach only the named players', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Whisper');
  const alice = await player(browser, gm, 'Alice');
  const bob = await player(browser, gm, 'Bob');
  await send(gm.page, '/w [Alice] the door is trapped');
  await expect(messages(alice.page)).toContainText('the door is trapped');
  await send(gm.page, 'everyone sees this');
  await expect(messages(bob.page)).toContainText('everyone sees this');
  await expect(messages(bob.page)).not.toContainText('the door is trapped');
});

test('/me says what the sender does', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Emote');
  const alice = await player(browser, gm, 'Alice');
  await send(alice.page, '/me opens the door');
  const emote = message(gm.page, 'opens the door').getByRole('article');
  await expect(emote).toHaveText(/^Alice\s*opens the door\s*$/);
  await expect(emote.locator('em, [class]', { hasText: 'opens the door' }).last()).toHaveCSS(
    'font-style',
    'italic',
  );
});

test("clicking a sender's name whispers to them", async ({ browser }) => {
  const gm = await gamemaster(browser, 'Card');
  const alice = await player(browser, gm, 'Alice');
  const bob = await player(browser, gm, 'Bob');
  await send(gm.page, 'who opened the door?');
  await openPanel(alice.page, 'Chat');
  await message(alice.page, 'who opened the door?')
    .getByRole('button', { name: 'Game Master' })
    .click();
  const card = alice.page.getByRole('dialog', { name: 'Game Master' });
  await expect(card).toContainText('Gamemaster');
  await card.getByRole('textbox', { name: 'Whisper to Game Master' }).fill('it was me');
  await card.getByRole('textbox', { name: 'Whisper to Game Master' }).press('Enter');
  await expect(card).toHaveCount(0);

  await expect(message(gm.page, 'it was me')).toContainText('Whisper to Game Master');
  await send(gm.page, 'everyone sees this');
  await expect(messages(bob.page)).toContainText('everyone sees this');
  await expect(messages(bob.page)).not.toContainText('it was me');
});

test('edits and deletes your own message', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Edit');
  const alice = await player(browser, gm, 'Alice');
  await send(alice.page, 'typo heer');
  await expect(messages(gm.page)).toContainText('typo heer');

  await openPanel(alice.page, 'Chat');
  const typo = message(alice.page, 'typo heer');
  await typo.hover();
  // The toolbar sits above the message, not over its text.
  const toolbar = await box(typo.getByRole('button', { name: 'Edit message' }));
  const text = await box(typo.getByText('typo heer'));
  // A pixel of slack: the text's line box starts above its letters, and boxes round to subpixels.
  expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(text.y + 1);
  await typo.getByRole('button', { name: 'Edit message' }).click();
  const input = chat(alice.page).getByRole('combobox', { name: 'Message' });
  await expect(input).toHaveValue('typo heer');
  await input.fill('typo here');
  await input.press('Enter');
  await expect(messages(gm.page)).toContainText('typo here');
  await expect(messages(gm.page)).toContainText('(edited)');

  await message(alice.page, 'typo here').getByRole('button', { name: 'Delete message' }).click();
  const confirm = alice.page.getByRole('alertdialog');
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: /^Delete/ }).click();
  await expect(messages(gm.page)).not.toContainText('typo here');
});

test('the gamemaster clears the chat for everyone', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Clear');
  const alice = await player(browser, gm, 'Alice');
  await send(alice.page, 'soon gone');
  await expect(messages(gm.page)).toContainText('soon gone');
  await openPanel(gm.page, 'Chat');
  await chat(gm.page).getByRole('combobox', { name: 'Message' }).focus();
  await chat(gm.page).getByRole('button', { name: 'Clear chat' }).click();
  await gm.page
    .getByRole('alertdialog')
    .getByRole('button', { name: /^Clear/ })
    .click();
  await expect(messages(alice.page)).not.toContainText('soon gone');
  await expect(chat(alice.page).getByText('No messages yet')).toBeVisible();
});

test('the dice panel rolls a built formula into the chat', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Dice panel');
  const { page } = gm;
  await page.getByRole('button', { name: 'Dice', exact: true }).first().click();
  const formula = page.getByRole('textbox', { name: 'Formula' });
  await formula.fill('1d2 + 1000');
  await page.getByRole('textbox', { name: 'For (optional)' }).fill('Initiative');
  await page.getByRole('button', { name: 'Roll', exact: true }).click();
  await expect(messages(page)).toContainText('Initiative');
  await expect(messages(page)).toContainText(/100[12]/);
});

test('the dice panel remembers recent rolls per room', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Recent rolls');
  const { page } = gm;
  const again = page.getByRole('button', { name: '1d2 + 1000', exact: true });
  await openPanel(page, 'Dice');
  await page.getByRole('textbox', { name: 'Formula' }).fill('1d2 + 1000');
  await page.getByRole('button', { name: 'Roll', exact: true }).click();
  await expect(again).toBeVisible();

  const other = await createRoom(page, 'Other');
  await openRoom(page, other.roomId);
  await openPanel(page, 'Dice');
  await expect(page.getByRole('group', { name: 'Dice roller' })).toBeVisible();
  await expect(again).toHaveCount(0);

  await openRoom(page, gm.roomId);
  await openPanel(page, 'Dice');
  await expect(again).toBeVisible();
});

test('messages cannot run scripts or load images', async ({ browser }) => {
  const gm = await gamemaster(browser, 'Safe');
  const alice = await player(browser, gm, 'Alice');
  await send(
    alice.page,
    '<img src=x onerror="window.__pwned = true"> [link](javascript:window.__pwned=true) # Loud',
  );
  await expect(messages(gm.page)).toContainText('link');
  await expect(messages(gm.page).locator('img')).toHaveCount(0);
  await expect(messages(gm.page).locator('a[href^="javascript"]')).toHaveCount(0);
  expect(await gm.page.evaluate(() => Reflect.get(window, '__pwned'))).toBeUndefined();
});

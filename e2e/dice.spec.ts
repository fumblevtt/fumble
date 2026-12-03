import { expect, gamemasterOn, type Locator, openPanel, type Page, test } from './fixtures';
import { box } from './layout';

const roller = (page: Page) => page.getByRole('group', { name: 'Dice roller' });
const formulaOf = (page: Page) => roller(page).getByRole('textbox', { name: 'Formula' });
const labelOf = (page: Page) => roller(page).getByRole('textbox', { name: 'Name' });
const recentOf = (page: Page) => roller(page).getByRole('region', { name: 'History' });
const savedOf = (page: Page) => roller(page).getByRole('region', { name: 'Saved' });
const lastRoll = (page: Page) => recentOf(page).getByRole('listitem').first();
const savedRow = (page: Page, name: string) =>
  savedOf(page).getByRole('listitem').filter({ hasText: name });
const button = (page: Page, name: string) =>
  roller(page).getByRole('button', { name, exact: true });

async function openDice(page: Page, width?: number) {
  await gamemasterOn(page, 'Dice');
  await openPanel(page, 'Dice');
  if (!width) return;
  await page.evaluate((value) => {
    const saved = JSON.parse(localStorage.getItem('SCENES_DRAWER') ?? '{"state":{},"version":3}');
    saved.state.width = value;
    localStorage.setItem('SCENES_DRAWER', JSON.stringify(saved));
  }, width);
  await page.reload();
}

async function roll(page: Page, formula: string, label = '') {
  await formulaOf(page).fill(formula);
  await labelOf(page).fill(label);
  await button(page, 'Roll').click();
  await expect(recentOf(page).getByRole('listitem').first()).toContainText(label || formula);
}

async function save(page: Page, name: string) {
  await recentOf(page)
    .getByRole('listitem')
    .filter({ hasText: name })
    .first()
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Save', exact: true }).click();
  await expect(savedRow(page, name)).toBeVisible();
}

async function editSaved(page: Page, name: string) {
  await savedRow(page, name).hover();
  await savedRow(page, name)
    .getByRole('button', { name: `Edit ${name}` })
    .click();
}

test('sets the rules of a roll in plain words', async ({ page }) => {
  await openDice(page);
  const formula = formulaOf(page);
  await expect(button(page, 'Rules')).toBeDisabled();
  for (let count = 0; count < 4; count++) {
    await roller(page).getByRole('button', { name: /^d6/ }).click();
  }
  await button(page, 'd20').click();
  await button(page, 'Rules').click();
  const rules = page.getByRole('dialog', { name: 'Rules' });
  const d6 = rules.getByRole('group', { name: 'd6', exact: true });
  const d20 = rules.getByRole('group', { name: 'd20', exact: true });
  const counted = d6.getByRole('combobox', { name: 'Dice that count' });
  const amount = d6.getByRole('group', { name: 'How many' });
  for (const [option, formulaPart] of [
    ['Keep highest', '4d6kh3'],
    ['Keep lowest', '4d6kl3'],
    ['Drop lowest', '4d6dl1'],
    ['Drop highest', '4d6dh1'],
    ['Keep highest', '4d6kh3'],
  ] as const) {
    await counted.selectOption(option);
    await expect(d6).toContainText(formulaPart);
  }
  await amount.getByRole('button', { name: 'Fewer' }).click();
  await d6
    .getByRole('group', { name: 'Number of dice' })
    .getByRole('button', { name: 'More' })
    .click();
  await d6.getByRole('combobox', { name: 'Reroll once' }).selectOption('1–5');
  await d6.getByRole('switch', { name: 'Explode on a 6' }).click();
  await d20.getByRole('button', { name: 'Advantage', exact: true }).click();
  await expect(d20).toContainText('2d20kh1');
  await page.keyboard.press('Escape');
  await expect(rules).toHaveCount(0);
  await expect(formula).toHaveValue('5d6r5!kh2 + 2d20kh1');

  await button(page, 'Rules').click();
  await d20.getByRole('button', { name: 'Normal' }).click();
  await counted.selectOption('All dice count');
  await page.keyboard.press('Escape');
  await button(page, 'Increase the modifier').click();
  await expect(formula).toHaveValue('5d6r5! + 1d20 + 1');
  await button(page, 'Roll').click();
  await expect(lastRoll(page)).toContainText('5d6r5! + 1d20 + 1');
});

test('a single die has every rule too', async ({ page }) => {
  await openDice(page);
  await formulaOf(page).fill('1d100 + 1');
  await button(page, 'Rules').click();
  const d100 = page.getByRole('group', { name: 'd100', exact: true });
  await d100.getByRole('combobox', { name: 'Dice that count' }).selectOption('Keep lowest');
  await d100.getByRole('combobox', { name: 'Reroll once' }).selectOption('1–99');
  const right = async (element: Locator) => {
    const { x, width } = await box(element);
    return x + width;
  };
  await expect(async () => {
    expect(await right(d100.locator('.fui-Switch__indicator'))).toBeCloseTo(
      await right(d100.getByRole('combobox', { name: 'Reroll once' })),
      0,
    );
  }).toPass({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await expect(formulaOf(page)).toHaveValue('2d100r99kl1 + 1');
});

test('a row keeps its buttons while its menu is open', async ({ page }) => {
  await openDice(page);
  await roll(page, '1d8', 'Sword');
  await roll(page, '1d6', 'Dagger');
  await save(page, 'Sword');
  for (const row of [
    savedRow(page, 'Sword'),
    recentOf(page).getByRole('listitem').first(),
    recentOf(page).getByRole('listitem').last(),
  ]) {
    await row.hover();
    const more = row.locator('button[aria-haspopup]');
    const before = await box(more);
    await more.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.mouse.move(900, 600);
    await expect(more).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(await box(more)).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(more).toHaveAttribute('aria-expanded', 'false');
  }
});

test('an open roll has its buttons where the closed ones have them', async ({ page }) => {
  await openDice(page);
  await roll(page, '1d8', 'Sword');
  await roll(page, '1d6', 'Dagger');
  const entries = recentOf(page).getByRole('listitem');
  const buttonsOf = async (index: number) => {
    await entries.nth(index).hover();
    return Promise.all(
      (await entries.nth(index).locator('[data-roll-actions] button').all()).map(
        async (control) => (await box(control)).x,
      ),
    );
  };
  expect(await buttonsOf(0)).toEqual(await buttonsOf(1));
  await page.mouse.move(900, 600);
  await page.locator('body').click({ position: { x: 900, y: 600 } });
  await expect(entries.first().locator('[data-roll-actions]')).toBeHidden();
  await entries
    .first()
    .getByRole('button', { name: /^Show Dagger/ })
    .click();
  await expect(recentOf(page).getByRole('status', { name: 'Last roll' })).toHaveCount(0);
});

test('the modifier buttons look as usable as they are', async ({ page }) => {
  await openDice(page);
  const color = (name: string) =>
    button(page, name).evaluate((element) => getComputedStyle(element).color);
  const text = await roller(page)
    .getByRole('textbox', { name: 'Modifier' })
    .evaluate((element) => getComputedStyle(element).color);
  expect(await color('Increase the modifier')).toBe(text);
  await formulaOf(page).fill('nonsense');
  expect(await color('Increase the modifier')).not.toBe(text);
});

test('says what is wrong with a formula before rolling it', async ({ page }) => {
  await openDice(page);
  for (const [formula, problem] of [
    ['2d6kh3', 'Keep at least 1 die, at most all'],
    ['2d', 'Not a complete roll yet'],
    ['101d6', 'At most 100 dice'],
  ] as const) {
    await formulaOf(page).fill(formula);
    await expect(roller(page).getByText(problem)).toBeVisible();
    await expect(button(page, 'Roll')).toBeDisabled();
    await formulaOf(page).press('Enter');
  }
  await formulaOf(page).fill('2d6kh2');
  await expect(roller(page).getByText('2–12, average 7')).toBeVisible();
  await formulaOf(page).press('Enter');
  await expect(recentOf(page).getByRole('listitem')).toHaveCount(1);
});

test('each kind of roll reaches the server and follows its rule', async ({ page }) => {
  await openDice(page);
  for (const [formula, total] of [
    ['3d2kh2 + 100', /10[2-4]/],
    ['3d2kl1 + 100', /10[12]/],
    ['3d2dl2 + 100', /10[12]/],
    ['3d2dh1 + 100', /10[2-4]/],
    ['1d2r1 + 100', /10[12]/],
  ] as const) {
    await roll(page, formula);
    await expect(lastRoll(page)).toContainText(formula);
    await expect(lastRoll(page)).toHaveText(total);
  }
});

test('edits a saved roll in place, or leaves it alone on cancel', async ({ page }) => {
  await openDice(page);
  await roll(page, '1d20 + 2', 'Initiative');
  await save(page, 'Initiative');

  await editSaved(page, 'Initiative');
  await expect(formulaOf(page)).toBeFocused();
  await expect(formulaOf(page)).toHaveValue('1d20 + 2');
  await labelOf(page).fill('Changed');
  await button(page, 'Cancel').click();
  await expect(savedOf(page)).toContainText('Initiative');
  await expect(savedOf(page)).not.toContainText('Changed');

  await editSaved(page, 'Initiative');
  await formulaOf(page).fill('2d20kh');
  await labelOf(page).fill('Stealth');
  await formulaOf(page).fill('2d20kx');
  await expect(button(page, 'Save')).toBeDisabled();
  await formulaOf(page).fill('2d20kh1');
  await labelOf(page).press('Enter');
  await expect(savedOf(page).getByRole('listitem')).toHaveText(/^Stealth2d20kh1/);
  await expect(recentOf(page).getByRole('listitem')).toHaveCount(1);
  await expect(recentOf(page)).toContainText('Initiative');
  await expect(button(page, 'Save')).toHaveCount(0);

  await page.reload();
  await expect(savedOf(page)).toContainText('Stealth');
});

test('removing the saved roll being edited goes back to rolling', async ({ page }) => {
  await openDice(page);
  await roll(page, '1d8', 'Sword');
  await save(page, 'Sword');
  await editSaved(page, 'Sword');
  await savedRow(page, 'Sword').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(button(page, 'Save')).toHaveCount(0);
  await expect(formulaOf(page)).toHaveValue('1d8');
  await button(page, 'Roll').click();
  await expect(recentOf(page).getByRole('listitem')).toHaveCount(2);
});

test('edits a recent roll into a new one and keeps the old result', async ({ page }) => {
  await openDice(page);
  await roll(page, '1d2 + 100', 'Attack');
  await lastRoll(page).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Change and roll' }).click();
  await expect(labelOf(page)).toHaveValue('Attack');
  await roll(page, '1d2 + 200', 'Big attack');
  const entries = recentOf(page).getByRole('listitem');
  await expect(entries).toHaveText([/^Big attack.*20[12]$/, /^10[12]Attack/]);
});

test('keeps a hundred rolls, and stays quick to type in', async ({ page }) => {
  await openDice(page);
  await roll(page, '1d6');
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith('RECENT_ROLLS:'));
    if (!key) throw new Error('no recent rolls');
    const saved = JSON.parse(localStorage.getItem(key) ?? '');
    saved.state.rolls = Array.from({ length: 100 }, (_, index) => ({
      id: String(index),
      formula: '1d20',
      label: `Roll ${index}`,
      total: 7,
    }));
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  const entries = recentOf(page).getByRole('listitem');
  await expect(entries).toHaveCount(100);
  await formulaOf(page).pressSequentially('2d6 + 1d20 + 4');
  await expect(formulaOf(page)).toHaveValue('2d6 + 1d20 + 4');
  await button(page, 'Roll').click();
  await expect(entries.first()).toContainText('2d6 + 1d20 + 4');
  await expect(entries).toHaveCount(100);
  await expect(entries.last()).toContainText('Roll 98');

  await entries.last().scrollIntoViewIfNeeded();
  await entries.last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Change and roll' }).click();
  await expect(formulaOf(page)).toBeInViewport();
  await expect(button(page, 'd4')).toBeInViewport();
});

test('one click rolls a saved roll, and any older roll shows its dice', async ({ page }) => {
  await openDice(page);
  await roll(page, '3d2 + 100', 'Dagger');
  await save(page, 'Dagger');
  await savedRow(page, 'Dagger').getByRole('button', { name: 'Roll Dagger' }).first().click();
  const entries = recentOf(page).getByRole('listitem');
  await expect(entries).toHaveCount(2);
  await roll(page, '1d20');
  await entries
    .nth(2)
    .getByRole('button', { name: /^Show Dagger/ })
    .click();
  await expect(entries.nth(2)).toContainText('3d2 + 100');
  await savedRow(page, 'Dagger').getByRole('button', { name: 'Roll Dagger' }).first().click();
  await expect(entries).toHaveCount(4);
  await expect(entries.first().getByRole('status', { name: 'Last roll' })).toContainText(
    '3d2 + 100',
  );
});

test('a roll to the GM says so on its button and in the history', async ({ page }) => {
  await openDice(page);
  await button(page, 'Everyone sees the roll').click();
  await formulaOf(page).fill('1d20');
  await button(page, 'Roll to GM').click();
  await expect(lastRoll(page).locator('[aria-label="Only the GM sees the roll"]')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Only the GM sees the roll')).toBeVisible();
});

test('Saved and History collapse and resize like the other panels', async ({ page }) => {
  await openDice(page, 300);
  for (const name of ['One', 'Two', 'Three', 'Four']) {
    await roll(page, '1d20', name);
    await save(page, name);
  }
  const before = await box(savedOf(page));
  const sash = await box(roller(page).getByRole('separator'));
  await page.mouse.move(sash.x + 60, sash.y + sash.height / 2);
  await page.mouse.down();
  await page.mouse.move(sash.x + 60, sash.y + 50, { steps: 5 });
  await page.mouse.up();
  const after = await box(savedOf(page));
  expect(after.height).toBeGreaterThan(before.height + 30);
  await page.reload();
  expect((await box(savedOf(page))).height).toBeCloseTo(after.height, 0);
  await savedOf(page).getByRole('button', { name: 'Saved' }).click();
  expect((await box(savedOf(page))).height).toBeLessThan(30);
  const history = await box(recentOf(page));
  const panel = await box(roller(page));
  expect(history.y + history.height).toBeCloseTo(panel.y + panel.height, 0);
});

test('a low window scrolls to the history', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 360 });
  await openDice(page, 160);
  await roll(page, '4d6kh3 + 1d20 + 2', 'Initiative');
  await lastRoll(page).hover();
  await recentOf(page).getByRole('button', { name: 'Roll Initiative' }).click();
  await expect(recentOf(page).getByRole('listitem')).toHaveCount(2);
});

for (const width of [160, 200, 420]) {
  test(`every control fits a ${width}px drawer`, async ({ page }) => {
    await openDice(page, width);
    await roll(page, '10d100r10!kh5 + 2d6 + 1d20 - 12', 'A rather long name for a roll');
    await save(page, 'A rather long name for a roll');
    await savedOf(page).getByRole('listitem').hover();
    await savedOf(page).getByRole('button', { name: /^Edit/ }).click();
    await button(page, 'Everyone sees the roll').click();
    await expect(savedOf(page).getByText('A rather long name')).toBeVisible();
    expect((await box(savedOf(page).getByText('A rather long name'))).width).toBeGreaterThan(60);
    const panel = await box(roller(page));
    for (const control of await roller(page).getByRole('button').all()) {
      const problem = await control.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const text = range.getBoundingClientRect();
        const { left, right } = element.getBoundingClientRect();
        const clips = element.hasAttribute('aria-label') && !!element.closest('li');
        return !clips && (text.left < left - 1 || text.right > right + 4) && element.textContent;
      });
      expect(problem, 'text is wider than its button').toBeFalsy();
      const { x, width: wide } = await box(control);
      expect(x, control.toString()).toBeGreaterThanOrEqual(panel.x);
      expect(x + wide, control.toString()).toBeLessThanOrEqual(panel.x + panel.width);
    }
    const modifier = roller(page).getByRole('textbox', { name: 'Modifier' });
    expect(await modifier.evaluate((input) => input.scrollWidth - input.clientWidth)).toBe(0);
    const edges = async (name: string) => {
      const { x, width: wide, height } = await box(button(page, name));
      return { left: x, right: x + wide, height };
    };
    expect(await edges('Save')).toEqual(await edges('Roll to GM'));
    const formula = formulaOf(page);
    expect(await formula.evaluate((input) => input.scrollHeight - input.clientHeight)).toBe(0);

    const trigger = button(page, 'Rules');
    const { x, width: wide } = await box(trigger);
    await trigger.click();
    const rules = page.getByRole('dialog', { name: 'Rules' });
    await expect
      .poll(async () => (await box(rules)).x, 'the formula stays in sight')
      .toBeGreaterThanOrEqual(x + wide);
    const dialog = await box(rules);
    const size = page.viewportSize();
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(size?.width ?? 0);
    expect(dialog.y).toBeGreaterThanOrEqual(0);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(size?.height ?? 0);
  });
}

test('touch: big targets, and every action without hovering', async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  try {
    await openDice(page);
    await roll(page, '1d8', 'Sword');
    await button(page, 'More for Sword').tap();
    await page.getByRole('menuitem', { name: 'Save', exact: true }).tap();
    for (const name of ['d4', 'Rules', 'Roll', 'Increase the modifier', 'More for Sword']) {
      const { width, height } = await box(button(page, name).first());
      expect(height, name).toBeGreaterThanOrEqual(43);
      expect(width, name).toBeGreaterThanOrEqual(30);
    }
    await button(page, 'Rules').tap();
    const rules = page.getByRole('dialog', { name: 'Rules' });
    await expect(async () => {
      const { x, y, width, height } = await box(rules);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(390);
      expect(y + height).toBeLessThanOrEqual(844);
    }).toPass({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await button(page, 'More for Sword').first().tap();
    await page.getByRole('menuitem', { name: 'Edit' }).tap();
    await expect(labelOf(page)).toHaveValue('Sword');
  } finally {
    await context.close();
  }
});

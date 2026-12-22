import {
  createAccountRoom,
  expect,
  gamemasterOn,
  openPanel,
  type Page,
  registerAccount,
  test,
} from './fixtures';
import {
  box,
  expectCleanLayout,
  expectLabelsOnOneLine,
  expectNoHorizontalOverflow,
  expectNoOverlap,
  expectWithinViewport,
  WIDTHS,
} from './layout';

// German, whose labels are the longest, at both sides of every breakpoint.

const speakGerman = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('fumblevtt.language', 'de-DE'));

async function atEveryWidth(page: Page, check: () => Promise<void>) {
  for (const width of WIDTHS) {
    await test.step(`${width}px wide`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await expectCleanLayout(page);
      await expectNoHorizontalOverflow(page);
      await check();
    });
  }
}

test('the welcome page fits every width', async ({ page }) => {
  await speakGerman(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await atEveryWidth(page, async () => {
    const brand = await box(page.getByRole('banner').getByRole('link').first());
    const heading = await box(page.getByRole('heading', { level: 1 }));
    expect(Math.abs(brand.x - heading.x), 'the page has one left edge').toBeLessThanOrEqual(1);
  });
});

test('the lobby filters show their whole labels at every width', async ({ page }) => {
  await speakGerman(page);
  await registerAccount(page);
  await createAccountRoom(page, 'Gruft', '2030-12-21T19:00:00Z');
  await page.goto('/');
  const filters = page.getByRole('navigation', { name: 'Deine Räume' });
  await expect(filters).toBeVisible();
  await atEveryWidth(page, () => expectLabelsOnOneLine(filters));
});

for (const section of ['Allgemein', 'Benutzer', 'Berechtigungen', 'Module']) {
  test(`room management fits every width: ${section}`, async ({ page }) => {
    await speakGerman(page);
    await registerAccount(page);
    await createAccountRoom(page, 'Gruft');
    await page.goto('/');
    await page.getByRole('button', { name: /Gruft.*bearbeiten/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Raumverwaltung' });
    await dialog.getByRole('tab', { name: section }).click();
    await atEveryWidth(page, () => expectLabelsOnOneLine(dialog));
  });
}

test('room management tabs stay inside the dialog with enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await speakGerman(page);
  await registerAccount(page);
  await createAccountRoom(page, 'Gruft');
  await page.goto('/');
  await page.getByRole('button', { name: /Gruft.*bearbeiten/ }).click();
  const tabs = page.getByRole('dialog', { name: 'Raumverwaltung' }).getByRole('tab');
  await expect(tabs).toHaveCount(4);
  await page.addStyleTag({ content: '[role=tab] { font-size: 24px !important; }' });
  for (const tab of await tabs.all()) await expectWithinViewport(page, tab);
});

test('a closed drawer takes no keyboard focus', async ({ page }) => {
  await gamemasterOn(page, 'Closed drawers');
  await expect(page.locator('aside')).toHaveCount(2);
  const reachable = () =>
    page
      .locator('aside')
      .first()
      .locator('input, button, [tabindex="0"]')
      .evaluateAll(
        (controls) =>
          controls.filter((control) => control.checkVisibility({ visibilityProperty: true }))
            .length,
      );
  await expect.poll(reachable).toBe(0);
  await openPanel(page, 'Notes');
  await expect.poll(reachable).toBeGreaterThan(0);
});

test('the dice modifier shows large numbers whole', async ({ page }) => {
  await gamemasterOn(page, 'Modifier');
  await openPanel(page, 'Dice');
  await page.getByRole('textbox', { name: 'Formula' }).fill('1d20 + 999999');
  const modifier = page.getByRole('textbox', { name: 'Modifier' });
  await expect(modifier).toHaveValue('+999999');
  expect(
    await modifier.evaluate((input) => input.scrollWidth - input.clientWidth),
  ).toBeLessThanOrEqual(0);
  const controls = [
    page.getByRole('button', { name: 'Decrease the modifier' }),
    modifier,
    page.getByRole('button', { name: 'Increase the modifier' }),
    page.getByRole('button', { name: 'Roll', exact: true }),
  ];
  await expectNoOverlap(controls);
  await modifier.fill('9'.repeat(40));
  await expectNoOverlap(controls);
});

import {
  expect,
  explorer,
  gamemaster,
  gamemasterOn,
  type Locator,
  openPanel,
  type Page,
  player,
  type Session,
  test,
} from './fixtures';
import { box } from './layout';

const MIN_HEIGHT = 66;

const region = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true }).filter({ visible: true });
const toggle = (page: Page, name: string) =>
  region(page, name).getByRole('button', { name, exact: true });
const heightOf = async (locator: Locator) => (await box(locator)).height;
const search = (page: Page) =>
  page.getByRole('searchbox', { name: 'Search' }).filter({ visible: true });

async function dragTop(page: Page, section: Locator, delta: number) {
  const { x, y, width } = await box(section);
  await page.mouse.move(x + width / 2, y);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + delta / 2, { steps: 4 });
  await page.mouse.move(x + width / 2, y + delta, { steps: 4 });
  await page.mouse.up();
}

async function expectFilled(page: Page, names: readonly string[]) {
  const boxes = await Promise.all(names.map((name) => box(region(page, name))));
  boxes.slice(1).forEach((next, index) => {
    const previous = boxes[index];
    expect(previous && previous.y + previous.height, 'no gap or overlap').toBeCloseTo(next.y, -0.5);
  });
  const last = boxes.at(-1);
  const drawer = await box(region(page, names[0] ?? '').locator('xpath=ancestor::aside[1]'));
  expect(last && last.y + last.height).toBeCloseTo(drawer.y + drawer.height, -0.5);
}

const SECTIONS = ['Library', 'Players’ notes', 'Linked mentions'] as const;

async function notesWithThreeSections(gm: Session, players: readonly Session[], perPlayer = 1) {
  await openPanel(gm.page, 'Notes');
  await explorer(gm.page, 'Notes').createInline('New folder...', 'Mine');
  for (const { page } of players) {
    await openPanel(page, 'Notes');
    for (let index = 0; index < perPlayer; index++) {
      await explorer(page, 'Notes').createInline('New folder...', `Folder ${index}`);
    }
  }
  for (const name of SECTIONS) await expect(region(gm.page, name)).toBeVisible();
}

test.describe('section sizes', () => {
  test('a section is as tall as its content until it is resized', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Natural');
    const alice = await player(browser, gm, 'Alice');
    await notesWithThreeSections(gm, [alice], 3);
    const players = region(gm.page, 'Players’ notes');
    await expect(players.getByRole('treeitem')).toHaveCount(3);
    const hidden = await players
      .locator('[data-explorer-scroll]')
      .evaluate((body) => body.scrollHeight - body.clientHeight);
    expect(hidden, 'nothing needs scrolling').toBe(0);
    await expectFilled(gm.page, SECTIONS);
  });

  test('a section grows, shrinks to its minimum, and keeps its size', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Resize');
    const alice = await player(browser, gm, 'Alice');
    const { page } = gm;
    await notesWithThreeSections(gm, [alice]);
    const players = region(page, 'Players’ notes');
    const links = region(page, 'Linked mentions');

    const before = { players: await heightOf(players), links: await heightOf(links) };
    await dragTop(page, players, -200);
    expect(await heightOf(players)).toBeCloseTo(before.players + 200, -0.5);
    expect(await heightOf(links), 'other sections keep theirs').toBeCloseTo(before.links, -0.5);
    await expectFilled(page, SECTIONS);

    await dragTop(page, players, 2000);
    expect(await heightOf(players)).toBeCloseTo(MIN_HEIGHT, -0.5);

    const pushed = await heightOf(links);
    await dragTop(page, links, -150);
    expect(await heightOf(links), 'takes room past a section at its minimum').toBeCloseTo(
      pushed + 150,
      -0.5,
    );
    expect(await heightOf(players)).toBeCloseTo(MIN_HEIGHT, -0.5);
    await dragTop(page, links, -2000);
    for (const name of SECTIONS) {
      expect(await heightOf(region(page, name)), name).toBeGreaterThanOrEqual(MIN_HEIGHT - 2);
    }
    await expectFilled(page, SECTIONS);

    const saved = await heightOf(links);
    await page.reload();
    await expect(links).toBeVisible();
    expect(await heightOf(links)).toBeCloseTo(saved, -0.5);
  });

  for (const width of [160, 240, 400]) {
    test(`placeholder text never needs a scrollbar at ${width}px`, async ({ page }) => {
      const gm = await gamemasterOn(page, 'Placeholder');
      expect(gm.roomId).toBeTruthy();
      await openPanel(page, 'Notes');
      await explorer(page, 'Notes').createInline('New folder...', 'Mine');
      await page.evaluate((value) => {
        const saved = JSON.parse(localStorage.getItem('SCENES_DRAWER') ?? '{}');
        saved.state.width = value;
        localStorage.setItem('SCENES_DRAWER', JSON.stringify(saved));
      }, width);
      await page.setViewportSize({ width: 1000, height: 560 });
      await page.reload();
      const panels = [
        ['Notes', ['Linked mentions']],
        ['Scenes', ['Audio']],
        ['Dice', ['Saved', 'History']],
      ] as const;
      const expectWhole = async (name: string) => {
        const section = region(page, name);
        const text = await box(section.locator('[data-explorer-message]'));
        const around = await box(section);
        expect(text.y + text.height, name).toBeLessThanOrEqual(around.y + around.height + 1);
        const scrolls = await section.evaluate((root) =>
          [root, ...root.querySelectorAll('*')].some(
            (element) =>
              getComputedStyle(element).overflowY === 'auto' &&
              element.scrollHeight > element.clientHeight,
          ),
        );
        expect(scrolls, `${name} scrolls`).toBe(false);
      };
      for (const [panel, names] of panels) {
        await openPanel(page, panel);
        const last = region(page, names.at(-1) ?? '');
        await last.scrollIntoViewIfNeeded();
        await dragTop(page, last, -60);
        await dragTop(page, last, 400);
        for (const name of names) await expectWhole(name);
      }

      await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem('SCENES_DRAWER') ?? '{}');
        const keys = Object.keys(saved.state.sectionHeights);
        saved.state.sectionHeights = Object.fromEntries(keys.map((key) => [key, 66]));
        localStorage.setItem('SCENES_DRAWER', JSON.stringify(saved));
      });
      for (const height of [560, 300]) {
        await page.setViewportSize({ width: 1000, height });
        await page.reload();
        for (const [panel, names] of panels) {
          await openPanel(page, panel);
          for (const name of names) await expectWhole(name);
        }
      }
    });
  }

  test('every panel has its own sizes', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Own sizes');
    const alice = await player(browser, gm, 'Alice');
    await openPanel(alice.page, 'Characters');
    await explorer(alice.page, 'Characters').createInline('New folder', 'Party');
    await openPanel(alice.page, 'Notes');
    await explorer(alice.page, 'Notes').createInline('New folder...', 'Lore');
    const { page } = gm;
    await openPanel(page, 'Characters');
    const characters = await heightOf(region(page, 'Players’ characters'));
    await openPanel(page, 'Tokens');
    const tokens = await heightOf(region(page, 'Players'));
    await openPanel(page, 'Notes');
    await dragTop(page, region(page, 'Players’ notes'), -250);
    await openPanel(page, 'Characters');
    expect(await heightOf(region(page, 'Players’ characters'))).toBeCloseTo(characters, -0.5);
    await openPanel(page, 'Tokens');
    expect(await heightOf(region(page, 'Players'))).toBeCloseTo(tokens, -0.5);
  });

  test('the separator works from the keyboard', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Keys');
    const alice = await player(browser, gm, 'Alice');
    await notesWithThreeSections(gm, [alice]);
    const players = region(gm.page, 'Players’ notes');
    const before = await heightOf(players);
    const separator = gm.page
      .getByRole('separator', { name: 'Resize sections' })
      .filter({ visible: true })
      .first();
    await separator.press('ArrowUp');
    await separator.press('ArrowUp');
    expect(await heightOf(players)).toBeCloseTo(before + 32, -0.5);
  });

  test('collapsed sections leave their room to the open ones', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Collapse');
    const alice = await player(browser, gm, 'Alice');
    await notesWithThreeSections(gm, [alice]);
    const { page } = gm;
    await toggle(page, 'Library').click();
    await expectFilled(page, SECTIONS);
    await toggle(page, 'Players’ notes').click();
    await expectFilled(page, SECTIONS);
    await toggle(page, 'Library').click();
    await expectFilled(page, SECTIONS);
    const links = region(page, 'Linked mentions');
    const before = await heightOf(links);
    await dragTop(page, links, -100);
    expect(await heightOf(links), 'resizes across a collapsed section').toBeCloseTo(
      before + 100,
      -0.5,
    );
  });

  for (const size of [
    { width: 1280, height: 420 },
    { width: 640, height: 360 },
  ]) {
    test(`every section stays reachable in a ${size.width}×${size.height} window`, async ({
      browser,
    }) => {
      const gm = await gamemaster(browser, 'Short');
      const alice = await player(browser, gm, 'Alice');
      const bob = await player(browser, gm, 'Bob');
      await notesWithThreeSections(gm, [alice, bob], 8);
      await dragTop(gm.page, region(gm.page, 'Players’ notes'), -500);
      await gm.page.setViewportSize(size);
      for (const name of SECTIONS) {
        const header = toggle(gm.page, name);
        await header.scrollIntoViewIfNeeded();
        const { y, height } = await box(header);
        expect(y, name).toBeGreaterThanOrEqual(0);
        expect(y + height, name).toBeLessThanOrEqual(size.height);
        await header.click({ trial: true });
      }
    });
  }
});

test.describe('a collapsed library', () => {
  test('opens for what happens inside it', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Collapsed');
    const { page } = gm;
    await openPanel(page, 'Notes');
    const notes = explorer(page, 'Notes');
    await notes.createInline('New note...', 'Mill');
    await toggle(page, 'Library').click();
    await expect(notes.row('Mill')).toBeHidden();

    await search(page).fill('mill');
    await expect(notes.row('Mill')).toBeVisible();
    await search(page).fill('');
    await expect(notes.row('Mill')).toBeHidden();

    await page.getByRole('tab', { name: /Mill/ }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Reveal in sidebar' }).click();
    await expect(notes.row('Mill')).toBeInViewport();

    await toggle(page, 'Library').click();
    await search(page).hover();
    await page.getByRole('button', { name: 'New note...' }).filter({ visible: true }).click();
    const name = notes.tree.getByRole('textbox');
    await expect(name).toBeFocused();
    await name.fill('Bridge');
    await name.press('Enter');
    await expect(notes.row('Bridge')).toBeVisible();
  });

  test('a player’s collapsed tree opens when one of their notes is revealed', async ({
    browser,
  }) => {
    const gm = await gamemaster(browser, 'Reveal');
    const alice = await player(browser, gm, 'Alice');
    await openPanel(alice.page, 'Notes');
    await explorer(alice.page, 'Notes').createInline('New note...', 'Diary');
    const { page } = gm;
    await openPanel(page, 'Notes');
    const row = explorer(page, 'Alice’s notes'.replace('’', "'")).row('Diary');
    await row.dblclick();
    await region(page, 'Players’ notes').getByRole('button', { name: /Alice/ }).click();
    await toggle(page, 'Players’ notes').click();
    await expect(row).toBeHidden();
    await page.getByRole('tab', { name: /Diary/ }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Reveal in sidebar' }).click();
    await expect(row).toBeInViewport();
  });
});

test('the first item is named where the empty panel was', async ({ browser }) => {
  const { page } = await gamemaster(browser, 'First');
  await openPanel(page, 'Notes');
  const empty = page.locator('[data-explorer-empty]').filter({ visible: true });
  await empty.getByRole('button', { name: /^New note/ }).click();
  await expect(empty).toHaveCount(0);
  const name = explorer(page, 'Notes').tree.getByRole('textbox');
  await expect(name).toBeFocused();
  await name.press('Escape');
  await expect(empty).toBeVisible();
});

test('a file no panel takes never replaces the room', async ({ browser }) => {
  const { page } = await gamemaster(browser, 'Stay');
  for (const panel of ['Scenes', 'Notes', 'Characters', 'Tokens', 'Audio', 'Dice', 'Chat']) {
    await openPanel(page, panel);
    const blocked = await page.evaluate(() => {
      const panels = [...document.querySelectorAll('aside')].filter((aside) => aside.clientWidth);
      return panels.flatMap((aside) =>
        [...aside.querySelectorAll('input, [role=tree], button')]
          .filter((element) => element.checkVisibility())
          .map((element) => {
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(new File(['x'], 'a.exe', { type: 'application/x-msdownload' }));
            const event = new DragEvent('dragover', {
              bubbles: true,
              cancelable: true,
              dataTransfer,
            });
            element.dispatchEvent(event);
            element.dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer }));
            return event.defaultPrevented;
          }),
      );
    });
    expect(blocked.length, panel).toBeGreaterThan(0);
    expect(blocked, panel).not.toContain(false);
  }
});

async function expectWholeInRow(text: Locator, row: Locator) {
  const { x, width } = await box(text);
  const around = await box(row);
  expect(x + width).toBeLessThanOrEqual(around.x + around.width);
  expect(await text.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  expect(width).toBeGreaterThan(15);
}

test('long names keep their room next to secondary text', async ({ browser }) => {
  const { page } = await gamemaster(browser, 'Names');
  await openPanel(page, 'Tokens');
  await page
    .locator('[data-explorer-empty]')
    .filter({ visible: true })
    .getByRole('button', { name: /^New token/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('The very long winded bandit captain');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const row = explorer(page, 'Tokens').tree.getByRole('treeitem').first();
  const name = row.getByText('The very long winded bandit captain');
  expect((await box(name)).width).toBeGreaterThan((await box(row)).width * 0.45);
  await expectWholeInRow(row.getByText('1×1'), row);
});

test.describe('a player’s tree', () => {
  test('creates from the keyboard through its menu, even when collapsed', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Menu');
    await player(browser, gm, 'Alice');
    const { page } = gm;
    await openPanel(page, 'Characters');
    const alice = page.locator('[data-player-tree="Alice"]').filter({ visible: true });
    const header = alice.getByRole('button', { name: /Alice/ });
    await header.click();
    await header.click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'New folder', exact: true }).press('Enter');
    const name = alice.getByRole('textbox');
    await expect(name).toBeFocused();
    await name.fill('Gift');
    await name.press('Enter');
    await expect(alice.getByRole('treeitem')).toContainText('Gift');
  });

  test('keeps the open folder in sight while scrolling', async ({ browser }) => {
    test.slow();
    const gm = await gamemaster(browser, 'Sticky');
    const alice = await player(browser, gm, 'Alice');
    await openPanel(alice.page, 'Characters');
    const hers = explorer(alice.page, 'Characters');
    await hers.createInline('New folder', 'Party');
    for (let index = 0; index < 12; index++) {
      await hers.createInline('New folder', `Member ${index}`, 'Party');
    }
    const { page } = gm;
    await openPanel(page, 'Characters');
    const section = region(page, 'Players’ characters');
    await explorer(page, "Alice's characters").row('Party').click();
    await dragTop(page, section, 1000);
    const body = section.locator('[data-explorer-scroll]');
    await body.evaluate((element) => element.scrollTo({ top: 120 }));
    const top = (await box(body)).y;
    const pinned = section.getByText('Party', { exact: true }).first();
    await expect(async () => {
      expect((await box(pinned)).y).toBeCloseTo(top, -1);
    }).toPass({ timeout: 5000 });
  });
});

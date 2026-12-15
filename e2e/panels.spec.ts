import type { Browser, BrowserContextOptions } from '@playwright/test';
import {
  apiJson,
  expect,
  explorer,
  gamemaster,
  gamemasterOn,
  type Locator,
  openPanel,
  type Page,
  player,
  PNG_BYTES,
  type Session,
  test,
} from './fixtures';
import { box } from './layout';

const visible = (locator: Locator) => locator.filter({ visible: true });
const emptyState = (page: Page) => visible(page.locator('[data-explorer-empty]'));
const searchBox = (page: Page) => visible(page.getByRole('searchbox', { name: 'Search' })).first();
const dropOverlay = (page: Page, state: 'accepted' | 'rejected') =>
  page.locator(`[data-explorer-drop="${state}"]`);
const drawerOf = (locator: Locator) => locator.locator('xpath=ancestor::aside[1]');
const chat = (page: Page) =>
  page.getByRole('complementary').filter({ has: page.getByRole('combobox', { name: 'Message' }) });

async function withContext<T>(
  browser: Browser,
  options: BrowserContextOptions,
  run: (page: Page) => Promise<T>,
) {
  const context = await browser.newContext(options);
  try {
    return await run(await context.newPage());
  } finally {
    await context.close();
  }
}

async function dragFiles(
  target: Locator,
  type: 'dragover' | 'drop' | 'dragleave',
  files: { name: string; type: string; bytes?: number[] }[],
) {
  const transfer = await target.page().evaluateHandle((list) => {
    const data = new DataTransfer();
    for (const file of list) {
      data.items.add(new File([new Uint8Array(file.bytes ?? [1])], file.name, { type: file.type }));
    }
    return data;
  }, files);
  await target.dispatchEvent(type, { dataTransfer: transfer });
}

async function expectInside(inner: Locator, outer: Locator) {
  await expect(async () => {
    const a = await box(inner);
    const b = await box(outer);
    expect(a.x, `${inner.toString()} starts inside`).toBeGreaterThanOrEqual(b.x - 1);
    expect(a.x + a.width, `${inner.toString()} ends inside`).toBeLessThanOrEqual(b.x + b.width + 1);
  }).toPass({ timeout: 5000 });
}

async function expectPanelsFit(page: Page) {
  const problems = await page.evaluate(() => {
    const panels = [...document.querySelectorAll('aside')].filter(
      (aside) => aside.getBoundingClientRect().width > 0,
    );
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      elements: panels.flatMap((panel) =>
        [panel, ...panel.querySelectorAll('*')]
          .filter((element) => {
            const { overflowX } = getComputedStyle(element);
            return (
              (overflowX === 'auto' || overflowX === 'scroll') &&
              element.clientWidth > 0 &&
              element.scrollWidth > element.clientWidth + 1
            );
          })
          .map((element) => `${element.tagName}.${String(element.className).split(' ')[0]}`),
      ),
    };
  });
  expect(problems.page, 'the page scrolls sideways').toBeLessThanOrEqual(0);
  expect(problems.elements, 'these parts of a panel scroll sideways').toEqual([]);
}

async function expectNoSidewaysScroll(locator: Locator) {
  const { scrollWidth, clientWidth } = await locator.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(scrollWidth, `${locator.toString()} scrolls sideways`).toBeLessThanOrEqual(
    clientWidth + 1,
  );
}

test.describe('empty panels', () => {
  test('every empty explorer panel explains itself and offers its actions', async ({ page }) => {
    await gamemasterOn(page, 'Empty');
    const expected = [
      ['Notes', 'No notes yet', ['New note', 'New folder'], true],
      ['Tokens', 'No tokens yet', ['New token', 'New folder'], true],
      ['Audio', 'No audio yet', ['Upload audio', 'New folder'], true],
    ] as const;
    for (const [panel, title, cards, takesFiles] of expected) {
      await openPanel(page, panel);
      const empty = emptyState(page);
      await expect(empty).toContainText(title);
      for (const card of cards) {
        await expect(empty.getByRole('button', { name: new RegExp(`^${card}`) })).toBeVisible();
      }
      await expect(empty.getByRole('button', { name: /or click to choose files/ })).toHaveCount(
        takesFiles ? 1 : 0,
      );
    }
  });

  test('Scenes explains itself without scenes, also to players who only look', async ({
    browser,
  }) => {
    const gm = await gamemaster(browser, 'No scenes');
    await apiJson(gm.page, 'PUT', `/api/rooms/${gm.roomId}/permissions`, {
      Player: { navigateScenes: true },
    });
    const alice = await player(browser, gm, 'Alice');
    for (const { page } of [gm, alice]) {
      await page.route('**/api/rooms/*/scenes', (route) =>
        route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.fallback(),
      );
      await page.reload();
      await openPanel(page, 'Scenes');
      await expect(emptyState(page)).toContainText('No scenes yet');
    }
    await expect(emptyState(alice.page).getByRole('button')).toHaveCount(0);

    for (const [card, name] of [
      ['New folder', 'Act one'],
      ['New scene', 'Tavern'],
    ] as const) {
      await emptyState(gm.page)
        .getByRole('button', { name: new RegExp(`^${card}`) })
        .click();
      await expect(emptyState(gm.page)).toHaveCount(0);
      const input = explorer(gm.page, 'Scenes').tree.getByRole('textbox');
      await input.fill(name);
      const created = gm.page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.url().includes('/scenes'),
      );
      await input.press('Enter');
      expect((await created).ok()).toBe(true);
      await expect(emptyState(gm.page)).toBeVisible();
    }
  });

  test('a card starts creating, and the drop zone opens the file picker', async ({ page }) => {
    await gamemasterOn(page, 'Cards');
    await openPanel(page, 'Notes');
    await emptyState(page)
      .getByRole('button', { name: /^New note/ })
      .click();
    const name = explorer(page, 'Notes').tree.getByRole('textbox');
    await name.fill('Session one');
    await name.press('Enter');
    await expect(explorer(page, 'Notes').row('Session one')).toBeVisible();
    await expect(emptyState(page)).toHaveCount(0);

    await openPanel(page, 'Tokens');
    const chooser = page.waitForEvent('filechooser');
    await emptyState(page)
      .getByRole('button', { name: /or click to choose files/ })
      .click();
    expect((await chooser).isMultiple()).toBe(true);
  });

  test('a gamemaster without sheet modules is told how to get one', async ({ page }) => {
    await gamemasterOn(page, 'No modules');
    await openPanel(page, 'Characters');
    await expect(emptyState(page)).toContainText('Add one or turn one on in room management');
  });

  test('linked mentions stay hidden until there is a note to link to', async ({ page }) => {
    await gamemasterOn(page, 'Mentions');
    await openPanel(page, 'Notes');
    await expect(page.getByRole('region', { name: 'Linked mentions' })).toHaveCount(0);
    await explorer(page, 'Notes').createInline('New note...', 'Index');
    await expect(page.getByRole('region', { name: 'Linked mentions' })).toBeVisible();
  });
});

test.describe('search', () => {
  test('counts and highlights matches, and offers a way out of none', async ({ page }) => {
    await gamemasterOn(page, 'Search');
    await openPanel(page, 'Notes');
    const notes = explorer(page, 'Notes');
    await notes.createInline('New note...', 'Mill cellar');
    await notes.createInline('New note...', 'Bridge');

    await searchBox(page).fill('mill');
    await expect(visible(page.getByRole('status')).filter({ hasText: '1 result' })).toBeVisible();
    await expect(notes.row('Mill cellar').locator('mark')).toHaveText('Mill');
    await expect(notes.row('Bridge')).toHaveCount(0);

    await searchBox(page).fill('tavern');
    await expect(emptyState(page)).toContainText('No notes match “tavern”');
    await expect(visible(page.getByText('No matches', { exact: true }))).toHaveCount(0);
    await emptyState(page).getByRole('button', { name: 'Clear search' }).click();
    await expect(searchBox(page)).toHaveValue('');
    await expect(notes.row('Bridge')).toBeVisible();
  });

  test('sections without results hide, and other players count as searched', async ({
    browser,
  }) => {
    const gm = await gamemasterOn(await browser.newPage(), 'Players search');
    const alice = await player(browser, gm, 'Alice');
    await openPanel(alice.page, 'Notes');
    await explorer(alice.page, 'Notes').createInline('New note...', 'Alice diary');
    await openPanel(gm.page, 'Notes');
    const players = gm.page.getByRole('region', { name: 'Players’ notes' });
    await expect(players).toContainText('Alice');
    await expect(players).toContainText('1 note');

    await searchBox(gm.page).fill('diary');
    await expect(players).toBeVisible();
    await searchBox(gm.page).fill('nothing like it');
    await expect(players).toHaveCount(0);
    await expect(emptyState(gm.page)).toContainText('Searched the notes of 2 players');
    await gm.page.context().close();
  });
});

test.describe('dropping files', () => {
  const zip = { name: 'campaign.zip', type: 'application/zip' };
  const png = { name: 'pixel.png', type: 'image/png', bytes: PNG_BYTES };

  test('shows where accepted files go and uploads them on drop', async ({ page }) => {
    await gamemasterOn(page, 'Drop');
    await openPanel(page, 'Notes');
    const tree = explorer(page, 'Notes').tree;
    await dragFiles(tree, 'dragover', [png]);
    const bar = dropOverlay(page, 'accepted');
    await expect(bar).toContainText('Drop into Library');
    await expect(bar).toContainText('1 file');
    await dragFiles(tree, 'drop', [png]);
    await expect(bar).toHaveCount(0);
    await expect(tree.getByRole('treeitem').filter({ hasText: 'pixel' })).toBeVisible();
  });

  test('names the skipped files of a mixed drop', async ({ page }) => {
    await gamemasterOn(page, 'Mixed');
    await openPanel(page, 'Tokens');
    const tree = explorer(page, 'Tokens').tree;
    await dragFiles(tree, 'dragover', [png, { name: 'rules.pdf', type: 'application/pdf' }]);
    await expect(dropOverlay(page, 'accepted')).toContainText('1 file will be skipped');
    await dragFiles(tree, 'drop', [png, { name: 'rules.pdf', type: 'application/pdf' }]);
    await expect(dropOverlay(page, 'accepted')).toHaveCount(0);
    await expect(page.getByText('1 file was skipped').first()).toBeVisible();
    await expect(tree.getByRole('treeitem')).toHaveCount(1);
  });

  test('refuses the wrong type in every panel that takes files', async ({ page }) => {
    await gamemasterOn(page, 'Refuse');
    const cases = [
      ['Notes', zip, 'Notes take images and text files'],
      ['Tokens', { name: 'rules.pdf', type: 'application/pdf' }, 'Tokens are made from images'],
      ['Audio', png, 'The audio library takes audio files only'],
      ['Characters', png, 'Only characters exported as .json'],
    ] as const;
    for (const [panel, file, reason] of cases) {
      await openPanel(page, panel);
      const tree = explorer(page, panel).tree;
      await dragFiles(tree, 'dragover', [file]);
      const refused = dropOverlay(page, 'rejected');
      await expect(refused).toContainText('This file can’t be dropped here');
      await expect(refused).toContainText(reason);
      await expectInside(refused, drawerOf(tree));
      await dragFiles(tree, 'dragleave', []);
      await expect(refused).toHaveCount(0);
    }
  });
});

test.describe('header actions', () => {
  test('appear on hover with a mouse', async ({ page }) => {
    await gamemasterOn(page, 'Hover');
    await openPanel(page, 'Notes');
    const newNote = page.getByRole('button', { name: 'New note...' });
    await page.mouse.move(700, 450);
    await expect(newNote).toBeHidden();
    await searchBox(page).hover();
    await expect(newNote).toBeVisible();
  });

  test('stay visible, with larger targets, on a touch screen', async ({ browser }) => {
    await withContext(
      browser,
      { viewport: { width: 900, height: 700 }, hasTouch: true, isMobile: true },
      async (page) => {
        await gamemasterOn(page, 'Touch');
        expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
        await openPanel(page, 'Notes');
        const newNote = page.getByRole('button', { name: 'New note...' });
        await expect(newNote).toBeVisible();
        expect((await box(newNote)).height).toBeGreaterThanOrEqual(31);
      },
    );
  });
});

test.describe('chat', () => {
  test('empty chat offers commands that fill the input', async ({ page }) => {
    await gamemasterOn(page, 'Chips');
    await openPanel(page, 'Chat');
    await chat(page).getByRole('button', { name: '/r 1d20' }).click();
    const input = chat(page).getByRole('combobox', { name: 'Message' });
    await expect(input).toHaveValue('/r 1d20');
    await expect(input).toBeFocused();
  });

  test('the new messages button counts mentions on a single line', async ({ browser }) => {
    const gm = await gamemasterOn(await browser.newPage(), 'Pill');
    const alice = await player(browser, gm, 'Alice');
    const users = await apiJson<{ id: string; name: string; alias?: string | null }[]>(
      gm.page,
      'GET',
      `/api/rooms/${gm.roomId}/users`,
    );
    const me = users.find((user) => user.id === gm.userId);
    if (!me) throw new Error('gamemaster missing');
    const name = me.alias || me.name;

    await openPanel(alice.page, 'Chat');
    const aliceInput = chat(alice.page).getByRole('combobox', { name: 'Message' });
    // Enough to scroll well away from the newest message.
    for (let index = 0; index < 40; index++) {
      await aliceInput.fill(`line ${index}`);
      await aliceInput.press('Enter');
    }
    await openPanel(gm.page, 'Chat');
    await expect(chat(gm.page)).toContainText('line 39');
    const list = chat(gm.page).locator('[data-selectable]');
    await list.evaluate((element) => element.scrollTo({ top: 0 }));
    await list.dispatchEvent('scroll');

    await aliceInput.fill(`@[${name}] look at this`);
    await aliceInput.press('Enter');
    await aliceInput.fill('and this');
    await aliceInput.press('Enter');
    const pill = chat(gm.page).getByRole('button', { name: /2 new/ });
    await expect(pill).toBeVisible();
    await expect(pill.getByLabel('1 mentions you')).toHaveText('@ 1');
    const { height } = await box(pill);
    expect(height, 'the button keeps to one line').toBeLessThanOrEqual(32);
    await expectInside(pill, chat(gm.page));
    await gm.page.context().close();
  });
});

async function expectNoWindowScroll(page: Page) {
  const extra = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(extra, 'the window scrolls').toEqual({ x: 0, y: 0 });
}

async function dragOver(page: Page, from: Locator, to: Locator) {
  const start = await box(from);
  const end = await box(to);
  await page.mouse.move(start.x + 40, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + 40, end.y + end.height / 2, { steps: 8 });
  await page.mouse.move(end.x + 42, end.y + end.height / 2, { steps: 2 });
}

test('the modifier can be typed and stepped', async ({ page }) => {
  await gamemasterOn(page, 'Modifier');
  await openPanel(page, 'Dice');
  const dice = page.getByRole('group', { name: 'Dice roller' });
  const formula = dice.getByRole('textbox', { name: 'Formula' });
  const modifier = dice.getByRole('textbox', { name: 'Modifier' });
  await formula.fill('1d20');
  await modifier.fill('-15');
  await expect(formula).toHaveValue('1d20 - 15');
  await modifier.fill('-');
  await expect(formula).toHaveValue('1d20 - 15');
  await modifier.press('ArrowUp');
  await expect(formula).toHaveValue('1d20 - 14');
  await modifier.fill('0');
  await expect(formula).toHaveValue('1d20');
  await modifier.blur();
  await expect(modifier).toHaveValue('±0');
  await formula.fill('nonsense');
  await expect(modifier).toBeDisabled();
});

test('rolling again does not flicker', async ({ page }) => {
  await gamemasterOn(page, 'Flicker');
  await openPanel(page, 'Dice');
  const dice = page.getByRole('group', { name: 'Dice roller' });
  await dice.getByRole('textbox', { name: 'Formula' }).fill('2d6');
  const roll = dice.getByRole('button', { name: 'Roll', exact: true });
  await roll.click();
  await expect(dice.getByRole('status', { name: 'Last roll' })).toBeVisible();
  const frames = await dice.evaluate(async (panel) => {
    const seen = new Set<string>();
    const submit = panel.querySelector<HTMLButtonElement>('button[type="submit"]');
    for (let frame = 0; frame < 60; frame++) {
      if (frame === 5) submit?.click();
      const card = panel.querySelector('[aria-label="Last roll"]');
      const top = panel.querySelector('section')?.getBoundingClientRect().top;
      seen.add(`card ${!!card}, ${panel.querySelectorAll(':disabled').length} disabled, at ${top}`);
      await new Promise(requestAnimationFrame);
    }
    return [...seen];
  });
  expect(frames, 'the panel looks the same in every frame').toHaveLength(1);
});

test.describe('other players’ sections', () => {
  test('highlight as drop targets and take the dropped item', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Targets');
    await player(browser, gm, 'Alice');
    const { page } = gm;
    for (const [panel, title] of [
      ['Characters', 'Players’ characters'],
      ['Notes', 'Players’ notes'],
    ] as const) {
      await openPanel(page, panel);
      const own = explorer(page, panel);
      const section = page.getByRole('region', { name: title });
      const alice = section.locator('[data-player-tree="Alice"]');
      const targets = [
        section.getByRole('button', { name: title }),
        alice.getByRole('button', { name: /Alice/ }).first(),
      ];
      for (const [index, target] of targets.entries()) {
        const name = `Gift ${index}`;
        await own.createInline(panel === 'Notes' ? 'New folder...' : 'New folder', name);
        await dragOver(page, own.row(name), target);
        await expect(alice).toHaveCSS('outline-style', 'solid');
        await page.mouse.up();
        await expect(alice).not.toHaveCSS('outline-style', 'solid');
        await expect(alice.getByRole('treeitem').filter({ hasText: name })).toBeVisible();
      }
    }
  });

  test('the title is no target when it could mean several players', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Ambiguous');
    await player(browser, gm, 'Alice');
    await player(browser, gm, 'Bob');
    const { page } = gm;
    await openPanel(page, 'Characters');
    const own = explorer(page, 'Characters');
    await own.createInline('New folder', 'Gift');
    const section = page.getByRole('region', { name: 'Players’ characters' });
    await dragOver(
      page,
      own.row('Gift'),
      section.getByRole('button', { name: 'Players’ characters' }),
    );
    await expect(page.locator('[data-explorer-root-drop]')).toHaveCount(0);
    await page.mouse.up();
    await expect(own.row('Gift')).toBeVisible();
  });

  test('creating in an empty player tree never makes the window scroll', async ({ browser }) => {
    const gm = await gamemaster(browser, 'Window');
    await player(browser, gm, 'Alice');
    const { page } = gm;
    await openPanel(page, 'Characters');
    await expectNoWindowScroll(page);
    const alice = page.locator('[data-player-tree="Alice"]').filter({ visible: true });
    await alice.getByRole('button', { name: /Alice/ }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'New folder', exact: true }).click();
    await expectNoWindowScroll(page);
    await alice.getByRole('textbox').fill('Gift');
    await alice.getByRole('textbox').press('Enter');
    await expect(alice.getByRole('treeitem')).toContainText('Gift');
    await expectNoWindowScroll(page);
  });
});

type Size = { name: string; viewport: { width: number; height: number }; scale: number };

const zoomed = (zoom: number, width: number, height: number): Size => ({
  name: `${zoom * 100}% zoom on a ${width}×${height} window`,
  viewport: { width: Math.round(width / zoom), height: Math.round(height / zoom) },
  scale: zoom,
});

const SIZES: Size[] = [
  { name: 'a narrow phone (320×568)', viewport: { width: 320, height: 568 }, scale: 2 },
  { name: 'a phone in landscape (740×360)', viewport: { width: 740, height: 360 }, scale: 3 },
  { name: 'a very short window (1280×420)', viewport: { width: 1280, height: 420 }, scale: 1 },
  { name: 'an ultra-wide screen (3440×1440)', viewport: { width: 3440, height: 1440 }, scale: 1 },
  { name: 'a tall, narrow window (600×1600)', viewport: { width: 600, height: 1600 }, scale: 1 },
  zoomed(2, 1280, 800),
  zoomed(3, 1920, 1080),
  zoomed(4, 1920, 1080),
  zoomed(0.5, 1366, 768),
  zoomed(1.25, 1536, 864),
];

async function checkNotes(page: Page) {
  await openPanel(page, 'Notes');
  const empty = emptyState(page);
  await expect(empty).toContainText('No notes yet');
  const drawer = drawerOf(empty);
  for (const control of await visible(empty.getByRole('button')).all()) {
    await control.scrollIntoViewIfNeeded();
    await expectInside(control, drawer);
  }
  const tree = explorer(page, 'Notes').tree;
  await dragFiles(tree, 'dragover', [{ name: 'campaign.zip', type: 'application/zip' }]);
  await expectInside(dropOverlay(page, 'rejected'), drawer);
  await dragFiles(tree, 'dragleave', []);
  await dragFiles(tree, 'dragover', [{ name: 'map.png', type: 'image/png' }]);
  await expectInside(dropOverlay(page, 'accepted'), drawer);
  await dragFiles(tree, 'dragleave', []);
  await searchBox(page).fill('nothing matches this');
  await expectInside(visible(page.getByRole('button', { name: 'Clear search' })), drawer);
  await searchBox(page).fill('');
}

async function checkDice(page: Page) {
  await openPanel(page, 'Dice');
  const dice = page.getByRole('group', { name: 'Dice roller' });
  const drawer = drawerOf(dice);
  await dice.getByRole('textbox', { name: 'Formula' }).fill('2d6 + 1d20 + 2');
  for (const name of ['d100', 'Increase the modifier', 'Everyone sees the roll', 'Roll']) {
    const control = dice.getByRole('button', { name, exact: true });
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeVisible();
    await expectInside(control, drawer);
  }
  await expectNoSidewaysScroll(dice.getByRole('group', { name: 'Modifier' }));
  await dice.getByRole('button', { name: 'Roll', exact: true }).click();
  const last = dice.getByRole('status', { name: 'Last roll' });
  await last.scrollIntoViewIfNeeded();
  await expectInside(last, drawer);
}

async function checkChat(page: Page) {
  await openPanel(page, 'Chat');
  const panel = chat(page);
  for (const chip of ['/r 1d20', '/help']) {
    const control = panel.getByRole('button', { name: chip });
    await control.scrollIntoViewIfNeeded();
    await expectInside(control, panel);
  }
  await expect(panel.getByRole('combobox', { name: 'Message' })).toBeVisible();
}

for (const size of SIZES) {
  test(`panels keep their content inside on ${size.name}`, async ({ browser }) => {
    await withContext(
      browser,
      { viewport: size.viewport, deviceScaleFactor: size.scale },
      async (page) => {
        const session: Session = await gamemasterOn(page, 'Sizes');
        expect(session.roomId).toBeTruthy();
        await checkNotes(page);
        await checkChat(page);
        await checkDice(page);
        await expectPanelsFit(page);
        await expectNoWindowScroll(page);
      },
    );
  });
}

test.describe('drawer width', () => {
  const resizer = (page: Page, side: 'left' | 'right') => {
    const handles = page.getByRole('separator', { name: 'Resize the sidebar' });
    return side === 'left' ? handles.first() : handles.last();
  };
  const drawer = (page: Page, side: 'left' | 'right') =>
    side === 'left' ? page.locator('aside').first() : page.locator('aside').last();
  async function dragTo(page: Page, side: 'left' | 'right', x: number) {
    const handle = await box(resizer(page, side));
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, handle.y + handle.height / 2, { steps: 10 });
    await page.mouse.up();
  }

  test('stops at its maximum and always leaves the content room', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await gamemasterOn(page, 'Widths');
    await openPanel(page, 'Notes');
    await dragTo(page, 'left', 1150);
    expect((await box(drawer(page, 'left'))).width).toBe(400);

    await openPanel(page, 'Chat');
    await dragTo(page, 'right', 0);
    const left = await box(drawer(page, 'left'));
    const right = await box(drawer(page, 'right'));
    expect(left.width).toBe(400);
    expect(right.x - (left.x + left.width), 'the content keeps its minimum').toBeGreaterThanOrEqual(
      360,
    );
  });
});

test('a press on the board or a drawer clears a select-all selection', async ({ page }) => {
  await gamemasterOn(page, 'Selection');
  await openPanel(page, 'Notes');
  const selected = () => page.evaluate(() => window.getSelection()?.toString().length ?? 0);
  const selectAll = () =>
    page.evaluate(() => window.getSelection()?.selectAllChildren(document.body));
  const drawer = page.locator('aside').first();

  await selectAll();
  expect(await selected()).toBeGreaterThan(0);
  const canvas = await box(page.locator('.db-canvas'));
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect.poll(selected).toBe(0);

  await selectAll();
  expect(await selected()).toBeGreaterThan(0);
  const panel = await box(drawer);
  await page.mouse.click(panel.x + panel.width / 2, panel.y + panel.height - 120);
  await expect.poll(selected).toBe(0);
});

import { createRoom, expect, login, type Page, test } from './fixtures';
import { box, DESKTOP, expectCleanLayout, MOBILE } from './layout';

/** Holds the room's connection until the returned function lets it through. */
async function holdConnection(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.routeWebSocket(/socket\.io/, async (socket) => {
    await released;
    socket.connectToServer();
  });
  await page.route(/socket\.io/, async (route) => {
    await released;
    await route.fallback();
  });
  return release;
}

for (const [device, viewport] of [
  ['desktop', DESKTOP],
  ['mobile', MOBILE],
] as const) {
  test(`a room shows its own frame while it connects (${device})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await login(page);
    const { roomId } = await createRoom(page, 'Loading');
    const release = await holdConnection(page);
    await page.goto(`/room/${roomId}`);

    // Says what is happening, inside a sketch of the room: not the join page's card.
    const status = page.getByRole('status').filter({ hasText: 'Joining the room…' });
    await expect(status).toBeVisible();
    const loading = page.getByTestId('room-loading');
    await expect(loading).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    // The shimmer and the spinner run until the room is there: paused, the layout is checked.
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.pause();
    });
    await expectCleanLayout(page);

    // The tools are sketched where the board puts them: on top, or docked at the bottom on phones.
    const toolbar = await box(loading.locator('[data-part=toolbar]'));
    const middle = viewport.height / 2;
    if (device === 'desktop') expect(toolbar.y).toBeLessThan(middle);
    else expect(toolbar.y).toBeGreaterThan(middle);

    release();
    await page.locator('.fumble-board canvas').first().waitFor();
    await expect(loading).toHaveCount(0);
  });
}

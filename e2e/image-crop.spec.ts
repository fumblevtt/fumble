import {
  createRoom,
  expect,
  gamemasterOn,
  type Locator,
  type Page,
  registerAccount,
  test,
} from './fixtures';
import { box } from './layout';

/** A 1200 × 800 PNG drawn in the page, with a different colour in each quarter. */
async function picture(page: Page) {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 800;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    const colours = ['#3b2f4a', '#7a4a3a', '#2c3a3a', '#d9a77f'];
    colours.forEach((colour, index) => {
      context.fillStyle = colour;
      context.fillRect((index % 2) * 600, Math.floor(index / 2) * 400, 600, 400);
    });
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((made) => resolve(made as Blob), 'image/png'),
    );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  });
  return { name: 'scene.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

async function openGeneral(page: Page) {
  await registerAccount(page);
  const room = await createRoom(page, 'Cropped');
  await page.goto('/');
  await page.getByRole('button', { name: `Edit ${room.name}` }).click();
  return { room, dialog: page.getByRole('dialog', { name: 'Room management' }) };
}

const fileInput = (scope: Locator) => scope.locator('input[type=file]');

/** Dialogs scale in: boxes are measured once they stand still. */
const settled = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );

test('an empty field takes an image and turns down anything else', async ({ page }) => {
  const { dialog } = await openGeneral(page);
  await expect(dialog.getByText('Drop an image here, paste one, or')).toBeVisible();

  await fileInput(dialog).setInputFiles({
    name: 'notes.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4'),
  });
  await expect(dialog.getByRole('alert')).toContainText('This file is not a supported image');
  await expect(dialog.getByRole('alert')).toContainText('notes.pdf');

  await fileInput(dialog).setInputFiles(await picture(page));
  const frame = dialog.getByRole('group', { name: 'Visible part of the room image' });
  await expect(frame).toBeVisible();
  await expect(dialog.getByText('Drag the frame to move it')).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('a dropped image is taken, and the field says so while dragging', async ({ page }) => {
  const { dialog } = await openGeneral(page);
  const file = await picture(page);
  const zone = dialog.getByText('Drop an image here, paste one, or');
  const transfer = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'scene.png', { type: 'image/png' }));
    return data;
  }, file.buffer.toString('base64'));
  await zone.dispatchEvent('dragover', { dataTransfer: transfer });
  await expect(dialog.getByText('Drop to use this image')).toBeVisible();
  await dialog
    .getByText('Drop to use this image')
    .dispatchEvent('drop', { dataTransfer: transfer });
  await expect(dialog.getByRole('group', { name: 'Visible part of the room image' })).toBeVisible();
});

test('the frame moves, resizes from a corner in its shape, and resets', async ({ page }) => {
  const { dialog } = await openGeneral(page);
  await fileInput(dialog).setInputFiles(await picture(page));
  const frame = dialog.getByRole('group', { name: 'Visible part of the room image' });
  await expect(frame).toBeVisible();
  await settled(page);
  const stage = frame.locator('xpath=..');
  const picture_ = await box(stage);
  const full = await box(frame);
  // 2 : 1 on a 3 : 2 picture: as wide as the picture.
  expect(full.width).toBeCloseTo(picture_.width, 0);
  expect(full.width / full.height).toBeCloseTo(2, 1);

  // Dragging the bottom right corner in keeps the top left corner and the shape.
  await page.mouse.move(full.x + full.width - 1, full.y + full.height - 1);
  await page.mouse.down();
  await page.mouse.move(full.x + full.width / 2, full.y + full.height / 2, { steps: 5 });
  await page.mouse.up();
  const smaller = await box(frame);
  expect(smaller.x).toBeCloseTo(full.x, 0);
  expect(smaller.y).toBeCloseTo(full.y, 0);
  expect(smaller.width).toBeLessThan(full.width * 0.6);
  expect(smaller.width / smaller.height).toBeCloseTo(2, 1);

  // Dragging inside moves it, and never off the picture.
  await page.mouse.move(smaller.x + smaller.width / 2, smaller.y + smaller.height / 2);
  await page.mouse.down();
  await page.mouse.move(smaller.x + 2000, smaller.y + 2000, { steps: 5 });
  await page.mouse.up();
  const moved = await box(frame);
  expect(moved.x + moved.width).toBeCloseTo(picture_.x + picture_.width, 0);
  expect(moved.y + moved.height).toBeCloseTo(picture_.y + picture_.height, 0);

  // Keys: arrows move, + and - resize.
  await frame.focus();
  await page.keyboard.press('ArrowLeft');
  expect((await box(frame)).x).toBeLessThan(moved.x);
  await page.keyboard.press('-');
  expect((await box(frame)).width).toBeGreaterThan(moved.width);

  await dialog.getByRole('button', { name: 'Reset' }).click();
  expect((await box(frame)).width).toBeCloseTo(full.width, 0);
});

test('the cropped room image is saved', async ({ page }) => {
  const { room, dialog } = await openGeneral(page);
  await fileInput(dialog).setInputFiles(await picture(page));
  await dialog.getByRole('button', { name: 'Closer' }).click();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  // Saved once the bar is back to Close; then the room has its image.
  await expect(dialog.getByRole('button', { name: /^Sav/ })).toHaveCount(0);
  await expect
    .poll(async () => {
      const rooms: { id: string; image?: string | null }[] = await page.evaluate(async () =>
        (await fetch('/api/account/rooms')).json(),
      );
      return rooms.find((candidate) => candidate.id === room.roomId)?.image ?? null;
    })
    .toMatch(/\.webp$/);
});

test('a profile picture is cropped in a circle, with the result beside it', async ({ page }) => {
  await gamemasterOn(page, 'Avatar');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit room profile…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Room profile' });
  await fileInput(dialog).setInputFiles(await picture(page));
  const frame = dialog.getByRole('group', { name: 'Visible part of the picture' });
  await expect(frame).toBeVisible();
  await settled(page);
  const circle = await box(frame);
  expect(circle.width).toBeCloseTo(circle.height, 0);
  await expect(frame).toHaveCSS('border-radius', '50%');
  await expect(dialog.getByText('As it shows')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
});

test('the wheel scrolls past the picture until its frame is picked', async ({ page }) => {
  const { dialog } = await openGeneral(page);
  await fileInput(dialog).setInputFiles(await picture(page));
  const frame = dialog.getByRole('group', { name: 'Visible part of the room image' });
  await expect(frame).toBeVisible();
  await settled(page);
  const before = await box(frame);
  const scrollTop = () =>
    frame.evaluate((element) => {
      let parent = element.parentElement;
      while (parent && parent.scrollHeight <= parent.clientHeight) parent = parent.parentElement;
      return parent?.scrollTop ?? 0;
    });

  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.wheel(0, 200);
  await expect.poll(scrollTop).toBeGreaterThan(0);
  expect((await box(frame)).width).toBeCloseTo(before.width, 0);

  await frame.click();
  const picked = await box(frame);
  const scrolled = await scrollTop();
  await page.mouse.move(picked.x + picked.width / 2, picked.y + picked.height / 2);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await box(frame)).width).toBeLessThan(picked.width);
  expect(await scrollTop()).toBe(scrolled);
});

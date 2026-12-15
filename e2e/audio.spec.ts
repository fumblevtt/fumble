import {
  api,
  apiJson,
  closePanel,
  expect,
  explorer,
  gamemasterOn,
  openItems,
  openPanel,
  type Page,
  player,
  type Session,
  test,
  uploadFile,
} from './fixtures';
import { box } from './layout';

const MP3 = [0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64, 0, 0, 7, 7, 7, 7];

const audio = (page: Page) => explorer(page, 'Audio');

async function uploadTrack(gm: Session, fileName: string) {
  const { status } = await uploadFile(
    gm.page,
    `/api/rooms/${gm.roomId}/audio`,
    {},
    { name: fileName, type: 'audio/mpeg', bytes: MP3 },
  );
  expect(status).toBe(200);
}

async function openAudio(page: Page, ...tracks: string[]) {
  const gm = await gamemasterOn(page, 'Audio');
  for (const track of tracks) await uploadTrack(gm, track);
  await page.reload();
  await page.locator('.fumble-board canvas').first().waitFor();
  await openPanel(page, 'Audio');
  return gm;
}

test('audio explorer: create folder, cut and paste a track, delete and undo', async ({ page }) => {
  await openAudio(page, 'Night.mp3');
  const { createInline, names, row, tree, confirmDelete } = audio(page);
  await createInline('New folder', 'Taverns');
  await expect(row('Night')).toBeVisible();
  expect(await names()).toEqual(['Taverns', 'Night']);

  await row('Night').click();
  await row('Night').press('ControlOrMeta+x');
  await row('Taverns').click();
  await row('Taverns').press('ControlOrMeta+v');
  await expect(row('Taverns')).toHaveAttribute('aria-expanded', 'true');
  await expect(row('Night')).toHaveAttribute('aria-level', '2');

  await row('Taverns').press('ControlOrMeta+z');
  await expect(row('Night')).toHaveAttribute('aria-level', '1');

  await row('Night').click();
  await row('Night').press('Delete');
  await confirmDelete();
  await expect(row('Night')).toHaveCount(0);
  await tree.getByRole('treeitem').first().press('ControlOrMeta+z');
  await expect(row('Night')).toBeVisible();
});

test('audio offers no copy, only cut', async ({ page }) => {
  await openAudio(page, 'Rain.mp3');
  await audio(page).row('Rain').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Cut' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Copy', exact: true })).toHaveCount(0);
});

test('playing a track for everyone lists it under now playing', async ({ page }) => {
  await openAudio(page, 'Battle.mp3');
  await audio(page).row('Battle').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Play for everyone' }).click();
  await expect(page.getByRole('region', { name: /^Now playing/ })).toContainText('Battle');
  await page
    .getByRole('region', { name: /^Now playing/ })
    .getByRole('button', { name: /Stop/ })
    .first()
    .click();
  await expect(page.getByRole('region', { name: /^Now playing/ })).toHaveCount(0);
});

test('a track dropped from the computer uploads into the folder under the pointer', async ({
  page,
}) => {
  await openAudio(page);
  const { createInline, row } = audio(page);
  await createInline('New folder', 'Ambience');
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'Wind.mp3', { type: 'audio/mpeg' }));
    return data;
  }, MP3);
  await row('Ambience').dispatchEvent('dragover', { dataTransfer: transfer });
  await row('Ambience').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(row('Wind')).toHaveAttribute('aria-level', '2');
});

function silentWav(seconds: number) {
  const sampleRate = 8000;
  const size = sampleRate * seconds;
  const bytes = new Uint8Array(44 + size).fill(128, 44);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  view.setUint32(4, 36 + size, true);
  bytes.set(new TextEncoder().encode('WAVEfmt '), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  bytes.set(new TextEncoder().encode('data'), 36);
  view.setUint32(40, size, true);
  return [...bytes];
}

async function uploadWav(gm: Session, name: string) {
  const { status, text } = await uploadFile(
    gm.page,
    `/api/rooms/${gm.roomId}/audio`,
    {},
    { name, type: 'audio/wav', bytes: silentWav(30) },
  );
  expect(status).toBe(200);
  const track: { id: string } = JSON.parse(text);
  return track.id;
}

async function setSceneAudio(gm: Session, sceneId: string, trackIds: string[]) {
  const path = `/api/rooms/${gm.roomId}/audio/scenes/${sceneId}`;
  expect((await api(gm.page, 'PUT', path, { trackIds })).status).toBe(200);
}

async function activeSceneOf(gm: Session) {
  const room = await apiJson<{ activeSceneId: string }>(gm.page, 'GET', `/api/rooms/${gm.roomId}`);
  return room.activeSceneId;
}

// A scene's tab, marked while any of its tracks plays.
const sceneTab = (page: Page, name: string) => openItems(page).tab(name);
const audioIndicator = (page: Page, name: string) =>
  sceneTab(page, name).getByRole('img', { name: 'Playing audio' });
const shownSceneName = async (page: Page) => (await openItems(page).current.innerText()).trim();

test('the tab of a scene shows while any of its tracks plays', async ({ page }) => {
  const gm = await gamemasterOn(page, 'Audio');
  const rain = await uploadWav(gm, 'Rain.wav');
  const fire = await uploadWav(gm, 'Fire.wav');
  const scene = await activeSceneOf(gm);
  const name = await shownSceneName(page);
  await expect(sceneTab(page, name)).toBeVisible();
  await expect(audioIndicator(page, name)).toHaveCount(0);

  await setSceneAudio(gm, scene, [rain, fire]);
  await expect(audioIndicator(page, name)).toHaveCount(1);
  await setSceneAudio(gm, scene, [fire]);
  await expect(audioIndicator(page, name)).toBeVisible();
  await setSceneAudio(gm, scene, []);
  await expect(audioIndicator(page, name)).toHaveCount(0);
});

test('a track shared by two scenes shows only on the tab of the scene it plays in', async ({
  page,
  browser,
}) => {
  const gm = await gamemasterOn(page, 'Audio');
  const rain = await uploadWav(gm, 'Rain.wav');
  const tavern = await activeSceneOf(gm);
  const tavernName = await shownSceneName(page);
  const { id: crypt } = await apiJson<{ id: string }>(
    page,
    'POST',
    `/api/rooms/${gm.roomId}/scenes`,
    { name: 'Crypt' },
  );
  await setSceneAudio(gm, tavern, [rain]);
  await setSceneAudio(gm, crypt, [rain]);

  await page.goto(`/room/${gm.roomId}/scene/${crypt}`);
  await expect(audioIndicator(page, 'Crypt')).toBeVisible();
  await expect(sceneTab(page, tavernName)).toBeVisible();
  await expect(audioIndicator(page, tavernName)).toHaveCount(0);

  await sceneTab(page, tavernName).click();
  await expect(audioIndicator(page, tavernName)).toBeVisible();
  await expect(audioIndicator(page, 'Crypt')).toHaveCount(0);

  await sceneTab(page, 'Crypt').click();
  await expect(audioIndicator(page, tavernName)).toHaveCount(0);
  const listener = await player(browser, gm, 'Pia');
  await expect(audioIndicator(page, tavernName)).toBeVisible();
  await expect(audioIndicator(page, 'Crypt')).toBeVisible();
  await listener.page.close();
  await expect(audioIndicator(page, tavernName)).toHaveCount(0);
  await expect(audioIndicator(page, 'Crypt')).toBeVisible();
});

test('stopping and starting a shared track in one scene leaves the other scene alone', async ({
  page,
  browser,
}) => {
  const gm = await gamemasterOn(page, 'Audio');
  const rain = await uploadWav(gm, 'Rain.wav');
  const tavern = await activeSceneOf(gm);
  const tavernName = await shownSceneName(page);
  const { id: crypt } = await apiJson<{ id: string }>(
    page,
    'POST',
    `/api/rooms/${gm.roomId}/scenes`,
    { name: 'Crypt' },
  );
  await setSceneAudio(gm, tavern, [rain]);
  await setSceneAudio(gm, crypt, [rain]);
  await player(browser, gm, 'Pia');
  await page.goto(`/room/${gm.roomId}/scene/${crypt}`);
  await expect(audioIndicator(page, tavernName)).toBeVisible();
  await expect(audioIndicator(page, 'Crypt')).toBeVisible();

  await openPanel(page, 'Scenes');
  const track = page.getByRole('listitem').filter({ hasText: 'Rain' });
  if (!(await track.isVisible()))
    await page
      .getByRole('button', { name: /^Audio/ })
      .last()
      .click();
  await track.getByRole('button', { name: 'Stop for everyone' }).click();
  await expect(audioIndicator(page, 'Crypt')).toHaveCount(0);
  await expect(audioIndicator(page, tavernName)).toBeVisible();

  await sceneTab(page, tavernName).click();
  await track.getByRole('button', { name: 'Stop for everyone' }).click();
  await expect(audioIndicator(page, tavernName)).toHaveCount(0);
  await track.getByRole('button', { name: 'Play for everyone' }).click();
  await expect(audioIndicator(page, tavernName)).toBeVisible();
  await expect(audioIndicator(page, 'Crypt')).toHaveCount(0);
});

test('a long track name leaves room for its duration', async ({ page }) => {
  const gm = await openAudio(page);
  const name = '14999_259475_Cello_in_The_Middle_East-16-bit_master_final_version';
  for (const file of [`${name}.wav`, 'Rain.wav']) {
    const path = `/api/rooms/${gm.roomId}/audio/${await uploadWav(gm, file)}`;
    expect((await api(page, 'PATCH', path, { duration: 30 })).status).toBe(200);
  }
  for (const width of [160, 400]) {
    await page.evaluate((value) => {
      const saved = JSON.parse(localStorage.getItem('SCENES_DRAWER') ?? '{}');
      saved.state.width = value;
      localStorage.setItem('SCENES_DRAWER', JSON.stringify(saved));
    }, width);
    await page.reload();
    const long = audio(page).row(name);
    const ends = async () =>
      Promise.all(
        [long, audio(page).row('Rain')].map(async (row) => {
          const duration = row.getByText('0:30', { exact: true });
          expect(await duration.evaluate((text) => text.scrollWidth - text.clientWidth)).toBe(0);
          const { x, width: wide } = await box(duration);
          return Math.round(x + wide);
        }),
      );
    await expect(long).toBeVisible();
    const [longEnd, shortEnd] = await ends();
    expect(longEnd, 'durations line up').toBe(shortEnd);
    await long.hover();
    expect((await ends())[0], 'also with the play button showing').toBe(shortEnd);
  }
});

test('the wheel turns a track up or down and seeks in it', async ({ page }) => {
  const gm = await openAudio(page);
  const path = `/api/rooms/${gm.roomId}/audio/${await uploadWav(gm, 'Rain.wav')}`;
  expect((await api(page, 'PATCH', path, { duration: 30 })).status).toBe(200);
  await page.reload();
  await audio(page).row('Rain').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Play for everyone' }).click();
  const playing = page.getByRole('region', { name: /^Now playing/ });

  const volume = playing.getByRole('slider', { name: 'Volume of Rain' });
  await volume.hover();
  await page.mouse.wheel(0, 100);
  await expect(volume).toHaveValue('95');
  await page.mouse.wheel(0, -100);
  await expect(volume).toHaveValue('100');

  const position = playing.getByRole('slider', { name: 'Position in Rain' });
  const at = async () => Number(await position.getAttribute('aria-valuenow'));
  await position.hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(at).toBeGreaterThanOrEqual(5);
  const ahead = await at();
  await page.mouse.wheel(0, 100);
  await expect.poll(at).toBeLessThan(ahead);
});

// Its name says when the browser still blocks sound, as a fresh headless page may.
const audioButton = (page: Page) =>
  page.getByRole('button', { name: /^(Room audio|Audio is blocked)/ });

test('the audio player stays at hand under any panel and from the rail', async ({ page }) => {
  const gm = await gamemasterOn(page, 'Audio');
  await setSceneAudio(gm, await activeSceneOf(gm), [await uploadWav(gm, 'Rain.wav')]);
  await page.reload();
  await openPanel(page, 'Scenes');

  const strip = page.getByRole('region', { name: 'Room audio' });
  await expect(strip).toContainText('Rain');
  await strip.getByRole('button', { name: 'Pause for everyone' }).click();
  await expect(strip.getByRole('button', { name: 'Play for everyone' })).toBeVisible();
  await strip.getByRole('button', { name: 'Stop for everyone' }).click();
  await expect(strip).toHaveCount(0);

  await closePanel(page, 'Scenes');
  await audioButton(page).click();
  const popover = page.getByRole('group', { name: 'Room audio' });
  await expect(popover).toContainText('Nothing is playing.');
  await popover.getByRole('button', { name: 'Mute' }).click();
  await expect(popover.getByRole('button', { name: 'Unmute' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(popover.getByRole('slider', { name: 'Volume' })).toBeVisible();
});

test('a player sees that audio plays and sets their own volume, but cannot control it', async ({
  page,
  browser,
}) => {
  const gm = await gamemasterOn(page, 'Audio');
  await setSceneAudio(gm, await activeSceneOf(gm), [await uploadWav(gm, 'Rain.wav')]);
  const { page: listener } = await player(browser, gm, 'Pia');

  await audioButton(listener).click();
  const popover = listener.getByRole('group', { name: 'Room audio' });
  await expect(popover).toContainText('1 track playing');
  await expect(popover.getByRole('slider', { name: 'Volume' })).toBeVisible();
  await expect(popover.getByRole('button', { name: /for everyone/ })).toHaveCount(0);
});

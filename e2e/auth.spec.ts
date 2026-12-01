import { ADMIN, api, expect, test } from './fixtures';

const uniqueEmail = () => `player-${crypto.randomUUID()}@example.com`;

test('logs in through the form and lands in the lobby', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill(ADMIN.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Rooms/, level: 1 })).toBeVisible();
});

test('rejects a wrong password without logging in', async ({ page }) => {
  const email = uniqueEmail();
  await page.goto('/login');
  expect(
    (
      await api(page, 'POST', '/api/auth/register', {
        name: 'Wrong',
        email,
        password: 'correct-horse',
        confirmPassword: 'correct-horse',
      })
    ).status,
  ).toBeLessThan(300);
  await api(page, 'POST', '/api/auth/logout');
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill('battery-staple');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('registers a new account through the form', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('textbox', { name: 'Name' }).fill('Newcomer');
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail());
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a-long-password');
  await page.getByRole('textbox', { name: 'Confirm password' }).fill('a-long-password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: /^Rooms/, level: 1 })).toBeVisible();
});

test('refuses mismatched passwords on registration', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('textbox', { name: 'Name' }).fill('Typo');
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail());
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a-long-password');
  await page.getByRole('textbox', { name: 'Confirm password' }).fill('another-password');
  await expect(page.getByRole('alert')).toHaveText('The passwords do not match.');
  await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled();
});

test('welcomes visitors and sends them to log in for private pages', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fumble virtual tabletop' })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login/);
});

test('sends the setup page to login once the instance is set up', async ({ page }) => {
  await page.goto('/setup');
  await expect(page).toHaveURL(/\/login/);
});

test('logs out and back into the welcome page', async ({ page }) => {
  await page.goto('/login');
  expect((await api(page, 'POST', '/api/auth/login', ADMIN)).status).toBe(204);
  await page.goto('/');
  await page.getByRole('button', { name: 'Admin' }).click();
  await page.getByRole('menuitem', { name: /log out/i }).click();
  await expect(page.getByRole('heading', { name: 'Fumble virtual tabletop' })).toBeVisible();
});

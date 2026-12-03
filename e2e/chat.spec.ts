import { expect, test } from '@playwright/test';

// Live test: calls the real Anthropic API. Run with RUN_LIVE=1.
test.skip(process.env.RUN_LIVE !== '1', 'live chat test: set RUN_LIVE=1');

test('admin asks a suggested question and gets a chart', async ({ page }) => {
  test.setTimeout(150_000); // a real model call, then a chart, then the end of the stream
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();

  await page.getByRole('button', { name: /chat/i }).first().click();
  await page.getByRole('button', { name: 'Trace' }).click();
  await page.getByTestId('suggested-prompt').first().click();

  await expect(page.getByTestId('tool-chip').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('chart-artifact').locator('svg').first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.locator('#chat-input')).toBeEnabled({ timeout: 60_000 });
  expect(await page.getByTestId('trace-step').count()).toBeGreaterThanOrEqual(2);
});

import { expect, test, type Page } from '@playwright/test';

function credentials(role: 'ADMIN' | 'ANALYST'): { email: string; password: string } {
  const email = process.env[`${role}_EMAIL`];
  const password = process.env[`${role}_PASSWORD`];
  if (!email || !password) {
    throw new Error(`Set ${role}_EMAIL and ${role}_PASSWORD in .env (see TODO-FOR-ME.md).`);
  }
  return { email, password };
}

async function login(page: Page, role: 'ADMIN' | 'ANALYST'): Promise<void> {
  const { email, password } = credentials(role);
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test.describe('admin', () => {
  test('dashboard shows 4 KPI cards and the top-products chart', async ({ page }) => {
    await login(page, 'ADMIN');
    await expect(page.getByTestId('kpi-card')).toHaveCount(4);
    await expect(page.getByTestId('top-products-chart')).toBeVisible();
    await expect(page.locator('[data-testid="top-products-chart"] svg').first()).toBeVisible();
  });

  test('orders show customer names', async ({ page }) => {
    await login(page, 'ADMIN');
    await page.getByRole('link', { name: 'Orders' }).click();
    await expect(page.getByRole('columnheader', { name: 'Customer' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Customers' })).toBeVisible();
    const firstName = page.locator('tbody tr').first().locator('td').nth(2);
    await expect(firstName).not.toHaveText(/^(–|)$/);
  });

  test('every page loads without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    await login(page, 'ADMIN');
    for (const name of ['Orders', 'Products', 'Customers', 'Reports', 'Dashboard']) {
      await page.getByRole('link', { name, exact: true }).click();
      await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    // A missing reports API (404 before S14) is handled by the page, but the browser logs it.
    expect(errors.filter((e) => !e.includes('404'))).toEqual([]);
  });
});

test.describe('analyst', () => {
  test('has no Customers link', async ({ page }) => {
    await login(page, 'ANALYST');
    await expect(page.getByRole('link', { name: 'Orders' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Customers' })).toHaveCount(0);
  });

  test('orders have no customer column', async ({ page }) => {
    await login(page, 'ANALYST');
    await page.getByRole('link', { name: 'Orders' }).click();
    await expect(page.getByRole('columnheader', { name: 'City' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Customer' })).toHaveCount(0);
  });
});

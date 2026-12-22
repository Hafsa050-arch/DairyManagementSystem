import { test, expect } from '@playwright/test';

const PASSWORD = process.env.SEED_DEFAULT_PASSWORD || 'Dairy@123';

async function login(page: import('@playwright/test').Page, username: string) {
  await page.goto('/login');
  await page.fill('#username', username);
  await page.fill('#password', PASSWORD);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

test.describe('DSMS End-to-End Key Flows', () => {
  test('1. Login as manager shows Dashboard with KPI cards and charts', async ({ page }) => {
    await login(page, 'manager1');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText("Today's Sales")).toBeVisible();
    await expect(page.getByText('Low Stock Items')).toBeVisible();
  });

  test('2. Cashier performs a walk-in POS sale and sees printable receipt', async ({ page }) => {
    await login(page, 'cashier1');
    await expect(page.getByRole('heading', { name: 'Point of Sale (Walk-in)' })).toBeVisible();
    await page.getByText('Fresh Milk 1L').first().click();
    await page.getByRole('button', { name: 'Complete Sale' }).click();
    await expect(page.getByText('Walk-in Sales Receipt')).toBeVisible();
  });

  test('3. Manager opens Bills, generates bills modal, and records partial payment if unpaid bill exists', async ({ page }) => {
    await login(page, 'manager1');
    await page.getByRole('link', { name: 'Monthly Bills' }).click();
    await expect(page.getByRole('heading', { name: 'Monthly Bills' })).toBeVisible();
    await page.getByRole('button', { name: 'Generate Monthly Bills' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    const payBtn = page.getByRole('button', { name: 'Pay' }).first();
    if (await payBtn.isVisible()) {
      await payBtn.click();
      await page.fill('#pay-amount', '100');
      await page.getByRole('button', { name: 'Record Payment' }).click();
      await expect(page.getByText('Payment recorded successfully')).toBeVisible();
    }
  });

  test('4. Delivery rider logs in and sees mobile-first My Deliveries page', async ({ page }) => {
    await login(page, 'rider1');
    await expect(page.getByRole('heading', { name: 'My Deliveries' })).toBeVisible();
  });

  test('5. Manager creates a product and updates its price to create price history', async ({ page }) => {
    const uniqueName = `E2E Paneer ${Date.now()}`;
    await login(page, 'manager1');
    await page.getByRole('link', { name: 'Products' }).click();
    await page.getByRole('button', { name: 'New Product' }).click();
    await page.fill('#prod-name', uniqueName);
    await page.fill('#prod-sell', '500');
    await page.fill('#prod-cost', '350');
    await page.getByRole('button', { name: 'Save Product' }).click();
    await expect(page.getByText('Product created')).toBeVisible();

    await page.getByRole('button', { name: `Edit ${uniqueName}` }).click();
    await page.fill('#prod-sell', '550');
    await page.getByRole('button', { name: 'Save Product' }).click();
    await expect(page.getByText('price changes are recorded automatically')).toBeVisible();
  });
});

import { expect, test } from '@playwright/test';

test('a user can create an application and see it in the list', async ({
  page,
}) => {
  // Unique per run so the assertions don't depend on existing data.
  const surname = `E2E-${Date.now()}`;
  const fullName = `Playwright ${surname}`;

  await page.goto('/applications/new');

  await page.getByLabel('First name').fill('Playwright');
  await page.getByLabel('Last name').fill(surname);
  await page.getByLabel('Date of birth').fill('1990-01-01');
  await page.getByLabel('Phone').fill('+15125550123');
  await page.getByLabel('Address').fill('1 Test Way');
  await page.getByLabel('City').fill('Austin');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('ZIP code').fill('78701');
  // Eligibility program defaults to SNAP.

  await page.getByRole('button', { name: /submit application/i }).click();

  // The form redirects to the new application's detail page.
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('heading', { name: fullName }),
  ).toBeVisible();

  // And it shows up in the list (newest first).
  await page.goto('/applications');
  await expect(page.getByRole('link', { name: fullName })).toBeVisible();
});

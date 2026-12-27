import { expect, test } from '@playwright/test'
import { SEED_COMPANIES } from '../src/db/seed'

test('admin is locked until you sign in', async ({ page, request }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/admin\/login$/)
  expect((await request.get('/api/admin/anything')).status()).toBe(401)

  await page.getByLabel('Password').fill('nope')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('That password is not right')).toBeVisible()
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/admin\/login$/)
})

test('sign in, see all 10 companies, sign out', async ({ page }) => {
  await page.goto('/admin')
  await page.getByLabel('Password').fill('e2e-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('10 companies, 0 live')).toBeVisible()
  for (const { name } of SEED_COMPANIES) {
    await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1)
  }
  await expect(page.getByText('$0 spent of the $5,000 cap')).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/admin\/login$/)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/admin\/login$/)
})

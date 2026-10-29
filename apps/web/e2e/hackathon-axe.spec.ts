import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const STUDENT = { email: process.env.E2E_STUDENT_EMAIL ?? 'student@test.com', password: process.env.E2E_STUDENT_PASSWORD ?? '123456' };
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com', password: process.env.E2E_ADMIN_PASSWORD ?? 'admin123' };
const HACKATHON = '05dd24bd-eb8b-4163-85e6-1589a933e9b2';

async function login(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 10_000 });
}

async function axe(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''));
  if (serious.length) {
    console.log(`\n[axe:${label}]`);
    for (const v of serious) {
      console.log(`  ${v.impact} ${v.id}: ${v.description}`);
      for (const n of v.nodes.slice(0, 3)) console.log(`    -> ${n.html.slice(0, 140)}`);
    }
  }
  expect(serious, `${label} should have 0 serious/critical axe violations`).toHaveLength(0);
}

test.describe('hackathon pages axe gate', () => {
  test('participant pages light + dark', async ({ page }) => {
    await login(page, STUDENT.email, STUDENT.password);
    await page.goto(`/hackathons/${HACKATHON}`);
    await expect(page.getByRole('heading', { name: 'UI全流程验证赛' })).toBeVisible({ timeout: 15_000 });
    await axe(page, 'detail-light');
    await page.getByRole('tab', { name: '我的参赛' }).click();
    await expect(page.getByRole('heading', { name: '我的队伍' })).toBeVisible();
    await axe(page, 'participant-hub-light');
    // 直接挂 dark class, 保证暗色门禁真的在暗色下跑
    await page.evaluate(() => {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    });
    await page.waitForTimeout(400);
    await axe(page, 'participant-hub-dark');
  });

  test('admin hackathon workspaces', async ({ page }) => {
    await login(page, ADMIN.email, ADMIN.password);
    await page.goto('/admin/hackathons');
    await page.getByRole('button', { name: '管理' }).first().click();
    await expect(page.getByRole('tab', { name: '报名审核' })).toBeVisible({ timeout: 10_000 });
    await axe(page, 'admin-basic');
    await page.getByRole('tab', { name: '报名审核' }).click();
    await page.waitForTimeout(800);
    await axe(page, 'admin-registrations');
    await page.getByRole('tab', { name: '报名表' }).click();
    await page.waitForTimeout(800);
    await axe(page, 'admin-form-builder');
  });
});

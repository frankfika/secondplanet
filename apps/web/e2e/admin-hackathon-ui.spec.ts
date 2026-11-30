import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const activity = {
  id: 'ui-admin', title: '邀请报名体验验证', description: '本地测试活动', status: 'upcoming',
  startDate: '2027-02-01T00:00:00Z', endDate: '2027-02-03T00:00:00Z',
  registrationMode: 'internal', registrationFields: [], allowInvitations: true,
  inviteRewardEnabled: false, channel: 'open', _count: { registrations: 2 },
};
const csv = '\uFEFF报名人ID,姓名,邀请人ID,邀请人\r\nu1,报名人甲,inv1,邀请人甲\r\n';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('aicourse.accessToken', 'local-ui-test-token'));
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/api/v1/users/me') data = { id: 'admin', name: '测试管理员', email: 'admin@example.test', role: 'admin' };
    else if (path.endsWith('/auth/refresh')) data = { accessToken: 'local-ui-test-token', user: { id: 'admin', name: '测试管理员', role: 'admin' } };
    else if (path.endsWith('/registrations/export')) {
      await route.fulfill({ contentType: 'text/csv; charset=utf-8', body: csv }); return;
    } else if (path.endsWith('/registrations/summary')) data = { total: 2, active: 2, cancelled: 0, pending: 2, approved: 0, waitlisted: 0, rejected: 0 };
    else if (path.endsWith('/registrations')) data = { total: 2, items: [
      { id: 'r1', userId: 'u1', user: { name: '报名人甲', email: 'first@example.test' }, registeredAt: '2026-11-20', status: 'registered', reviewStatus: 'pending', invitedBy: { id: 'inv1', name: '邀请人甲' } },
      { id: 'r2', userId: 'u2', user: { name: '报名人乙', email: 'second@example.test' }, registeredAt: '2026-11-21', status: 'registered', reviewStatus: 'pending', invitedBy: null },
    ] };
    else if (path === '/api/v1/hackathons') data = [activity];
    else if (path === '/api/v1/hackathons/ui-admin') data = activity;
    await route.fulfill({ json: data });
  });
});

test('personnel page shows attribution and downloads the registration CSV', async ({ page, isMobile }, testInfo) => {
  // AdminLayout 在 <md 视口整页拦截并提示桌面访问(产品行为), 移动端没有后台可测
  test.skip(isMobile, 'admin layout requires desktop viewport');
  await page.goto('/admin/hackathons/ui-admin/people');
  await expect(page.getByText('邀请人甲', { exact: true })).toBeVisible();
  await expect(page.getByText('直接报名', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '报名人员' })).toHaveAttribute('aria-selected', 'true');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 CSV' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/黑客松报名名单-邀请报名体验验证-.*\.csv/);
  expect(await readFile((await download.path())!, 'utf8')).toBe(csv);
  await page.screenshot({ path: testInfo.outputPath('people.png'), fullPage: true });
});

test('poster crop preview confirms a real PNG before upload', async ({ page, isMobile }, testInfo) => {
  // AdminLayout 在 <md 视口整页拦截并提示桌面访问(产品行为), 移动端没有后台可测
  test.skip(isMobile, 'admin layout requires desktop viewport');
  let uploaded: Buffer | null = null;
  await page.route('**/api/v1/uploads/sign', (route) => route.fulfill({ json: { uploadUrl: 'http://127.0.0.1:5500/local-poster-upload', key: 'poster.png' } }));
  await page.route('**/local-poster-upload', async (route) => {
    uploaded = route.request().postDataBuffer();
    await route.fulfill({ status: 200, body: '' });
  });
  await page.route('**/api/v1/uploads/complete', (route) => route.fulfill({ json: { publicUrl: '/images/editorial/hackathon-agent.png', key: 'poster.png' } }));
  await page.goto('/admin/hackathons/ui-admin');
  const source = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1000"><rect width="2000" height="1000" fill="#112244"/><rect x="1000" width="1000" height="1000" fill="#ff6600"/></svg>');
  await page.getByLabel('上传竖版海报', { exact: true }).setInputFiles({ name: 'poster.svg', mimeType: 'image/svg+xml', buffer: source });
  await expect(page.getByAltText('裁剪预览')).toBeVisible();
  expect(uploaded).toBeNull();
  await page.getByLabel('裁剪左右位置').fill('1');
  await page.screenshot({ path: testInfo.outputPath('crop-preview.png'), fullPage: true });
  await page.getByRole('button', { name: '确认裁剪并上传' }).click();
  await expect(page.getByAltText('裁剪预览')).toHaveCount(0);
  expect(uploaded).not.toBeNull();
  const png = uploaded!;
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(750);
  expect(png.readUInt32BE(20)).toBe(1000);
  await expect(page.getByLabel('竖版海报 URL (3:4)', { exact: true })).toHaveValue('/images/editorial/hackathon-agent.png');
});

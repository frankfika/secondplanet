import { expect, test } from '@playwright/test';

// Real browser interactions with explicitly mocked API responses.
// Database attribution and reward issuance are covered by the separate integration suite.
test('invitation survives login and reaches registration; sharing uses the current user token', async ({ page }) => {
  const user = { id: 'participant', name: '测试参与者', email: 'participant@test.dev', role: 'student' };
  let loggedIn = false;
  let registration: Record<string, unknown> | null = null;
  let submitted: Record<string, unknown> | null = null;
  const activity = {
    id: 'invitation-ui', title: '邀请报名交互测试', description: '本地浏览器回归',
    status: 'active', startDate: '2098-01-01T00:00:00Z', endDate: '2098-01-03T00:00:00Z',
    registerDeadline: '2097-12-31T00:00:00Z', registrationMode: 'internal',
    allowInvitations: true, inviteRewardEnabled: false, channel: 'open',
    registrationFields: [{ id: 'project', label: '项目名称', type: 'text', required: true }],
    _count: { registrations: 0 },
  };
  const ownInvite = {
    id: 'personal-link', hackathonId: activity.id, inviterId: user.id,
    token: 'personal-token', status: 'pending', inviteeEmail: null, createdAt: new Date().toISOString(),
  };
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill(loggedIn
      ? { json: { user, accessToken: 'mock-access-token' } }
      : { status: 401, json: { message: 'Unauthenticated' } });
    if (path.endsWith('/auth/login')) {
      loggedIn = true;
      return route.fulfill({ json: { user, accessToken: 'mock-access-token' } });
    }
    if (path.endsWith('/auth/providers')) return route.fulfill({ json: { providers: [] } });
    if (path.endsWith('/users/me')) return route.fulfill({ json: user });
    if (path.endsWith('/capabilities')) return route.fulfill({ json: { enabled: false } });
    if (path.endsWith('/hackathons/invitation-ui')) return route.fulfill({ json: activity });
    if (path.includes('/invitations/token/')) return route.fulfill({ json: {
      hackathon: activity, inviter: { id: 'inviter', name: '邀请人' }, status: 'pending',
    } });
    if (path.endsWith('/my-registration')) return route.fulfill({ json: registration });
    if (path.endsWith('/register') && request.method() === 'POST') {
      submitted = request.postDataJSON();
      registration = { id: 'registration', hackathonId: activity.id, userId: user.id,
        status: 'registered', reviewStatus: 'pending', registeredAt: new Date().toISOString(),
        answers: submitted?.answers, formSnapshot: activity.registrationFields };
      return route.fulfill({ json: registration });
    }
    if (path.endsWith('/invitations')) return route.fulfill({
      json: request.method() === 'POST' ? ownInvite : [ownInvite],
    });
    if (/site-settings|page-settings|site\/stats/.test(path)) return route.fulfill({ json: {} });
    return route.fulfill({ json: [] });
  });
  await page.goto('/hackathons/invitation-ui?invite=original-inviter-token');
  await page.getByRole('link', { name: '报名参赛', exact: true }).click();
  await expect(page).toHaveURL(/auth\/login\?from=/);
  expect(new URL(page.url()).searchParams.get('from')).toContain('invite=original-inviter-token');
  // 登录页的 label 带必填星号, 可访问名是「邮箱*」/「密码*」, 不能用 exact 匹配
  await page.getByLabel('邮箱').fill(user.email);
  await page.getByLabel('密码').fill('TestPassword123!');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.getByLabel(/项目名称/).fill('邀请归因回归');
  await page.getByRole('button', { name: '提交报名', exact: true }).click();
  await expect.poll(() => submitted).toEqual({
    answers: { project: '邀请归因回归' }, inviteToken: 'original-inviter-token',
  });
  await expect(page.getByRole('button', { name: '取消报名', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '分享 / 邀请', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '邀请链接', exact: true }))
    .toHaveValue('http://127.0.0.1:5500/hackathons/invitation-ui?invite=personal-token');
});

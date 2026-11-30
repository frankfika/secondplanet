/**
 * 后台黑客松「删除」入口 —— 删除被守卫拒绝时, 把后端返回的中文原因原样透出
 *
 * 背景:
 *   后端 DELETE /api/v1/hackathons/:id 有一道数据保全守卫 —— 只要存在报名记录
 *   (含已取消)/ 队伍 / 作品就返回 400, 因为外键 onDelete: Cascade 会把报名行连同
 *   answers / formSnapshot 一起清空(报名数据零丢失优先于「活动删得掉」)。
 *   前端此前没有删除入口, 管理员建错活动只能「取消活动」下架。
 *
 * 本文件锁住的行为:
 *   ① 有报名记录时点删除 → 后端 400, 前端把**后端原文**透出(不是自编一句「删除失败」),
 *      且原文里能看出是「报名记录」在挡;
 *   ② 删除被拒后活动还在、报名数据一条不少 —— 拒绝必须是「什么都没发生」, 不是「删了一半」。
 *
 * 清理: 同样只下架不删除(有报名记录时删除必被 400 拒绝)。
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'admin123',
};
const STUDENT = {
  email: process.env.E2E_STUDENT_EMAIL ?? 'student@test.com',
  password: process.env.E2E_STUDENT_PASSWORD ?? '123456',
};

const TITLE = `删除守卫回归 ${Date.now()}`;

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

let hackathonId = '';
let registrationId = '';

/**
 * 冷启动时 Vite 的依赖优化器会触发整页 reload, 首次导航会被 abort(ERR_ABORTED) —— 重试即可。
 */
async function gotoStable(page: Page, path: string) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      await page.waitForTimeout(1000);
    }
  }
}

/**
 * 建立登录态: 直接调登录接口拿 access token, 注入 sessionStorage。
 *
 * 为什么不用 UI 登录:
 *   ① 登录接口有限流(5/秒, 30/分 —— 按 IP 计, 沙箱里多个 agent 的 API 实例
 *      共用 Redis 计数器), 连续多次 UI 登录会随机失败;
 *   ② 沙箱里 Vite 冷编译整站 SPA, 登录页首屏可能超时, 把用例时间预算吃光。
 *   登录页本身的功能由 full-pages.spec.ts 覆盖, 本文件要测的是黑客松/实践项目链路。
 */
async function signIn(page: Page, email: string, password: string) {
  page.setDefaultNavigationTimeout(60_000);
  const token = await cachedToken(page.context(), email, password);
  await page.addInitScript((value) => {
    window.sessionStorage.setItem('aicourse.accessToken', value as string);
  }, token);
}

/**
 * 登录是限流接口(5/秒, 30/分 —— 按 IP 计, 沙箱里多个 agent 共用 Redis 计数),
 * 而且首屏 Vite 冷编译时 React 可能还没挂上 onClick(点击静默失效)。
 * 所以: ① 失败重试; ② 管理员 token 缓存复用, 别把配额浪费在重复登录上。
 */
const TOKEN_TTL_MS = 10 * 60 * 1000;
const tokenCache = new Map<string, { token: string; at: number }>();

async function cachedToken(context: BrowserContext, email: string, password: string) {
  const cached = tokenCache.get(email);
  if (cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token;
  const res = await context.request.post('/api/v1/auth/login', { data: { email, password } });
  expect(res.ok(), `登录失败(${email}): ${await res.text()}`).toBeTruthy();
  const token = ((await res.json()) as { accessToken: string }).accessToken;
  tokenCache.set(email, { token, at: Date.now() });
  return token;
}


async function apiFetch(
  context: BrowserContext,
  token: string,
  method: string,
  url: string,
  data?: unknown,
) {
  return context.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: { Authorization: `Bearer ${token}` },
  });
}

test.describe.serial('后台黑客松删除守卫', () => {
  // 冷启动下 Vite 首次编译整站 SPA 较慢(NFS), 单个用例放宽到 120s
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async ({ browser }) => {
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);

    const createRes = await apiFetch(adminContext, adminToken, 'POST', '/api/v1/hackathons', {
      title: TITLE,
      description: '删除守卫回归 fixture',
      status: 'active',
      startDate: inDays(1),
      endDate: inDays(8),
      registerDeadline: new Date(Date.now() + 6 * 3_600_000).toISOString(),
      submissionDeadline: inDays(7),
      registrationMode: 'internal',
      registrationFields: [],
    });
    expect(createRes.ok(), `创建黑客松失败: ${await createRes.text()}`).toBeTruthy();
    hackathonId = ((await createRes.json()) as { id: string }).id;

    // 造一条报名记录 —— 有报名才会触发删除守卫
    const studentContext = await browser.newContext();
    const studentToken = await cachedToken(studentContext, STUDENT.email, STUDENT.password);
    const registerRes = await apiFetch(studentContext, studentToken, 'POST', `/api/v1/hackathons/${hackathonId}/register`, {
      // 报名表留空时后端回落到默认字段(姓名 / 联系方式必填), 这里按默认字段给答案。
      // 兜底「联系方式」字段按手机号/微信号校验(邮箱不算), 用一个合法微信号。
      answers: { name: '删除守卫学员', contact: 'guard_wechat01' },
    });
    expect(registerRes.ok(), `学员报名失败: ${await registerRes.text()}`).toBeTruthy();
    registrationId = ((await registerRes.json()) as { id: string }).id;

    await studentContext.close();
    await adminContext.close();
  });

  test.afterAll(async ({ browser }) => {
    // 清理 hook 默认超时只有 30s, 登录接口慢的时候容易踩线
    test.setTimeout(60_000);
    if (!hackathonId) return;
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const cancelRes = await apiFetch(adminContext, adminToken, 'PATCH', `/api/v1/hackathons/${hackathonId}`, {
      status: 'cancelled',
    });
    expect(cancelRes.ok(), `下架 fixture 黑客松失败: ${await cancelRes.text()}`).toBeTruthy();
    await adminContext.close();
  });

  test('有报名记录时点删除: 弹二次确认, 拒绝原因来自后端原文', async ({ page, isMobile }) => {
    // AdminLayout 在 <md 视口整页拦截并提示桌面访问(手册 F-52 的产品设计), 移动端没有后台可测
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await signIn(page, ADMIN.email, ADMIN.password);

    await gotoStable(page, '/admin/hackathons');
    await page.getByRole('button', { name: `删除活动 ${TITLE}` }).click();

    // 二次确认弹层必须先出现, 并明确告知「有报名/队伍/作品会被拒绝」
    await expect(page.getByText('确认删除该黑客松?')).toBeVisible();
    await expect(page.getByText(/系统会拒绝删除/)).toBeVisible();

    await page.getByRole('button', { name: '确认删除' }).click();

    // 后端原文透出: 能看出是「报名记录」在挡, 而不是一句无信息的「删除失败」
    const toast = page.getByRole('status').filter({ hasText: '报名记录' });
    await expect(toast).toBeVisible({ timeout: 15_000 });
    await expect(toast).toContainText('不能删除');
  });

  test('删除被拒后活动还在, 报名数据一条不少', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await signIn(page, ADMIN.email, ADMIN.password);
    const context = page.context();

    // 活动必须还在(拒绝 = 什么都没发生)
    const token = await cachedToken(context, ADMIN.email, ADMIN.password);
    const detailRes = await apiFetch(context, token, 'GET', `/api/v1/hackathons/${hackathonId}`);
    expect(detailRes.ok(), '删除被拒后活动必须仍然存在').toBeTruthy();
    const detail = (await detailRes.json()) as { id: string; title: string; status: string };
    expect(detail.id).toBe(hackathonId);
    expect(detail.title).toBe(TITLE);

    // 报名记录一条不少、答案完好
    const listRes = await apiFetch(context, token, 'GET', `/api/v1/hackathons/${hackathonId}/registrations?limit=100`);
    expect(listRes.ok(), `读取报名列表失败: ${await listRes.text()}`).toBeTruthy();
    const body = (await listRes.json()) as { total: number; items: Array<{ id: string }> };
    expect(body.total, '删除被拒后报名记录不应减少').toBe(1);
    expect(body.items[0].id).toBe(registrationId);

    // 后台列表里也还看得到这个活动(没有被误删)
    await gotoStable(page, '/admin/hackathons');
    await expect(page.getByRole('button', { name: `删除活动 ${TITLE}` })).toBeVisible({ timeout: 15_000 });
  });
});

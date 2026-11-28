/**
 * 课程实践项目「提交成果」E2E (F-18)
 *
 * 背景:
 *   手册 F-18 要求实践项目「支持提交 GitHub / 在线演示 / 说明」, 契约
 *   `CompletePracticeRequest` 里也早有 `submissionUrl` / `notes` 两个字段 ——
 *   但前端以前固定传空对象, 学员的成果链接无处可填(审计 P1-3)。
 *   手册把入口写成「学习工作台实践页签」, 真实入口是 `/courses/:id` 的「实践项目 (N)」页签。
 *
 * 行为断言(不是「页面能打开」):
 *   ① 提交后请求体真的带上 submissionUrl / notes(不是被前端丢掉);
 *   ② 落库后 GET /practices/user/progress 能读到同样的 URL 与说明 —— 学员的成果真的沉淀下来了;
 *   ③ 卡片从「提交成果并标记完成」变成「查看已提交成果 ↗」, 链接指向学员提交的地址;
 *   ④ 有完成反馈(积分/徽章庆祝, 或至少一句完成提示) —— 激励闭环不中断。
 *
 * 定位策略: 一律收窄到「本文件自己建的那个实践项目卡片」(`article` + 标题文本)。
 * 课程里还有别的实践项目, 用全局定位器会点到别人的卡上 —— 上一次失败就是这么来的:
 * ① 庆祝弹层会同时列「完成奖励 +10 积分」和若干「解锁徽章「xxx」」, 原来的
 *    `getByText(/完成奖励|解锁徽章/)` 匹配到 4 个元素, 触发 Playwright 严格模式报错;
 * ② 第二个用例原本永远跳过 —— 它没点「开始实践」, 所以永远找不到可提交的表单,
 *    等于这条断言从来没被执行过。现在给两个用例各建一个 fixture 项目。
 *
 * 清理: 删掉本文件创建的两个实践项目(外键 Cascade 会带走 practice_completions),
 * 被选中的课程本身不动。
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

const RUN_ID = Date.now();
const PROJECT_TITLE = `成果提交回归 ${RUN_ID}`;
// 标题里刻意避开「成果链接」四个字 —— 表单的 aria-label 是「<项目标题> 成果提交」,
// 标题若含「成果链接」, getByLabel(/成果链接/) 会连表单本身一起匹配上。
const PROJECT_TITLE_INVALID = `非法地址校验回归 ${RUN_ID}`;
const SUBMISSION_URL = 'https://github.com/secondplanet/e2e-practice-submission';
const NOTES = '用 Playwright 提交的成果说明: 已跑通端到端流程';

let courseId = '';
let courseTitle = '';
let projectId = '';
let invalidProjectId = '';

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

const TOKEN_TTL_MS = 10 * 60 * 1000;
const tokenCache = new Map<string, { token: string; at: number }>();

/**
 * 登录是限流接口(5/秒, 30/分 —— 按 IP 计), token 缓存复用, 别把配额浪费在重复登录上。
 */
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

/**
 * 建立登录态: 直接调登录接口拿 access token, 注入 sessionStorage。
 *
 * 为什么不用 UI 登录: 登录接口有限流(5/秒 30/分, 按 IP 计, 多 agent 共用 Redis 计数器),
 * 且沙箱里 Vite 冷编译整站 SPA 时登录页首屏容易超时 —— 登录页功能由 full-pages.spec.ts 覆盖,
 * 本文件要测的是实践项目成果提交链路。
 */
async function signIn(page: Page, email: string, password: string) {
  page.setDefaultNavigationTimeout(60_000);
  const token = await cachedToken(page.context(), email, password);
  await page.addInitScript((value) => {
    window.sessionStorage.setItem('aicourse.accessToken', value as string);
  }, token);
}

test.describe.configure({ timeout: 120_000 });

test.describe.serial('课程实践项目: 提交成果', () => {
  test.beforeAll(async ({ browser }) => {
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);

    // 选一门公开的免费课(免费课不需要报名也能解锁实践项目)
    const listRes = await apiFetch(adminContext, adminToken, 'GET', '/api/v1/courses');
    expect(listRes.ok(), `读取课程列表失败: ${await listRes.text()}`).toBeTruthy();
    const courses = (await listRes.json()) as Array<{ id: string; title: string; costType?: string }>;
    const course = courses.find((item) => item.costType === 'free');
    expect(course, '需要至少一门免费公开课作为载体').toBeTruthy();
    courseId = course!.id;
    courseTitle = course!.title;

    const createPractice = async (title: string) => {
      const res = await apiFetch(adminContext, adminToken, 'POST', '/api/v1/practices', {
        courseId,
        title,
        description: '成果提交回归用的实践项目',
        projectUrl: 'https://github.com/secondplanet/e2e-practice',
        difficulty: 'beginner',
        estimatedTime: 30,
        projectType: 'repository',
      });
      expect(res.ok(), `创建实践项目失败: ${await res.text()}`).toBeTruthy();
      return ((await res.json()) as { id: string }).id;
    };

    // 两个用例各一个 fixture —— 第一个用例会把项目提交完成, 第二个用例需要自己的「未开始」项目
    projectId = await createPractice(PROJECT_TITLE);
    invalidProjectId = await createPractice(PROJECT_TITLE_INVALID);

    await adminContext.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(60_000);
    if (!projectId && !invalidProjectId) return;
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    for (const id of [projectId, invalidProjectId]) {
      if (!id) continue;
      const res = await apiFetch(adminContext, adminToken, 'DELETE', `/api/v1/practices/${id}`);
      expect(res.ok(), `删除 fixture 实践项目失败: ${await res.text()}`).toBeTruthy();
    }
    await adminContext.close();
  });

  test('学员填写成果链接与说明并提交: 请求体与落库都带上成果', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);
    const context = page.context();

    await gotoStable(page, `/courses/${courseId}`);
    await expect(page.getByRole('heading', { name: courseTitle }).first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('tab', { name: /实践项目/ }).click();

    // 收窄到本用例自己的项目卡片
    const card = page.locator('article').filter({ hasText: PROJECT_TITLE });
    await expect(card.getByRole('heading', { name: PROJECT_TITLE })).toBeVisible({ timeout: 20_000 });

    // 开始实践 → 出现成果提交表单
    await card.getByRole('button', { name: '开始实践' }).click();
    await expect(card.getByRole('button', { name: '提交成果并标记完成' })).toBeVisible({ timeout: 20_000 });

    // 抓真实请求体 —— 直接断言「成果没被前端丢掉」
    const completeRequest = page.waitForRequest(
      (req) => req.method() === 'POST' && req.url().includes(`/api/v1/practices/${projectId}/complete`),
    );

    await card.getByRole('textbox', { name: /成果链接/ }).fill(SUBMISSION_URL);
    await card.getByRole('textbox', { name: /成果说明/ }).fill(NOTES);
    await card.getByRole('button', { name: '提交成果并标记完成' }).click();

    const request = await completeRequest;
    const payload = JSON.parse(request.postData() ?? '{}') as { submissionUrl?: string; notes?: string };
    expect(payload.submissionUrl, '成果链接必须真的发到后端').toBe(SUBMISSION_URL);
    expect(payload.notes, '成果说明必须真的发到后端').toBe(NOTES);

    // 完成反馈(积分/徽章庆祝, 或至少一句完成提示)。
    // 庆祝弹层会同时列「完成奖励 +10 积分」和若干「解锁徽章「xxx」」——
    // 那是**多个**元素, 所以这里取首个: 断言的语义是「至少有一条完成反馈」。
    await expect(
      page.getByText(/实践项目已标记完成|完成奖励|解锁徽章/).first(),
    ).toBeVisible({ timeout: 20_000 });

    // 卡片切换成「查看已提交成果」, 链接指向学员提交的地址
    const link = card.getByRole('link', { name: /查看已提交成果/ });
    await expect(link).toBeVisible({ timeout: 20_000 });
    await expect(link).toHaveAttribute('href', SUBMISSION_URL);

    // 落库断言: 学员成果真的沉淀下来了
    const progressRes = await apiFetch(context, await cachedToken(context, STUDENT.email, STUDENT.password), 'GET', `/api/v1/practices/user/progress?courseId=${courseId}`);
    expect(progressRes.ok(), `读取实践进度失败: ${await progressRes.text()}`).toBeTruthy();
    const progress = (await progressRes.json()) as Array<{
      projectId: string;
      status: string;
      submissionUrl?: string | null;
      notes?: string | null;
    }>;
    const completion = progress.find((item) => item.projectId === projectId);
    expect(completion, '实践完成记录应存在').toBeTruthy();
    expect(completion!.submissionUrl, '成果链接应落库').toBe(SUBMISSION_URL);
    expect(completion!.notes, '成果说明应落库').toBe(NOTES);
    expect(completion!.status, '实践应标记为完成').toBe('completed');
  });

  test('成果链接非法时就地报错, 不发请求', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);

    let requestSent = false;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes(`/api/v1/practices/${invalidProjectId}/complete`)) {
        requestSent = true;
      }
    });

    await gotoStable(page, `/courses/${courseId}`);
    await page.getByRole('tab', { name: /实践项目/ }).click();

    // 本用例有自己独立的 fixture 项目, 所以一定有「未开始」状态可提交 ——
    // 不再依赖上一个用例跑没跑, 也不需要再 skip。
    const card = page.locator('article').filter({ hasText: PROJECT_TITLE_INVALID });
    await expect(card.getByRole('heading', { name: PROJECT_TITLE_INVALID })).toBeVisible({ timeout: 20_000 });

    await card.getByRole('button', { name: '开始实践' }).click();
    await expect(card.getByRole('button', { name: '提交成果并标记完成' })).toBeVisible({ timeout: 20_000 });

    await card.getByRole('textbox', { name: /成果链接/ }).fill('not-a-url');
    await card.getByRole('button', { name: '提交成果并标记完成' }).click();

    await expect(card.getByRole('alert')).toContainText('链接');
    expect(requestSent, '非法链接不应发出完成请求').toBe(false);
  });
});

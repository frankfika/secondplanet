/**
 * 黑客松「报名 → 组队 → 提交作品」学员主链路 E2E
 *
 * 覆盖功能ID(见 docs/PRODUCT_MANUAL.md 第 3 节):
 *   F-25 7 类字段自定义报名表 —— **学员端**报名 UI(此前只有后台侧有 E2E 覆盖)
 *   F-26 报名审核 —— 审核通过后组队区才可见
 *   F-28 自由组队 —— 建队 → 队伍卡片 → 队长可邀请成员
 *   F-29 作品提交 + teamId 自动关联 —— 队伍作品必须挂在队伍上
 *
 * 断言全是行为断言(不是「页面能打开」):
 *   ① 报名答案一字不差落库, 审核状态为 pending;
 *   ② 建队后队伍真的落库, 且我是队长(出现「邀请成员」入口);
 *   ③ 新建作品的 POST body **带 teamId** —— 队伍作品静默变成个人作品是本项目的红线
 *      (后端 createSubmission 只在传了 teamId 时才校验成员关系, 不传就当成个人作品,
 *        队友因此拿不到获奖证书);
 *   ④ 提交作品后状态变「已提交」, 评审态下编辑/提交入口消失(6 态锁审)。
 *
 * 本文件用真实 API + 真实数据库跑完整链路, 不做任何 mock。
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

const TITLE = `学员主链路 ${Date.now()}`;
const TEAM_NAME = `观测小队 ${Date.now()}`;
const WORK_TITLE = `第二星球观测站 ${Date.now()}`;

/** 报名表字段配置 —— 学员端会按 label 渲染成真实控件 */
const FORM_FIELDS = [
  { id: 'f_project', type: 'text', label: '参赛项目名', required: true, placeholder: '请填写项目名' },
  { id: 'f_track', type: 'select', label: '参赛赛道', required: true, options: ['AI 应用', '智能体'] },
];

const ANSWERS = { f_project: '第二星球观测站', f_track: '智能体' };

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

let hackathonId = '';
let registrationId = '';
let teamId = '';

/**
 * 冷启动时 Vite 的依赖优化器会触发整页 reload, 首次导航会被 abort(ERR_ABORTED)。
 * 重试即可 —— 不是业务失败。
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
 * 失败诊断: 记录 >=400 的响应与失败请求。
 * 断言失败时把清单带进错误信息 —— 不用再猜「是页面挂了还是接口挂了」。
 */
function trackApiFailures(page: Page) {
  const failures: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) {
      failures.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
  page.on('requestfailed', (request) => {
    failures.push(`FAILED ${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'unknown'}`);
  });
  return failures;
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


/** 带 Bearer token 的直连请求 */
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
    // 显式超时: 挂起时立刻给出「哪个接口卡住了」, 而不是把整个用例耗到超时
    timeout: 20_000,
  });
}

/** 登录态是 Bearer access token(sessionStorage), context.request 不自动携带 —— 手动带 header */
async function authedRequest(
  context: BrowserContext,
  page: Page,
  method: string,
  url: string,
  data?: unknown,
) {
  const token = await page.evaluate(() => sessionStorage.getItem('aicourse.accessToken'));
  return context.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: { Authorization: `Bearer ${token}` },
    timeout: 20_000,
  });
}

test.describe.serial('黑客松学员主链路: 报名 → 组队 → 提交作品', () => {
  // 冷启动下 Vite 首次编译整站 SPA 较慢(NFS), 单个用例放宽到 120s
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async ({ browser }) => {
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);

    const createRes = await apiFetch(adminContext, adminToken, 'POST', '/api/v1/hackathons', {
      title: TITLE,
      description: '学员主链路 fixture',
      status: 'active',
      // 时间窗口的三条硬约束(后端 validateHackathonDates / register / ensureSubmissionOpen):
      //   创建:registerDeadline 必须 ≤ startDate
      //   报名:registerDeadline 不得早于 now
      //   提交:startDate 不得晚于 now
      // 三者同时成立会让「报名窗口」与「提交窗口」互斥,所以这里**不设**报名截止 ——
      // 报名由 status='active' 控制,提交窗口用过去的 startDate 打开。
      startDate: inDays(-1),
      endDate: inDays(8),
      submissionDeadline: inDays(7),
      registrationMode: 'internal',
      registrationFields: FORM_FIELDS,
    });
    expect(createRes.ok(), `创建黑客松失败: ${await createRes.text()}`).toBeTruthy();
    hackathonId = ((await createRes.json()) as { id: string }).id;

    await adminContext.close();
  });

  /**
   * 清理 fixture。
   * 只「下架」不删除: 存在报名记录时后端删除守卫会 400(外键 Cascade 会清掉报名答案),
   * 这正是「报名数据保全」红线。
   * 队伍也不能删 —— Submission.team 外键是 SetNull, 删队会让作品静默变成个人作品,
   * 与本文件第 ③ 条断言同源。
   */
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

  test('学员填表报名: 答案一字不差落库, 状态为待审核', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);

    await gotoStable(page, `/hackathons/${hackathonId}`);
    await page.getByRole('button', { name: '立即报名' }).click();
    await expect(page.getByText(`拿票报名 · ${TITLE}`)).toBeVisible();

    // 表单控件用无障碍名定位(不依赖 DOM 结构)。
    // 报名抽屉是 quick 变体: 单选字段渲染成 radiogroup 胶囊(不是 <select>), 提交按钮是「确认报名」。
    await page.getByLabel(/参赛项目名/).fill(ANSWERS.f_project);
    await page
      .getByRole('radiogroup', { name: '参赛赛道' })
      .getByRole('radio', { name: ANSWERS.f_track })
      .click();
    await page.getByRole('button', { name: '确认报名' }).click();

    // UI 反馈: 报名成功进入待审核状态
    await expect(page.getByText('已报名 · 待审核')).toBeVisible({ timeout: 15_000 });

    // 落库断言(管理员视角读报名列表): 答案不能丢、不能被改写
    const adminContext = await page.context().browser()!.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const res = await apiFetch(adminContext, adminToken, 'GET', `/api/v1/hackathons/${hackathonId}/registrations?limit=100`);
    expect(res.ok(), `读取报名列表失败: ${await res.text()}`).toBeTruthy();
    const body = (await res.json()) as {
      total: number;
      items: Array<{ id: string; answers?: Record<string, unknown> | null; reviewStatus: string; status: string }>;
    };
    expect(body.total, '应当只有本用例这一条报名记录').toBe(1);
    const registration = body.items[0];
    registrationId = registration.id;
    expect(registration.answers, '报名答案必须原样落库').toEqual(ANSWERS);
    expect(registration.reviewStatus, '新报名应为待审核').toBe('pending');
    expect(registration.status, '报名状态应为已报名').toBe('registered');

    await adminContext.close();
  });

  test('审核通过后学员建队: 队伍落库且我是队长', async ({ page }) => {
    // 审核这一步在后台面板(管理员视角), 用 API 完成 —— 后台 UI 由
    // hackathon-registration-integrity.spec.ts 覆盖
    const adminContext = await page.context().browser()!.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const reviewRes = await apiFetch(
      adminContext,
      adminToken,
      'PATCH',
      `/api/v1/hackathons/${hackathonId}/registrations/${registrationId}/review`,
      { reviewStatus: 'approved' },
    );
    expect(reviewRes.ok(), `审核报名失败: ${await reviewRes.text()}`).toBeTruthy();
    await adminContext.close();

    await signIn(page, STUDENT.email, STUDENT.password);
    const failures = trackApiFailures(page);
    await gotoStable(page, `/hackathons/${hackathonId}`);

    // 审核通过才解锁组队区
    await expect(
      page.getByRole('heading', { name: '我的队伍' }),
      `接口失败清单: ${failures.join(' | ') || '(无)'}`,
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: /创建队伍/ }).click();
    await page.getByLabel(/队伍名称/).fill(TEAM_NAME);
    await page.getByRole('button', { name: '确认创建' }).click();

    // UI 反馈: 我的队伍卡片出现, 队长能看到「邀请成员」
    await expect(
      page.getByRole('heading', { name: TEAM_NAME }),
      `接口失败清单: ${failures.join(' | ') || '(无)'}`,
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '邀请成员' })).toBeVisible();

    // 落库断言: 队伍真的建出来了, 且我是队长
    const studentToken = await cachedToken(page.context(), STUDENT.email, STUDENT.password);
    const teamsRes = await apiFetch(page.context(), studentToken, 'GET', `/api/v1/hackathons/${hackathonId}/teams`);
    expect(teamsRes.ok(), `读取队伍列表失败: ${await teamsRes.text()}`).toBeTruthy();
    const teams = (await teamsRes.json()) as Array<{ id: string; name: string; captainId: string }>;
    const myTeam = teams.find((team) => team.name === TEAM_NAME);
    expect(myTeam, '队伍应已落库').toBeTruthy();
    teamId = myTeam!.id;
  });

  test('组队后新建作品: 请求与落库都带 teamId(不会静默变成个人作品)', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);
    await gotoStable(page, `/hackathons/${hackathonId}`);

    // 作品区
    await expect(page.getByRole('heading', { name: '我的作品' })).toBeVisible({ timeout: 15_000 });

    // 抓真实请求体 —— 直接断言「客户端确实带上了 teamId」
    const createRequest = page.waitForRequest(
      (req) => req.method() === 'POST' && req.url().includes(`/api/v1/hackathons/${hackathonId}/submissions`),
    );

    await page.getByRole('button', { name: /新建草稿/ }).click();
    await page.getByLabel(/作品标题/).fill(WORK_TITLE);
    await page.getByLabel(/作品介绍/).fill('一个可运行的黑客松作品');
    await page.getByRole('button', { name: '保存草稿' }).click();

    const request = await createRequest;
    const payload = JSON.parse(request.postData() ?? '{}') as { title?: string; teamId?: string };
    expect(payload.title, '请求体应带作品标题').toBe(WORK_TITLE);
    expect(payload.teamId, '队伍作品必须带 teamId, 否则后端会当成个人作品(队友拿不到证书)').toBe(teamId);

    // 落库断言
    await expect(page.getByText(WORK_TITLE)).toBeVisible({ timeout: 15_000 });
    // 状态徽章文案就是「草稿」—— 必须精确匹配, 否则会命中「新建草稿」按钮
    await expect(page.getByText('草稿', { exact: true })).toBeVisible();

    const subsRes = await authedRequest(page.context(), page, 'GET', `/api/v1/hackathons/${hackathonId}/submissions`);
    expect(subsRes.ok(), `读取我的作品失败: ${await subsRes.text()}`).toBeTruthy();
    const submissions = (await subsRes.json()) as Array<{
      id: string;
      title: string;
      status: string;
      teamId?: string | null;
      team?: { id: string; name: string } | null;
    }>;
    const work = submissions.find((item) => item.title === WORK_TITLE);
    expect(work, '作品应已落库').toBeTruthy();
    expect(work!.teamId, '作品必须挂在队伍上').toBe(teamId);
    expect(work!.team?.name, '作品应带出队伍名').toBe(TEAM_NAME);
  });

  test('提交作品后状态变已提交; 进入评审态后编辑与提交入口消失', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);
    await gotoStable(page, `/hackathons/${hackathonId}`);

    await expect(page.getByText(WORK_TITLE)).toBeVisible({ timeout: 15_000 });
    // 详情页顶部还有一个「去提交作品」的 CTA,不加 exact 会命中两个元素(strict mode violation)
    await page.getByRole('button', { name: '提交作品', exact: true }).click();

    // 状态迁移: 草稿 → 已提交, 且「提交作品」按钮消失
    await expect(page.getByText('已提交', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '提交作品', exact: true })).toHaveCount(0);

    // 评审态(管理员打分)下学员不能再改作品 —— 6 态锁审
    const adminContext = await page.context().browser()!.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const subsRes = await apiFetch(adminContext, adminToken, 'GET', `/api/v1/hackathons/${hackathonId}/submissions/all`);
    expect(subsRes.ok(), `读取全部作品失败: ${await subsRes.text()}`).toBeTruthy();
    const all = (await subsRes.json()) as Array<{ id: string; title: string }>;
    const work = all.find((item) => item.title === WORK_TITLE);
    expect(work, '管理员应能看到该作品').toBeTruthy();
    const judgeRes = await apiFetch(
      adminContext,
      adminToken,
      'POST',
      `/api/v1/hackathons/${hackathonId}/submissions/${work!.id}/judge`,
      { score: 88, status: 'under_review' },
    );
    expect(judgeRes.ok(), `评审作品失败: ${await judgeRes.text()}`).toBeTruthy();
    await adminContext.close();

    await gotoStable(page, `/hackathons/${hackathonId}`);
    await expect(page.getByText('评审中', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '编辑' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '提交作品', exact: true })).toHaveCount(0);
  });
});

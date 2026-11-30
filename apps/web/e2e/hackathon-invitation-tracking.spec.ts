/**
 * 黑客松「邀请追踪 + 前后台人数口径一致」回归
 *
 * 本文件用真实 API + 真实数据库跑完整链路, 不做任何 mock:
 *   建活动(开邀请/开奖励) → 学员 A 生成通用分享链接 → 学员 B 通过链接报名 →
 *   邀请人拿到积分 → 多人报名 → 前后台人数逐项对齐 → 提交作品后报名数据仍在。
 *
 * 锁住的是两个已修缺陷(详见 apps/api/src/modules/hackathons/hackathons.service.ts):
 *
 *   ① 后台「报名名单 (共 N 条)」的 N 曾经取自分页列表的 items.length(默认 limit=20),
 *      报名超过一页时后台停在 20、前台显示真实人数 → 管理员误判报名数据丢失。
 *      修复: 新增 GET /api/v1/hackathons/:id/registrations/summary(管理员),
 *      active = status='registered', 与前台详情页「N 人已报名」
 *      (hackathon._count.registrations) **同口径**。
 *      → 本文件断言 summary.active === 前台 _count.registrations, 且取消报名后两边同步 -1。
 *
 *   ② 邀请记录条数 ≠ 邀请人数: 通用分享链接被接受时, 系统会给每位受邀者**新建一条**
 *      accepted 记录(通用链接本身保持可复用), 所以「邀请记录条数」永远大于「邀请人数」。
 *      修复: 新增 GET /api/v1/hackathons/:id/invitations/summary?scope=all,
 *      invitees = 已接受且 inviteeUserId 非空的**去重用户数**(真正的邀请成功人数)。
 *      → 本文件断言 invitees 与 accepted/记录条数三者口径不同, 且同一人重复报名不重复发奖。
 *
 * 关于「超过一页」的口径回归:
 *   后台列表 PAGE_SIZE=50, 真正触发「后台 50 / 前台 51」需要造 51 个报名账号, 成本过高。
 *   因此本 E2E 只验**等式本身**(后台 summary.active === 前台 _count.registrations),
 *   「报名数 > 一页」的那部分口径由 service 单测覆盖
 *   (apps/api/src/modules/hackathons/hackathons.service.spec.ts → getRegistrationSummary)。
 */
import { expect, test, type APIResponse, type BrowserContext, type Page } from '@playwright/test';

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'admin123',
};

/**
 * 学员 A —— 生成通用分享链接的邀请人。
 *
 * 邀请不能自己邀请自己(服务端 acceptMatchingInvitations 过滤 inviterId != userId),
 * 所以这条链路必须有两个不同的学员账号。
 */
const INVITER = {
  email: process.env.E2E_STUDENT_EMAIL ?? 'student@test.com',
  password: process.env.E2E_STUDENT_PASSWORD ?? '123456',
};

/**
 * 管理员现建学员账号时用的密码。
 * 注册/建号接口要求 12 位 + 大小写 + 数字 + 符号。
 */
const NEW_USER_PASSWORD = 'Hack2Planet!2026';

/** 每次跑用例都用独立 id, 避免与其它 spec / 其它 agent 的 fixture 撞标题 */
const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TITLE_INVITE = `邀请追踪回归 ${RUN_ID}`;
const TITLE_SUBMIT = `提交不断链回归 ${RUN_ID}`;

/** 报名表字段 —— 学员报名时填, 答案必须一字不差落库 */
const FORM_FIELDS = [
  { id: 'f_project', type: 'text', label: '参赛项目名', required: true, placeholder: '请填写项目名' },
];
const ANSWERS = { f_project: '第二星球观测站' };

/** 每成功邀请 1 人奖励的积分数 */
const REWARD_POINTS = 50;

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

// ============================ 类型 ============================

interface RegistrationSummary {
  total: number;
  active: number;
  cancelled: number;
}

interface InvitationSummary {
  total: number;
  accepted: number;
  pending: number;
  revoked: number;
  shareLinks: number;
  rewarded: number;
  awardedPoints: number;
  invitees: number;
}

interface InvitationRecord {
  id: string;
  status: string;
  token: string;
  inviterId: string;
  inviteeEmail: string | null;
  inviteeUserId: string | null;
  rewardPointsAwarded: number;
}

/** 后台「邀请统计」面板的数据源: 按邀请人汇总(GET /invitations/statistics) */
interface InvitationStatisticsRow {
  inviter: { id: string; name: string; email: string };
  registeredCount: number;
  cancelledCount: number;
  rewardedCount: number;
  awardedPoints: number;
}

interface RegistrationRecord {
  id: string;
  userId: string;
  status: string;
  reviewStatus: string;
  answers?: Record<string, unknown> | null;
}

interface HackathonDetail {
  id: string;
  title: string;
  status: string;
  _count?: { registrations: number; teams: number; submissions: number };
}

// ============================ 共享 fixture ============================

let adminToken = '';
let inviterToken = '';
let inviteeToken = '';
/** 受邀者(学员 B)的用户 id —— 用来断言 accepted 记录确实绑定到了人 */
let inviteeUserId = '';
let inviteeEmail = '';

/** 额外用来「凑报名数」和「取消报名」的学员(C/D/E) */
const extraUserEmails: string[] = [];
const extraUserTokens = new Map<string, string>();

/** 邀请追踪用的活动(开邀请 + 开奖励 + 未来开始, 报名窗口敞开) */
let inviteHackathonId = '';
/** 提交作品用的活动(开始时间在过去, 提交窗口敞开) */
let submitHackathonId = '';
/** 学员 A 的通用分享链接 token */
let shareToken = '';
/** 学员 B 在邀请追踪活动上的报名 id */
let inviteeRegistrationId = '';

// ============================ 请求helper ============================

const tokenCache = new Map<string, { token: string; at: number }>();
const TOKEN_TTL_MS = 10 * 60 * 1000;

/**
 * 登录拿 access token(带缓存)。
 *
 * 登录接口限流 30 次/分钟(按 IP 计, 沙箱里多个 agent 共用 Redis 计数),
 * 所以同一账号只登录一次, 后续复用缓存。
 */
async function loginToken(context: BrowserContext, email: string, password: string): Promise<string> {
  const cached = tokenCache.get(email);
  if (cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token;
  const res = await context.request.post('/api/v1/auth/login', { data: { email, password } });
  const payload = await readJson<{ accessToken: string }>(res, `登录 ${email}`);
  tokenCache.set(email, { token: payload.accessToken, at: Date.now() });
  return payload.accessToken;
}

/**
 * 带 Bearer token 的直连请求。
 *
 * 登录态是 Bearer access token(sessionStorage 的 aicourse.accessToken),
 * context.request 不自动携带 —— 必须手动带 header。
 */
function authedRequest(
  context: BrowserContext,
  token: string,
  method: string,
  url: string,
  data?: unknown,
): Promise<APIResponse> {
  return context.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: { Authorization: `Bearer ${token}` },
    timeout: 20_000,
  });
}

/** 断言 2xx 并返回 JSON; 失败时把响应体带进报错信息 */
async function readJson<T>(res: APIResponse, label: string): Promise<T> {
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`${label}失败(HTTP ${res.status()}): ${body}`);
  }
  return (await res.json()) as T;
}

/**
 * 报名接口有限流(2/秒, 20/分 —— 按 IP 计), 多个学员连续报名会撞 429。
 * 429 是限流不是业务失败, 退避后重试即可。
 */
async function registerWithRetry(
  context: BrowserContext,
  token: string,
  hackathonId: string,
  body: { answers: Record<string, unknown>; inviteToken?: string },
): Promise<APIResponse> {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const res = await authedRequest(context, token, 'POST', `/api/v1/hackathons/${hackathonId}/register`, body);
    if (res.status() !== 429) return res;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error('报名接口持续返回 429(限流), 重试 5 次仍失败');
}

/** 管理员建一个学员账号(不走公开注册接口 —— 那里 5/分钟, 沙箱里容易撞限流) */
async function createStudent(
  context: BrowserContext,
  admin: string,
  suffix: string,
  name: string,
): Promise<{ id: string; email: string; password: string }> {
  const email = `e2e-invite-${suffix}-${RUN_ID}@secondplanet.local`;
  const res = await authedRequest(context, admin, 'POST', '/api/v1/users', {
    email,
    password: NEW_USER_PASSWORD,
    name,
    role: 'student',
  });
  const created = await readJson<{ id: string }>(res, `创建学员 ${email}`);
  return { id: created.id, email, password: NEW_USER_PASSWORD };
}

/** 后台报名统计(缺陷①的修复产物) */
async function fetchRegistrationSummary(context: BrowserContext): Promise<RegistrationSummary> {
  const res = await authedRequest(context, adminToken, 'GET', `/api/v1/hackathons/${inviteHackathonId}/registrations/summary`);
  return readJson<RegistrationSummary>(res, '读取后台报名统计');
}

/** 后台邀请统计(缺陷②的修复产物) */
async function fetchInvitationSummary(context: BrowserContext): Promise<InvitationSummary> {
  const res = await authedRequest(
    context,
    adminToken,
    'GET',
    `/api/v1/hackathons/${inviteHackathonId}/invitations/summary?scope=all`,
  );
  return readJson<InvitationSummary>(res, '读取后台邀请统计');
}

/**
 * 后台「邀请统计」面板的数据源: 按邀请人汇总的统计端点。
 * 「N 位邀请人」= 去重后的邀请人数(≠ 邀请记录条数),
 * 「共带来 M 位有效报名者」= 各邀请人有效报名数之和。
 */
async function fetchInvitationStatistics(context: BrowserContext): Promise<InvitationStatisticsRow[]> {
  const res = await authedRequest(
    context,
    adminToken,
    'GET',
    `/api/v1/hackathons/${inviteHackathonId}/invitations/statistics`,
  );
  return readJson<InvitationStatisticsRow[]>(res, '读取后台邀请统计(按邀请人汇总)');
}

/** 管理员视角的邀请记录列表 */
async function fetchInvitations(context: BrowserContext): Promise<InvitationRecord[]> {
  const res = await authedRequest(context, adminToken, 'GET', `/api/v1/hackathons/${inviteHackathonId}/invitations?scope=all`);
  return readJson<InvitationRecord[]>(res, '读取邀请记录列表');
}

/** 管理员视角的报名列表 */
async function fetchRegistrations(context: BrowserContext): Promise<{ total: number; items: RegistrationRecord[] }> {
  const res = await authedRequest(context, adminToken, 'GET', `/api/v1/hackathons/${inviteHackathonId}/registrations?limit=100`);
  return readJson<{ total: number; items: RegistrationRecord[] }>(res, '读取报名列表');
}

/** 前台详情接口 —— _count.registrations 就是前台「N 人已报名」的来源 */
async function fetchHackathonDetail(context: BrowserContext, hackathonId: string): Promise<HackathonDetail> {
  const res = await authedRequest(context, adminToken, 'GET', `/api/v1/hackathons/${hackathonId}`);
  return readJson<HackathonDetail>(res, '读取黑客松详情');
}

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

/** 把 access token 注入 sessionStorage(前端启动时用它恢复登录态) */
async function signIn(page: Page, token: string) {
  page.setDefaultNavigationTimeout(60_000);
  await page.addInitScript((value) => {
    window.sessionStorage.setItem('aicourse.accessToken', value as string);
  }, token);
}

/** 打开后台「报名人员」页(people 页默认页签) */
async function openRegistrationsPanel(page: Page, hackathonId: string) {
  await gotoStable(page, `/admin/hackathons/${hackathonId}/people`);
  await expect(page.getByRole('tab', { name: '报名人员' })).toBeVisible({ timeout: 15_000 });
}

test.describe.serial('黑客松邀请追踪与前后台报名口径一致', () => {
  // beforeAll 要建 4 个学员账号 + 2 个活动 + 若干次登录, 放宽单条用例预算
  test.describe.configure({ timeout: 180_000 });

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext();
    adminToken = await loginToken(context, ADMIN.email, ADMIN.password);
    inviterToken = await loginToken(context, INVITER.email, INVITER.password);

    // 学员 B: 通过邀请链接报名的受邀者
    const invitee = await createStudent(context, adminToken, 'invitee', '受邀学员 B');
    inviteeEmail = invitee.email;
    inviteeUserId = invitee.id;
    inviteeToken = await loginToken(context, invitee.email, invitee.password);
    expect(inviteeUserId, '受邀学员必须有用户 id(邀请记录按 inviteeUserId 绑定)').toBeTruthy();

    // 学员 C/D/E: 用来把报名数凑到多条, 以及验证「取消报名」
    for (const [suffix, name] of [['c', '学员 C'], ['d', '学员 D'], ['e', '学员 E']] as const) {
      const user = await createStudent(context, adminToken, suffix, name);
      extraUserEmails.push(user.email);
      extraUserTokens.set(user.email, await loginToken(context, user.email, user.password));
    }

    // 活动一: 邀请追踪用。开邀请 + 开奖励 + 未来开始(报名窗口敞开)。
    // startDate 放得比较靠后, 保证它排在后台列表(按 startDate 倒序)靠前位置。
    const inviteRes = await authedRequest(context, adminToken, 'POST', '/api/v1/hackathons', {
      title: TITLE_INVITE,
      description: '邀请追踪回归 fixture: 分享链接 → 好友报名 → 积分奖励 → 前后台口径一致',
      status: 'upcoming',
      startDate: inDays(60),
      endDate: inDays(68),
      submissionDeadline: inDays(68),
      registrationMode: 'internal',
      registrationFields: FORM_FIELDS,
      allowInvitations: true,
      inviteRewardEnabled: true,
      inviteRewardPoints: REWARD_POINTS,
      // null = 不限奖励人数(0 表示不限), 让「重复报名不重复发奖」成为唯一的去重约束
      inviteRewardMaxCount: null,
    });
    inviteHackathonId = (await readJson<{ id: string }>(inviteRes, '创建邀请追踪黑客松')).id;

    // 活动二: 提交作品用。开始时间在过去 → 提交窗口敞开(startDate <= now <= endDate)。
    const submitRes = await authedRequest(context, adminToken, 'POST', '/api/v1/hackathons', {
      title: TITLE_SUBMIT,
      description: '提交不断链回归 fixture: 邀请报名 → 提交作品 → 报名数据仍在',
      status: 'active',
      startDate: inDays(-1),
      endDate: inDays(8),
      submissionDeadline: inDays(7),
      registrationMode: 'internal',
      registrationFields: FORM_FIELDS,
      allowInvitations: true,
      inviteRewardEnabled: false,
      inviteRewardPoints: 0,
    });
    submitHackathonId = (await readJson<{ id: string }>(submitRes, '创建提交链路黑客松')).id;

    await context.close();
  });

  /**
   * 清理 fixture。
   * 只「下架」不删除: 存在报名记录时后端删除守卫会 400
   * (外键 Cascade 会把报名答案与表单快照一起清空) —— 这正是「报名数据保全」红线。
   */
  test.afterAll(async ({ browser }) => {
    test.setTimeout(60_000);
    if (!adminToken) return;
    const context = await browser.newContext();
    for (const id of [inviteHackathonId, submitHackathonId]) {
      if (!id) continue;
      const res = await authedRequest(context, adminToken, 'PATCH', `/api/v1/hackathons/${id}`, {
        status: 'cancelled',
      });
      if (!res.ok()) {
        // eslint-disable-next-line no-console
        console.warn(`下架 fixture ${id} 失败: HTTP ${res.status()}`);
      }
    }
    await context.close();
  });

  test('分享链接追踪: 通用链接被接受后给受邀者新建 accepted 记录, 且受邀者报名真实落库', async ({ page }) => {
    const context = page.context();

    // 学员 A 生成通用分享链接(不带 inviteeEmail = 通用链接, 可复用)
    const inviteRes = await authedRequest(
      context,
      inviterToken,
      'POST',
      `/api/v1/hackathons/${inviteHackathonId}/invitations`,
      {},
    );
    const invitation = await readJson<InvitationRecord>(inviteRes, '生成通用分享链接');
    expect(invitation.token, '通用分享链接必须带 token').toBeTruthy();
    expect(invitation.status, '新建邀请应为待接受').toBe('pending');
    expect(invitation.inviteeEmail, '通用链接不带受邀人邮箱').toBeNull();
    shareToken = invitation.token;

    // 学员 B 通过该 token 报名
    const regRes = await registerWithRetry(context, inviteeToken, inviteHackathonId, {
      answers: ANSWERS,
      inviteToken: shareToken,
    });
    const registration = await readJson<RegistrationRecord>(regRes, '学员 B 通过邀请链接报名');
    expect(registration.status, '报名状态应为已报名').toBe('registered');
    expect(registration.answers, '报名答案必须原样落库').toEqual(ANSWERS);
    inviteeRegistrationId = registration.id;

    // 邀请统计: accepted / invitees 都必须 ≥ 1
    const summary = await fetchInvitationSummary(context);
    expect(summary.accepted, '通用链接被接受后应至少有 1 条 accepted 记录').toBeGreaterThanOrEqual(1);
    expect(summary.invitees, 'invitees = 已接受且 inviteeUserId 非空的去重人数, 至少 1').toBeGreaterThanOrEqual(1);
    expect(summary.shareLinks, '通用分享链接应被计为 1 条 shareLink').toBe(1);

    // 记录条数 ≥ 2: 1 条通用链接(pending) + 1 条给 B 的 accepted 记录
    // —— 这正是「邀请记录条数 ≠ 邀请人数」的由来, 断言它仍然成立(别把口径悄悄改回去)
    expect(summary.total, '邀请记录条数 ≥ 2(通用链接 + 受邀者的 accepted 记录)').toBeGreaterThanOrEqual(2);
    expect(summary.total, '记录条数必然 ≥ 邀请人数(通用链接本身也是一条记录)').toBeGreaterThanOrEqual(summary.invitees);

    // 邀请列表: 一条通用链接(无邮箱/pending) + 一条绑定到 B 的 accepted 记录
    const records = await fetchInvitations(context);
    const shareRecord = records.find((record) => record.inviteeEmail === null);
    expect(shareRecord, '应存在一条通用分享链接记录').toBeTruthy();
    expect(shareRecord!.status, '通用链接本身保持 pending(可复用)').toBe('pending');

    const acceptedRecord = records.find(
      (record) => record.status === 'accepted' && record.inviteeUserId === inviteeUserId,
    );
    expect(acceptedRecord, '应为受邀者 B 新建一条 accepted 记录并绑定 inviteeUserId').toBeTruthy();
    expect(acceptedRecord!.inviteeEmail, 'accepted 记录应带上受邀者邮箱').toBe(inviteeEmail);
    expect(
      acceptedRecord!.inviterId,
      'accepted 记录的邀请人必须与通用链接的邀请人一致(积分发给邀请人, 不是受邀人)',
    ).toBe(shareRecord!.inviterId);

    // 受邀者的报名记录真实存在(不只是邀请记录变了)
    const registrations = await fetchRegistrations(context);
    const mine = registrations.items.find((record) => record.userId === inviteeUserId);
    expect(mine, '学员 B 的报名记录应真实存在于报名列表').toBeTruthy();
    expect(mine!.id, '报名记录 id 应与报名接口返回的一致').toBe(inviteeRegistrationId);
    expect(mine!.status, '报名状态应为 registered').toBe('registered');
  });

  test('邀请奖励: 好友报名成功后邀请人拿到积分, 同一人重复报名不重复发奖', async ({ page }) => {
    const context = page.context();

    // 邀请记录上必须落下奖励积分(不是只写了一条 accepted 记录)
    const records = await fetchInvitations(context);
    const rewardedRecords = records.filter((record) => record.rewardPointsAwarded > 0);
    expect(rewardedRecords.length, '受邀者报名成功后应恰好有 1 条带奖励的记录').toBe(1);
    expect(
      rewardedRecords[0].rewardPointsAwarded,
      `单次奖励积分应等于配置值 ${REWARD_POINTS}`,
    ).toBe(REWARD_POINTS);

    // 统计口径: rewarded ≥ 1, awardedPoints ≥ 单次奖励值
    const summary = await fetchInvitationSummary(context);
    expect(summary.rewarded, 'summary.rewarded 应 ≥ 1(有记录发过奖励)').toBeGreaterThanOrEqual(1);
    expect(summary.awardedPoints, 'summary.awardedPoints 应 ≥ 单次奖励积分').toBeGreaterThanOrEqual(REWARD_POINTS);
    expect(summary.awardedPoints, 'awardedPoints 是求和, 当前只发过一次').toBe(REWARD_POINTS);
    expect(summary.invitees, '邀请成功人数此时应为 1').toBe(1);

    // 同一个人重复通过同一邀请报名 —— 不得重复发奖
    // (服务端有 alreadyRewarded 保护 + 积分侧 refType/refId 幂等双保险)
    const again = await registerWithRetry(context, inviteeToken, inviteHackathonId, {
      answers: ANSWERS,
      inviteToken: shareToken,
    });
    expect(again.ok(), '重复报名(内容未变, 幂等路径)应成功').toBeTruthy();

    const afterSummary = await fetchInvitationSummary(context);
    expect(afterSummary.awardedPoints, '重复报名不得重复发积分').toBe(summary.awardedPoints);
    expect(afterSummary.rewarded, '重复报名不得新增「已发奖励」的记录').toBe(summary.rewarded);
    expect(afterSummary.invitees, '重复报名不得把邀请成功人数算成 2 人').toBe(summary.invitees);

    const afterRecords = await fetchInvitations(context);
    expect(
      afterRecords.filter((record) => record.rewardPointsAwarded > 0).length,
      '带奖励的记录数不应增加',
    ).toBe(1);
    expect(
      afterRecords.filter((record) => record.status === 'accepted' && record.inviteeUserId === inviteeUserId).length,
      '同一受邀者不应出现第二条 accepted 记录',
    ).toBe(1);
  });

  test('前后台人数一致: 后台 summary.active === 前台详情页 _count.registrations, 取消报名后两边同步 -1', async ({ page }) => {
    const context = page.context();

    // 再造 3 条普通报名, 让报名数离开 1(共 4 条: 学员 B/C/D/E)
    for (const email of extraUserEmails) {
      const token = extraUserTokens.get(email)!;
      const res = await registerWithRetry(context, token, inviteHackathonId, { answers: ANSWERS });
      await readJson<RegistrationRecord>(res, `学员 ${email} 报名`);
    }

    // 前台口径: 详情页的 _count.registrations(status='registered')
    const detail = await fetchHackathonDetail(context, inviteHackathonId);
    const frontCount = detail._count?.registrations ?? -1;
    expect(frontCount, '前台应统计到 4 条有效报名').toBe(4);

    // 后台口径: 新增的 registrations/summary
    const summary = await fetchRegistrationSummary(context);
    expect(
      summary.active,
      '后台 summary.active 必须与前台 _count.registrations 完全一致(缺陷①的核心回归)',
    ).toBe(frontCount);
    expect(summary.total, '取消前 total = active + cancelled').toBe(frontCount);
    expect(summary.cancelled, '取消前没有已取消记录').toBe(0);
    // v1.13.0 起报名即通过, 后台 summary 不再返回审核状态分项(pending/approved/…)

    // 前台详情页 UI: 「N 人已报名」
    await gotoStable(page, `/hackathons/${inviteHackathonId}`);
    await expect(
      page.getByText(new RegExp(`\\b${frontCount} 人已报名`)),
      '前台详情页显示的报名人数必须等于 _count.registrations',
    ).toBeVisible({ timeout: 15_000 });

    // 学员 C 取消报名
    const cancelToken = extraUserTokens.get(extraUserEmails[0])!;
    const cancelRes = await authedRequest(
      context,
      cancelToken,
      'POST',
      `/api/v1/hackathons/${inviteHackathonId}/cancel`,
    );
    await readJson<RegistrationRecord>(cancelRes, '学员取消报名');

    // 取消后: 前台 -1、后台 active -1、cancelled +1、total 不变
    const detailAfter = await fetchHackathonDetail(context, inviteHackathonId);
    const summaryAfter = await fetchRegistrationSummary(context);
    expect(
      detailAfter._count?.registrations,
      '取消报名后前台人数应 -1',
    ).toBe(frontCount - 1);
    expect(summaryAfter.active, '取消报名后后台有效报名应 -1').toBe(summary.active - 1);
    expect(summaryAfter.cancelled, '取消报名后后台已取消应 +1').toBe(summary.cancelled + 1);
    expect(
      summaryAfter.total,
      '取消报名不删记录, 后台总记录数不变',
    ).toBe(summary.total);
    expect(
      summaryAfter.active + summaryAfter.cancelled,
      'total 必须恒等于 active + cancelled',
    ).toBe(summaryAfter.total);
  });

  test('后台管理页 UI: 「报名名单 (共 N 条)」与 summary 端点一致', async ({ page, isMobile }) => {
    // AdminLayout 在 <md 视口拦截并提示桌面访问(产品行为), 移动端没有 admin 工作台可测
    test.skip(isMobile, 'admin layout requires desktop viewport');
    const context = page.context();
    await signIn(page, adminToken);

    const summary = await fetchRegistrationSummary(context);
    const detail = await fetchHackathonDetail(context, inviteHackathonId);
    expect(
      summary.active,
      'UI 断言的前提: 后台 active 与前台人数仍然一致',
    ).toBe(detail._count?.registrations);

    await openRegistrationsPanel(page, inviteHackathonId);

    // 后台面板标题必须用统计端点的数字, 而不是分页列表的 items.length
    // —— 曾经的缺陷就是标题里的 N 来自 items.length, 报名超过一页时会停在 20/50
    await expect(
      page.getByText(`报名名单 (共 ${summary.total} 条)`),
      '后台面板标题的「共 N 条」必须等于 summary.total',
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(new RegExp(`有效报名\\s*${summary.active}`)),
      '后台面板的「有效报名」必须等于 summary.active',
    ).toBeVisible();
    await expect(
      page.getByText(new RegExp(`已取消\\s*${summary.cancelled}`)),
      '后台面板的「已取消」必须等于 summary.cancelled',
    ).toBeVisible();
  });

  test('后台管理页 UI: 「邀请统计」页把「邀请人数」与「有效报名人数」分开显示', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    const context = page.context();
    await signIn(page, adminToken);

    const summary = await fetchInvitationSummary(context);
    // 本用例的前提: 通用链接 + 受邀者的 accepted 记录 = 2 条记录, 但只有 1 个人
    expect(summary.total, '前提: 记录条数 > 邀请人数').toBeGreaterThan(summary.invitees);

    // 面板的两个口径来自「按邀请人汇总」的统计端点, 不是邀请记录条数:
    //   「N 位邀请人」 = 去重后的邀请人数(统计端点的行数)
    //   「共带来 M 位有效报名者」 = 各邀请人有效报名数之和
    // 曾经的缺陷是面板只显示「邀请记录条数」, 管理员会把 2 条记录误读成邀请了 2 个人。
    const statistics = await fetchInvitationStatistics(context);
    const inviterCount = statistics.length;
    const activeCount = statistics.reduce((sum, row) => sum + row.registeredCount, 0);
    expect(inviterCount, '前提: 邀请人数必须小于记录条数, 两个口径才真的分开了').toBeLessThan(summary.total);

    await gotoStable(page, `/admin/hackathons/${inviteHackathonId}/people?tab=invitations`);
    await expect(page.getByRole('tab', { name: '邀请统计' })).toBeVisible({ timeout: 15_000 });

    await expect(
      page.getByText(new RegExp(`${inviterCount} 位邀请人`)),
      '后台应展示去重后的邀请人数, 而不是邀请记录条数',
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(new RegExp(`共带来\\s*${activeCount}\\s*位有效报名者`)),
      '后台应展示有效报名人数(各邀请人有效报名数之和)',
    ).toBeVisible();
  });

  test('提交不断链: 通过邀请报名后提交作品, 报名记录仍在且统计不变', async ({ page }) => {
    const context = page.context();

    // 学员 A 在提交活动上也生成一条通用链接, 学员 B 通过它报名 —— 走完整的「分享 → 报名」链路
    const inviteRes = await authedRequest(
      context,
      inviterToken,
      'POST',
      `/api/v1/hackathons/${submitHackathonId}/invitations`,
      {},
    );
    const submitInvite = await readJson<InvitationRecord>(inviteRes, '生成提交活动的分享链接');

    const regRes = await registerWithRetry(context, inviteeToken, submitHackathonId, {
      answers: ANSWERS,
      inviteToken: submitInvite.token,
    });
    const registration = await readJson<RegistrationRecord>(regRes, '学员通过邀请链接报名(提交活动)');
    expect(registration.status, '报名状态应为已报名').toBe('registered');

    // v1.13.0 起报名即通过, 没有「管理员放行」这一步 —— 报名后直接就能提交作品
    expect(registration.reviewStatus, '报名即通过, 审核状态应直接是已通过').toBe('approved');

    // 提交作品
    const workTitle = `邀请驱动作品 ${RUN_ID}`;
    const submitRes = await authedRequest(
      context,
      inviteeToken,
      'POST',
      `/api/v1/hackathons/${submitHackathonId}/submissions`,
      { title: workTitle, description: '通过好友邀请链接报名后提交的作品', status: 'submitted' },
    );
    await readJson<{ id: string }>(submitRes, '提交作品');

    // 作品真的落库了
    const mySubs = await readJson<Array<{ id: string; title: string; status: string }>>(
      await authedRequest(context, inviteeToken, 'GET', `/api/v1/hackathons/${submitHackathonId}/submissions`),
      '读取我的作品',
    );
    const work = mySubs.find((item) => item.title === workTitle);
    expect(work, '作品应已落库').toBeTruthy();
    expect(work!.status, '作品状态应为已提交').toBe('submitted');

    // 关键: 提交作品不影响报名数据 —— 报名记录还在, 状态没被连带改写
    const regsRes = await authedRequest(
      context,
      adminToken,
      'GET',
      `/api/v1/hackathons/${submitHackathonId}/registrations?limit=100`,
    );
    const regs = await readJson<{ total: number; items: RegistrationRecord[] }>(regsRes, '读取报名列表');
    const stillThere = regs.items.find((item) => item.id === registration.id);
    expect(stillThere, '提交作品后报名记录必须仍在(不能被作品提交冲掉)').toBeTruthy();
    expect(stillThere!.status, '报名状态不应被提交作品连带修改').toBe('registered');
    expect(stillThere!.reviewStatus, '审核结论不应被提交作品连带修改').toBe('approved');

    // 统计口径也不应变
    const submitSummary = await readJson<RegistrationSummary>(
      await authedRequest(
        context,
        adminToken,
        'GET',
        `/api/v1/hackathons/${submitHackathonId}/registrations/summary`,
      ),
      '读取提交活动的报名统计',
    );
    expect(submitSummary.active, '提交作品后有效报名数不变').toBe(1);
    expect(submitSummary.total, '提交作品后总记录数不变').toBe(1);
    expect(submitSummary.cancelled, '提交作品不会把报名算成已取消').toBe(0);
  });
});

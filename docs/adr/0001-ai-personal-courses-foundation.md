# ADR 0001: AI 自建课程复用课程主干并采用私有异步生成架构

- 状态：Accepted
- 日期：2026-08-22
- 目标版本：v1.7.0

## 背景

AI 自建课程允许登录用户从一个问题创建可持续学习的私有课程。它需要复用现有进度、笔记和学习空间，同时避免把个人内容暴露到公开课程入口，并保证外部模型调用在超时、重试和进程重启后可恢复。

详细产品、数据和验收规格以 `docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md` 为准。本 ADR 冻结开始开发前不可在各模块自行改变的架构边界。

## 决策

### 1. 复用现有课程主干

个人课程继续使用 `Course → Chapter → Lesson → ProgressRecord / Note / ChatSession / LearningEvent`。不创建第二套个人章节、课时或进度模型。

`Course` 增加 owner、origin 和 visibility；`LearningProject` 保存创建问题、当前蓝图、生成状态、阅读位置和用户偏好。个人课程固定为 `origin=ai_personal`、`visibility=private`、`status=draft`、`costType=free`，MVP 不允许发布。

### 2. 权限由统一策略判定

新增 `CourseAccessPolicyService` 与 `ProjectAccessPolicyService`。私有课程只有 owner 可以查看、学习和管理；管理员只获得排障所需能力。`free` 永远不能绕过 private owner 校验。

所有旧 course/lesson 入口和公开 selector 都必须接入统一策略。公开发现条件固定为 `status=published AND visibility=public`，覆盖课程列表、详情、搜索、首页、RAG、Sitemap、讲师关联和其他按课程查询的公开数据源。越权资源返回 404。

### 3. 个人课程不进入平台激励体系

个人 AI 课程保存正常学习进度，但不发放现有平台积分、徽章或正式证书，避免通过无限生成内容刷取奖励。

### 4. NestJS 是唯一生产实现

本功能只进入 `apps/api` 的 NestJS API。`apps/api-go` 保持实验迁移状态，不新增或切换本功能路由。共享请求和响应类型放在 `packages/shared-types`。

### 5. 生成采用数据库 outbox 与独立 Worker

API 事务创建业务对象和 `AiGenerationJob(enqueueStatus=pending)` 后返回 202。Dispatcher 通过数据库 lease 领取并以数据库 job ID 作为 BullMQ job ID 入队。Worker 使用独立 Redis 连接、execution lease、heartbeat 和 CAS 状态转换；业务结果与 succeeded 状态在同一数据库事务提交。

生产部署使用独立 AI Worker 进程。API-only 进程不加载 Worker provider。任务必须支持自动重试、手动 execution 重试、取消、重放、对账和进程崩溃恢复。

### 6. 模型调用统一经过网关和预算 reservation

新功能只能通过 `AiModelGatewayService` 调用用户已验证 Provider 或平台 Provider。所有结构化输出必须经过 Zod 校验，格式修复最多一次，不允许用模板冒充成功。

平台预算在创建 job 的同一数据库事务中预留，调用后结算或释放；不得使用 check-then-insert。每次调用记录不含 prompt 正文的 AiUsage。Provider 调用使用统一 deadline 和保守结算 grace period。

### 7. 功能默认关闭

`AI_PERSONAL_COURSES_ENABLED` 默认 `false`。在发布门禁全部通过前，生产环境不得启用。关闭时新入口和生成端点不可用，但现有平台课程、AI 配置及全站助手保持原行为。

## 配置契约

Phase 0 冻结以下默认值：

| 环境变量 | 默认值/规则 |
| --- | --- |
| `AI_PERSONAL_COURSES_ENABLED` | `false`；仅接受 true/false/1/0 |
| `AI_PLATFORM_DAILY_BUDGET_USD` | production 必填且 >0；development=10；test=1 |
| `AI_USER_DAILY_PLATFORM_TOKENS` | 200000 |
| `AI_USER_DAILY_BYOK_TOKENS` | 500000 |
| `AI_FEATURE_DAILY_BUDGET_RATIOS` | JSON；六个固定 feature，总和必须为 1 |
| `AI_BUDGET_WARN_RATIO` | 0.80，且必须小于 stop ratio |
| `AI_BUDGET_STOP_RATIO` | 1.00 |
| `AI_PROVIDER_TIMEOUT_MS` | 60000 |
| `AI_PROVIDER_USAGE_GRACE_MS` | 30000 |

默认 feature 比例为：course plan 0.15、lesson content 0.45、lesson variant 0.10、assessment generate 0.10、assessment grade 0.10、tutor 0.10。

## 后果

- Phase 1 必须先完成 schema migration 和所有旧路径权限回归，才能实现创建 API。
- Phase 2 必须完成统一模型网关、预算 ledger、outbox 和 Worker 故障测试，不能用同步长请求替代。
- 共享课程主干减少重复实现，但所有既有“免费即放行”和“published 即公开”的判断都必须迁移到统一策略。
- 功能开关为发布提供安全隔离，但不能替代服务端权限、预算和内容安全校验。

## 验证

- 配置单测覆盖默认关闭、生产预算必填、严格布尔值、比例总和和 timeout/grace。
- Phase 1 以用户 A/B、匿名访问和所有公开 selector 回归证明私有隔离。
- Phase 2 以 DB/Redis 故障注入、重复请求、Worker 崩溃和预算并发测试证明可恢复性。

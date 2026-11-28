# AI 运维与成本 · AI Operations & Cost Control

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/ai-operations/` · `apps/api/src/modules/ai-budget/` · `apps/api/src/modules/ai-jobs/` · `apps/api/src/modules/ai-model-gateway/` · `apps/web/src/features/admin/AdminAiPage.tsx`
>
> 一句话定位：给管理员一套「AI 花了多少钱、队列堵没堵、失败任务能不能救、Provider 通不通」的运营控制台——五页签后台 + 一组只读聚合指标 + DLQ 重放 + 运行时急停开关。

---

## 1. 定位

这是 AI 自建课程域的**运维侧**。产品侧（`ai-course-generation.md`）关心「学员怎么生成一门课」，本域关心「这条管道健不健康、花了多少钱、坏了怎么捞回来」。

它由三块拼成：**成本与预算闸门**（`ai-budget/`，平台侧调用先预留、后结算）、**队列与 worker 运行时**（`ai-jobs/`，BullMQ 队列 + 心跳 + 信号量 + 租约）、**运维观测面**（`ai-operations/`，指标、DLQ、告警、运行时开关）。`ai-model-gateway/` 是共同的下游出口：所有结构化生成都从这里出去，Provider 优先级（BYOK 优先于平台）也在这里裁决。

**生产默认关闭。** `AI_PERSONAL_COURSES_ENABLED` 默认 `false`（`.env.example:95`）。关掉时 worker 不启动、dispatcher 只回收过期租约不再入队、网关对生成请求抛 503 `AI_PERSONAL_COURSES_DISABLED`（`apps/api/src/modules/ai-model-gateway/ai-model-gateway.service.ts:62`）。但**运维面板本身始终可用**——生产未开 AI 功能时管理员也能看指标、关闸门、查 DLQ。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 无 | 访问任何 `/api/v1/admin/ai-operations/*` |
| 学员 | 读自己的任务状态（见 `ai-course-generation.md`） | 读指标 / DLQ / 运行时开关 / 重放 |
| 讲师 | 同学员 | 同上 |
| 管理员 | 读指标与 DLQ、重放失败任务、评估告警、CAS 开关两个运行时闸门、增删改验 AI Provider 配置 | 用管理员身份代学员消耗其 BYOK 额度；查看任务 prompt 与生成正文 |

`ai-operations` 全部接口由 `@Roles(UserRole.admin)` + `JwtAuthGuard` + `RolesGuard` 把守（`apps/api/src/modules/ai-operations/ai-operations.controller.ts:17-20`）。DLQ 列表**只返回任务元数据与错误码**，不返回输入与输出内容（`apps/api/src/modules/ai-operations/ai-operations.service.ts:88`）。

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 成本与队列指标 | 队列深度、最老排队时长、滞留任务、失败/重试、Provider 错误率、结算与预留 USD、预算占用 | 已上线（不依赖 AI 开关） |
| DLQ 列表 | 数据库持久化的最终失败任务，游标分页 | 已上线 |
| DLQ Replay | 为失败任务按**原任务用户**的预算创建新执行 | 已上线 |
| 告警手动评估 | 立即跑一次阈值判定并按 Redis 冷却键去重投递 | 已上线 |
| 告警定时评估 | 默认每 60s 一次，仅在配了 webhook 时启动 | 已上线 |
| 运行时开关 · AI 个人课程 | CAS 关闭/恢复全部 AI 自建课程 | 已上线 |
| 运行时开关 · 平台 Provider 预算 | CAS 单独关闭/恢复平台预算，**不影响 BYOK** | 已上线 |
| Provider 连通性验证 | 平台配置与用户 BYOK 各自有 verify 接口 | 已上线 |
| 平台预算日闸门 | 平台侧日成本超 `AI_PLATFORM_DAILY_BUDGET_USD` 自动关平台预算 | **生产未开启** —— 随 `AI_PERSONAL_COURSES_ENABLED` 失效 |
| 队列 worker 消费 | BullMQ worker 真正消费 5 种生成任务 | **生产未开启** —— 依赖 `AI_JOB_WORKER_ENABLED` 与 `AI_PERSONAL_COURSES_ENABLED` |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 指标窗口夹取 | `windowMinutes` 夹在 1–1440，默认 60 | `apps/api/src/modules/ai-operations/ai-operations.controller.ts:32` |
| 指标不含内容 | 只返回计数与金额，不返回 prompt / 生成正文 | `apps/api/src/modules/ai-operations/ai-operations.service.ts:55` |
| Provider 错误率 | `providerErrors / providerRequests`，分母为 0 时取 0 | `apps/api/src/modules/ai-operations/ai-operations.service.ts:69` |
| 预算占用百分比 | `(settledUsd + reservedUsd) / budgetUsd * 100`，`budgetUsd` 为 0 时取 0 | `apps/api/src/modules/ai-operations/ai-operations.service.ts:81` |
| 成本周期 | `periodKey` 取当天 UTC 日期串，成本只统计当天 | `apps/api/src/modules/ai-operations/ai-operations.service.ts:21` |
| DLQ 口径 | 只列 `status = failed`；`limit` 上限 100（`MAX_PAGE_SIZE`）、默认 50（`DEFAULT_PAGE_SIZE`） | `apps/api/src/modules/ai-operations/ai-operations.controller.ts:41-44` |
| Replay 前置校验 | 任务不存在或不是 `failed` → 404 | `apps/api/src/modules/ai-operations/ai-operations.service.ts:108` |
| Replay 身份 | 以管理员身份调 `retryJob`，但**预算按原任务用户**预留 | `apps/api/src/modules/ai-operations/ai-operations.service.ts:111` |
| Replay 执行号 | `executionNo + 1`，`(requestKey, executionNo)` 唯一；已有则返回旧执行 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:552` |
| 手动重试上限 | `manualRetries < 2`；`BUDGET_EXCEEDED` / `PROCESSOR_NOT_CONFIGURED` / `PROJECT_ARCHIVED` / `INVALID_INPUT` 不可重试 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:1230` |
| 运行时开关 CAS | 更新条件带 `expectedUpdatedAt`，不匹配 → 409 `AI_RUNTIME_CONTROL_STALE` | `apps/api/src/modules/ai-operations/ai-runtime-control.service.ts:25` |
| 开关写审计 | 开关变更在同一事务内写 `ai_runtime_control` 审计记录 | `apps/api/src/modules/ai-operations/ai-runtime-control.service.ts:33` |
| 告警阈值 | 队列 >= 100、积压 >= 300s、失败 >= 10、Provider 请求 >= 10 且错误率 > 10%、预算占用 >= 80%/100% | `apps/api/src/modules/ai-operations/ai-operations-alert.service.ts:37` |
| 告警去重 | Redis `SET NX PX`，键为排序后的 reasons，冷却默认 900s；投递失败回滚键 | `apps/api/src/modules/ai-operations/ai-operations-alert.service.ts:50` |
| webhook 必须 HTTPS | 发送器强制 `https:`，否则抛错 | `apps/api/src/modules/ai-operations/ai-operations.module.ts:15` |
| Provider 配置 DTO 校验 | `UpdateAiConfigDto` 强制 `class-validator` 校验（`provider` / `model` 非空与长度限制，`apiKey` / `baseUrl` / `isActive` 类型与长度约束） | `apps/api/src/modules/ai/ai-config.service.ts:24-53` |
| BYOK 加密就绪校验 | 管理员 `upsert` 与用户 `upsertForUser` 均先调 `crypto.checkReady()`，未配主密钥直接拒绝写入 | `apps/api/src/modules/ai/ai-config.service.ts:228,345` |
| Base URL SSRF 与本地 Ollama 门禁 | 云端服务强制 HTTPS 且拒绝内网 IP 与 DNS 解析到内网地址；仅非生产环境且 `ALLOW_LOCAL_OLLAMA=true` 时允许 `ollama` 指向本机（`localhost`/`127.0.0.1`/`[::1]`） | `apps/api/src/modules/ai/ai-config.service.ts:87-122` |
| Provider Verify 限流 | 平台端与用户 BYOK verify 接口均限流 `1 次/3s`、`10 次/60s` | `apps/api/src/modules/ai/ai-config.controller.ts:53`、`apps/api/src/modules/ai/ai-user-config.controller.ts:34` |
| 平台预算闸门 | 平台侧当日成本超 `AI_PLATFORM_DAILY_BUDGET_USD` × `AI_BUDGET_STOP_RATIO` → 自动关平台预算并拒绝；`AI_BUDGET_WARN_RATIO` 必须小于 `AI_BUDGET_STOP_RATIO` | `apps/api/src/modules/ai-budget/ai-budget.service.ts:162` |
| 功能预算上限 | 单功能当日成本超 `日预算 × featureRatio` → 拒绝该功能 | `apps/api/src/modules/ai-budget/ai-budget.service.ts:166` |
| 用户日 token 上限 | 平台 200k / BYOK 500k（可配），超限拒绝 | `apps/api/src/modules/ai-budget/ai-budget.service.ts:136` |
| 预算拒绝码 | `PLATFORM_BUDGET_DISABLED` / `PLATFORM_DAILY_COST` / `USER_DAILY_TOKENS` / `FEATURE_DAILY_COST`，均带 `retryAfter` | `apps/api/src/modules/ai-budget/ai-budget.types.ts:38` |
| BYOK 优先 | 用户有已激活且带 Key 的 Provider 时走用户 Key，成本记 0 | `apps/api/src/modules/ai-model-gateway/ai-model-gateway.service.ts:152` |
| 平台预算关闭时 | 仅平台侧调用返回 429 `AI_PLATFORM_BUDGET_DISABLED`，BYOK 不受影响 | `apps/api/src/modules/ai-model-gateway/ai-model-gateway.service.ts:67` |
| 队列名 | 固定 `ai-course-generation`，实际承载全部 5 种 `AiJobType`，**源码注释写明不要改名** | `apps/api/src/modules/ai-jobs/ai-job-queue.ts:13` |
| BullMQ 重试 | 3 次尝试、指数退避起始 1s、完成后不自动清理 | `apps/api/src/modules/ai-jobs/bullmq-ai-job-queue.service.ts:28` |
| worker 启停条件 | `AI_JOB_WORKER_ENABLED` 与 `AI_PERSONAL_COURSES_ENABLED` 都为 true 才起 worker | `apps/api/src/modules/ai-jobs/ai-job-worker-runtime.service.ts:27` |
| 不可重试错误 | `AiJobProcessingError` 且 `retryable=false` → 抛 `UnrecoverableError`，BullMQ 不再重试 | `apps/api/src/modules/ai-jobs/ai-job-worker-runtime.service.ts:53` |
| 部署期关停 | 开关关闭时 worker 直接 noop，任务留在 `queued` 等重开 | `apps/api/src/modules/ai-jobs/ai-job-runner.service.ts:44` |
| 心跳状态 | Redis 键 `<prefix>:ai-worker:heartbeat`，TTL 30s、间隔 10s；缺失/过期/Redis 不可用 → `degraded` | `apps/api/src/modules/ai-jobs/ai-worker-heartbeat.service.ts:123` |
| 关闭时心跳 | `AI_PERSONAL_COURSES_ENABLED` 非 true 时心跳读数直接报 `disabled` | `apps/api/src/modules/ai-jobs/ai-worker-heartbeat.service.ts:48` |
| 队列前缀收口 | BullMQ prefix 兜底值统一为 `aicourse` 常量 | `apps/api/src/modules/ai-jobs/ai-job-queue.constants.ts:16` |
| 租约回收 | 执行租约过期且无 Provider 在途 → 退回 `queued` 并记 `WORKER_LEASE_EXPIRED` | `apps/api/src/modules/ai-jobs/ai-job-dispatcher.service.ts:139` |
| 生产必填项 | 生产未配 `AI_PLATFORM_DAILY_BUDGET_USD` → 启动即报错；生产且启用 AI 自建课程时未配 `AI_OPS_ALERT_WEBHOOK` → 启动即报错 | `apps/api/src/config/ai-personal-courses.config.ts:134,208` |

## 5. 用户旅程

1. 管理员进 `/admin/ai`，后台页分 5 个页签：配置 / 运行开关 / 指标 / DLQ / 告警（`apps/web/src/features/admin/AdminAiPage.tsx:191`）。
2. **指标页签** → 选「最近 1 小时 / 最近 24 小时」窗口 → 看队列深度、最老排队、滞留任务、失败与重试、Provider 错误率、已结算/已预留 USD 与预算占用（`apps/web/src/features/admin/AdminAiPage.tsx:613`）。
3. **DLQ 页签** → 列表按失败时间倒序、游标翻页 → 点「Replay」并确认，服务端按原用户预算建新执行（`apps/web/src/features/admin/AdminAiPage.tsx:730`）。
4. **告警页签** → 点「评估告警」→ 立即跑一次阈值判定，返回 `sent` 与命中的 reasons，可展开采样指标 JSON（`apps/web/src/features/admin/AdminAiPage.tsx:820`）。
5. **运行开关页签** → 勾选「临时关闭 AI 个人课程」并填原因（≤300 字）→ 保存；或点「临时关闭平台 Provider 预算」（`apps/web/src/features/admin/AdminAiPage.tsx:502`）。
6. **配置页签** → 选预设（OpenAI / DeepSeek / 通义千问 / OpenRouter / 硅基流动 / Gemini / MiniMax）或自定义 → 填 Key → 加密保存 → 点「Verify」验证连通性（`apps/web/src/features/admin/AdminAiPage.tsx:243`）。

失败 / 降级态：指标或 DLQ 加载失败 → 「加载失败,请刷新重试」；Replay 返回 404/409 → 列表强制重取，不停留在陈旧状态（`apps/web/src/features/admin/AdminAiPage.tsx:733`）；运行时开关 409 → 提示「已被他人修改，请重新确认当前状态」并丢弃本地编辑（`apps/web/src/features/admin/AdminAiPage.tsx:409`）；告警 `sent=false` → 页面明示可能是未触发阈值、未配 webhook 或仍在冷却窗口；保存配置后学员侧能力缓存最迟 30–60s 生效（`apps/web/src/features/admin/AdminAiPage.tsx:462`）。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/ai-operations/metrics` | admin | 队列 / 失败 / Provider / 成本 / worker 心跳聚合指标 |
| GET | `/api/v1/admin/ai-course-metrics` | admin | 同上数据的冻结契约别名（`apps/api/src/modules/ai-operations/ai-course-metrics.controller.ts:18`） |
| GET | `/api/v1/admin/ai-operations/dlq` | admin | 最终失败任务列表（游标分页） |
| POST | `/api/v1/admin/ai-operations/dlq/:jobId/replay` | admin | 202；按原用户预算建新执行 |
| POST | `/api/v1/admin/ai-operations/alerts/evaluate` | admin | 立即评估告警并投递 |
| GET | `/api/v1/admin/ai-operations/runtime-control` | admin | 读两个运行时闸门与 CAS `updatedAt` |
| PATCH | `/api/v1/admin/ai-operations/runtime-control/personal-courses` | admin | CAS 关闭/恢复 AI 个人课程 |
| PATCH | `/api/v1/admin/ai-operations/runtime-control/platform-budget` | admin | CAS 关闭/恢复平台 Provider 预算 |
| GET | `/api/v1/admin/ai/config` | admin | 列平台 AI Provider 配置（Key 只返末 4 位） |
| PUT | `/api/v1/admin/ai/config` | admin | upsert 平台 Provider 配置（Key 加密入库） |
| DELETE | `/api/v1/admin/ai/config/:provider` | admin | 删除平台 Provider 配置 |
| POST | `/api/v1/admin/ai/config/:provider/verify` | admin | 验证平台 Provider 的 Key / 模型 / 网络（1/3s、10/60s 限流） |
| GET | `/api/v1/ai-personal-courses/capabilities` | 公开 | 公共能力开关 `enabled`（不含敏感配置） |
| POST | `/api/v1/ai/config/providers/:provider/verify` | 登录 | 验证用户自己的 BYOK Provider（1/3s、10/60s 限流） |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `ai_generation_jobs` | `type` / `status` / `enqueueStatus` / `requestKey` / `executionNo` / `queueAttempts` / `manualRetries` / `errorCode` / 租约字段 | 生成任务台账，也是 DLQ 数据源（`prisma/schema.prisma:1575`） |
| `ai_budget_reservations` | `requestKey` / `executionNo` / `feature` / `providerSource` / `periodKey` / `reservedTokens` / `reservedCost` / `actualCost` / `status` | 预算预留与结算台账（`prisma/schema.prisma:1631`） |
| `ai_runtime_controls` | `personalCoursesDisabled` / `disabledReason` / `platformProviderBudgetDisabled` / `updatedAt` | 单行运行时闸门（`prisma/schema.prisma:1662`） |
| `ai_usages` | `feature` / `provider` / `model` / `status` / `latencyMs` / `tokensIn` / `tokensOut` / `cost` | 每次 Provider 调用的用量与耗时（`prisma/schema.prisma:1744`） |
| `ai_configs` | `provider` / `apiKeyEnc` / `model` / `baseUrl` / `isActive` / `verifiedAt` / `lastVerifyError` | 平台级 Provider 配置（`prisma/schema.prisma:1782`） |
| `user_ai_provider_configs` | `userId` / `provider` / `apiKeyEnc` / `verifiedAt` | 用户 BYOK 配置（`prisma/schema.prisma:1803`） |

## 8. 边界与当前限制

- **AI 消费侧生产未开启**：`AI_PERSONAL_COURSES_ENABLED=false`（`.env.example:95`）。关闭时队列不消费、网关抛 503，但指标 / DLQ / 开关 / 告警评估仍可用。
- **队列名与负载不符**：队列名 `ai-course-generation` 实际承载全部 5 种 `AiJobType`（`course_plan` / `lesson_content` / `lesson_variant` / `assessment_generate` / `assessment_grade`），源码注释明确写了**不要改名**，否则生产 Redis 里在途任务会失联（`apps/api/src/modules/ai-jobs/ai-job-queue.ts:9`）。
- **告警 Provider 阈值写死**：`providerRequests >= 10 && providerErrorRate > 0.1` 是硬编码常量，`.env.example` 与 `docker-compose.production.yml` 里的 `AI_ALERT_PROVIDER_ERRORS`、`AI_ALERT_DAILY_COST_USD` 在告警代码里**没有任何读取点**（`apps/api/src/modules/ai-operations/ai-operations-alert.service.ts:41`）。
- **定时告警只在有 webhook 时启动**：未配 `AI_OPS_ALERT_WEBHOOK` 时 `onModuleInit` 直接 return，评估只剩手动触发（`apps/api/src/modules/ai-operations/ai-operations-alert.service.ts:20`）。
- **重试上限只有 2 次手动**：队列侧 BullMQ 3 次 + 手动 2 次，单任务最多 5 次；且 4 类错误码不可重试（`apps/api/src/modules/learning-projects/learning-projects.service.ts:1230`）。
- **Provider 输出被 checkpoint 保护**：产出先落 `ai_generation_jobs.resultRef`，checkpoint 里出现 `apiKey` / `authorization` / `credentials` 类字段直接判失败（`apps/api/src/modules/ai-jobs/ai-job-provider-boundary.service.ts:156`）。
- **成本是估算值**：`ai_usages.cost` 由本地估算写入，网关侧 `cost` 字段固定写 0（`apps/api/src/modules/ai-model-gateway/ai-model-gateway.service.ts:192`）。
- **DLQ 只查 DB 不查 Redis**：队列里堆积但状态不是 `failed` 的任务不在 DLQ 里，需配合指标页签的「待派发」「排队中」看。
- **`AI_JOB_WORKER_ENABLED` 不在 `.env.example`**：worker 总开关只在 `docker-compose.production.yml`（api 容器 `false`、ai-worker 容器 `true`）与 `deploy/ai-preflight.sh` 里出现（`docker-compose.production.yml:181`）。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [AI 自建课程](./ai-course-generation.md)
- [管理后台](./admin-console.md)
- [后台手册](../ADMIN_MANUAL.md)
- [术语表](../GLOSSARY.md)

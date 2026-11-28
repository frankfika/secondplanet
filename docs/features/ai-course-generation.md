# AI 自建课程 · AI Course Generation

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/ai-course-generation/` · `apps/api/src/modules/learning-projects/` · `apps/api/src/modules/personal-learning/` · `apps/api/src/modules/project-tutor/` · `apps/web/src/features/ai-courses/`
>
> 一句话定位：把学员的一个问题、一本书或一个主题，变成一门只属于他自己的 AI 课程——先出可编辑蓝图，再逐节生成讲义、讲解变体、理解检查和课程感知的 AI 助教。

---

## 1. 定位

这是平台唯一「由 AI 生成内容」的域。它把一句自然语言诉求（可是一道问题、一本书、一个主题，见 `apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:124`）编译成一门私有课程：先出**蓝图**（章节 / 课时 / 概念），用户审阅并可编辑，批准后才逐节生成讲义；每节讲义支持三种**局部讲解变体**、一份**理解检查**（测评），并配一个**课程感知的 AI 助教**（Tutor）。

生成是异步的：所有内容都走 `AiGenerationJob` 队列（BullMQ），不是同步请求。请求侧只负责建项目、审批蓝图、提交子任务并轮询任务状态。

隔离是这个域最重要的性质：AI 自建课是 `origin='ai_personal'` + `visibility='private'` 的草稿课程，只有 owner 与 admin 能看到，不进公开课程列表、不进学位编排、不发平台积分与徽章、不发正式证书。

**生产环境默认关闭。** `AI_PERSONAL_COURSES_ENABLED` 默认 `false`（`.env.example:95`），关闭时所有生成路由由 `AiPersonalCoursesEnabledGuard` 直接返回 503 `AI_PERSONAL_COURSES_DISABLED`（`apps/api/src/common/guards/ai-personal-courses-enabled.guard.ts:9-10`），前端路由由 `AiCourseCapabilityGuard` fail-closed 拦截（`apps/web/src/features/ai-courses/aiCourseCapability.tsx:40`）。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 无 | 创建 / 查看 / 学习 AI 自建课 |
| 学员 | 创建自己的项目、审蓝图、生成讲义与变体、做测评、用 Tutor | 查看他人项目（返 404） |
| 讲师 | 同学员 | 同上 |
| 管理员 | 查看任意项目（`assertCanAccess` 放行 admin）、在 `/admin/ai` 的 DLQ 里重放失败任务 | 以学员身份绕过预算闸门 |

非 owner 且非 admin 访问项目时统一返回 404「Learning project not found」，不区分「不存在」与「无权限」（`apps/api/src/common/project-access/project-access-policy.service.ts:16-27`）。

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 一句话建项目 | 问题 + 目标类型 + 目标水平 + 可用时长 + 学习偏好（讲解风格 / 深度 / 语言 / 是否含数学 / 代码） | **生产未开启** —— 依赖 `AI_PERSONAL_COURSES_ENABLED` |
| 可编辑课程蓝图 | 蓝图含概念、章节、课时、学习产出、先修项；`PATCH /plan` 可改，改后 `planVersion` 递增 | **生产未开启** |
| 蓝图批准与物化 | 批准后物化章节 / 课时、置首课 `queued`、派发 `lesson_content` 任务 | **生产未开启** |
| 逐节生成讲义 | 每课时一份内容，支持 `generate` / `regenerate` | **生产未开启** |
| 讲解变体 | `simplify`（更简单）/ `deepen`（更深）/ `new_example`（换例子），结果落库为 `lesson_variants` | **生产未开启** |
| 理解检查（测评） | 按教材版本生成或复用测评；纯选择题同步评分，主观题异步评分 | **生产未开启** |
| 课程感知 AI 助教 | 项目 / 课时级会话，携带课时上下文作答 | **生产未开启** |
| 阅读位置记录 | `PATCH /activity` 单调更新阅读位置 | **生产未开启** |
| 归档与恢复 | 归档会取消未完成任务并停项目 | **生产未开启** |
| BYOK 优先 | 用户有已验证的 Provider 时走自己的 Key，预算只记平台侧 | 已上线（随生成能力一同关闭） |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 建课幂等 | `Idempotency-Key` 必须是 UUID v4；同 key 同输入回放旧结果，同 key 异输入报冲突 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:95` |
| 建课请求键 | `requestKey = <userId>:course_plan:<idempotencyKey>` | `apps/api/src/modules/learning-projects/learning-projects.service.ts:109` |
| 预算预留与执行号 | 预留行以 `(requestKey, executionNo)` 唯一，重复请求命中同一条预留 | `apps/api/src/modules/ai-budget/ai-budget.service.ts:98` |
| 预算事务隔离 | 建课 / 审批 / 重试均跑在 `SERIALIZABLE` 事务内 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:224` |
| 预算预留额度 | 蓝图 12000 token / 0.12 USD（可配）；BYOK 时成本记 0 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:193` |
| 预算被拒 | 删除刚建的课程并抛 `AiBudgetExceededException`（带 `retryAfter`） | `apps/api/src/modules/learning-projects/learning-projects.service.ts:202,226` |
| 蓝图版本校验 | 审批时 `planVersion` 不一致 → 409 `Course plan version changed` | `apps/api/src/modules/learning-projects/learning-projects.service.ts:352` |
| 蓝图只批一次 | 条件更新只认 `plan_ready` + 未审批；重复审批 409 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:382` |
| 有学习进度不重物化 | 已有 `progress_record` → 409 | `apps/api/src/modules/learning-projects/learning-projects.service.ts:389` |
| 课时教材未就绪不能出题 | 测评创建前必须 `content.status === 'ready'` | `apps/api/src/modules/personal-learning/personal-learning.service.ts:322` |
| 测评按版本复用 | 同项目 + 同课时 + 同类型 + 同 `targetVersion` 且已 `ready` 时直接复用，不重跑模型 | `apps/api/src/modules/personal-learning/personal-learning.service.ts:349` |
| 测评读取不返答案 | 读测评接口不返回 `correctAnswer` 与 rubric | `apps/api/src/modules/personal-learning/personal-learning.controller.ts:88` |
| 主观题异步评分 | 选择题同步出分，主观题落 `grading` 状态并派 `assessment_grade` 任务 | `apps/api/src/modules/personal-learning/personal-learning.service.ts:530` |
| 任务类型 | 5 种：`course_plan` / `lesson_content` / `lesson_variant` / `assessment_generate` / `assessment_grade` | `prisma/schema.prisma:836` |
| 任务取消 | 项目归档或 `cancelRequestedAt` 置位 → 任务转 `cancelled` | `apps/api/src/modules/ai-jobs/ai-job-runner.service.ts:86` |
| 部署期关停 | `AI_PERSONAL_COURSES_ENABLED` 非 true 时 worker 直接 noop，任务留在 queued 等重开 | `apps/api/src/modules/ai-jobs/ai-job-runner.service.ts:44` |

### 隔离规则

| 规则 | 判定 | 生效位置 |
| --- | --- | --- |
| 私有课程判定 | `origin='ai_personal'` 或 `visibility≠public` | `apps/api/src/common/course-access/course-access-policy.service.ts:126` |
| 不入公开列表 | 公开列表 / 详情强制叠加 `PUBLIC_COURSE_WHERE`（published + public） | `apps/api/src/modules/courses/courses.service.ts:134` |
| 不进学位编排 | 学位选课同样只取公开课程 | `apps/api/src/modules/degrees/degrees.service.ts:244` |
| 不发积分与徽章 | `origin='ai_personal'` 的课时不发积分、不触发徽章 | `apps/api/src/modules/progress/progress.service.ts:127` |
| 不发正式证书 | 私有课或非公开课签发证书被拒 | `apps/api/src/modules/certificates/certificates.service.ts:155` |

## 5. 用户旅程

1. 学员在 `/ai-courses` 工坊首页填写诉求（问题 / 书名 / 主题）+ 选学习方式与偏好（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:120`）。
2. 提交 → `POST /api/v1/learning-projects`（带 `Idempotency-Key`）→ 服务端建草稿课程 + 项目 + `course_plan` 任务 + 预算预留（`apps/api/src/modules/learning-projects/learning-projects.service.ts:112`）。
3. 蓝图生成完成后进 `/ai-courses/:projectId/plan`，可 `PATCH /plan` 编辑并 `POST /plan/approve` 批准（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:225`）。
4. 批准后逐节生成讲义：`POST /lessons/:lessonId/generate`，前端轮询 `GET /jobs/:jobId`。
5. 进 `/ai-courses/:projectId/learn` 阅读讲义 → 点段落生成讲解变体 → 做理解检查（`AssessmentPanel`）→ 用课程感知助教提问（`ProjectTutorPanel`）。

失败 / 降级态：功能未开放 → 路由被 `AiCourseCapabilityGuard` 拦下并显示「AI 自建课程暂未开放」；预算超限 → 抛 `AiBudgetExceededException`，前端展示可重试时间（`CountdownChip`）；模型任务可重试错误 → BullMQ 指数退避重试 3 次；重试用尽 → 任务转 `failed` 进 DLQ，学员可在项目页看到失败态，管理员可在 `/admin/ai` 的 DLQ 页重放；版本过期 → 409，提示重新加载后再生成变体或测评。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ai-personal-courses/capabilities` | 公开 | 公共能力开关（`enabled`），不含敏感配置 |
| POST | `/api/v1/learning-projects` | 登录 | 创建 AI 自建课程项目（需 `Idempotency-Key`） |
| GET | `/api/v1/learning-projects/me` | 登录 | 我的项目列表（游标分页，可含归档） |
| GET | `/api/v1/learning-projects/:id` | owner / admin | 项目详情 |
| GET | `/api/v1/learning-projects/:projectId/jobs/:jobId` | owner / admin | 任务状态 |
| POST | `/api/v1/learning-projects/:projectId/jobs/:jobId/retry` | owner / admin | 手动重试最终失败的任务 |
| PATCH | `/api/v1/learning-projects/:id/plan` | owner / admin | 更新未批准的蓝图 |
| POST | `/api/v1/learning-projects/:id/plan/approve` | owner / admin | 批准蓝图并派发首课生成 |
| POST | `/api/v1/learning-projects/:id/archive` | owner / admin | 归档项目并取消未完成任务 |
| POST | `/api/v1/learning-projects/:id/restore` | owner / admin | 恢复归档项目 |
| PATCH | `/api/v1/learning-projects/:id/activity` | owner / admin | 更新阅读位置 |
| GET | `/api/v1/learning-projects/:projectId/lessons/:lessonId/content` | owner / admin | 读取课时讲义内容 |
| POST | `/api/v1/learning-projects/:projectId/lessons/:lessonId/generate` | owner / admin | 生成 / 重新生成讲义 |
| POST | `/api/v1/learning-projects/:projectId/lessons/:lessonId/variants` | owner / admin | 创建讲解变体 |
| POST | `/api/v1/learning-projects/:projectId/lessons/:lessonId/assessments` | owner / admin | 创建或复用测评 |
| GET | `/api/v1/learning-projects/:projectId/assessments/:assessmentId` | owner / admin | 读取测评（不含答案与 rubric） |
| POST | `/api/v1/learning-projects/:projectId/assessments/:assessmentId/attempts` | owner / admin | 提交作答 |
| GET | `/api/v1/learning-projects/:projectId/assessments/:assessmentId/attempts/:attemptId` | owner / admin | 读取评分状态或结果 |
| POST | `/api/v1/learning-projects/:projectId/chat/sessions` | owner / admin | 创建 Tutor 会话 |
| GET | `/api/v1/learning-projects/:projectId/chat/sessions` | owner / admin | 列出 Tutor 会话 |
| GET | `/api/v1/learning-projects/:projectId/chat/sessions/:sessionId` | owner / admin | 读取会话与消息 |
| POST | `/api/v1/learning-projects/:projectId/chat/sessions/:sessionId/messages` | owner / admin | 向 Tutor 发消息 |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `learning_projects` | `userId` / `courseId` / `seedText` / `preferences` / `planSnapshot` / `planVersion` / `status` / `createRequestKey` | 一个 AI 课程项目及其蓝图快照 |
| `ai_generation_jobs` | `type` / `status` / `enqueueStatus` / `requestKey` / `executionNo` / `inputHash` / `queueAttempts` / `manualRetries` / `errorCode` | 5 种生成任务的统一台账 |
| `lesson_contents` | `lessonId` / `version` / `status` / `blocks` | 课时讲义内容与版本 |
| `lesson_variants` | `lessonId` / `action` / `blockId` / 内容 | 保存下来的讲解变体 |
| `assessments` / `assessment_attempts` | `status` / `targetVersion` / `answers` / `grading` / `score` | 理解检查与作答评分 |
| `tutor_sessions` / `tutor_messages` | `projectId` / `lessonId` | AI 助教会话 |
| `ai_budget_reservations` | `requestKey` / `executionNo` / `feature` / `providerSource` / `reservedTokens` / `reservedCost` / `status` | 预算预留与结算台账 |

## 8. 边界与当前限制

- **生产默认关闭**：`AI_PERSONAL_COURSES_ENABLED=false`（`.env.example:95`）。关闭时接口 503、前端路由 fail-closed；管理员还可用 `personalCoursesDisabled` 运行时开关单独关闭（不影响 BYOK 与平台预算开关）。
- **队列名与负载不符**：队列名 `ai-course-generation` 实际承载 5 种任务类型，源码注释明确写了「不要改名」（`apps/api/src/modules/ai-jobs/ai-job-queue.ts:6-13`）。
- **蓝图有结构上限**：最多 24 个课时、至少 1 个可见课时、概念键不可重复（`packages/shared-types/src/ai-personal-course-schema.ts:101`）。
- **偏好定义曾有三份**，v1.11.0 收口到 `@secondplanet/shared-types` 的 zod schema 作唯一事实源，API 的 DTO 与 service 都引用它（`packages/shared-types/src/ai-personal-course-schema.ts:18`）。
- **没有跨项目的公开分享**：AI 自建课不能进公开列表也不能进学位，只能 owner 本人学。
- **Tutor 用的是用户自己的 Provider 与预算**，不走平台配额；`sendMessage` 失败时预算预留在 `finally` 里释放（`apps/api/src/modules/project-tutor/project-tutor.service.ts:211`）。
- **测评的 rubric 不外泄**：读接口剥离 `correctAnswer`，主观题评分走异步任务。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [AI 自建课程开发计划](../AI_SELF_COURSE_DEVELOPMENT_PLAN.md)
- [AI 自建课程前端规格](../AI_SELF_COURSE_FRONTEND_SPEC.md)
- [AI 运维与成本](./ai-operations.md)
- [学习工作台](./learning-workspace.md)

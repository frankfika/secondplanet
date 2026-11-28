# AI 自建课程 · AI Self-Course

> 角色：学员（课程 owner）· 入口：`/ai-courses` · 目标：把一个问题变成一门只属于自己的课程

---

## 旅程概览

一句话诉求进，可编辑蓝图出，讲义逐节生成，理解检查与课程感知导师全程跟随。**但整条链路在生产默认关闭**——需环境开关与真实 provider。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 0. 门禁 | `/ai-courses*`（`apps/web/src/router.tsx:114`） | `GET /api/v1/ai-personal-courses/capabilities`；未开启时 503（`apps/api/src/common/guards/ai-personal-courses-enabled.guard.ts:9-10`） |
| 1. 提诉求 | `/ai-courses/new`（`apps/web/src/router.tsx:115`） | `POST /api/v1/learning-projects` + `Idempotency-Key`（`apps/web/src/features/ai-courses/aiCoursesApi.ts:62`） |
| 2. 审蓝图 | `/ai-courses/:projectId/plan`（`apps/web/src/router.tsx:116`） | `PATCH /plan` · `POST /plan/approve`（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:231`） |
| 3. 生成讲义 | 同上 / 学习页 | `POST /lessons/:lessonId/generate`（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:85`） |
| 4. 理解检查 | 学习页底部 `#personal-assessment`（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:201`） | `POST /lessons/:lessonId/assessments` + `POST /attempts` |
| 5. 课程导师 | 右栏 / 抽屉（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:188`） | `POST /chat/sessions/:sessionId/messages`（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:38`） |

## 0. 门禁：生产默认关闭

**用户目标**：用上 AI 自建课。

**操作步骤**：1) 进 `/ai-courses`、`/ai-courses/new`、`/ai-courses/:projectId/plan`、`/ai-courses/:projectId/learn`，四条路由都套 `AuthGuard` + `AiCourseCapabilityGuard`（`apps/web/src/router.tsx:114-116,166-167`）。

**用户看到什么**：能力未确认时显示「正在确认 AI 课程是否可用…」（`apps/web/src/features/ai-courses/aiCourseCapability.tsx:45`）；确认未开放则显示「AI 自建课程暂未开放」+「已有的平台课程不受影响」+「回到学习中心」（`apps/web/src/features/ai-courses/aiCourseCapability.tsx:56`）；接口报错时改为「暂时无法确认该功能是否可用，请稍后再试。」并多一个「重新检查」（`apps/web/src/features/ai-courses/aiCourseCapability.tsx:58`）。

**背后发生**：服务端 `AI_PERSONAL_COURSES_ENABLED` 不为 `true` 时守卫抛 503 `AI_PERSONAL_COURSES_DISABLED`（`apps/api/src/common/guards/ai-personal-courses-enabled.guard.ts:10`），开关默认 `false`（`.env.example:95`）。前端 fail-closed：接口返回 `enabled === true` 才渲染内容（`apps/web/src/features/ai-courses/aiCourseCapability.tsx:50`）。

**失败/降级态**：开关未开时 nav 的 `/ai-courses` 入口被过滤（`apps/web/src/features/ai-courses/aiCourseCapability.tsx:17`）。

## 1. 提出诉求

**用户目标**：告诉 AI 想学什么。

**操作步骤**：1) 进 `/ai-courses/new`，表单标题「你真正想学会什么？」，副文案「可以是一道问题、一本书或一个主题。AI 会先设计可编辑的课程蓝图，经你确认后再逐节生成讲义。」（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:121`）。2) 填问题（上限 500 字），选学习方式（快速理解 / 系统学习 / 项目实战 / 考试复习，`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:11`）。3) 展开「调整难度、时长与讲解风格」设水平、时长、深度、代码与数学推导（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:207`）。4) 提交「开始设计课程」（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:77`）→ `POST /api/v1/learning-projects`（`apps/web/src/features/ai-courses/aiCoursesApi.ts:62`）。

**用户看到什么**：超 500 字显示「已截断 N 字」（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:155`）；底部常驻「先审蓝图」「逐节生成」（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:293`）；onboarding 模式（`?onboarding=1`）多一个「跳过」（`apps/web/src/features/ai-courses/CreateAiCoursePage.tsx:73`）。

**背后发生**：草稿存 sessionStorage，关 tab 自动清（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:94`）。服务端要求 `Idempotency-Key` 是 UUID v4（`apps/api/src/modules/learning-projects/learning-projects.service.ts:95`），同 key 同输入回放旧结果、异输入报冲突。onboarding 时名下已有项目直接跳首页（`apps/web/src/features/ai-courses/CreateAiCoursePage.tsx:54`）。

**失败/降级态**：预算超限抛 `AiBudgetExceededException`，前端展示「可重试」倒计时与「反馈这个限制」（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:275`）；失败时输入保留、焦点落到错误区（`apps/web/src/features/ai-courses/CourseQuestionComposer.tsx:88`）。

## 2. 审蓝图

**用户目标**：生成之前改一改课程结构。

**操作步骤**：1) 提交后跳 `/ai-courses/:projectId/plan`，标题区显示「课程蓝图」+ 课程标题 + 原始诉求（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:278`）。2) 改标题、产出、章节与课时标题，或用箭头调顺序（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:140`）。3) 点「保存蓝图」→ `PATCH /plan`；点「生成第一节」→ `POST /plan/approve`（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:231`）。

**用户看到什么**：标题区右侧「保存蓝图」「生成第一节」——有未保存改动时前者可点、后者禁用，互斥（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:284`）；生成中显示「正在设计你的课程」/「正在准备第一节讲义」+「生成会在后台继续」（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:50`）。

**背后发生**：保存与批准都先跑 zod 校验 `EditableCoursePlanSchema`，有问题就聚焦第一个出错字段（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:250`）。服务端批准校验 `planVersion`，不一致抛 409 `Course plan version changed`（`apps/api/src/modules/learning-projects/learning-projects.service.ts:352`）；条件更新只认 `plan_ready` + 未批准；有学习进度则拒绝重新物化（`apps/api/src/modules/learning-projects/learning-projects.service.ts:389`）。

**失败/降级态**：校验不通过显示「课程蓝图还有 N 处需要修改：」（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:290`）；409 时多一个「载入最新蓝图」（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:291`）；生成失败显示「这次生成没有完成」+「重新生成」（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:297`）；有未保存改动时离开弹确认框（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:321`）。

## 3. 学课时与逐节生成

**用户目标**：读到这节讲义。

**操作步骤**：1) 进 `/ai-courses/:projectId/learn`，无 `lessonId` 时自动跳到活跃课时（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:59`）。2) 中栏是讲义正文，由 `LessonContentRenderer` 渲染（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:199`）。3) 讲义未就绪时点「生成本节讲义」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:85`）。4) 点「完成并进入下一节」→ 复用 `POST /progress/lessons/:id/complete`（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:93`），下一节为空时自动预生成。

**用户看到什么**：未就绪区「这节讲义还没有准备好」+「生成本节讲义」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:197`）；生成中「正在生成这节讲义」+「AI 正在组织概念、例子和理解检查。」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:198`）；底部按钮有下一节时是「完成并进入下一节」，否则「完成本节」；完成时换成「课程已完成 · 回到学习中心」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:208`）。

**背后发生**：讲义查询在 `queued`/`generating` 时按 2 秒轮询（页面不可见时放慢到 10 秒，`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:75`）。阅读位置由 `useLessonActivity` 上报（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:132`）。

**失败/降级态**：课时不在当前课程或已失效 → 「找不到这个课时」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:166`）；课程被归档 → 「这门课程已归档」+「恢复课程」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:165`）；完成保存失败 → 「完成状态保存失败，请重试。」（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:210`）。

## 4. 理解检查

**用户目标**：确认自己懂了。

**操作步骤**：1) 讲义就绪后底部自动挂 `AssessmentPanel`（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:201`）。2) 面板发 `POST /lessons/:lessonId/assessments` 生成或复用测评（`apps/web/src/features/ai-courses/aiCoursesApi.ts:147`）。3) 作答后提交。

**用户看到什么**：纯选择题同步出分，主观题待评分。

**背后发生**：创建前必须 `content.status === 'ready'`，否则 409 `Lesson content must be ready before creating an assessment`（`apps/api/src/modules/personal-learning/personal-learning.service.ts:322`）。同项目 + 同课时 + 同类型 + 同 `targetVersion` 且已 `ready` 时直接复用，不重跑模型（`apps/api/src/modules/personal-learning/personal-learning.service.ts:349`）。全为单选题时同步评分，否则落 `grading` 并派异步任务（`apps/api/src/modules/personal-learning/personal-learning.service.ts:530`）。读接口不返回 `correctAnswer`。

**失败/降级态**：版本过期 → 409 `Assessment is stale for the current lesson version`（`apps/api/src/modules/personal-learning/personal-learning.service.ts:521`）；作答草稿按 `schemaVersion` 分键存本地（`apps/web/src/features/ai-courses/AssessmentPanel.tsx:176`）。

## 5. 课程感知导师

**用户目标**：就这一节追问。

**操作步骤**：1) 右栏是 `ProjectTutorPanel`（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:188`），窄屏从 header 的「课程导师」按钮开抽屉（`apps/web/src/features/ai-courses/PersonalLearningPage.tsx:176`）。2) 输入「哪里还不够清楚？」发送（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:38`）。3) 预设动作「没看懂」换讲法（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:87`）。

**用户看到什么**：准备中「正在准备导师…」（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:94`）；空会话提示「你可以让我换一种方式解释、判断你的理解，或追问不清楚的地方。」（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:95`）；免责「AI 回答可能有误」（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:103`）。

**背后发生**：Tutor 用用户自己的 Provider 与预算，不走平台配额；`sendMessage` 失败时预算预留在 `finally` 释放（`apps/api/src/modules/project-tutor/project-tutor.service.ts:211`）。每轮对话落埋点（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:68`）。

**失败/降级态**：任一环节失败统一红字提示 `mapAiCourseError` 的 message（`apps/web/src/features/ai-courses/ProjectTutorPanel.tsx:101`）；无 session 时发送禁用。

## 6. owner / admin 隔离与不发奖

**用户目标**：确保只有自己或管理员能看到这门课。

**操作步骤**：1) 非 owner 且非 admin 访问 → 统一 404 `Learning project not found`（`apps/api/src/common/project-access/project-access-policy.service.ts:16-27`）。2) 管理员可在 `/admin/ai` 的 DLQ 重放失败任务。

**用户看到什么**：owner 与 admin 看到同一套页面，他人看到「找不到这门课程」（`apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:247`）。

**背后发生**：私有判定是 `origin === 'ai_personal' || visibility !== 'public'`（`apps/api/src/common/course-access/course-access-policy.service.ts:126`）。AI 自建课不进公开列表与学位编排、不发积分徽章（`apps/api/src/modules/progress/progress.service.ts:127`）、不发证书（`apps/api/src/modules/certificates/certificates.service.ts:156`）。

**失败/降级态**：无公开分享路径，只能 owner 本人学。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 生产默认关闭 | 能力落差 | `apps/api/src/common/guards/ai-personal-courses-enabled.guard.ts:9-10` | `AI_PERSONAL_COURSES_ENABLED` 默认 `false`（`.env.example:95`），生成路由 503 |
| 部署期关停时 worker noop | 静默失败 | `apps/api/src/modules/ai-jobs/ai-job-runner.service.ts:44` | 开关非 true 时任务留在 `queued` 等重开，前端一直显示生成中 |
| 原始诉求不可改 | 表达缺口 | `apps/web/src/features/ai-courses/AiCoursePlanPage.tsx:278` | 蓝图编辑只覆盖标题、产出、章节与课时标题 |
| 不发积分、徽章与证书 | 能力落差 | `apps/api/src/modules/progress/progress.service.ts:127` | 学完只有学习页内的「课程已完成」 |
| 讲义失败只能重试 | 体验断链 | `apps/web/src/features/ai-courses/PersonalLearningPage.tsx:197` | 讲义为空时只有「生成本节讲义」按钮 |
| 预生成失败被静默吞掉 | 可观测性 | `apps/web/src/features/ai-courses/PersonalLearningPage.tsx:116` | catch 不记日志也不提示 |
| 没有错题回顾 | 信息缺口 | `apps/api/src/modules/personal-learning/personal-learning.schemas.ts:70` | 读测评剥离 `correctAnswer` |
| 蓝图结构有硬上限 | 边界 | `packages/shared-types/src/ai-personal-course-schema.ts:101` | 最多 24 个课时、至少 1 个可见课时 |
| 隔离用 404 而非 403 | 设计选择（符合预期） | `apps/api/src/common/project-access/project-access-policy.service.ts:16-27` | 非 owner 与「不存在」不可区分 |

> **近期收口**：Wave 1 已将 `RegisterPage` 改为按 AI 自建课程开关决定新用户注册后落点（关闭时直接进入 `/dashboard`，`RegisterPage.tsx:105-111`），不再把生产默认态新用户直接导向「AI 自建课程暂未开放」门禁页。

## 相关文档

- 功能域：[AI 自建课程](../features/ai-course-generation.md)
- 功能域：[学习工作台](../features/learning-workspace.md)
- 功能域：[身份与单点登录](../features/identity-and-sso.md)
- 旅程：[账号与偏好](./student-account-and-preferences.md)
- 旅程：[学习与拿证](./student-learning-and-certificate.md)

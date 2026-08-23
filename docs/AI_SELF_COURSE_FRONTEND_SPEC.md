# AI 自建课程 MVP：前端实现规格

> 状态：冻结，可执行
> 上游规格：`docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md`
> 适用目录：`apps/web`、`packages/shared-types`
> 原则：本文固定前端实现边界；不得在组件内临时发明路由、DTO、缓存键或异步状态。

## 1. 现状与改造目标

当前学习中心由以下真实文件构成：

- 路由：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/router.tsx`
- 公共布局与导航：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/components/Layout.tsx`
- 学习布局：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/features/dashboard/DashboardLayout.tsx`
- 现有 1277 行学习页：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/features/dashboard/DashboardPage.tsx`
- Axios 单例：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/lib/api.ts`
- React Query 默认配置：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/lib/queryClient.ts`
- 现有课程导师 API：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/lib/chatApi.ts`
- 可复用 Drawer：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/components/ui/Drawer.tsx`
- 焦点陷阱：`/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/components/ui/useDialogFocus.ts`

改造后，`DashboardPage.tsx` 不再承载业务。平台课程与 AI 个人课程各有薄路由 wrapper，共享一个无路由知识的 `LearningWorkspace`。页面组件只组合 hooks 和展示组件，所有 HTTP 调用集中在 API client。

## 2. 固定路由

所有新增页面继续使用 React Router lazy import，并由 `AuthGuard` 包裹。`/ai-courses` 页面在公共 `Layout` 内显示站点导航；学习 Workspace 走沉浸式 `DashboardLayout`，不显示公共 footer、移动 bottom nav 或网页助手 FAB。

| URL | 组件 | canonical identity | 行为 |
| --- | --- | --- | --- |
| `/ai-courses` | `AiCourseHubPage` | 无 | AI 课程 Hub |
| `/ai-courses/new` | `CreateAiCoursePage` | 无 | 创建问题课程 |
| `/ai-courses/:projectId/plan` | `AiCoursePlanPage` | `projectId` | 生成、编辑、批准蓝图 |
| `/ai-courses/:projectId/learn` | `PersonalLearningPage` | `projectId` | 读取 detail 后 `replace` 到有效课时 |
| `/ai-courses/:projectId/learn/:lessonId` | `PersonalLearningPage` | `projectId + lessonId` | AI 个人课 Workspace |
| `/dashboard` | `MyLearningHomePage` | 无 | 平台课与 AI 课统一学习首页 |
| `/dashboard/learning` | `LegacyLearningRedirect` | 无 | 按服务端 `continueHref` 执行 `replace` |
| `/dashboard/learning/:courseId/lessons/:lessonId` | `PlatformLearningPage` | `courseId + lessonId` | 平台视频课 Workspace |

路由规则：

1. URL 是当前课时的唯一事实源，不额外维护 `currentLessonId` state。
2. 用户点击课时、上一节、下一节使用 `navigate(href)`，产生 history entry。
3. 自动补齐缺失课时、已隐藏/删除课时失效、旧路由迁移使用 `navigate(href, { replace: true })`。
4. `lessonId` 不属于当前 project/course 时渲染页面级 404，不回退到第一课掩盖错误。
5. 浏览器前进/后退直接由 params 驱动 query 和选中态。
6. 登录回跳必须保留 `pathname + search + hash`。

## 3. 导航映射

### 3.1 公共 Layout

修改 `/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/components/Layout.tsx`：

- 桌面 top-nav：`AI 学习` → `/ai-courses`。
- 移动 bottom nav 当前 `AI` 按钮改为普通链接 `/ai-courses`，active 由 pathname 判断。
- 全站 AI FAB 保留，文案固定为“网页助手”，不得作为 AI 课程入口。
- CMS `top-nav` seed/upsert 同步增加该入口；仅修改 fallback 不算完成。

### 3.2 学习 Workspace

- AI 个人课：返回 `/ai-courses`，标题显示真实课程名。
- 平台课：返回 `/dashboard`，次级入口可去 `/courses`。
- 学习 Workspace 内隐藏公共网页助手 FAB，只保留当前课程导师。
- 不再用 `pathname.includes('/learning')` 决定标题。

## 4. 页面与组件树

```text
AiCourseHubPage
├── ContinueLearningCard
├── CourseQuestionComposer
├── AiCourseList
│   ├── AiCourseCard × N
│   └── LoadMoreButton
├── HubEmptyState
└── ArchiveConfirmDialog

CreateAiCoursePage
└── CourseQuestionComposer
    ├── QuestionTextarea
    ├── GoalTypeChips
    └── PreferencesDisclosure

AiCoursePlanPage
├── GenerationProgress
├── PlanErrorState
└── EditableCoursePlan
    ├── CourseMetadataFields
    ├── ChapterEditor × N
    │   └── LessonEditor × N
    ├── ReorderControls
    └── ApprovePlanBar

PersonalLearningPage / PlatformLearningPage
└── DashboardLayout
    └── LearningWorkspace
        ├── MobileLearningTabs
        ├── ChapterOutline
        ├── LessonContentCenter
        │   ├── VideoCenter | GeneratedLessonCenter
        │   ├── LessonContentRenderer
        │   │   └── LessonBlock × N
        │   ├── LessonActionBar
        │   └── AssessmentPanel
        └── CourseTutorPanel
            └── Drawer（移动/平板）
```

## 5. 文件职责

### 5.1 新增文件

| 文件 | 唯一职责 |
| --- | --- |
| `apps/web/src/features/ai-courses/AiCourseHubPage.tsx` | Hub 查询、分页组合、归档/恢复 mutation 编排 |
| `apps/web/src/features/ai-courses/CreateAiCoursePage.tsx` | 创建表单页面与创建成功跳转 |
| `apps/web/src/features/ai-courses/AiCoursePlanPage.tsx` | project/job/plan 状态编排与批准后轮询 |
| `apps/web/src/features/ai-courses/PersonalLearningPage.tsx` | 读取 params，验证 project identity，向 Workspace 传 `mode="personal"` |
| `apps/web/src/features/ai-courses/aiCoursesApi.ts` | 所有 learning-project HTTP 方法；组件不得拼 URL |
| `apps/web/src/features/ai-courses/aiCourses.types.ts` | 仅前端 view-model；不得复制 shared DTO |
| `apps/web/src/features/ai-courses/queryKeys.ts` | AI 课程 query-key factory |
| `apps/web/src/features/ai-courses/hooks/useAiJob.ts` | polling、visibility/online 策略、终态副作用 |
| `apps/web/src/features/ai-courses/hooks/useLessonActivity.ts` | block 观察、10 秒节流、pagehide keepalive |
| `apps/web/src/features/dashboard/MyLearningHomePage.tsx` | 统一学习首页 |
| `apps/web/src/features/dashboard/PlatformLearningPage.tsx` | 读取 platform params，向 Workspace 传 `mode="platform"` |
| `apps/web/src/features/dashboard/components/LearningWorkspace.tsx` | 三栏/两栏/单栏组合，不发 HTTP 请求 |
| `apps/web/src/features/dashboard/components/ChapterOutline.tsx` | 大纲渲染、课时状态和选择事件 |
| `apps/web/src/features/dashboard/components/LessonContentCenter.tsx` | 按课程 origin 选择视频或教材中心 |
| `apps/web/src/features/dashboard/components/CourseTutorPanel.tsx` | 已绑定 scope 的导师 UI |
| `apps/web/src/features/dashboard/components/MobileLearningTabs.tsx` | WAI-ARIA tabs 与键盘导航 |

### 5.2 现有文件处理

- `DashboardPage.tsx`：拆完后删除业务实现；迁移提交内改为 re-export 或删除，不能保留第二套 Workspace。
- `DashboardLayout.tsx`：只负责沉浸式顶栏、标题、返回路径和 `<Outlet />`。
- `chatApi.ts`：保留全站助手；项目导师的新端点进入 `aiCoursesApi.ts` 或独立 `projectTutorApi.ts`，不得继续拼字符串上下文。
- `packages/shared-types/src/index.ts`：所有 API DTO、Zod 推导类型的唯一来源。

## 6. Query key 与缓存策略

固定 factory：

```ts
export const aiCourseKeys = {
  all: ['ai-courses'] as const,
  listRoot: () => [...aiCourseKeys.all, 'list'] as const,
  list: (filters: ProjectListFilters) => [...aiCourseKeys.listRoot(), filters] as const,
  detail: (projectId: string) => [...aiCourseKeys.all, 'detail', projectId] as const,
  plan: (projectId: string) => [...aiCourseKeys.detail(projectId), 'plan'] as const,
  job: (projectId: string, jobId: string) => [...aiCourseKeys.detail(projectId), 'job', jobId] as const,
  lessonContent: (projectId: string, lessonId: string) =>
    [...aiCourseKeys.detail(projectId), 'lesson-content', lessonId] as const,
  assessment: (projectId: string, assessmentId: string) =>
    [...aiCourseKeys.detail(projectId), 'assessment', assessmentId] as const,
  attempt: (projectId: string, assessmentId: string, attemptId: string) =>
    [...aiCourseKeys.assessment(projectId, assessmentId), 'attempt', attemptId] as const,
  tutorSession: (projectId: string, scope: string, lessonId?: string) =>
    [...aiCourseKeys.detail(projectId), 'tutor', scope, lessonId ?? null] as const,
};

export const learningHomeKeys = {
  all: ['learning-home'] as const,
  list: (cursor?: string) => [...learningHomeKeys.all, cursor ?? null] as const,
};
```

规则：

- query key 中只放稳定、可序列化值，不放临时 object identity。
- Hub 使用 infinite query；页合并按 `project.id` 去重。
- Job `queued/running`：可见页面每 2 秒刷新；隐藏页面每 10 秒；终态返回 `false`。
- 组件卸载取消 job query；网络恢复立即 refetch。
- Job 成功：按 `resultRef` 精确 invalidate `detail/list/plan/lessonContent/assessment`，不使用全局 `invalidateQueries()`。
- Job 失败：保留已有 lesson content cache；错误作为并列状态展示。
- 创建成功：写入 detail 的最小 202 数据，再 invalidate list；跳 plan 页。
- PATCH plan 成功：以响应替换 plan/detail cache；409 不做乐观覆盖，显示版本冲突并要求重新载入。
- 归档：从 list cache 移除并保留 Undo payload；恢复成功 invalidate list/detail。
- 完成课时：更新当前课程 progress cache，并 invalidate learning-home 与 project detail。
- 任何 query 的 `enabled` 必须等待对应 route id 存在。

## 7. 前端状态机

### 7.1 Project 页面状态

| 状态 | 主 UI | 主动作 |
| --- | --- | --- |
| `planning` | `GenerationProgress` | 离开页面 |
| `plan_ready` | `EditableCoursePlan` | 生成第一节并开始学习 |
| `generating_first_lesson` | 首课生成进度 | 离开页面 |
| `ready` | 继续学习卡 | 进入服务端 `continueHref` |
| `learning` | 继续学习卡 + 掌握摘要 | 继续学习 |
| `completed` | 完成摘要 | 复习课程 |
| `failed:errorStage=plan` | 蓝图错误态 | 重试蓝图 |
| `failed:errorStage=first_lesson` | 首课错误态 | 重试首课 |
| `archived` | 不出现在默认列表 | 恢复 |

前端不得自行推进 project 状态；只展示服务端状态。

### 7.2 Job 状态

```text
queued → running → succeeded
                 ↘ failed
queued/running → cancelled
```

- `succeeded` 只有拿到 `resultRef` 才可导航或读取新版本。
- `failed.retryable=true` 才显示重试。
- 重试响应返回新 `jobId` 后立即切换 polling key。
- `cancelled` 不显示重试；项目恢复后由用户在具体资源重新生成。

### 7.3 Lesson content 状态

| 状态 | 中栏行为 |
| --- | --- |
| `empty` | 显示“准备本节”，进入即按策略自动或手动 enqueue |
| `queued/generating` | 显示结构化进度，不显示空视频播放器 |
| `ready` | 渲染当前成功版本 |
| `ready + regenerate job` | 旧内容保持可读，顶部显示新版本生成中 |
| `ready + regenerate failed` | 旧内容保持可读，显示非阻塞错误和重试 |
| `failed` 且无旧版 | 错误说明、重试、返回大纲 |

## 8. 页面状态规格

每页均必须区分以下状态，不得用一个 spinner 覆盖：

- 初次加载：与最终布局同尺寸 skeleton，避免 CLS。
- 空数据：解释原因并提供下一步。
- 网络错误：`QueryErrorState` + 原 query refetch。
- 401：由现有 Axios/AuthGuard 处理，保留完整 return path。
- 403/404：私有资源统一显示 404；不得泄露项目是否存在。
- Provider 未配置：链接 `/dashboard/settings/ai`。
- Provider 不可用/kill switch：结构化 503 文案，不循环重试。
- 429：显示 `retryAfter`，倒计时结束前禁用对应提交。
- AI 输出不合法：显示“生成结果格式异常”，允许按 retryable 重试。
- 超时：说明任务可能仍在后台；先 refetch job，再决定是否展示重试。
- 409 plan conflict：保留用户当前草稿，弹确认后重新获取最新蓝图；不静默覆盖。

Hub 空态提供示例问题，点击只填充 composer。学习首页空态同时提供“创建 AI 课程”和“浏览课程”。课程无可见课时属于服务端数据错误，不在前端伪造课时。

## 9. 表单与蓝图编辑

- 创建表单使用一份 Zod schema；问题 trim 后 1–500 字。
- 客户端生成 UUID `Idempotency-Key`，同一次提交/网络重试复用；用户明确重新创建才换 key。
- `EditableCoursePlanSchema` 由 shared package 导入。
- 章节/课时数组顺序即 order；拖拽与上移/下移调用同一 reducer。
- 上移/下移后焦点停留在同一实体的控制按钮，并通过 polite live region 播报。
- 至少保留一个非隐藏课时；前端即时校验，服务端仍作最终校验。
- approve pending 时禁用全部编辑和重复批准；409 恢复编辑。
- 未批准离开时如果有本地未保存修改，使用路由 blocker；保存成功后解除。

## 10. 学习 Workspace 响应式规格

| 视口 | 布局 | 导师 |
| --- | --- | --- |
| `>=1280px` | `320px / minmax(0,1fr) / 400px` | 固定右栏 |
| `1024–1279px` | `280px / minmax(0,1fr) / 360px` | 固定右栏 |
| `768–1023px` | `280px / minmax(0,1fr)` | 右侧 Drawer，宽 `min(420px, 90vw)` |
| `<768px` | 单栏，顶部 tabs | 底部/右侧 Drawer，宽 `100vw`、高度由 visual viewport 约束 |

固定要求：

- Workspace 高度使用 `100dvh - header`；保留 `100vh` fallback。
- 内容列 `min-width: 0`；长代码只在 code block 内横向滚动。
- 正文内容宽 `min(100%, 760px)`，居中。
- 移动 action bar 高度最少 56px，加 `env(safe-area-inset-bottom)`；正文底部 padding 必须包含 action bar 实际高度。
- 触摸目标至少 44×44px。
- 软键盘打开时使用 `window.visualViewport.height` 更新 Drawer 可用高度，不把输入框压到视口外。
- body scroll lock 只由最上层 modal Drawer 管理。
- 横屏 375 高度下仍能访问关闭按钮、发送按钮和题目提交按钮。

## 11. ARIA tabs 与 Drawer

### 11.1 移动 tabs

- 容器：`role="tablist"`，`aria-label="学习视图"`。
- 每个按钮：`role="tab"`、稳定 id、`aria-selected`、`aria-controls`、roving `tabIndex`。
- 内容：`role="tabpanel"`、`aria-labelledby`；非激活 panel 不进入 tab order。
- `ArrowLeft/ArrowRight` 循环移动并激活；`Home/End` 到首尾。
- 鼠标/触控和键盘经过同一 `onTabChange`。
- URL lesson 改变不强制重置当前 tab；首次进入默认“学习”。

### 11.2 导师 Drawer

必须复用现有 `/Users/fangchen/Baidu/GitHub/AICourse/apps/web/src/components/ui/Drawer.tsx` 与 `useDialogFocus.ts`，必要时扩展其 size/placement props，不复制焦点陷阱。

- `role="dialog" aria-modal="true"`，标题通过 `aria-labelledby`。
- 打开后聚焦关闭按钮或导师输入框；关闭后返回原触发按钮。
- Escape、遮罩和显式关闭按钮均可关闭；发送中也可关闭，不取消服务端任务。
- 多层 dialog 时只有最上层响应 Escape。
- `prefers-reduced-motion` 下禁用 slide/fade 动画。

### 11.3 动态状态

- 生成阶段变化使用单一 `aria-live="polite"`；不每 2 秒朗读百分比。
- 错误摘要使用 `role="alert"`，出现时将焦点移动到摘要，用户主动重试后焦点回到触发按钮。
- Skeleton 使用一次 `role="status"`，内部装饰元素 `aria-hidden`。

## 12. 教材渲染与安全

- `LessonContentRenderer` 对 `LessonBlock.type` 做穷尽 switch；未知类型显示可恢复的“不支持内容块”，并记录监控，不让整页崩溃。
- Markdown 固定 `react-markdown + remark-gfm + rehype-sanitize`，不启用 raw HTML。
- 链接只允许 `https:`；外链 `target="_blank" rel="noopener noreferrer"`。
- code block 仅展示文本，不执行。
- block 根节点使用稳定 `id` 和 `data-block-id`，供 activity observer 与局部提问定位。
- 结构化内容的新版本到达前不卸载旧版本；成功后保留接近的 block anchor，找不到则回到课时顶部。

## 13. 阅读位置与测评草稿

### 13.1 阅读位置

- `IntersectionObserver` 选择最接近内容视口顶部的 block。
- 上报 `{lessonId, blockId, blockOffset, occurredAt}`，最多 10 秒一次。
- `pagehide` 使用带 Bearer header 的 `fetch(..., { keepalive: true })` 尽力 flush。
- 恢复时先等待内容 ready；block/version 无效则定位课时顶部。
- 不承诺最后约 10 秒或逐像素精确恢复。

### 13.2 测评草稿

- key：`ai-course-assessment:${projectId}:${assessmentId}:${schemaVersion}`。
- 保存答案、当前题序号和 confidence，不保存正确答案或 rubric。
- 提交成功、assessment 版本变化、项目归档后删除。
- 一屏一题；返回上一题不丢答案。
- 有 AI 评分时 poll attempt DTO，完成前不伪造分数。

## 14. 导师 scope

- AI 个人课 session 创建必须携带服务端可验证的 project scope。
- 当前课时 scope 由 `projectId + lessonId` 确定；整课 scope 只用 `projectId`。
- UI 固定显示 scope chip：“当前课时”或“整门课程”。
- 切课时后当前课时 session/query key 同步变化；旧课时消息保留在对应缓存，不混入新课时。
- “没看懂/换个例子/深入一点”创建 `LessonVariant` job，在导师面板展示结果，不覆盖正文。
- 禁止继续发送“课程《...》当前课时《...》”字符串前缀；上下文由服务端绑定。

## 15. Mutation 后的焦点与反馈

| 操作 | 成功 | 失败 |
| --- | --- | --- |
| 创建课程 | 跳 plan 页，标题获焦 | 错误摘要获焦 |
| 保存蓝图 | toast，焦点不跳 | 首个字段错误或冲突摘要获焦 |
| 批准蓝图 | 进入生成步骤，live 播报 | approve 按钮恢复可用 |
| 生成教材 | 导航到 `resultRef.continueHref` | 错误卡获焦，旧内容保留 |
| 完成课时 | 更新大纲与下一步 CTA | action bar 内联错误 |
| 提交测评 | 进入评分/结果页标题 | 保留全部答案 |
| 归档 | 从列表移除，toast 提供 Undo | 卡片保持原位 |

## 16. 测试责任

### 16.1 组件测试

- `EditableCoursePlan`：排序、全隐藏校验、planVersion 409、偏好 round-trip。
- `GenerationProgress`：planning/first lesson 阶段文案、终态停止 polling。
- `LessonContentRenderer`：所有 block、未知 block、恶意 Markdown。
- `MobileLearningTabs`：ARIA attributes、箭头、Home/End、roving tabindex。
- `CourseTutorPanel`：scope 随 lesson 变化、Drawer 焦点恢复。
- `AssessmentPanel`：sessionStorage 恢复、版本清理、AI grading pending。

### 16.2 路由测试

- 个人课缺 lesson 自动 replace；用户切换 push；back 恢复。
- 跨 project/course lesson 返回 404。
- hidden/deleted lesson 规范化。
- `/dashboard/learning` 使用服务端 continueHref。
- 匿名访问保存完整 return path。

### 16.3 响应式与 a11y

- 固定视口：1440、1024、768、375×667、移动横屏。
- action bar 不遮正文；软键盘不遮导师输入。
- axe serious/critical 为 0。
- 仅键盘可完成创建、蓝图编辑、学习、测评和导师开关。

## 17. 实施顺序

1. 先冻结 shared DTO、query key 与路由 wrapper。
2. 把现有 `DashboardPage.tsx` 无行为变更拆为 `LearningWorkspace` 子组件，确保旧平台课回归。
3. 新增 Hub/Create/Plan 与真实 job polling。
4. 接 AI 个人课 `PersonalLearningPage` 和结构化教材中心。
5. 接 activity、测评和导师 scope。
6. 最后移除旧 Dashboard 业务入口并完成浏览器/a11y 回归。

开发过程中不得让多个 Agent 同时修改 `router.tsx`、`DashboardPage.tsx` 或 shared DTO；这些文件由一个集成负责人串行合并。

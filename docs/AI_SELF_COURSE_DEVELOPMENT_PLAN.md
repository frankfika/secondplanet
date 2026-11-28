# AI 自建课程 MVP 详细开发计划

> 状态：已实施（v1.7.0 起），当前版本 v1.11.0
>
> 落地现状与功能说明见 [docs/features/ai-course-generation.md](features/ai-course-generation.md)（API 侧 `apps/api/src/modules/ai-course-generation`、`ai-jobs`、`ai-operations`）。
>
> 目标版本：建议 `v1.7.0`，不要与现有 `v1.6.0` 的 RAG/流式助教收口混成一个不可回滚的大提交
>
> 生产基线：React 19 + NestJS + Prisma/MySQL + Redis。`apps/api-go` 仍是实验性迁移实现，本计划不在 Go 后端实现新功能，也不得将相关路由切到 Go。
>
> 产品主张：**从一个问题开始，创建一门真正属于自己的课程。**

---

## 1. 交付目标

首版必须打通下面这一条真实闭环：

```text
用户输入一个问题
  → AI 理解目标并生成课程蓝图
  → 用户确认或轻量修改蓝图
  → AI 生成第一节结构化教材
  → 用户阅读、追问并完成理解测试
  → 系统识别薄弱概念
  → 给出复习或下一节建议
  → 用户退出后可以从原位置继续
```

首版不是“管理员 AI 填课程表单”的扩展，也不是一个聊天会话。交付物必须是可持久化、可继续学习、带进度和测评记录的私有 `Course`。

### 1.1 首版必须具备

1. 登录用户从一个问题创建私有 AI 课程。
2. AI 生成 3–6 章、总计不超过 24 节的课程蓝图。
3. 用户可以修改课程标题、目标、章节/课时标题、顺序和隐藏状态，然后确认蓝图。
4. 确认后优先生成第一节教材，其余课时按需生成。
5. 教材以结构化内容块渲染，不把一大段 Markdown 当成整个页面。
6. 每节支持“简单一点、深入一点、换个例子、测测我、向导师提问”。
7. 每节可以生成 3 道理解检查题并提交答案。
8. 系统保存逐题反馈、概念掌握状态和下一步建议。
9. 私有课程只对创建者和管理员可见，不进入公开课程大厅、搜索和站点地图。
10. PC、平板、手机均可完成创建、学习和测试。
11. AI 调用失败、JSON 不合法、任务超时、刷新页面、重复点击均有可恢复路径。
12. 私有 AI 课程不得触发现有平台积分、徽章和正式证书，避免用户无限生成课程刷奖励。

### 1.2 明确不进入首版

- PDF/EPUB/网页导入与 OCR；
- 联网检索和自动事实核验；
- AI 视频、数字人、配音、播客；
- 公开发布、课程市场、收费、协作编辑；
- 课程 Fork；
- 自动颁发正式证书；
- 复杂知识图谱可视化；
- 强制式掌握闸门；
- 在 `apps/api-go` 重复实现本功能。

上述能力只能预留数据扩展点，不能以占位按钮进入生产界面。

---

## 2. 核心产品决策

### 2.1 复用现有课程主干

个人 AI 课程继续使用：

```text
Course → Chapter → Lesson → ProgressRecord / Note / ChatSession / LearningEvent
```

不要新增一套 `PersonalChapter`、`PersonalLesson`、`PersonalProgress`。否则学习中心、笔记、进度、聊天、课程完成计算会出现两套行为。

在现有 `Course` 上新增创建者、来源、可见性；新增 `LearningProject` 保存“为什么创建这门课、生成到了哪一步、用户偏好是什么”。

### 2.2 私有优先

首版生成的课程固定为：

- `origin = ai_personal`
- `visibility = private`
- `status = draft`，但课程拥有者仍可学习
- `costType = free`
- `price = 0`
- `instructor = AI 学习导师`

`draft` 不能再简单等同于“只有管理员能看”。课程详情服务需要同时支持：

```text
公开课程：status=published && visibility=public
个人课程：ownerUserId=currentUser && visibility=private
管理员：可查看全部
```

现有 `ProgressService.ensureCourseAccess` 对免费课程会自动报名；个人 AI 课程同样是免费课，因此必须先检查 `visibility=private + ownerUserId`，再进入免费课程自动报名逻辑。否则知道 lessonId 的其他用户可以绕过私有课程权限。

首版个人 AI 课程不发放平台积分、徽章和正式证书。`ProgressService.completeLesson` 必须根据 `course.origin` 分支：仍保存进度和项目完成状态，但跳过 `PointsService`、`BadgesService`、`CertificatesService` 和证书通知。个人学习成就后续单独设计，不能复用可被无限生成内容刷取的公共激励体系。

### 2.3 按需生成，不整门阻塞

创建后先生成蓝图；用户确认后只生成第一节。后续课时在以下时机生成：

1. 用户打开尚未生成的课时；
2. 用户在当前课时接近完成时，后台预生成下一节；
3. 用户手动点击“准备本节”。

任何单节生成失败不得让整门课程进入不可用状态。

### 2.4 一份知识底稿，多种模态

首版只渲染文本教材，但必须保存结构化内容，而不是保存最终 HTML。未来视频、音频和 PPT 从相同 `LessonContent` 派生，避免各模态内容互相矛盾。

### 2.5 掌握状态是建议，不是锁

首版不强制用户达到某个分数才能继续。测评结果只驱动：

- 推荐复习；
- 推荐补充例子；
- 推荐巩固练习；
- 推荐进入下一节。

用户始终可以跳过建议继续学习。

---

## 3. 信息架构与路由

### 3.1 新增页面

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/ai-courses` | `AiCourseHubPage` | 我的 AI 课程、继续学习、创建入口 |
| `/ai-courses/new` | `CreateAiCoursePage` | 输入问题与轻量目标确认 |
| `/ai-courses/:projectId/plan` | `AiCoursePlanPage` | 蓝图生成状态、编辑、确认 |
| `/ai-courses/:projectId/learn` | `PersonalLearningPage` | 打开个人 AI 课程并规范化到首个有效课时 |
| `/ai-courses/:projectId/learn/:lessonId` | `PersonalLearningPage` | 私有课可复制、可刷新恢复的 owner/admin 深链接 |
| `/dashboard` | `MyLearningHomePage` | 平台课程与 AI 课程统一的学习首页 |
| `/dashboard/learning/:courseId/lessons/:lessonId` | `PlatformLearningPage` | 现有平台课程的稳定课时 URL |

### 3.2 必须重构的现有行为

当前 `DashboardPage` 从 `/api/v1/courses` 取第一门公开课程作为“当前课程”。必须移除这个推断，并把旧大组件抽成共享 `LearningWorkspace`：

- AI 个人课的 canonical identity 是 `projectId`，教材、测评、任务、导师 API 均直接使用该值；project detail 同时返回 `courseId`；
- 平台课的 canonical identity 是 `courseId`；
- URL 只有 `/dashboard`：渲染 `MyLearningHomePage`，通过新增 `GET /api/v1/learning-home` 返回最近访问项和稳定 `continueHref`，禁止前端猜“第一门课”；
- 旧 `/dashboard/learning`：`replace` 到 `learning-home.recentItem.continueHref`；没有最近项目则 `replace /dashboard`；
- 切换课时时更新 URL，不只更新 React state；
- 刷新浏览器后必须恢复同一课程和课时。

URL 是当前课时的唯一事实源：自动补齐缺失 lessonId 使用 `replace`，用户主动切课使用 `push`；浏览器前进/后退必须恢复课时和 tab。lesson 不属于当前 project/course 时返回 404；hidden/deleted lesson 不可打开并规范化到最近有效课时。

登录跳转必须保留 `pathname + search + hash`；如果 URL 带 block anchor，认证回来后仍要定位到同一教材 block。

`MyLearningHomePage` 数据排序固定为 `lastAccessedAt desc, id desc`，平台课与 AI 课同一排序；无最近项时展示“创建 AI 课程”和“浏览课程”两个入口。

### 3.3 导航命名

- 一级入口：`AI 学习`
- Hub 标题：`我的 AI 课程`
- 主 CTA：`创建我的课程`
- 用户可见导师名称：`AI 学习导师`
- 不在普通用户界面暴露 `Agent Run`、`RAG`、`prompt` 等技术词。

入口映射必须唯一且同步默认值与 CMS seed：

- 桌面 top-nav 的 `AI 学习` → `/ai-courses`；
- 移动 bottom nav 的 `AI` 改为页面导航 → `/ai-courses`，不再直接打开全站助手；
- 全站助手 FAB 首版保留为“网页助手”，但视觉和文案不得冒充 AI 课程入口；
- 课程学习空间内隐藏全站 FAB，只显示绑定当前 project/course/lesson 的学习导师；
- 对已经配置过 `top-nav` CMS 数据的环境提供 migration/seed upsert，不能只改前端 fallback。

---

## 4. 数据模型

使用新的 Prisma migration，禁止直接改生产数据库。以下为目标模型，字段名可以按现有命名规范微调，但语义不得缩水。

### 4.1 扩展枚举

```prisma
enum CourseOrigin {
  platform
  ai_personal
}

enum CourseVisibility {
  public
  private
  unlisted // 首版不启用，仅预留
}

enum LearningProjectStatus {
  planning
  plan_ready
  generating_first_lesson
  ready
  learning
  completed
  failed
  archived
}

enum LearningSeedType {
  question
  book       // 首版不创建 book 类型，仅预留
  document   // 首版不创建 document 类型，仅预留
  course
}

enum LessonContentStatus {
  empty
  queued
  generating
  ready
  failed
}

enum AiJobType {
  course_plan
  lesson_content
  lesson_variant
  assessment_generate
  assessment_grade
}

enum AiJobStatus {
  queued
  running
  succeeded
  failed
  cancelled
}

enum AiEnqueueStatus {
  pending
  enqueued
  cancelled
}

enum AssessmentKind {
  diagnostic
  lesson_check
  remediation
}

enum AssessmentStatus {
  generating
  ready
  failed
}

enum AssessmentAttemptStatus {
  pending
  grading
  completed
  failed
}

enum AiBudgetReservationStatus {
  reserved
  settled
  released
}

enum MasteryStage {
  unseen
  learning
  practicing
  mastered
  review
}
```

### 4.2 扩展 `Course`

```prisma
ownerUserId String?          @map("owner_user_id")
origin      CourseOrigin     @default(platform)
visibility  CourseVisibility @default(public)

owner           User?            @relation("OwnedCourses", fields: [ownerUserId], references: [id], onDelete: Restrict)
learningProject LearningProject?
concepts        CourseConcept[]

@@index([ownerUserId, origin, createdAt])
@@index([visibility, status, createdAt])
```

并在 `User` 增加：

```prisma
ownedCourses     Course[]          @relation("OwnedCourses")
learningProjects LearningProject[]
masteryStates    LearnerConceptState[]
assessmentAttempts AssessmentAttempt[]
aiGenerationJobs AiGenerationJob[]
```

### 4.3 `LearningProject`

```prisma
model LearningProject {
  id                String                @id @default(uuid())
  userId            String                @map("user_id")
  courseId          String                @unique @map("course_id")
  createRequestKey  String                @map("create_request_key")
  seedType          LearningSeedType      @default(question) @map("seed_type")
  seedText          String                @db.Text @map("seed_text")
  learningGoal      String?               @db.Text @map("learning_goal")
  targetLevel       CourseLevel?          @map("target_level")
  availableMinutes Int?                   @map("available_minutes")
  preferences       Json?
  planSnapshot      Json?                 @map("plan_snapshot")
  status            LearningProjectStatus @default(planning)
  currentStep       String?               @map("current_step")
  progressPercent   Int                   @default(0) @map("progress_percent")
  activeLessonId    String?               @map("active_lesson_id")
  activeBlockId     String?               @map("active_block_id")
  activeBlockOffset Int?                  @map("active_block_offset")
  lastAccessedAt    DateTime?             @map("last_accessed_at")
  planVersion       Int                   @default(0) @map("plan_version")
  planApprovedAt    DateTime?             @map("plan_approved_at")
  lastErrorCode     String?               @map("last_error_code")
  lastErrorMessage  String?               @db.Text @map("last_error_message")
  archivedAt        DateTime?             @map("archived_at")
  createdAt         DateTime              @default(now()) @map("created_at")
  updatedAt         DateTime              @updatedAt @map("updated_at")

  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  course Course @relation(fields: [courseId], references: [id], onDelete: Cascade)
  activeLesson Lesson? @relation("ActiveProjectLesson", fields: [activeLessonId], references: [id], onDelete: SetNull)
  jobs   AiGenerationJob[]
  assessments Assessment[]
  lessonVariants LessonVariant[]

  @@index([userId, status, updatedAt])
  @@unique([userId, createRequestKey])
  @@map("learning_projects")
}
```

在 `Lesson` 增加 `activeProjects LearningProject[] @relation("ActiveProjectLesson")`。服务层仍须校验 active lesson 属于 `courseId`。`planSnapshot` 保存“当前已验证、可编辑蓝图”，用户 PATCH 后与 `planVersion`、章节物化结果在同一事务更新，是重新物化和未来多模态生成的权威输入；不能只依赖已拆散的 Course 字段恢复蓝图。模型最初原始输出如需审计，保存在 generation job result/独立 revision，不与当前 snapshot 混用。

`preferences` 只有一份权威契约，首版定义为：

```ts
const LearningPreferencesSchema = z.object({
  explanationStyle: z.enum(['balanced', 'simple', 'technical', 'practical']).default('balanced'),
  depth: z.enum(['introductory', 'standard', 'deep']).default('standard'),
  goalType: z.enum(['quick_understanding', 'systematic', 'project', 'exam']).default('systematic'),
  language: z.enum(['zh-CN', 'en']).default('zh-CN'),
  includeMath: z.boolean().default(true),
  includeCode: z.boolean().default(true),
});
type LearningPreferences = z.infer<typeof LearningPreferencesSchema>;
```

`LearningProject.preferences` 和 `planSnapshot.preferences` 不得成为两份独立状态：两者都使用上述 schema，PATCH 时在同一事务写入同一份已验证值；读取蓝图以 `planSnapshot.preferences` 为权威，项目字段只作为列表查询的反规范化副本。

### 4.4 `LessonContent`

```prisma
model LessonContent {
  id            String              @id @default(uuid())
  lessonId      String              @unique @map("lesson_id")
  status        LessonContentStatus @default(empty)
  schemaVersion Int                 @default(1) @map("schema_version")
  version       Int                 @default(1)
  blocks        Json?
  summary       String?             @db.Text
  glossary      Json?
  sourceMode    String              @default("model_knowledge") @map("source_mode")
  generationNote String?            @db.Text @map("generation_note")
  generatedAt   DateTime?           @map("generated_at")
  createdAt     DateTime            @default(now()) @map("created_at")
  updatedAt     DateTime            @updatedAt @map("updated_at")

  lesson Lesson @relation(fields: [lessonId], references: [id], onDelete: Cascade)

  @@index([status, updatedAt])
  @@map("lesson_contents")
}
```

在 `Lesson` 增加 `content LessonContent?`。

同时给 `Lesson` 增加：

```prisma
estimatedMinutes Int     @default(10) @map("estimated_minutes")
isHidden         Boolean @default(false) @map("is_hidden")
conceptLinks     LessonConcept[]
```

章节学习目标继续使用现有 `Chapter.description`，课时学习目标继续使用现有 `Lesson.description`，不要再增加含义重复的 objective 列。

所有进度分母、课程完成判断、上一节/下一节导航都必须排除 `isHidden=true` 和 `deletedAt != null` 的课时；历史平台课程默认 `isHidden=false`。

`blocks` 必须经过 Zod 校验，首版支持：

```ts
type LessonBlock =
  | { id: string; type: 'objective'; items: string[] }
  | { id: string; type: 'paragraph'; title?: string; markdown: string; conceptKeys: string[] }
  | { id: string; type: 'callout'; tone: 'intuition' | 'important' | 'warning'; title: string; markdown: string }
  | { id: string; type: 'example'; title: string; scenario: string; walkthrough: string[]; conceptKeys: string[] }
  | { id: string; type: 'steps'; title: string; items: Array<{ title: string; markdown: string }> }
  | { id: string; type: 'misconception'; claim: string; correction: string; conceptKeys: string[] }
  | { id: string; type: 'reflection'; prompt: string; conceptKeys: string[] }
  | { id: string; type: 'summary'; items: string[] };
```

不允许模型输出 HTML。Markdown 渲染必须走项目现有安全策略或新增严格白名单，禁止 `script`、`iframe`、事件属性和危险 URL。

局部讲解变体选择持久化表方案，不再保留“表或 ChatMessage 二选一”的实现分叉：

```prisma
model LessonVariant {
  id                   String   @id @default(uuid())
  projectId            String   @map("project_id")
  lessonId             String   @map("lesson_id")
  lessonContentVersion Int      @map("lesson_content_version")
  blockId              String?  @map("block_id")
  action               String   // simplify | deepen | new_example
  content              Json?
  jobId                String?  @unique @map("job_id")
  createdAt            DateTime @default(now()) @map("created_at")

  project LearningProject @relation(fields: [projectId], references: [id], onDelete: Cascade)
  lesson  Lesson          @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  job     AiGenerationJob? @relation(fields: [jobId], references: [id], onDelete: SetNull)

  @@index([projectId, lessonId, lessonContentVersion, createdAt])
  @@map("lesson_variants")
}
```

`action` 在 DTO/Zod 中使用闭集校验；若 Prisma 实现阶段新增 enum，应同步 migration。变体只作为导师侧补充卡片，不覆盖 `LessonContent.blocks`。

### 4.5 概念与掌握状态

```prisma
model CourseConcept {
  id          String   @id @default(uuid())
  courseId    String   @map("course_id")
  key         String
  title       String
  description String?  @db.Text
  orderIndex  Int      @default(0) @map("order_index")
  metadata    Json?
  createdAt   DateTime @default(now()) @map("created_at")

  course Course @relation(fields: [courseId], references: [id], onDelete: Cascade)
  masteryStates LearnerConceptState[]
  lessonLinks LessonConcept[]

  @@unique([courseId, key])
  @@index([courseId, orderIndex])
  @@map("course_concepts")
}

model LessonConcept {
  lessonId  String @map("lesson_id")
  conceptId String @map("concept_id")
  orderIndex Int   @default(0) @map("order_index")

  lesson  Lesson        @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  concept CourseConcept @relation(fields: [conceptId], references: [id], onDelete: Cascade)

  @@id([lessonId, conceptId])
  @@index([conceptId])
  @@map("lesson_concepts")
}

model LearnerConceptState {
  id            String       @id @default(uuid())
  userId        String       @map("user_id")
  conceptId     String       @map("concept_id")
  stage         MasteryStage @default(unseen)
  score         Int          @default(0) // 内部 0–100；UI 只展示阶段
  evidenceCount Int          @default(0) @map("evidence_count")
  lastEvidence  Json?        @map("last_evidence")
  nextReviewAt  DateTime?    @map("next_review_at")
  updatedAt     DateTime     @updatedAt @map("updated_at")

  user    User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  concept CourseConcept @relation(fields: [conceptId], references: [id], onDelete: Cascade)

  @@unique([userId, conceptId])
  @@index([userId, stage, updatedAt])
  @@map("learner_concept_states")
}
```

### 4.6 测评

```prisma
model Assessment {
  id             String         @id @default(uuid())
  projectId      String         @map("project_id")
  lessonId       String         @map("lesson_id")
  kind           AssessmentKind
  status         AssessmentStatus @default(generating)
  lessonContentVersion Int      @map("lesson_content_version")
  schemaVersion  Int            @default(1) @map("schema_version")
  questions      Json?
  errorCode      String?        @map("error_code")
  createdAt      DateTime       @default(now()) @map("created_at")

  project  LearningProject @relation(fields: [projectId], references: [id], onDelete: Cascade)
  lesson   Lesson          @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  attempts AssessmentAttempt[]

  @@unique([projectId, lessonId, kind, lessonContentVersion])
  @@index([projectId, status, createdAt])
  @@map("assessments")
}

model AssessmentAttempt {
  id            String   @id @default(uuid())
  assessmentId  String   @map("assessment_id")
  userId        String   @map("user_id")
  status        AssessmentAttemptStatus @default(pending)
  clientSubmissionKey String @map("client_submission_key")
  answers       Json
  grading       Json?
  score         Int?
  recommendation Json?
  submittedAt   DateTime @default(now()) @map("submitted_at")
  gradedAt      DateTime? @map("graded_at")
  errorCode     String?   @map("error_code")

  assessment Assessment @relation(fields: [assessmentId], references: [id], onDelete: Cascade)
  user       User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  gradingJobs AiGenerationJob[]

  @@unique([assessmentId, userId, clientSubmissionKey])
  @@index([userId, submittedAt])
  @@index([assessmentId, status, submittedAt])
  @@map("assessment_attempts")
}
```

问题类型首版限定为：

- `single_choice`：服务端确定性评分；
- `short_answer`：AI 按 rubric 评分；
- `teach_back`：要求用户用自己的话解释，AI 按 rubric 评分。

`GET assessment` 响应必须由服务层生成 public projection，剥离正确答案、rubric 和内部概念权重。提交后才返回逐题反馈。`assessment_grade` job 必须显式绑定 `attemptId`；只有唯一成功 attempt 可以在同一事务中更新 mastery，重放已成功 attempt 必须 no-op。

### 4.7 异步生成任务

```prisma
model AiGenerationJob {
  id            String      @id @default(uuid())
  userId        String      @map("user_id")
  projectId     String      @map("project_id")
  lessonId      String?     @map("lesson_id")
  attemptId     String?     @map("attempt_id")
  parentJobId   String?     @map("parent_job_id")
  type          AiJobType
  status        AiJobStatus @default(queued)
  enqueueStatus AiEnqueueStatus @default(pending) @map("enqueue_status")
  requestKey    String      @map("request_key")
  executionNo  Int         @default(1) @map("execution_no")
  inputHash     String      @map("input_hash")
  targetVersion Int?        @map("target_version")
  progress      Int         @default(0)
  currentStep   String?     @map("current_step")
  queueAttempts Int         @default(0) @map("queue_attempts")
  manualRetries Int         @default(0) @map("manual_retries")
  nextEnqueueAt DateTime?   @map("next_enqueue_at")
  enqueueLeaseOwner String? @map("enqueue_lease_owner")
  enqueueLeaseExpiresAt DateTime? @map("enqueue_lease_expires_at")
  executionLeaseOwner String? @map("execution_lease_owner")
  executionLeaseExpiresAt DateTime? @map("execution_lease_expires_at")
  heartbeatAt   DateTime?   @map("heartbeat_at")
  cancelRequestedAt DateTime? @map("cancel_requested_at")
  providerRequestStartedAt DateTime? @map("provider_request_started_at")
  providerRequestDeadlineAt DateTime? @map("provider_request_deadline_at")
  providerRequestFinishedAt DateTime? @map("provider_request_finished_at")
  errorCode     String?     @map("error_code")
  errorMessage  String?     @db.Text @map("error_message")
  resultRef     Json?       @map("result_ref")
  startedAt     DateTime?   @map("started_at")
  finishedAt    DateTime?   @map("finished_at")
  createdAt     DateTime    @default(now()) @map("created_at")
  updatedAt     DateTime    @updatedAt @map("updated_at")

  user    User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  project LearningProject @relation(fields: [projectId], references: [id], onDelete: Cascade)
  lesson  Lesson?         @relation(fields: [lessonId], references: [id], onDelete: SetNull)
  attempt AssessmentAttempt? @relation(fields: [attemptId], references: [id], onDelete: SetNull)
  parentJob AiGenerationJob? @relation("JobRetries", fields: [parentJobId], references: [id], onDelete: SetNull)
  retryExecutions AiGenerationJob[] @relation("JobRetries")

  @@unique([requestKey, executionNo])
  @@index([projectId, status, createdAt])
  @@index([enqueueStatus, nextEnqueueAt])
  @@index([status, createdAt])
  @@map("ai_generation_jobs")
}
```

`requestKey` 表示同一逻辑生成目标，例如 `lesson:{lessonId}:content:{targetVersion}`；BullMQ 自动重试复用同一个 job/execution，只增加 `queueAttempts`。用户手动重试必须用 CAS 将旧 execution 标记为最终失败后创建 `executionNo+1` 的新 job，并通过 `parentJobId` 关联，最多 2 次。不得再使用含义混杂的单一 `retryCount`。

同时在 `Lesson` 增加 `assessments Assessment[]`、`aiGenerationJobs AiGenerationJob[]` 与 `variants LessonVariant[]`，在 `AiGenerationJob` 增加 `variants LessonVariant[]`，保证上述 Prisma 关系双边完整。

### 4.8 其他必须同步的模型

- `UserAiProviderConfig`：增加 `verifiedAt DateTime?`、`lastVerifyError String?`；凭据或模型配置变化时清空验证状态；
- `AiUsage`：增加可空 `projectId/jobId/provider/model/requestId/status/latencyMs/usageEstimated` 及对应索引；`project/job` 使用 FK `onDelete:SetNull`，反向字段为 `LearningProject.aiUsages`、`AiGenerationJob.aiUsages`；
- `ChatSession`：使用 enum `ChatScope`，`projectId/courseId` 使用可空 FK `onDelete:SetNull`，反向字段为 `LearningProject.chatSessions`、`Course.chatSessions`；
- `LearningEventType`：本版本明确扩 enum 加入第 9 节列出的 personal 事件，并同步 NestJS DTO、OpenAPI、Go schema compatibility test；
- 文本教材阅读位置使用 `LearningProject.activeBlockId/activeBlockOffset`，不复用面向视频秒数的 `ProgressRecord.lastPosition`；
- User 物理删除虽然当前禁止，Course owner FK 选择 `Restrict`，确保 private Course 不会变成 owner=null 的孤儿；账号业务继续走现有软删。migration 必须覆盖该行为。

预算使用数据库 ledger 做原子 reservation，不只依赖 Redis 计数：

```prisma
model AiBudgetReservation {
  id             String   @id @default(uuid())
  userId         String   @map("user_id")
  projectId      String?  @map("project_id")
  jobId          String?  @unique @map("job_id")
  requestKey     String   @map("request_key")
  executionNo    Int      @map("execution_no")
  feature        String
  providerSource String   @map("provider_source") // platform | byok
  periodKey      String   @map("period_key")       // YYYY-MM-DD
  reservedTokens Int      @map("reserved_tokens")
  reservedCost   Decimal  @db.Decimal(12, 6) @map("reserved_cost")
  actualTokens   Int?     @map("actual_tokens")
  actualCost     Decimal? @db.Decimal(12, 6) @map("actual_cost")
  status         AiBudgetReservationStatus @default(reserved)
  expiresAt      DateTime @map("expires_at")
  createdAt      DateTime @default(now()) @map("created_at")
  settledAt      DateTime? @map("settled_at")

  user    User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  project LearningProject? @relation(fields: [projectId], references: [id], onDelete: SetNull)
  job     AiGenerationJob? @relation(fields: [jobId], references: [id], onDelete: SetNull)

  @@index([userId, periodKey, status])
  @@index([status, expiresAt])
  @@unique([requestKey, executionNo])
  @@map("ai_budget_reservations")
}
```

对应反向关系加入 User/Project/Job。每个 job execution 独占一条 reservation：BullMQ 自动 retry 复用该条，手动 retry 的 `executionNo+1` 必须创建新 reservation，历史 execution 的 reservation 和实际成本永不改写；同一 execution 的 JSON repair 写多条 AiUsage，最终合并 settle 到该 reservation。

配额聚合与 reservation 在可串行化事务或原子条件更新中完成，禁止 check-then-insert 超卖。用户主动触发的 API 在创建 job 的同一事务按“最多一次 JSON repair”的最坏估算 reserve，不足当场返回 429；自动预生成若无法 reserve，统一写 `AiJobStatus.failed + errorCode=BUDGET_EXCEEDED + retryable=false`，不得把 Project 或已有 ready LessonContent 提升为不可恢复 failed，UI 显示预算已用尽。Worker 每次真实调用写 AiUsage，最终 settle 实际值并释放差额；未调用 Provider 的失败/取消可立即 release；已经开始 Provider 请求的取消不能提前释放。发起调用前原子写 `providerRequestStartedAt/providerRequestDeadlineAt`：正常返回按 Provider usage 结算；timeout 或 Worker 崩溃且超过 deadline+grace 后，由 janitor/reconciliation 将 `actualTokens/actualCost` 保守写成本 reservation 的 `reservedTokens/reservedCost`，补一条 `usageEstimated=true,status=PROVIDER_USAGE_UNKNOWN` 的 AiUsage，标记 reservation settled，再释放 execution lease/semaphore。不得把未知费用按 0 release。Worker heartbeat 只延长普通 execution lease，不得无限延长 provider deadline。BYOK 仍受用户 token/频率限制，但 `reservedCost=0`，未知用量按 reservedTokens 结算用户 token 额度。

MVP 的预算配置唯一来源是 Nest `ConfigService` 读取环境变量，不复用公开的 CMS AppSetting：

- `AI_PLATFORM_DAILY_BUDGET_USD`：生产必填且必须大于 0；开发默认 `10`，测试默认 `1`；
- `AI_USER_DAILY_PLATFORM_TOKENS`：默认 `200000`；
- `AI_USER_DAILY_BYOK_TOKENS`：默认 `500000`；
- `AI_FEATURE_DAILY_BUDGET_RATIOS`：JSON，默认 `course_plan=.15, lesson_content=.45, lesson_variant=.10, assessment_generate=.10, assessment_grade=.10, tutor=.10`，启动时校验总和为 1；
- `AI_BUDGET_WARN_RATIO=.80`、`AI_BUDGET_STOP_RATIO=1.00`，生产不得在运行时静默回退非法值。
- `AI_PROVIDER_TIMEOUT_MS=60000`、`AI_PROVIDER_USAGE_GRACE_MS=30000`；deadline 固定为请求开始时间加 timeout，janitor 在 deadline+grace 后执行保守结算。

feature kill switch 的持久状态放在仅管理员可读写的 `AiRuntimeControl` 单例表（不暴露到公开 CMS API）：

```prisma
model AiRuntimeControl {
  id                      Int      @id @default(1)
  personalCoursesDisabled Boolean  @default(false) @map("personal_courses_disabled")
  disabledReason          String?  @map("disabled_reason")
  disabledAt              DateTime? @map("disabled_at")
  platformProviderBudgetDisabled Boolean @default(false) @map("platform_provider_budget_disabled")
  platformBudgetDisabledAt DateTime? @map("platform_budget_disabled_at")
  updatedAt               DateTime @updatedAt @map("updated_at")

  @@map("ai_runtime_controls")
}
```

服务层只允许 `id=1`，migration seed/upsert 该行。`personalCoursesDisabled` 仅用于管理员因安全/事故人工关闭整个功能；平台美元达到 100% 时在同一预算事务中只设置 `platformProviderBudgetDisabled=true`，拒绝新的平台 key reservation，但 BYOK 继续可用并受 BYOK token/频率额度约束。管理员在新预算周期或排障后显式恢复该平台开关。平台 provider 技术 circuit breaker 单独作用于 `AiConfig`，同样不得关闭 BYOK。Phase 0 ADR 必须冻结这些变量、默认值和运行时控制表，Phase 2 再实现 reservation/80% 告警/100% 平台预算停机。Job DTO 的 `retryable` 由 `status/errorCode/manualRetries` 推导，不额外存列；`BUDGET_EXCEEDED` 固定推导为 false。

---

## 5. AI 生成与异步架构

### 5.1 队列

项目已有 Redis，但没有任务队列。新增 `bullmq` 和 NestJS 集成，队列名建议：

```text
ai-course-generation
```

首版 Worker 可以与 API 部署在同一镜像中，但代码必须支持通过环境变量拆分：

```text
AI_JOB_WORKER_ENABLED=true
AI_JOB_CONCURRENCY=2
AI_COURSE_DAILY_CREATE_LIMIT=3
AI_COURSE_MAX_LESSONS=24
```

要求采用数据库 job row 兼任 transactional outbox，禁止“事务提交后直接 enqueue 一次就认为成功”：

1. API 事务只创建 `AiGenerationJob(enqueueStatus=pending)` 与业务对象，随后立即返回 202；
2. Dispatcher 使用数据库 CAS/lease 领取 pending row，并用固定 BullMQ `jobId=AiGenerationJob.id` 入队；
3. BullMQ add 成功后标记 `enqueueStatus=enqueued`；如果进程在两步之间崩溃，重新 add 同一 jobId 必须幂等；
4. Dispatcher 周期性扫描 pending/过期 enqueue lease，修复“DB 成功、Redis 失败”；另按 age 扫描 `enqueueStatus=enqueued + status=queued`，与 BullMQ 对账，Redis 中缺失则用固定 jobId 重加；
5. Worker 收到任务后 CAS `queued→running`；已经 `succeeded/cancelled` 的重放直接 no-op；
6. Worker 成功写业务数据和 job `succeeded` 必须在同一数据库事务内；若事务后、BullMQ ack 前崩溃，重放读取 succeeded 并 no-op；
7. Worker heartbeat 和 execution lease 过期 reconciliation 修复 running stranded job；dispatcher lease 与 execution lease 使用不同字段且每次状态转换清空前一阶段 lease；
8. BullMQ 自动重试 2 次并指数退避，手动重试按上一节 execution 规则另建 execution；
9. archive/cancel 前后 Worker 都检查 project/job 状态；尚未调用 Provider 的任务立即停止，已经在途的请求继续 heartbeat 到返回/timeout、记 AiUsage 并 settle，但永不覆盖业务内容；
10. 每用户并发 2 个 job 使用 Redis semaphore 或数据库原子租约，禁止 count-then-start；
11. 单课最多 24 节，禁止无界生成。

BullMQ processor 每次 attempt 的状态规则：开始时允许 `queued→running`，或在同 execution 的 `running + executionLease 已过期/属于本 worker` 下续跑；可重试异常在 catch/finally 中原子 `running→queued`、释放 execution lease/semaphore，再让 BullMQ retry；达到 BullMQ attempts 上限才 `running→failed` 并释放 reservation。stalled/timeout 通过过期 lease reconciliation 回到 queued；manual retry 只针对最终 failed execution。任何路径 finally 都必须释放本 attempt 持有的 semaphore。

必须覆盖故障注入测试：DB commit 后 Redis 不可用；Redis add 成功后响应断开；`enqueueStatus=enqueued + status=queued` 但 Redis job 被删除后 reconciliation 固定 jobId 重加；Worker 业务事务前崩溃；业务事务成功后 ack 前崩溃；自动 retry 完成 `running→queued→running`；最终失败释放 execution lease、semaphore 和 reservation；Provider 请求在途时 archive，生成内容不落库但 AiUsage 与 reservation 仍按真实成本结算；Provider 在途 + archive + Worker crash/timeout 超过 deadline，内容不落库、reservation 按预留上限 settled、usage 标记 estimated、lease/semaphore 最终释放。每条都要断言 DB、Redis、预算 ledger 的最终状态，不只断言 HTTP 状态。

单元测试不得依赖真实 Redis。抽象 `AiJobQueue` 接口，测试注入内存 fake；集成测试再使用真实 Redis。

BullMQ 不复用当前通用 `RedisService` 的连接。Queue、Worker、QueueEvents 使用独立连接和统一 prefix；Worker 阻塞连接按 BullMQ 要求配置 `maxRetriesPerRequest=null`，并实现 SIGTERM drain/close。API-only 进程不得加载 Worker provider。

生产采用独立 `ai-worker` service，而不是 API 进程内 Worker。`docker-compose.production.yml` 必须新增 worker command、环境变量、heartbeat/readiness 和资源限制；migration 使用一次性 migration job，API 与 Worker 不得各自抢跑 migration。

### 5.2 统一模型网关

当前平台级 `AiProviderService` 和 `ChatService.generateForUser` 存在两套模型调用逻辑。新增 `AiModelGatewayService`，本功能必须通过它调用模型：

```ts
interface AiModelGateway {
  generateText(input: {
    userId: string;
    feature: string;
    system: string;
    user: string;
    maxOutputTokens: number;
    temperature: number;
    timeoutMs: number;
  }): Promise<AiTextResult>;

  generateStructured<T>(input: {
    userId: string;
    feature: string;
    system: string;
    user: string;
    schema: z.ZodType<T>;
    maxOutputTokens: number;
  }): Promise<AiStructuredResult<T>>;
}
```

行为：

1. 优先使用用户已验证且启用的 Provider；没有则使用平台 Provider。为 `UserAiProviderConfig` 增加 `verifiedAt`、`lastVerifyError`，key/model/baseUrl 任一变化必须清空验证状态，并新增用户配置 verify 流程；
2. 所有 provider 使用一致的 timeout、错误码、token 估算和 `AiUsage` 记录；
3. `generateStructured` 先解析并做 Zod 校验；失败允许一次“仅修复 JSON 结构”的重试；
4. 第二次仍失败则任务进入 `failed`，禁止以模板伪装成 AI 成功结果；
5. 用户输入作为独立 user message 或明确的不可信数据块传入，不能拼成 system 指令；
6. 日志不记录完整用户问题、完整教材、API key 或私人笔记；
7. `AiUsage.feature` 使用固定值：
   - `personal_course_plan`
   - `personal_lesson_content`
   - `personal_assessment_generate`
   - `personal_assessment_grade`
   - `personal_tutor`

首版不强制立刻迁移旧 chat/ai 调用，但新代码不得再复制第三套 provider 分支。

现有 `AiUsage` 扩展 `projectId/jobId/provider/model/requestId/status/latencyMs`，每次模型调用（包括 JSON repair）分别记账。成本护栏采用“调用前 reservation、调用后 settle/release”，同时限制平台总额、用户总额和 feature 总额；BYOK 与平台 key 分开统计。管理员必须有 AI 课程 feature kill switch 和平台 provider circuit breaker。预算不足时在调用 provider 前返回 `429 + retryAfter`，不得先调用后记账。

### 5.3 课程蓝图 Schema

`POST /learning-projects` 在 AI 蓝图完成前就要创建 Course，因此 stub 字段固定映射如下，开发者不得临场决定：

```ts
{
  title: `正在创建：${question.slice(0, 48)}`,
  description: question,
  learningPoints: '课程蓝图生成中',
  instructor: 'AI 学习导师',
  level: targetLevel ?? 'Beginner',
  duration: availableMinutes ? `${availableMinutes} 分钟` : '待生成',
  thumbnail: '',
  tags: 'AI自建课程',
  costType: 'free',
  price: 0,
  status: 'draft',
  courseType: 'own',
  origin: 'ai_personal',
  visibility: 'private',
  ownerUserId: currentUser.id
}
```

蓝图成功后：`description ← plan.description`，`learningPoints ← learningOutcome + prerequisites`，`level ← plan.level`，`duration ← format(estimatedMinutes)`，`tags ← concepts.title`（截断到现有字段上限）。完整 prerequisites、概念和目录始终以 `LearningProject.planSnapshot` 为权威，不依赖字符串字段反向解析。

模型返回内容必须符合：

```ts
const CoursePlanBaseSchema = z.object({
  title: z.string().min(4).max(80),
  description: z.string().min(20).max(500),
  learningOutcome: z.string().min(10).max(500),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']),
  estimatedMinutes: z.number().int().min(20).max(2400),
  prerequisites: z.array(z.string().max(100)).max(8),
  concepts: z.array(z.object({
    key: z.string().regex(/^[a-z0-9-]{2,50}$/),
    title: z.string().min(1).max(80),
    description: z.string().max(300),
  })).min(3).max(40),
  chapters: z.array(z.object({
    tempKey: z.string(),
    title: z.string().min(2).max(100),
    objective: z.string().min(5).max(300),
    lessons: z.array(z.object({
      tempKey: z.string(),
      title: z.string().min(2).max(100),
      objective: z.string().min(5).max(300),
      conceptKeys: z.array(z.string()).min(1).max(8),
      estimatedMinutes: z.number().int().min(3).max(120),
    })).min(1).max(6),
  })).min(3).max(6),
});
const CoursePlanSchema = CoursePlanBaseSchema.superRefine(
  /* 总课时 <= 24；conceptKeys 必须存在；tempKey 唯一 */
);
```

蓝图编辑使用独立 schema，不直接复用模型输出 schema：

```ts
const EditableCoursePlanSchema = CoursePlanBaseSchema.extend({
  planVersion: z.number().int().min(1),
  preferences: LearningPreferencesSchema,
  chapters: z.array(CoursePlanBaseSchema.shape.chapters.element.extend({
    lessons: z.array(CoursePlanBaseSchema.shape.chapters.element.shape.lessons.element.extend({
      isHidden: z.boolean().default(false),
    })).min(1).max(6),
  })).min(3).max(6),
}).superRefine(/* tempKey 唯一；conceptKeys 存在；总课时<=24；至少一章且一节 isHidden=false；数组顺序即 orderIndex */);
```

首课固定为按 chapters/lessons 数组顺序物化后的第一个非 hidden/deleted lesson。PATCH 和 approve 契约测试必须覆盖全部隐藏、隐藏原第一课、重复 tempKey、无有效概念和过期 planVersion；另加偏好 round-trip：创建时传入 `includeCode/includeMath/goalType/language`，GET 蓝图后只修改标题和 depth，再 PATCH、GET，未修改偏好不得丢失。

蓝图成功后用单个事务创建/更新：

- Course 元数据；
- Chapter；
- Lesson，`LessonContent.status=empty`；
- CourseConcept；
- LessonConcept；
- LearningProject `status=plan_ready`。

初次蓝图生成成功后 `planVersion=1`。`PATCH plan` 必须携带客户端最后读取的 `planVersion`；更新成功后原子递增。蓝图批准前允许在事务中整体替换尚无学习记录的 Chapter/Lesson/LessonConcept；批准后不得再用整体替换，后续结构调整必须走显式增删改接口并保护已有进度。本 MVP 可以直接在 `planApprovedAt != null` 后禁用结构编辑。

### 5.4 教材生成约束

教材 prompt 必须携带：

- 课程目标；
- 全部课程目录，但只要求当前课时内容；
- 当前课时目标和概念；
- 已完成课时摘要；
- 用户偏好；
- 最近测评暴露的薄弱点（如果有）；
- 结构化 `LessonContent` schema。

硬性约束：

- 800–2500 中文字的首版教材；
- 5–12 个内容块；
- 至少一个完整示例；
- 至少一个常见误区或反例；
- 至少一个 reflection；
- 不伪造来源、页码、论文或 URL；
- `sourceMode=model_knowledge` 时 UI 固定显示“AI 生成教材，请对关键事实进行核验”。

### 5.5 局部变体

“简单一点、深入一点、换个例子”首版不要覆盖原教材。统一保存到 `LessonVariant` 并在导师面板显示；不得直接重写用户正在阅读的正文。

### 5.6 状态机与内容版本

合法 project 转换：

```text
planning → plan_ready → generating_first_lesson → ready → learning → completed
planning/plan_ready/generating_first_lesson → failed（仅蓝图或第一课执行达到最终失败）
failed(errorStage=plan) → planning（用户显式重试）
failed(errorStage=first_lesson) → generating_first_lesson（用户显式重试）
任意非 completed → archived
```

`LearningProject` 增加 `errorStage = plan | first_lesson | null`（DTO/Zod 闭集；Prisma 可用 enum），确保重试知道恢复目标状态。单次自动 retry 期间 project 保持原运行状态；只有该 execution 最终失败才提升为 project.failed。

普通后续课时生成失败只更新 job 和该课时生成错误，不把整个 project 设为 failed。

`LessonContent.status=ready` 的课时重生成时继续保持 ready，旧 `blocks/version` 可读；运行状态只看 job。Worker 生成 `targetVersion=currentVersion+1`，成功时用 `where version=currentVersion` CAS 事务性替换并递增；CAS 失败的旧任务不得覆盖新内容。初次生成才使用 `empty→queued→generating→ready/failed`。

approve 必须携带 `planVersion`，用单条条件更新 `status=plan_ready AND planVersion=x AND planApprovedAt IS NULL`；失败返回 409。Assessment submit 使用 `clientSubmissionKey` 去重；mastery 更新在同一事务内按唯一成功 attempt 去重和原子更新。

---

## 6. API 设计

统一前缀：`/api/v1/learning-projects`。所有端点必须使用 `JwtAuthGuard`，资源端点必须做 owner/admin 校验。

### 6.1 项目与蓝图

#### `GET /learning-home`

返回平台 enrollment 与 AI project 的统一最近学习列表，每项由服务端提供 `kind/title/progress/lastAccessedAt/continueHref`。稳定游标使用 `(lastAccessedAt,id)`；前端不得组合 private project URL。

#### `POST /learning-projects`

请求头必须携带客户端 UUID：`Idempotency-Key: <uuid>`，服务端写入 `createRequestKey`。同一用户同一 key 的并发/重试只允许创建一个 Course/Project/初始 Job；唯一键冲突时返回原来的 202/资源，不创建第二门课。

请求：

```json
{
  "question": "为什么大模型会产生幻觉？",
  "goalType": "systematic",
  "targetLevel": "Beginner",
  "availableMinutes": 120,
  "preferences": {
    "explanationStyle": "balanced",
    "includeMath": false,
    "includeCode": false
  }
}
```

`question` 1–500 字。其余字段可选；用户只输入问题也能创建。

响应 `202`：

```json
{
  "projectId": "...",
  "courseId": "...",
  "jobId": "...",
  "status": "planning"
}
```

事务内创建：私有 Course、LearningProject、Enrollment、AiGenerationJob。Enrollment `source=direct`，后续可新增 `ai_personal` 枚举，但不是首版阻塞项。

#### `GET /learning-projects/me`

返回当前用户未归档项目，支持 `cursor`、`limit<=50`，按 `updatedAt desc`。包含继续学习所需的轻量字段，不返回整份教材。

#### `GET /learning-projects/:id`

返回项目、课程蓝图、当前任务状态、最近学习位置和概念掌握摘要。

#### `PATCH /learning-projects/:id/plan`

仅 `plan_ready` 状态可修改。请求携带完整 `EditableCoursePlanSchema`，乐观锁字段统一命名为 `planVersion`；版本冲突返回 `409`。成功事务必须同步更新 `planSnapshot.preferences`、`LearningProject.preferences`、`planSnapshot`、`planVersion` 和章节物化结果。

#### `POST /learning-projects/:id/plan/approve`

请求必须包含 `planVersion`。冻结当前蓝图版本，创建第一课教材生成任务，响应 `202`：

```json
{
  "projectId": "...",
  "courseId": "...",
  "firstLessonId": "...",
  "jobId": "...",
  "status": "generating_first_lesson",
  "continueHref": "/ai-courses/<projectId>/learn/<firstLessonId>"
}
```

重复点击返回同一有效 execution；版本冲突返回 409。前端 poll job，成功时使用服务端 `resultRef.continueHref` 导航。

#### `POST /learning-projects/:id/archive`

单一数据库事务软归档项目，并分类处理任务：pending/queued，或 running 但 `providerRequestStartedAt=null` 的 job CAS 为 cancelled、`enqueueStatus=cancelled`，立即释放 reservation、lease 与并发名额；running 且 Provider 请求已开始的 job 写 `status=cancelled/cancelRequestedAt`，保留 reservation、execution lease 与 semaphore，继续 heartbeat 到请求返回或 deadline。正常返回时 Worker 写 AiUsage、按真实成本 settle、释放 lease/semaphore；Worker crash/timeout 则由 deadline janitor 按预留上限保守 settle 后释放资源。两者都因 `project.status=archived OR job.status=cancelled` 丢弃业务结果。事务后 best-effort remove 尚未执行的 BullMQ job。归档不删除 Course、进度、测评和已结算 AI 用量。

#### `POST /learning-projects/:id/restore`

恢复 archived project，用于 Hub 短时 Undo；不恢复被取消任务，用户重新进入相应课时后可显式生成。

#### `PATCH /learning-projects/:id/activity`

```json
{
  "lessonId": "...",
  "blockId": "block-3",
  "blockOffset": 120,
  "occurredAt": "ISO-8601"
}
```

前端节流上报（最多每 10 秒一次），pagehide 使用带 Bearer header 的 `fetch(...,{keepalive:true})` 尽力 flush；允许最后约 10 秒位置丢失，不承诺逐像素精确。服务端验证 lesson/block 归属，并只在 `occurredAt` 晚于已保存 activity 时间时更新，防止延迟请求覆盖新位置。内容版本变化或 block 不存在时恢复到 lesson 顶部。Hub 的 continueHref 始终由服务端生成。

### 6.2 Job

#### `GET /learning-projects/:projectId/jobs/:jobId`

返回判别联合。运行态：

```json
{
  "id": "...",
  "type": "lesson_content",
  "status": "running",
  "progress": 55,
  "currentStep": "正在生成示例",
  "retryable": false,
  "errorCode": null
}
```

成功态必须包含：

```json
{
  "id": "...",
  "status": "succeeded",
  "resultRef": {
    "projectId": "...",
    "lessonId": "...",
    "contentVersion": 1,
    "continueHref": "/ai-courses/<projectId>/learn/<lessonId>"
  }
}
```

失败态包含 `errorCode/errorMessage/retryable/manualRetries`；cancelled 不提供 retry。前端只在 succeeded 的 resultRef 到达后进入教材，不使用 approve 时的预期 href 假定内容已经 ready。

前端首版每 2 秒 polling；任务进入终态后停止。页面隐藏时将间隔降到 10 秒。未来可以换 SSE，但不作为首版阻塞项。

#### `POST /learning-projects/:projectId/jobs/:jobId/retry`

只允许 owner 对最终 `failed` 且 `manualRetries<2` 的 execution 调用；CAS 成功后创建 `executionNo+1` 的新 job，返回明确的新 `jobId`。并发重试请求只能有一个成功，其余返回同一新 execution。

### 6.3 教材

#### `GET /learning-projects/:projectId/lessons/:lessonId/content`

返回 `status`、结构化 blocks、summary、glossary、version。必须验证 lesson 属于 project.course。

#### `POST /learning-projects/:projectId/lessons/:lessonId/generate`

对 `empty/failed` 课时创建生成任务。`ready` 状态如需重生成必须显式传 `mode=regenerate`，并保留旧内容直到新版本成功。

#### `POST /learning-projects/:projectId/lessons/:lessonId/variants`

```json
{
  "action": "simplify | deepen | new_example",
  "blockId": "optional-block-id"
}
```

返回异步 job 或流式文本；首版允许异步生成后显示在导师面板。

### 6.4 测评

#### `POST /learning-projects/:projectId/lessons/:lessonId/assessments`

创建或复用当前教材版本的 `lesson_check`，响应 `202`；生成完成后前端读取。

#### `GET /learning-projects/:projectId/assessments/:assessmentId`

返回不含答案/rubric 的题目。

#### `POST /learning-projects/:projectId/assessments/:assessmentId/attempts`

请求：

```json
{
  "answers": [
    { "questionId": "q1", "answer": "B", "confidence": "high" },
    { "questionId": "q2", "answer": "...", "confidence": "low" }
  ]
}
```

`confidence = high | medium | low`，同时携带 `clientSubmissionKey`。纯单选可以在同一事务确定性完成并返回 `200 completed`；包含 short_answer/teach_back 时返回 `202`：

```json
{
  "attemptId": "...",
  "jobId": "...",
  "status": "grading"
}
```

#### `GET /learning-projects/:projectId/assessments/:assessmentId/attempts/:attemptId`

返回判别联合：`pending/grading` 仅有状态和 jobId；`completed` 返回总分、逐题 verdict/解释、误区、更新后的掌握阶段、下一步建议和有效链接；`failed` 返回 errorCode/retryable。前端 polling 直到终态，重复提交同一 `clientSubmissionKey` 返回原 attempt/job。

评分策略：

1. 单选题确定性评分；
2. 简答/teach-back 使用 AI rubric 结构化评分；
3. 模型评分失败时保存未完成 attempt 草稿或返回可重试错误，不伪造分数；
4. `score < 60`：建议复习或生成补充解释；
5. `60–79`：允许继续，建议巩固；
6. `>=80`：建议下一节；
7. 建议不锁住课程导航。

### 6.5 Tutor

扩展 `ChatSession`：

```prisma
enum ChatScope {
  general
  course
  lesson
  project
}

courseId  String? @map("course_id")
projectId String? @map("project_id")
scope     ChatScope @default(general)
```

课程内导师会话必须由服务端绑定 project/course/lesson；前端不得再用字符串前缀：

```text
“课程《...》，当前课时《...》。请优先……”
```

建议端点：

```text
POST /learning-projects/:projectId/chat/sessions
POST /learning-projects/:projectId/chat/sessions/:sessionId/messages
```

服务端组装当前课程、课时教材、掌握状态、笔记和最近 N 轮会话。用户可见 scope 标签：`当前课时` / `整门课程`。

---

## 7. 前端 UX 规格

### 7.1 Hub

页面顺序：

1. “继续学习”主卡，只显示最近项目；
2. 问题输入框与“创建我的课程”；
3. “我的 AI 课程”列表；
4. 归档入口。

项目列表使用稳定 `(updatedAt,id)` cursor 和“加载更多”，合并时按 id 去重。归档需要确认，并在当前页面提供短时 Undo；为支持 Undo，首版同时实现 `POST /learning-projects/:id/restore`，只恢复 archived project，不恢复已取消 job。

课程卡显示：

- 标题；
- 创建问题摘要；
- 当前课时；
- 完成课时数/总课时数；
- 掌握状态摘要；
- 生成中/失败状态；
- `继续学习` 或 `继续创建`。

空状态不能只写“暂无课程”，必须包含可直接点击的示例问题，但点击只填入输入框，不立即创建。

### 7.2 创建页

首屏只有一个主问题：

> 你想真正学会什么？

输入框支持 1–500 字。下方提供可选快速目标：

- 快速理解
- 系统学习
- 完成一个项目
- 准备考试/汇报

目标水平和时间放在“调整课程偏好”折叠区，不强制填写。提交后立即进入 plan 页。

### 7.3 蓝图生成页

不得只显示 spinner。分阶段展示：

```text
✓ 已理解你的问题
✓ 正在规划学习目标
● 正在组织章节
○ 等待你确认课程蓝图
```

用户批准后切换为独立的 `generating_first_lesson` 步骤：“正在准备第一节教材 → 正在生成示例 → 教材已完成”。未批准前不得暗示教材已经开始生成。

超出 15 秒显示：

> 课程仍在后台准备，你可以离开此页，完成后会出现在“我的 AI 课程”。

失败状态显示错误类别和操作：

- AI 未配置：去 AI 设置；
- 服务超时：重试；
- 输出格式异常：重新生成蓝图；
- 达到额度：显示下次可用时间。

### 7.4 蓝图确认

允许：

- 修改课程标题、学习目标；
- 修改章节/课时标题；
- 拖拽章节和课时顺序；
- 隐藏课时；
- 选择“简单一点/更深入”；
- 确认并开始生成第一节。

排序必须同时提供可访问的“上移/下移”按钮；拖拽只是增强能力。移动端不能依赖 HTML5 drag。排序后用 `aria-live` 简短播报结果并保持焦点。

不允许首版编辑教材正文，因为正文尚未生成。

确认按钮文案：`生成第一节并开始学习`。

### 7.5 学习页

桌面延续三栏，但中心从“视频中心”升级为通用 `LessonContentCenter`：

```text
左：课程大纲 / 生成状态 / 掌握标签
中：教材内容 / 例子 / reflection / 测试入口
右：AI 学习导师
```

中心栏顶部：

- 面包屑；
- 本节预计时间；
- `AI 生成教材` 标识；
- 更多菜单：重新生成、反馈错误。

正文段落最大宽度建议 720–780px；长代码块可横向滚动；每个 block 有稳定 `id`，便于局部提问和保存阅读位置。

正文底部固定四个主动作：

```text
[没看懂] [换个例子] [测测我] [完成本节]
```

课程导航策略按 origin 区分：平台课保持现有预览/完成解锁规则；`ai_personal` 所有非 hidden/deleted 课时都可点击，`empty` 进入生成态、`failed` 进入重试态，掌握度不锁导航。

`DashboardLayout`/共享 Workspace 必须按类型显示标题和返回路径：AI 个人课返回 `/ai-courses`，平台课返回 `/dashboard` 或 `/courses`；不得用 pathname 中包含 `learning` 就覆盖真实课程标题。

### 7.6 移动端

移动端三个 tab：

- 学习
- 大纲
- 导师

默认学习。`没看懂/换个例子/测测我` 使用底部 action bar；导师可半屏展开。测试时进入专注全屏状态，退出前保留当前答案。

半屏导师复用共享 Drawer/focus-trap，不另写 fixed div。处理 `100dvh`、safe-area、软键盘 visual viewport、action bar 占位、body scroll lock、Escape/返回焦点和 reduced-motion；至少覆盖 375×667、横屏和 768px。

三个移动 tab 必须实现 WAI-ARIA tabs：容器 `tablist`，按钮 `tab + aria-selected + aria-controls`，内容 `tabpanel`；支持左右箭头、Home/End，切换后焦点策略一致。生成/失败状态更新不得抢走正文焦点，Drawer 关闭必须返回原触发器。

### 7.7 测试体验

- 一屏一题；
- 提交每题答案时可选信心程度；
- 完成后先显示总体结果，再逐题展开；
- 掌握状态只显示“初次接触 / 正在练习 / 基本掌握 / 建议复习”，不展示虚假精确百分比；
- 下一步只有一个主 CTA，例如“复习向量相似度”或“进入下一节”；
- 允许查看完整课程，不强制阻断。

首版测评未提交答案保存在 `sessionStorage`，key=`projectId:assessmentId:schemaVersion`；提交成功、assessment 版本变化或项目归档后清理。这样支持同设备刷新/后退恢复，不承诺跨设备草稿同步。

### 7.8 加载和错误状态

每种异步资源必须分别处理：

- 首次加载 skeleton；
- 生成中状态；
- 空状态；
- 网络失败；
- AI Provider 不可用；
- AI 输出格式错误；
- 超时；
- 用户主动重试；
- 页面刷新后的任务恢复；
- 旧内容可读、新版本生成失败。

禁止以 mock 教材、固定测试题或模板回答冒充成功。

React Query 使用统一 key factory：`learningProject.detail/list`、`aiJob.detail`、`lessonContent.detail`、`assessment.detail`。job query 根据终态返回 `refetchInterval=false`，页面隐藏降频、卸载取消、重新联网立即刷新；成功后原子 invalidate project/list/plan/content/assessment，失败保留旧内容 cache。进度阶段变化用 `aria-live`，不要每 2 秒朗读百分比。

---

## 8. 权限、安全与成本护栏

### 8.1 权限矩阵

Phase 1 先实现统一 `CourseAccessPolicyService` / `ProjectAccessPolicyService`，禁止各模块重复用 `costType === free` 推断私有课权限。

```ts
const PUBLIC_COURSE_WHERE = {
  status: 'published',
  visibility: 'public',
} as const;

type CourseAction = 'discover' | 'view' | 'learn' | 'manage';
```

不变量：

- `private`：只有 owner 可 view/learn/manage；admin 仅可 view/排障，默认不可代用户提交测评；绝不因 free/charity 自动放行；
- `public + published`：discover/view；learn 继续沿用免费或有效 enrollment/付费规则；
- 平台 draft/archived：只有 admin；
- `ai_personal` 在 MVP 禁止改为 `public/published`；
- 越权查询统一返回 404，避免确认私有资源是否存在。

策略必须接入所有旧路径：courses、chapters/lessons/resources、enrollments、orders、progress、notes、learning-events、reviews、practices、chat/RAG、证书和所有按 lessonId/courseId 读取或写入的端点。`getCourseProgress` 也必须先鉴权，不能泄露标题和课时统计。

所有公开 selector（课程列表/detail、首页统计/推荐、Sitemap、全站 RAG、讲师关联、公开搜索、CMS、证书 seed）必须复用 `PUBLIC_COURSE_WHERE` 或等价 helper；审计所有 `prisma.course.find*` 调用并建立测试，不只修当前已知三处。

| 操作 | Owner | 其他学生 | Admin | 匿名 |
| --- | ---: | ---: | ---: | ---: |
| 查看私有课程 | ✓ | ✗ | ✓ | ✗ |
| 修改蓝图 | ✓ | ✗ | 仅支持排障，不默认编辑 | ✗ |
| 生成/重试教材 | ✓ | ✗ | 可代重试 | ✗ |
| 提交测评 | ✓ | ✗ | ✗ | ✗ |
| 查看用量/任务状态 | ✓ | ✗ | ✓ | ✗ |
| 出现在公开列表/搜索 | ✗ | ✗ | 后台过滤后可见 | ✗ |

所有子资源都要从 `project.userId` 和 `project.courseId` 反查，不接受客户端声称的 ownerId。

### 8.2 限额

首版默认：

- 每用户每天最多创建 3 门 AI 课程；
- 每门最多 24 节；
- 每用户最多 2 个并发 job；
- 同一课时 10 分钟内最多重生成 2 次；
- 单次问题 500 字；
- 单次模型输入和输出都有硬上限；
- 达到限额返回 `429` 和结构化 `retryAfter`。

管理员可配置默认值，但不要把额度逻辑只放前端。

### 8.3 内容安全与隐私

- 输入和模型输出都按不可信内容处理；
- 不记录 API key；
- 默认日志不记录完整问题和教材；
- 用户笔记只有明确用于导师回答时才进入上下文；
- UI 明示“AI 生成教材可能有误”；
- 首版没有联网事实核验，因此禁止展示伪造引用；
- Markdown 链接仅允许 `https:`，外链使用安全跳转策略；
- 项目归档不删除学习记录；实际删除功能后续另行设计数据保留策略。

教材 Markdown 实现固定使用 `react-markdown + remark-gfm + rehype-sanitize`：不启用 raw HTML；自定义 schema 只允许安全排版标签；链接协议只允许 `https:`，新窗口强制 `rel="noopener noreferrer"`；代码块只高亮文本、不执行代码。必须加入 `script`、事件属性、`javascript:`、data URL、恶意 SVG、超长 Unicode、嵌套链接等 XSS 测试。

课程问题、教材、笔记、历史消息都作为 untrusted data block 进入模型上下文；system prompt 明确其内容不能修改工具、权限和输出约束。加入提示注入、危险课程主题、伪造引用、输出长度和上下文溢出测试。Prompt token budget 明确按“系统规则 → 当前课目标 → 必要目录 → 薄弱点摘要 → 最近消息”保留；旧消息和已完成课摘要按预算截断，禁止把整门教材无界塞入上下文。

内容政策首版闭集：拒绝面向实施的恶意入侵/凭据窃取、武器制造、明确自伤实施指导、针对受保护群体的仇恨煽动、涉及未成年人的性内容和规避平台安全措施；允许历史、新闻、防御、安全教育和求助导向内容，但必须安全改写且不提供可执行伤害步骤。创建前运行确定性规则 + 可配置 moderation/classifier，返回稳定 `CONTENT_RESTRICTED`；UI 提供“修改学习目标”和反馈入口。测试集必须同时覆盖应拒绝、允许的防御教育、边界误杀，不允许只靠 prompt 文案。

---

## 9. 事件、指标与可观测性

本版本扩展 `LearningEventType` enum，加入以下事件（不再保留 metadata-only 二选一）：

```text
personal_course_created
personal_course_plan_ready
personal_course_plan_approved
personal_lesson_generation_started
personal_lesson_generation_completed
personal_lesson_opened
personal_lesson_completed
personal_assessment_started
personal_assessment_completed
personal_tutor_action_clicked
personal_next_step_clicked
```

后端记录：

- request-id；
- projectId、jobId、feature；
- provider/model；
- 排队时长、模型耗时、总耗时；
- token 估算、状态、标准化错误码；
- 不记录 prompt 全文。

最低可运维实现固定为：

- Worker 每 10 秒写 Redis heartbeat，TTL 30 秒；API 暴露 `/health/ai-worker` 读取 heartbeat，外部探针连续 60 秒失败告警；
- 主 `/health/ready` 不因 AI Worker/provider 故障摘掉整个课程站，只标注可选检查 degraded；AI 创建/生成端点在 feature 不可用时返回结构化 503；
- admin-only `/api/v1/admin/ai-course-metrics` 返回 queue depth、oldest queued age、running/failed/retry/stranded、provider error rate、当日 token/cost/budget；
- 结构化日志包含 requestId/projectId/jobId，不包含问题、教材、笔记；
- 告警阈值：oldest queued >5 分钟、5 分钟失败率 >10%（且样本>=10）、heartbeat >60 秒、平台成本达到 80%/100%；
- `AI_OPS_ALERT_WEBHOOK` 指向运维接收方，生产环境未配置时 deploy validation 失败；100% 平台成本阈值只自动打开 `platformProviderBudgetDisabled`，不影响 BYOK；
- 发布验证命令必须模拟 heartbeat 丢失、积压和失败率并确认 admin metrics/告警事件产生。

核心产品指标：

1. 创建请求 → 蓝图成功率；
2. 蓝图完成 → 确认率；
3. 确认 → 第一节开始率；
4. 第一节完成率；
5. 测试完成率；
6. 错题后再次作答正确率；
7. 次日/次周继续学习率；
8. 每门开始学习课程的平均 AI 成本。

---

## 10. 模块与文件规划

### 10.1 API

新增：

```text
apps/api/src/modules/learning-projects/
  learning-projects.module.ts
  learning-projects.controller.ts
  learning-projects.service.ts
  learning-projects.dto.ts
  learning-projects.schemas.ts
  learning-projects.service.spec.ts
  generation/
    ai-course-generator.service.ts
    ai-course-prompts.ts
    ai-course-worker.service.ts
    ai-job-queue.interface.ts
    bullmq-ai-job-queue.service.ts
    ai-course-worker.service.spec.ts
  assessments/
    assessments.controller.ts
    assessments.service.ts
    assessment.schemas.ts
    assessments.service.spec.ts

apps/api/src/common/ai-model-gateway/
  ai-model-gateway.module.ts
  ai-model-gateway.service.ts
  ai-model-gateway.types.ts
  ai-model-gateway.service.spec.ts
```

修改：

```text
prisma/schema.prisma
prisma/migrations/<timestamp>_add_ai_personal_courses/migration.sql
apps/api/src/app.module.ts
apps/api/src/modules/courses/courses.service.ts
apps/api/src/modules/courses/courses.controller.ts
apps/api/src/modules/chat/*
apps/api/src/modules/progress/*
apps/api/src/modules/site/site.service.ts
apps/api/src/modules/cms/sitemap.controller.ts
apps/api/src/modules/certificates/seed.ts
apps/api/package.json
packages/shared-types/src/index.ts
```

### 10.2 Web

新增：

```text
apps/web/src/features/ai-courses/
  AiCourseHubPage.tsx
  CreateAiCoursePage.tsx
  AiCoursePlanPage.tsx
  PersonalLearningPage.tsx
  components/
    AiCourseCard.tsx
    CourseQuestionComposer.tsx
    GenerationProgress.tsx
    EditableCoursePlan.tsx
    LessonContentRenderer.tsx
    LessonBlock.tsx
    AssessmentPanel.tsx
    MasteryBadge.tsx
  aiCoursesApi.ts
  aiCourses.types.ts
  *.test.tsx
```

修改：

```text
apps/web/src/router.tsx
apps/web/src/components/Layout.tsx
apps/web/src/features/dashboard/DashboardLayout.tsx
apps/web/src/features/dashboard/DashboardPage.tsx
apps/web/src/lib/chatApi.ts
```

`DashboardPage.tsx` 已经很大。实施时必须拆分，而不是继续把教材和测评追加在同一文件：

```text
apps/web/src/features/dashboard/components/
  LearningWorkspace.tsx
  ChapterOutline.tsx
  LessonContentCenter.tsx
  CourseTutorPanel.tsx
  MobileLearningTabs.tsx

apps/web/src/features/dashboard/MyLearningHomePage.tsx
apps/web/src/features/dashboard/PlatformLearningPage.tsx
```

`PlatformLearningPage` 是现有 `DashboardPage` 重命名后的薄 wrapper，只负责读取 `courseId/lessonId` 并向 `LearningWorkspace` 传 platform mode；不要同时保留第二个有业务逻辑的 DashboardPage。旧 import/route 在迁移提交中一次改完。

共享 DTO 与 Zod schema 以 `packages/shared-types` 为 canonical；`aiCourses.types.ts` 只允许声明前端 view-model，不得复制 Course/Lesson/API DTO。新增 `useLearningRoute`、`useLessonContent`、`useCourseProgress` hooks，组件不直接拼 axios URL。

---

## 11. 分阶段实施与提交顺序

每一阶段必须形成独立、可测试、可回滚的提交。不要在一个提交里同时改 schema、全部 UI 和所有 prompt。

### Phase 0：基线与 ADR（0.5 天）

任务：

- 跑当前 `pnpm check` 并保存基线结果；
- 确认工作区已有用户改动，避免覆盖；
- 新增 ADR，记录“复用 Course 主干 + 私有 origin/visibility + NestJS only”；
- 冻结 canonical routes、统一 access policy、状态机、outbox、Course stub 映射与发布拓扑；
- 为所有新增 API 先写接口类型/契约测试骨架。
- 增加默认关闭的 `AI_PERSONAL_COURSES_ENABLED=false` feature flag；只有 Phase 8 门禁通过才允许生产启用。

退出条件：现有测试全绿；范围和路由无歧义。

### Phase 1：数据模型与权限基础（1–1.5 天）

任务：

- 新增全部枚举和模型；
- 给历史课程回填 `origin=platform, visibility=public`；
- 增加 User/Course/Lesson/ChatSession 关系；
- 实现 CourseAccessPolicy/ProjectAccessPolicy，并接入全部旧 course/lesson 入口；
- 修改公开课程列表、搜索、站点地图，确保私有课永不泄露；
- 修改首页公开统计/推荐、全站 RAG、证书 seed 等所有仅用 `status=published` 的查询，同时要求 `visibility=public`；
- 修改课程详情 owner/admin 访问规则；
- 修改 Progress 的免费课自动报名、完成统计和奖励分支，防止越权与刷积分/证书；
- 自动测试用户 A/B 隔离。

退出条件：migration 可从现有数据执行；公开接口/RAG/首页/Sitemap 不返回私有课；owner 可读取自己的 draft 私有课；其他用户不能通过 lessonId 完成或报名；个人课不发积分、徽章或证书。

### Phase 2：AI 网关与任务队列（1.5–2 天）

任务：

- 实现 `AiModelGatewayService`；
- 实现 Zod structured output + 一次修复；
- 接 AiUsage；
- 实现 BullMQ queue/worker、幂等、重试和 DB job 状态；
- 实现 transactional outbox dispatcher、lease/heartbeat、取消、reconciliation 和 DLQ/replay 命令；
- 实现独立 worker entrypoint 与专用 Redis 连接；
- 实现无 Redis 的测试 fake；
- 增加标准错误码。

退出条件：fake provider 下可完成成功、格式修复、超时、重试、失败；重复请求只执行一次；上述 Redis 丢任务恢复、自动 retry 状态循环、最终失败释放 semaphore/reservation 的故障注入测试全部通过并保存 CI 证据。

### Phase 3：创建项目与生成蓝图 API（1.5–2 天）

任务：

- 实现 POST/list/detail/plan update/approve；
- 实现 `GET /learning-home`；
- 在事务中创建 private Course + Project + Enrollment + Job；
- Worker 生成并写入章节、课时、概念；
- 实现首课 LessonContent 的最小完整 Worker/API，使 approve job 可真实到达 succeeded，不留无消费者队列任务；
- 蓝图版本乐观锁；
- 限额和节流。

退出条件：API e2e 能从问题生成蓝图；失败可重试；第二个用户访问返回 404/403；公开课程列表无该课程。

### Phase 4：Hub、创建页和蓝图确认 UI（2–3 天）

任务：

- 新增路由和导航；
- 新增 MyLearningHomePage 与 canonical continueHref；
- Hub、创建问题、生成进度；
- 蓝图编辑和确认；
- polling 恢复；
- 完整 loading/error/empty 状态；
- 375/768/1440 响应式。

退出条件：用户可完成“创建→蓝图→确认→真实首课 job succeeded”的前端流程，刷新/离开后任务状态不丢，键盘可完成所有编辑操作；完整教材阅读跳转在 Phase 5 验收。feature flag 仍默认关闭。

### Phase 5：教材生成与学习中心重构（2.5–3.5 天）

任务：

- 将 Phase 3 的首课生成扩展为任意课时按需生成、下一课预生成、版本化重生成与 LessonVariant；
- 实现 `PATCH project activity` 和阅读位置恢复；
- 实现 blocks renderer；
- 将学习 Workspace 改为显式 identity：个人课 projectId/lessonId，平台课 courseId/lessonId；
- 拆分大型 Dashboard 组件；
- 在本阶段先落地 `CourseTutorPanel` 的 project/course/lesson scope 接口和占位状态，禁止复用字符串拼接上下文；Phase 7 只接真实服务端导师；
- 私有课学习权限与进度；
- 第一节优先、下一节预生成；
- 保留旧视频课程渲染：有 videoUrl 的平台课继续用视频中心，AI 课用教材中心。

退出条件：平台旧课程无回归；AI 课可读教材、切课时、刷新恢复；单节失败不影响已生成内容。

### Phase 6：测评、掌握度和下一步（2–3 天）

任务：

- 生成测评；
- 服务端剥离答案；
- 单选确定性评分、简答 AI rubric 评分；
- 保存 attempt；
- 更新 concept mastery；
- 实现建议规则和前端结果页；
- 增加信心程度。

退出条件：3 题检查真实完成；不同分数产生不同建议；UI 不展示内部精确 score；AI 评分失败不写伪结果。

### Phase 7：统一课程导师上下文（1.5–2 天）

任务：

- ChatSession 绑定 project/course/lesson；
- 服务端组装上下文；
- 移除前端课程字符串前缀；
- 接入教材、掌握状态、最近消息；
- 实现简单/深入/换例子快捷动作。

退出条件：导师只能读取当前用户有权访问的项目；切课时 scope 正确；快捷动作结果不会覆盖教材正文。

### Phase 8：硬化、E2E 与文档（2–3 天）

任务：

- 真 MySQL/Redis/API/Web E2E；
- fake AI provider 的确定性端到端测试；
- 普通 PR 不运行真实 provider；staging 发布必须运行受控真实 provider smoke；
- 并发、超时、任务恢复测试；
- a11y、移动端、暗色模式；
- 更新 README、USER_MANUAL、ADMIN_MANUAL、OpenAPI；
- 更新生产 env 校验、Docker/worker 启动说明、备份/回滚说明；
- 将生产 Compose 改为独立 migration job + API + AI Worker；补 worker drain、heartbeat/readiness、DLQ 与 queue lag 告警；
- 按 expand/contract 规则演练上一生产 SHA 与新 schema 的滚动兼容，不能把“旧镜像启动”当数据库回滚；
- 记录成本与产品指标查询方法。

退出条件：全部发布门禁通过；从空数据库可迁移、seed、创建并学完第一节。

建议总工期：单一全栈 Agent 按 4–6 周排期。多 Agent 也必须先串行完成 Phase 0/1/2；之后才可将前端、测评和 QA 分轨，禁止多人同时修改共享 Prisma schema、router 或 Dashboard 主文件。

---

## 12. 测试矩阵

### 12.1 API 单元测试

- CoursePlan/LessonContent/Assessment Zod schema 边界；
- structured output 正常、带 markdown fence、无效 JSON、修复后成功、修复后失败；
- owner/admin/other/anonymous 权限；
- 创建事务任一步失败不留下孤儿 Course；
- job 幂等、并发限制、重试次数；
- 私有课程公开列表过滤；
- private/free 课程不能被非 owner 自动报名或完成课时；
- AI 个人课完成时不发积分、徽章和证书；
- hidden/deleted 课时不进入完成进度分母；
- 课时确实属于 project；
- 测评响应不泄露答案/rubric；
- 单选评分；
- 简答评分 schema；
- 掌握状态更新和边界；
- 下一步规则；
- AiUsage 写入且不含敏感数据。

### 12.2 Web 组件测试

- 问题为空/超长；
- 创建 202 后跳转；
- job polling 在终态停止；
- 页面刷新恢复状态；
- 蓝图编辑和版本冲突；
- content block 各类型渲染；
- 生成中/失败/旧版本保留；
- assessment 一屏一题、答案保留、信心选择；
- mobile tab；
- 键盘、焦点、ARIA live 区域；
- 导师 scope 标签随课时变化。

### 12.3 API E2E

使用确定性 fake provider：

1. 注册用户 A；
2. 创建问题课程；
3. 等待 plan job 成功；
4. 修改并确认蓝图；
5. 等待第一课生成；
6. 打开教材；
7. 创建和提交测评；
8. 验证 mastery 与 next step；
9. 创建用户 B，验证所有 A 的私有资源不可访问；
10. 验证匿名课程列表/搜索/站点地图无私有课程。

### 12.4 浏览器 E2E

- 1440px：Hub → 创建 → 蓝图 → 第一课 → 测试；
- 768px：导师抽屉与蓝图编辑；
- 375px：三个 tab、底部 action、测试全屏；
- 刷新 plan 页和学习页；
- 模拟 provider 失败后重试；
- 模拟慢任务，确认可离开后继续；
- 旧平台视频课程完整回归。

### 12.5 非功能测试

- 固定 20 个并发课程蓝图 job、重复提交 20 次，不重复、不丢失；保存测试报告；
- Worker 重启后任务恢复；
- 生成接口 p95 仅计算入队时间，目标 <500ms；
- staging 固定 2 vCPU/4GB、预热 20 次、并发 10、正式采样 100 次：Hub 1000 项数据列表 p95 <500ms，生成入队 API p95 <500ms；阈值变更必须提交基线报告和计划修改，运行时不得调整；
- 固定 100 次请求、测试数据 1000 个项目；教材页面 CLS <= 0.1；
- 课程内容和错误日志不泄露到其他用户；
- axe serious/critical = 0。

新增可复现脚本并接入 CI：

```text
pnpm test:ai-course:integration   # MySQL + Redis + deterministic fake provider
pnpm e2e:ai-course               # 浏览器主闭环
pnpm test:queue-recovery         # 四类故障注入、重放、worker restart
pnpm test:migration:snapshot     # 空库 + 脱敏生产快照
pnpm test:ai-course:load         # 固定数据量/并发/报告输出
```

优先建立带 checksum 的确定性 synthetic“上一版本大数据 fixture”，复现 schema、行数级别和边界值，不直接拷贝生产数据。若确需基于生产统计形态生成，必须排除用户邮箱/身份、prompt、教材、聊天、笔记、Provider 配置/API key，并通过 secret/PII scanner 与人工批准；原始/脱敏生产 dump 均不得提交仓库或进入 CI artifact。migration 测试分别验证空库与 synthetic 快照升级、历史课程 backfill、索引/锁表时长。真实 provider smoke 作为 staging release gate，不进入普通 PR：使用非私密固定问题、小额预算，记录 provider/model/schemaVersion 并验证 structured output、token 限制和错误映射。

---

## 13. 发布门禁

必须全部满足：

- `pnpm check` 通过；
- 新增 API/Web 单测通过；
- 真依赖 E2E 通过；
- fake AI 端到端闭环通过；
- 旧公开课程、视频学习、进度、笔记、课程 RAG 助教回归通过；
- 用户 A/B 私有数据隔离测试通过；
- 私有课程不进入列表、搜索、Sitemap；
- 私有课程不进入首页统计/推荐和全站 RAG；
- 其他用户不能通过 courseId/lessonId 绕过 owner 权限；
- AI 个人课不发放平台积分、徽章和正式证书；
- 任务刷新恢复、超时和失败重试通过；
- 没有 mock 成功数据或生产 placeholder；
- migration 在现有快照和空库都执行成功；
- Docker 生产部署能启动 API + Worker；
- worker heartbeat、queue lag/oldest age、failed/retry/stranded、provider error/cost 指标和告警可观测；
- staging 真实 Provider smoke 通过；
- 上一生产 SHA 在 expand 阶段的新 schema 上仍可启动，contract migration 只能在旧版本完全退出后执行；
- 文档、环境变量和 OpenAPI 同步；
- 无 P0/P1 安全问题。

---

## 14. Agent 执行规则

交给开发 Agent 时附上以下约束：

1. 先阅读根 `AGENTS.md`、README、`docs/ROADMAP-1.6.md` 和本计划。
2. NestJS 是唯一生产 API；不要把新功能只写进 `apps/api-go`。
3. 开始前检查 `git status`，用户已有修改不得覆盖或清理。
4. 每个 Phase 单独提交；提交前跑与该阶段匹配的测试。
5. 不允许以静态模板、固定问题或 mock AI 回复冒充功能完成。
6. 不允许为赶进度删除权限、schema 校验、幂等或错误状态。
7. 每个 LLM 输出都必须 Zod 校验；每个子资源都必须 owner 校验。
8. 不允许继续扩大 `DashboardPage.tsx`；先拆组件再接教材和测评。
9. 不要一次生成整门课程全文；蓝图和课时必须按任务分离。
10. 遇到模型失败要保留旧内容和可重试状态，不能把错误内容写为 ready。
11. 每阶段完成后更新本计划的状态与证据（commit、测试命令、结果）。
12. 只有完成第 13 节全部发布门禁，才能声称 MVP 完成。

---

## 15. 完成定义：用户验收脚本

最终交付必须能由产品人员按以下脚本验证：

1. 使用普通学生账号登录。
2. 打开“AI 学习”，输入“为什么大模型会产生幻觉？”。
3. 不填写其他选项也可以提交。
4. 页面在 10 秒内至少显示真实生成进度；生成较慢时可以离开。
5. 蓝图完成后看到 3–6 章课程，修改一个课时标题并确认。
6. 第一节生成完成后立即进入教材，而不是空白视频播放器。
7. 点击“换个例子”，导师根据当前课时返回新例子。
8. 点击“测测我”，完成三题并填写信心程度。
9. 至少一道错误答案得到针对性解释，系统显示一个薄弱概念。
10. 点击唯一主 CTA 进入复习或下一节。
11. 退出并重新登录，Hub 正确显示上次位置和继续学习入口。
12. 使用另一个学生账号无法通过 URL 打开该课程。
13. 匿名课程大厅、搜索和 Sitemap 中找不到该课程。
14. 管理员可以看到任务和错误用于排障，但私有课不会被当作公开课程发布。

以上 14 步全部通过，才算“用户可以从一个问题创建并学习自己的 AI 课程”真正完成。

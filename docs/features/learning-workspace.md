# 学习工作台 · Learning Workspace

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/progress/` · `apps/api/src/modules/learning-events/` · `apps/api/src/modules/learning-home/` · `apps/api/src/modules/notes/` · `apps/api/src/modules/practices/` · `apps/web/src/features/dashboard/`
>
> 一句话定位：学员学完一门课的完整闭环——进入、续播、标记完成、记笔记、做实践项目、拿积分徽章。

---

## 1. 定位

学习工作台是「我的学习」三栏界面（课程大纲 / 课时内容 / AI 助教）的后端支撑：左栏列出章节课时，中栏播放内容并上报进度，右栏承载 AI 助教对话（`apps/web/src/features/dashboard/components/LearningWorkspace.tsx:24`）。

它横跨四条数据线：`ProgressRecord`（课时完成状态）、`LearningEvent`（播放位置与行为事件）、`Note`（带时间戳的私人笔记）、`PracticeCompletion`（实践项目状态）。

与「课程与内容」域的边界：本域只消费课时结构，不负责编排课程；与「评估与证书」域的边界：证书由完成事件触发签发，但证书本身的签发规则属于证书域。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 无 | 读取任何进度、事件、笔记 |
| 学员 | 看自己的进度、上报事件、写 / 改 / 删自己的笔记、开始 / 完成 / 跳过实践项目 | 看别人的笔记与进度、标记他人课时完成 |
| 讲师 | 同学员（无讲师专属接口） | 看他人笔记与进度、按课时查看全量学习事件 |
| 管理员 | 上述全部，另可按课时查看全量学习事件（`listByLesson` 已收紧为仅 admin） | 修改他人笔记 |
| 系统 | 对 AI 自建课学员不发积分、徽章与正式证书 | — |

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 学习首页聚合 | 按最近访问排序合并平台课程与 AI 私人课程，游标分页，每页 20 条（`apps/api/src/modules/learning-home/learning-home.service.ts:122`） | 已上线 |
| 续播位置 | 取该课时最近一条带 `positionSec` 的学习事件（`apps/api/src/modules/learning-events/learning-events.service.ts:71`） | 已上线 |
| 课时完成标记 | `POST /api/v1/progress/lessons/:id/complete`，幂等 upsert（`apps/api/src/modules/progress/progress.service.ts:134`） | 已上线 |
| 学习事件上报 | 单条（5/秒、60/分钟）与批量（10/秒、120/分钟）双通道（`apps/api/src/modules/learning-events/learning-events.controller.ts:28`） | 已上线 |
| 笔记 | 私有、按课时归属、可带播放位置（`apps/api/src/modules/notes/notes.service.ts:17`） | 已上线 |
| 实践项目 | 列表 / 详情 / 开始 / 完成 / 跳过（`apps/api/src/modules/practices/practices.controller.ts:100`） | 已上线 |
| 视频自动完成 | 播放进度 ≥ 90% 自动标记完成（`apps/web/src/lib/videoProgress.ts:10`） | 已上线（仅前端判定） |
| 积分与徽章 | 完成课时 +10 分；完成实践项目、首次免费报名触发徽章检查（`apps/api/src/modules/progress/progress.service.ts:155`） | 已上线 |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 进度分母只算可见课时 | 章节未删 + 课时未删 + 未隐藏 | `apps/api/src/modules/progress/progress.service.ts:48` |
| 进度百分比 | `round(completed / totalLessons × 100)`；total=0 时为 0 | `apps/api/src/modules/progress/progress.service.ts:72` |
| 课程完成判定 | `completedCount > 0 && completedCount === totalLessons` | `apps/api/src/modules/progress/progress.service.ts:80` |
| 不可标记的课时 | 课时 / 章节已删或课时被隐藏 → 404 | `apps/api/src/modules/progress/progress.service.ts:115` |
| 积分只发一次 | 首次完成该课时才 `award(10)`；事务内查重 + upsert | `apps/api/src/modules/progress/progress.service.ts:155` |
| AI 自建课不发奖励 | `origin = ai_personal` 时不发积分、徽章、正式证书 | `apps/api/src/modules/progress/progress.service.ts:127` |
| 学习首页进度封顶 | 分母变小会让已完成记录变超额，进度 clamp 到 100 | `apps/api/src/modules/learning-home/learning-home.service.ts:111` |
| 续播读取 | 取最近一条 `positionSec` 非空的事件；无记录返回 `null` | `apps/api/src/modules/learning-events/learning-events.service.ts:71` |
| 事件分页上限 | 个人 / 课时级列表均 `min(limit, 100)` | `apps/api/src/modules/learning-events/learning-events.service.ts:61` |
| personal_* 事件 metadata 白名单 | 只保留 projectId / jobId / planVersion / contentVersion / attemptId / action / nextStep，字符串 ≤128 字符 | `apps/api/src/modules/learning-events/learning-events.service.ts:132` |
| 笔记字段 | 内容 1–10000 字；`positionSec` 0–86400 秒 | `apps/api/src/modules/notes/notes.dto.ts:4` |
| 笔记归属 | 列表按 `positionSec` 升序，上限 500 条；改 / 删只认本人 | `apps/api/src/modules/notes/notes.service.ts:18` |
| 实践状态机与启用守卫 | `in_progress` → `completed` / `skipped`；未 start 直接 complete → 404；公开/详情/开始/完成/跳过均校验 `isActive=true`，用户进度查询上限 200 条 | `apps/api/src/modules/practices/practices.service.ts:23,68,130-154,168,212,287` |
| 实践重复完成 | 已完成再提交不重复触发徽章 | `apps/api/src/modules/practices/practices.service.ts:216` |
| 徽章判定 | 支持嵌套 DSL（and / or / not）与简单规则（`criteriaJson` 为空时按 `target > 0 && current >= target` 判定解锁） | `apps/api/src/modules/badges/badges.service.ts:95-99,411` |
| 学习统计单查询聚合 | `getLearningStats` 将 1 年活动记录与连续/最长打卡天数收敛到同一条 `progressRecord` 查询 | `apps/api/src/modules/progress/progress.service.ts:385-433` |
| 相似课程公开守卫 | `findSimilarCourses` 对源课程与候选课程均叠加 `PUBLIC_COURSE_WHERE`（published + public） | `apps/api/src/modules/courses/courses.service.ts:248,263` |
| 课时资源软删过滤 | 列出课时时 `resources` 过滤 `deletedAt: null` | `apps/api/src/modules/courses/lessons.controller.ts:55` |
| 章节重排归属校验 | 批量重排校验所有 chapter ID 必须属于目标 `courseId`，跨课 ID 拒 403 | `apps/api/src/modules/courses/chapters.controller.ts:165-175` |
| 讲师公开脱敏与统计 | 公开讲师列表/详情剥离 `contactEmail` 与 `notes`；`getStats` 仅计公开课并把 `completionRate` 夹在 `[0, 1]` | `apps/api/src/modules/instructors/instructors.service.ts:105-112,646-710` |

### AI 助教引用的真实形态

引用标记是 `[[src:TYPE:ID:TITLE:URL]]`（`apps/api/src/modules/chat/chat.service.ts:24`），TYPE 只能取 `course / degree / hackathon / site / lesson`（`apps/api/src/modules/chat/chat.service.ts:580`）。**这个标签里没有时间戳字段**——服务端只保留 `{type, id, title, url}` 四个字段（`apps/api/src/modules/chat/rag.service.ts:9`）。模型自报的 title / url 一律丢弃，只信任 RAG 命中的条目，最多输出 3 条（`apps/api/src/modules/chat/chat.service.ts:590`），输出文本里残留的标记会被剥除（`apps/api/src/modules/chat/chat.service.ts:602`）。时间戳只存在于笔记的 `positionSec` 上。

## 5. 用户旅程

1. 打开 `/dashboard` → 「我的学习」页拉取聚合列表，AI 私人课程与平台课程混排（`apps/web/src/features/dashboard/MyLearningHomePage.tsx`）。
2. 点击卡片 → 跳 `/dashboard/learning/:courseId/lessons/:lessonId`，进入三栏工作台。
3. 播放器每 5 秒推一次位置、每 30 秒批量 flush；打开课时先查续播位置并 seek。
4. 看完或手动点「完成」→ 调 `POST /api/v1/progress/lessons/:id/complete`，返回本次积分、徽章、证书。
5. 在右栏笔记区按当前播放位置记笔记，点笔记时间戳跳回对应秒数。
6. 做实践项目：入口在**课程详情页** `/courses/:id` 的「实践项目」页签（`apps/web/src/features/courses/CourseDetailPage.tsx:557`），**不在三栏工作台里** —— 工作台只有「目录 / 学习 / 导师」三个页签（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1555`），`PlatformLearningContainer.tsx` 里没有任何实践项目代码。在实践项目区点「开始」→ 提交作品链接与备注 → 「完成」。

失败/降级态：课时被隐藏时接口返回 404；课程无访问权返回 404 / 403；笔记面板加载失败保留已输入内容并可重试；续播无记录时从头播放；AI 助教无命中来源时只答「暂未收录」，不编造。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/learning-home` | 登录 | 学习首页聚合（游标分页） |
| GET | `/api/v1/progress/me` | 登录 | 我的全部进度（上限 100） |
| GET | `/api/v1/progress/me/stats` | 登录 | 完成数、连续天数、近一年活动 |
| GET | `/api/v1/progress/courses/:courseId` | 登录且有访问权 | 单课程进度 |
| POST | `/api/v1/progress/lessons/:lessonId/complete` | 登录且有访问权 | 标记完成（发积分 / 证书） |
| POST | `/api/v1/learning-events` | 登录 | 上报单条学习事件 |
| POST | `/api/v1/learning-events/batch` | 登录 | 批量上报 |
| GET | `/api/v1/learning-events/me` | 登录 | 我的最近事件（上限 100） |
| GET | `/api/v1/learning-events/me/lessons/:lessonId/position` | 登录 | 续播位置 |
| GET | `/api/v1/learning-events/lesson/:lessonId` | admin | 某课时的全量事件（`apps/api/src/modules/learning-events/learning-events.controller.ts:63-65`） |
| GET / POST | `/api/v1/lessons/:lessonId/notes` | 登录且有学习权 | 列出 / 新建笔记 |
| PATCH / DELETE | `/api/v1/notes/:id` | 本人 | 改 / 删笔记 |
| GET | `/api/v1/practices/courses/:courseId` | 公开 | 课程实践项目列表 |
| GET | `/api/v1/practices/courses/:courseId/access` | 登录 | 当前用户可见的实践项目 |
| GET | `/api/v1/practices/user/progress` | 登录 | 我的实践进度 |
| POST | `/api/v1/practices/:id/start` · `/complete` · `/skip` | 登录且有学习权 | 实践项目状态流转 |
| GET / POST / PATCH / DELETE | `/api/v1/practices` · `/api/v1/practices/admin/courses/:courseId` | admin | 实践项目 CRUD |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `progress_records` | `userId` + `lessonId` 唯一、`status`、`completedAt` | 课时完成状态 |
| `learning_events` | `eventType`、`positionSec`、`durationMs`、`metadata` | 播放位置与行为埋点 |
| `notes` | `userId`、`lessonId`、`content`、`positionSec` | 带时间戳的私人笔记 |
| `practice_projects` | `courseId`、`orderIndex`、`isActive`、`difficulty` | 课程实践项目定义 |
| `practice_completions` | `userId` + `projectId` 唯一、`status`、`submissionUrl` | 学员实践进度 |
| `learning_projects` | `status`、`progressPercent`、`activeLessonId` | AI 私人课程的学习态 |

## 8. 边界与当前限制

- **后端不校验播放进度**：90% 自动完成阈值只存在于前端（`apps/web/src/lib/videoProgress.ts:22`），`completeLesson` 接口接受任何已登录用户的完成请求，服务端无法区分「看完」与「直接调接口」。
- 进度百分比在四处分别计算（课程进度、学习首页、证书分母、退款分母），口径已统一为「只算可见课时」，但实现分散（`apps/api/src/modules/progress/progress.service.ts:325`）。
- 学习首页进度因残留记录可能超过 100%，前后端都做了 clamp（`apps/api/src/modules/learning-home/learning-home.service.ts:111`）。
- **AI 助教引用没有时间戳锚点**：`[[src:...]]` 只带类型 / ID / 标题 / 链接，无法定位到视频第几秒；能定位到秒的只有学员自己写的笔记（`notes.positionSec`）。
- 实践项目的 `projectUrl` 在接口出口被强制置空（`apps/api/src/modules/practices/practices.service.ts:28`），前端拿不到外部任务链接；实践只有「提交链接 + 备注」，没有评分环节。
- 徽章发放在实践与报名路径上是 fire-and-forget（失败记录错误日志，不回滚业务：`apps/api/src/modules/practices/practices.service.ts:239-246`、`apps/api/src/modules/enrollments/enrollments.service.ts:83-89`），而课时完成路径是 await，失败会让整个完成请求报 500（`apps/api/src/modules/progress/progress.service.ts:174-176`）。
- `personal_*` 事件的 metadata 走白名单过滤，名单外的键被静默丢弃（`apps/api/src/modules/learning-events/learning-events.service.ts:131`）。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [用户手册：学习中心](../USER_MANUAL.md)
- [用户手册：AI 助教](../USER_MANUAL.md)
- [术语表](../GLOSSARY.md)

# v1.9-alpha.1 Batch-3 验收报告 · 2026-09-13（Claude Code 独立审核 · GO）

> **方法**：DSH 按 Claude batch-3 计划（review/CLAUDE-REVIEW 二次评估）实施 A-03 / B-12 / B-05 三项，Claude Code 独立只读验收。一次通过，三项全 ACCEPT，另挑 4 个小问题（2 个已当场修复，2 个记为已知限制）。

---

## 最终结论：GO ✅（v1.9-alpha.1 S 级范围收官）

| 项 | 状态 | 说明 |
| --- | --- | --- |
| A-03 笔记时间戳点击跳转 | ✅ ACCEPT | C-05 + FEATURES §5 |
| B-12 触控目标 ≥44px | ✅ ACCEPT | WCAG 2.5.5，两处共 6 个控件 |
| B-05 ChatSession 课程上下文 | ✅ ACCEPT | C-11 session 污染，前后端联动 |

---

## 1. A-03 笔记时间戳点击跳转

**改动**：`PlatformLearningContainer.tsx` + 新增 `NotesPanel.test.tsx`

- `videoElementRef` 挂到直接 `<video>`（对象 ref，React 在 lesson 切换 remount 时自动重赋值/置 null）
- `onSeek` 透传链：VideoCenter → NotesPanel（可选 prop）→ NoteItem
- NoteItem：`onSeek && positionSec != null` 时渲染 `<button aria-label="跳转到 X:XX">`，点击 `video.currentTime = sec` + `play().catch(()=>{})`；iframe/YouTube 课时和无时间戳笔记降级为纯文本 span
- 3 测试：button 渲染 + onSeek(125) 回调 / 无 onSeek 无 button / positionSec=null 显示"无时间戳"

**Claude 审核要点**：三分支渲染全部核实（:449-462、:712-724）；remount 担忧确认不成立（React 对象 ref 与 callback ref 时机相同）→ **顺手修复**：简化 ref 写法 + 删重复注释。

## 2. B-12 触控目标 ≥44px

**改动**：
- `PlatformLearningContainer.tsx:780/792/800`：上一节 / 标记完成 / 下一节按钮 `min-h-11 min-w-11 justify-center`（原 `py-2 text-xs` ≈ 32px）
- `CourseListPage.tsx:871/885/893`：分页上一页/下一页按钮 + 页码输入框 `min-h-11`
- 笔记操作按钮已是 `min-h-10`，按原 audit 口径不动

## 3. B-05 ChatSession 课程上下文（session 污染根治）

**背景**：课程 tutor 与全站助手共用 `/api/v1/chat/*` 端点，旧课程会话 `lessonId=null` → 出现在全站助手会话列表（UX-AUDIT C-11，P0-6 只解决了 tab 入口，没解决 session 列表）。

**后端**（`chat.dto.ts` / `chat.service.ts` / `chat.controller.ts`）：
- `CreateSessionDto` + 可选 `lessonId`/`courseId`（`@IsUUID()`；Course/Lesson id 均为 `@default(uuid())`，seed 无硬编码非 UUID，不会误伤）
- `createSession`：两个外键存在性校验并行（Promise.all），显式 400 避免 Prisma P2003 裸 500；写 `lessonId/courseId/scope`（`ChatScope.lesson` ↔ `general`，对齐 project-tutor.service.ts:67 模式）
- `requireGeneralSession` → `requireOwnedSession`：去掉 `lessonId: null` 过滤。**Claude 确认无新越权面**：where 仍含 `userId`（JWT 来源），A 访问 B 的会话依旧 404；扩大的只是"访问自己 lesson 会话"的能力（project-tutor 会话同理），且 `answer()` 从不读 lessonId/courseId，RAG 本就全局——写别人的 lessonId 唯一效果是这条会话从自己的全站列表消失
- `listSessions` 保持 `where: { userId, lessonId: null }` → 课程会话自动从全站列表消失

**前端**（`chatApi.ts` / `PlatformLearningContainer.tsx`）：
- `chatApi.createSession(title?, context?: { lessonId?, courseId? })`，payload 按需组装
- `AiAssistant` + `PlatformAssistantDrawer` 新增必填 `courseId: string` prop——**Claude 双调用点核实**：mobile :1281、tablet drawer :1300→:1049；必填 prop 漏传 tsc 直接报
- 课程 tutor 建会话传 `{ lessonId: currentLessonId, courseId }`；WebAssistantDrawer 不动（listSessions 自动排除）
- 切课时 sessionId 重置（:890-896），新会话永远拿到当前 lessonId

**测试**：
- API chat.service.spec +5（带上下文写入/lesson 400/course 400/answer 访问 lesson 会话/findFirst 无 lessonId 条件）+ controller.spec +1（DTO 透传）
- Web chatApi.test.ts +4（空 body/title 原样/context 组合）
- Web NotesPanel.test.tsx +3（上述 A-03）

## 验证证据

- Web：`tsc --noEmit` clean；**57 files / 276 tests passed**（v1.8.2 baseline 244，三批净增 +32）
- API：`tsc --noEmit` clean；**588 tests passed**（baseline 582，+6）
- Claude 验收：GO，无阻断项

## 已知限制（Claude 提出，记入 v1.9 后续，不挡发版）

1. **旧数据不回填**：本批之前创建的课程会话 `lessonId=null`，会继续留在全站列表；lessonId 已不可考，接受自然淘汰。
2. **课时删除后会话回浮**：`Lesson onDelete: SetNull`（schema:1567）把 lessonId 置 null 但 scope 仍是 `lesson` → 会话回到全站列表。后续修法：`listSessions` 改按 `scope: general` 过滤（scope 字段正是为此预留）。概率低，删除课时是 admin 低频操作。

## v1.9-alpha.1 三批总账

| 批 | 落地项 | 状态 |
| --- | --- | --- |
| Batch-1 | B-06 Toast 时长 / B-02 login 后开抽屉 / A-01 删 qa tab / A-07 重试按钮 | ✅ ACCEPT |
| Batch-2 | A-10 视频 90% 自动完成 / A-12 mobile CTA sticky / B-03 错误码统一（A-02 判死代码关闭） | ✅ ACCEPT（二轮） |
| Batch-3 | A-03 时间戳跳转 / B-12 触控目标 / B-05 session 上下文 | ✅ ACCEPT |

S 级清单（audit 30 项中可前端独立完成的）已全部扫完：A-01/A-02(关闭)/A-03/A-07/A-10/A-11(原本已完成)/A-12/B-02/B-03/B-04(原本已完成)/B-05/B-06/B-08(原本已完成)/B-09(原本已完成)/B-12 收官。
剩余 M 级（需后端 DTO/迁移/产品决策）：A-04/A-05/A-06/A-08/A-09、B-01(降级为产品决策)/B-10(低价值不做)、C-01~C-09 AI 功能批。

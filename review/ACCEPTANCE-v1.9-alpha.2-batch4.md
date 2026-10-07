# v1.9-alpha.2 Batch-4 验收报告 · 2026-09-13（Claude Code 独立审核 · GO）

> **方法**：DSH 按 Claude batch-4 计划实施 C-01 剩余（RAG lesson-scope）+ 访问控制 + 前缀删除。Claude Code 独立只读验收。两项 P2 当场修复（empty-token gap、access-control 断言），其余 P3 记 backlog。

---

## 最终结论：GO ✅

| 项 | 状态 | 说明 |
| --- | --- | --- |
| RAG lesson-scope（pinned + siblings + 命中合并） | ✅ ACCEPT | 课程 AI 助教的 RAG 现在能基于课时 |
| createSession 访问控制 | ✅ ACCEPT | CourseAccessPolicyService.hasFullContentAccess 把守 |
| 前缀删除 + `lesson` ChatSource 类型 | ✅ ACCEPT | 前端不再"伪上下文" |

C-02（SSE 流式）按 Claude 计划**拆为后续批**：
- **batch-5a**：`AiModelTransport.generateStream` + 4 家 parser spec（后端 only）
- **batch-5b**：endpoint + 前端 EventSource/ReadableStream 消费 + nginx `X-Accel-Buffering: no`

---

## 1. RAG lesson-scope（`rag.service.ts`）

**改动**：
- `SourceType` 加 `'lesson'`
- `retrieve(query, topN = 8, scope?: { lessonId?, courseId? })`
- `searchLessonScope(tokens, scope)`：load lesson with `chapter.courseId` + `content.summary`；pinned hit `hitCount = MAX_SAFE_INTEGER`，snippet = `summary ?? description ?? ''`，URL = `${webBase}/dashboard/learning/${courseId}/lessons/${lessonId}`；兄弟课时同课程 + token 命中排序（最多 10，hitCount > 0）
- 合并顺序：`scopedHits → globalOut`，各自去重，总数 cap topN。无 scope → `scopedHits = []` → 与旧行为完全等同
- **`Promise.allSettled` 兜底**：lesson 查询 reject 时只丢 lesson scope（`results[4]`），全站 4 个 source 仍返回
- **空 token gap 修复**（Claude acceptance 现场修）：单字 query "讲?" → 原版早退返 `[]` → LLM 看到 `(无相关 context)` 且 rule3 要求看 context[1] 不存在。修复：早退改为"空 token 时只跳过 4 个全站 search, searchLessonScope 仍跑"（pinned 不依赖 token 匹配）

**测试**（`rag.service.spec.ts` 新增 5 用例）：
- ✅ pinned zero-match（即使无共同词也置顶）
- ✅ siblings 按 hitCount 排在全站命中之前
- ✅ no-scope 行为等同旧版
- ✅ lesson 查询 reject → 全站仍返回
- ✅ 空 token + scope → 仍返回 pinned

## 2. createSession 访问控制（`chat.service.ts`）

**改动**：
- 构造函数注入 `CourseAccessPolicyService`（必填，不再 `@Optional`）
- `createSession` 签名加 5th `role: UserRole | undefined`
- 解析 `resolvedCourseId`：`courseId ?? lesson?.chapter?.courseId ?? null`
- 课时-课程一致性：`lesson.chapter.courseId !== courseId` → `BadRequestException('课时与课程不匹配')`
- 访问控制：只要带 `lessonId` 或 `courseId` 上下文 → 走 `hasFullContentAccess(subject, {userId, role})`；false → `ForbiddenException('没有该课程的完整内容访问权限')`。未发布/私有非拥有者由 policy 内部抛 `NotFoundException`（404 不泄露）
- ChatModule 导入 `CourseAccessPolicyModule`

**为什么需要此修复（B-05 留下的安全洞）**：RAG 会从 `LessonContent.summary` 拉内容；没有访问控制 → 用户可传任何 paid 课程的 lessonId 拿到 summary。Claude 验收"无越权面"确认无绕路：JWT `role` 从数据库读（`jwt.strategy.ts:31`）而不是 token claim；policy 内部 `assertCanView` 先抛 NotFoundException 把守。

**测试新增/更新**（5 CRUD 用例）：
- ✅ 带 lessonId+courseId → 校验外键 + 写入（role=admin）
- ✅ lessonId 不存在 → 400
- ✅ courseId 不存在 → 400
- ✅ lesson.chapter.courseId ≠ 给定 courseId → 400
- ✅ accessPolicy 拒 → 403，不写库
- ✅ 只传 lessonId → 回填 lesson.chapter.courseId
- ✅ **只传 lessonId → 访问被拒 → 403**（Claude acceptance 现场补）

## 3. 前端改动

- `chatApi.ts`：`ChatSource.type` union 加 `'lesson'`
- `WebAssistantMessage.tsx`：TYPE_META 加 `lesson: { label: '本课时', icon: FileText }`
- `PlatformLearningContainer.tsx`：**删除** `scopedQuestion` 前缀字符串。send 直接传 `question`

**为什么删除前缀**（Claude 三处攻击）：
- `tokenize` 限 5 个 token（`rag.util.ts:52`），前缀会吃掉配额 → 学生问题进不去 RAG
- `answer` 截断 200 字符（`chat.service.ts:197`），长 course title 先砍
- 前缀写入 DB → 历史重看混进消息

现在 session 自带 lessonId/courseId 上下文（B-05）+ 后端 RAG 已对课时置顶 → 前端不需要再伪装上下文。

---

## 验证证据

- API `tsc --noEmit`：clean
- API Jest：**78 suites / 600 tests passed**（v1.8.2 baseline 582；四批净增 +18）
- Web `tsc --noEmit`：clean
- Web Vitest：**57 files / 276 tests passed**
- Claude 验收：GO，三项 ACCEPT

---

## Claude 提出的 P2-P3 后续（不挡发版，记 backlog）

| # | 级别 | 项 | 处理 |
| --- | --- | --- | --- |
| d | P2 | 空 token gap | **已修**（rag.service.ts:55-63） |
| c | P2 | accessPolicy 测试断言太松（只 `toHaveBeenCalled()`） | **已修**（`expect.objectContaining({id, costType})` + `{userId, role}`） |
| a | P3 | pinned hitCount=MAX_SAFE_INTEGER 实际无用（merge 顺序已锁定 pinned 在 index 0） | 后续清理注释（`:152-154`） |
| b | P3 | `rag.service.ts:144`/`184` URL fallback 永不触发（chapter 是 required） | 后续清理 |
| 2 | P3 | `createSession` + pinned lesson lookup 不过滤 `isHidden` lesson | 加 `isHidden: false` 过滤（一个 query 字段） |
| 3 | P3 | 访问控制仅在 `createSession` 检查一次 | 若选课被退款/过期，旧会话继续读 RAG；可在 answer() 加 expiry check 或接受（≤200 字 summary） |
| 4 | P3 | `req.user.role as never` 魔法 cast | 改为 typed `req.user.role: UserRole` |
| 5 | P3 | chat.service.spec.ts:186 测试名 stale "lessonId!=null 时 404" | 改名 |

---

## v1.9-alpha 进展

| 批 | 落地 | 状态 |
| --- | --- | --- |
| alpha.1 batch-1 | B-06 / B-02 / A-01 / A-07 | ✅ |
| alpha.1 batch-2 | A-10 / A-12 / B-03（A-02 关闭） | ✅ |
| alpha.1 batch-3 | A-03 / B-12 / B-05 | ✅ |
| **alpha.2 batch-4** | **C-01 剩余 + 访问控制 + 前缀删除** | ✅ |

S 级全部扫完，A-04/A-05/A-06/A-08/A-09/B-10/C-02~C-09 仍为 backlog（需后端 DTO/migration/传输层/产品决策）。

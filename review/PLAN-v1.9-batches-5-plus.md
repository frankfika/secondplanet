# v1.9 剩余 M 级多批计划 · 2026-10-04（Claude 规划 · 待 DSH 实施）

> **输入**：[CLAUDE-REVIEW-2026-09-13.md](./CLAUDE-REVIEW-2026-09-13.md) §A/§B/§C、[ACCEPTANCE batch-3](./ACCEPTANCE-v1.9-alpha.1-batch3.md)、[ACCEPTANCE batch-4](./ACCEPTANCE-v1.9-alpha.2-batch4.md)。
> **方法**：每条 review 前提都对照当前工作树（含 batch-4 未提交改动）重新核实。review 写于 09-13，有 4 条前提已过时，下文 §0 列出。
> **流程**：每批 = DSH 实施 → Claude 独立只读验收（GO / NO-GO）→ 下一批。

---

## 0. 核实后修正的 review 前提（先读这节）

| 项 | review 原说法 | 实际代码 | 影响 |
| --- | --- | --- | --- |
| **A-04** | 后端 `CompleteLessonResponse` 缺证书字段，需 DTO 改动 | 后端**已经**同步签发并返回 `certificate` + `degreeCertificates`（`progress.service.ts:215-245`），还会发通知（`:224-231`）。缺的是：前端类型 `progressApi.ts:4-9` 没声明这两个字段；`onSuccess`（`PlatformLearningContainer.tsx:1153`）忽略返回值；**课程完成后每次再标课时都会重新返回 `certificate`**（条件只有 `isRewardEligible && isCompleted`），前端无法区分"刚完成" | 从 M 降为 **S**：后端加 1 个布尔字段，前端弹卡片 |
| **C-09** | 平台 budget 耗尽时不回退 BYOK | **BYOK 本来就优先**：gateway `selectCredentials`（`ai-model-gateway.service.ts:146-155`）和 chat `generateForUser`（`chat.service.ts:271-278`）都是"先用户 key、再平台"。budget-disabled 只在 `source === 'platform'` 时抛（`:67`），也就是用户没配 key 时。**真正的缺口**：chat 走 `AiProviderService.generateText`（`common/ai-provider/ai-provider.service.ts:33`），**完全绕过** `aiRuntimeControl` kill switch 和 `platformProviderBudgetDisabled`，`AiBudgetService` 也从未注入 chat | **按原文重写**为"chat 遵守 kill switch / 平台预算开关"（S）。原文所说的 fallback 不用做 |
| **A-09** | iframe 不触发 `onTimeUpdate` → 跨设备同步失效 | 跨设备同步**对 `<video>` 也不存在**：`lastPosition`（`PlatformLearningContainer.tsx:108`）声明了但从未读取；API 没有任何"读回某课时最后位置"的接口（learning-events 只有写入 + `me` 列表 + admin 按课时列表）。另外 CSP `script-src 'self'`（`web/index.html:23` + `deploy/nginx.conf:21`）会**拦截 YouTube `iframe_api` 脚本** | 先补读取侧，再接 YouTube。Bilibili 无公开播放器进度 API → 记为**已知阻塞** |
| **A-05** | 后端 `/courses?sort=similar` 已有，只缺 UI | `sort=similar` **不存在**（courses 模块里搜不到 `similar`）。`reviewsApi.listByCourse/create/markHelpful` 和 `GET/POST /courses/:id/reviews` 确实都在 | 后端要新增 1 个相似课程接口（S） |

其余前提核实无误。

---

## 1. 去重与关闭

| 项 | 结论 | 证据 |
| --- | --- | --- |
| **A-06 ≡ C-03** | **同一项**（都引用 UX-AUDIT C-18 和同一个 controller）。合并为 C-03 | — |
| C-03 范围修正 | 不需要新开 `/admin/ai-operations` 页。`AdminAiPage`（`/admin/ai`，`AdminLayout.tsx:45` "AI 配置"）**已覆盖 provider-config**。缺 4 块：runtime-control、metrics、DLQ、alerts | `ai-operations.controller.ts:26-84` 共 7 个路由 |
| **C-08** | ✅ **确认关闭**。`CreateTutorSessionDto`/`SendTutorMessageDto` 都带 `lessonId`；service 会校验并持久化（`project-tutor.service.ts:58,64`），续用时取 `dto.lessonId ?? session.lessonId`（`:131`） | — |
| **C-04** | ✅ **确认推迟到 v1.10**。lesson-scope RAG（C-01）已在 batch-4 落地，正好是 §D-1 定的 v1.9 范围。embedding 需要向量基础设施，v1.9 不做 | `rag.service.ts` 仍是 `contains` 检索 + lesson scope |
| **B-10** | ❌ **不做（维持 batch-3 结论）**。`components/ui/Drawer.tsx` 是**右侧滑入**抽屉，不是底部弹层，"下滑关闭"手势在语义上不成立；X / 遮罩 / Esc 都已能关闭 | 无 position/bottom 变体 |
| **B-01** | ⚠️ **产品决策，不排进批次**。题目下发时已用 `publicQuestion` 剥离答案（`personal-learning.service.ts:487`）；`correctAnswer` **只在判分之后**返回（`:789`），属于常规的"交卷后揭晓"。只有当**同一份 assessment 允许重做且重做计入 mastery** 时才算泄露 | 需产品确认重做规则。默认：接受现状并关闭 |

---

## 2. 批次总览

```
batch-5a  C-02 传输层 generateStream + batch-4 P3 清理（a/b/2/4/5）  [后端]
   ↓
batch-5b  C-02 SSE endpoint + 前端两处消费                            [全栈]
   ↓
batch-6   C-09'（chat 遵守 kill switch）+ A-08（前置拦截）+ P3-3（每条消息重查访问权限） [全栈]

batch-7   A-05 + A-04 + C-05 课程完成闭环                              [全栈]   ┐
batch-8   C-03 admin AI 运维 tab                                       [前端]   ├ 与 chat 链、彼此之间都无文件交集，可并行
batch-9   C-06 ⌘K 命令                                                 [前端]   ┘
batch-10  A-09 续播位置 + YouTube 进度                                 [全栈]
(blocked) C-07 AI onboarding — 等产品决策（§3.10）
```

chat 链（5a → 5b → 6）必须串行：三批都改 `chat.service.ts` / `chat.controller.ts`。7/8/9/10 不碰 chat 模块。

| 批 | 成本 | 估计（DSH 实施） | 迁移 |
| --- | --- | --- | --- |
| 5a | M | 1.5–2 天 | 无 |
| 5b | M | 2 天 | 无 |
| 6 | S+ | 1 天 | 无 |
| 7 | M | 1.5 天 | 无 |
| 8 | M | 1.5–2 天 | 无 |
| 9 | S+ | 0.5–1 天 | 无 |
| 10 | M | 1.5 天 | 无 |
| C-07 | S / M | 1 天（无迁移方案）/ 2 天（加 `User.learningGoal` 迁移） | 视决策 |

**合计约 11–13 个 DSH 工作日，全部可以不加迁移。**

---

## 3. 各批详述

### 3.1 batch-5a — 传输层流式 + P3 清理（后端 only）

**确认 review 的拆分**：合理。传输层是纯函数级改动，可以只靠 spec 验证，不涉及 HTTP 层和前端。成本 M 确认。

**现状**：`AiModelTransport` 只有 `generate()`（`ai-model-transport.ts:31-33`），使用原生 `fetch`（`:63`）。5 个 provider 对应 **4 种 wire 格式**，所以是"4 家 parser"：

| provider | 流式请求 | 帧格式 | 取文本 |
| --- | --- | --- | --- |
| openai（含 DeepSeek/Qwen/OpenRouter/硅基流动） | body `stream: true` | SSE `data: {...}`，结束 `data: [DONE]` | `choices[0].delta.content` |
| claude、minimax（Anthropic 协议） | body `stream: true` | SSE `event: content_block_delta` | `delta.text` |
| gemini | `:streamGenerateContent?alt=sse` | SSE | `candidates[0].content.parts[*].text` |
| ollama | body `stream: true`（现为 `false`，`:129`） | NDJSON | `message.content`，直到 `done: true` |

**改动**：
1. `AiModelTransport` 加 `generateStream(request): AsyncIterable<string>`（只吐文本增量）。复用现有 per-provider 请求构造（`:92-151`），只翻转 stream 标志 / 换 Gemini 路径。
2. 写 1 个共享的行切分器（`body.pipeThrough(new TextDecoderStream())` 按 `\n` 切），供 SSE 和 NDJSON 共用；每种格式一个 ≤15 行的 `extract(line) → string | null`。不引入新依赖。
3. 超时：首字节超时用现有 `timeoutMs`；之后改成**空闲超时**（每收到一个 chunk 重置 AbortController 计时器）。否则 60s 的长回答会被总时长超时截断。
4. 支持外部 `signal?: AbortSignal`（5b 在客户端断开时要用），和内部超时 controller 合并。
5. `AiProviderService` 加 `generateTextStreamWithCredentials(credentials, prompt, opts, signal)`，作为 `generateTextWithCredentials` 的透传。

**测试**（spec 中 mock `fetch` 返回构造好的 `ReadableStream`）：每种格式 1 个用例，**chunk 边界故意切在 JSON 中间**；加 1 个 `[DONE]`/`done:true` 终止用例、1 个上游非 2xx → 抛错用例、1 个空闲超时用例。

**同批 P3 清理（batch-4 backlog，都是后端小改）**：

| # | 改动 | 位置 |
| --- | --- | --- |
| a | `MAX_SAFE_INTEGER` 的值保留，把 `rag.service.ts:152-154` 的误导注释改成一行"merge 顺序已把 pinned 放在 index 0；此值仅为防御"。`chat.service.ts:325` 的注释同步改 | rag.service / chat.service |
| b | `Lesson.chapter` 是必填关系（`schema.prisma:309`）→ 删掉 `rag.service.ts:142-144` 的 `courseId ?` 三元，以及 `:184` 的 `''` 兜底 | rag.service |
| 2 | `isHidden: false` 加到三处：`createSession` 的课时查询（`chat.service.ts:79-82`，隐藏课时按"不存在"处理 → 400）；`searchLessonScope` 的 pinned 查询；sibling 查询。**sibling 是更大的面**，隐藏课时的标题/描述会进入 RAG context | chat.service / rag.service |
| 4 | `req.user.role as never` → controller 参数标注为 `{ user: { userId: string; role: UserRole } }`（与 `learning-events.controller.ts:57` 同写法），删掉 cast 和 `:40` 的注释 | chat.controller.ts:46 |
| 5 | 测试名改为 `'answer: session 不属于 user 时 404'` | chat.service.spec.ts:186 |

**验收重点**：Claude 会用一个跨帧的 SSE fixture 去打 parser；检查 abort 在 reader 层确实取消了 `fetch`（不能只停止消费）；`isHidden` 过滤要有测试。

---

### 3.2 batch-5b — SSE endpoint + 前端消费（全栈）

**确认 review 的拆分**：合理。成本 M 确认，但 review 漏了 4 个坑，已写进下文：①`[[src:]]` 标记 ②鉴权刷新 ③部分回答的持久化 ④Nginx 不用改。

**后端**：
1. `POST /api/v1/chat/sessions/:id/messages/stream`。`@Sse()` 只支持 GET + Observable，这里要用 `@Res()` 手写：`Content-Type: text/event-stream`、`Cache-Control: no-cache`、**`X-Accel-Buffering: no`**。
2. **Nginx 不用改**：nginx 默认遵守 `X-Accel-Buffering` 响应头，`deploy/nginx.conf` 的 `/api/` 块保持原样。API 没挂 `compression` 中间件（已核实），不会被缓冲。
3. **从 `answer()` 抽出共享前后半段**，不要复制：`prepareTurn()`（校验 session、sanitize、写 user 消息、RAG、拼 prompt）和 `finalizeTurn(raw, hits)`（`extractSources` → 写 assistant 消息）。`answer()` 改成 prepare → `generateForUser` → finalize；stream 版改成 prepare → 流 → finalize。BYOK 选择逻辑同样复用（抽 `resolveCredentials(userId)`）。
4. 事件协议（只有 3 种）：`event: delta {text}`、`event: done {userMessage, assistantMessage, sources}`（结构与现有 `SendMessageResponse` 一致）、`event: error {code, message}`。
5. 客户端断开：`req.on('close')` → abort 传输层。**部分回答**：已累计文本非空就照常 finalize 落库（用户刷新后能看到），为空则走现有清理 user 消息逻辑（`chat.service.ts:237`）。
6. 原有的非流式 `POST .../messages` **保留**（测试和降级用），`@Throttle` 1 req/s 同样加在 stream 路由上。

**前端**：
1. `chatApi.streamMessage(sessionId, content, { onDelta, signal }) → Promise<SendMessageResponse>`。用 `fetch`（axios 不支持流）+ `getAccessToken()`（`api.ts:60`）；遇 401 时调一次 `refreshSession()`（`api.ts:110`）后重试一次。`response.body.getReader()` 按 SSE 切帧，`done` 事件 resolve，`error` 事件 reject，reject 的错误形状要兼容 `friendlySendError`（B-03）。
2. **`[[src:...]]` 标记**：LLM 原文里内嵌引用标记（`chat.service.ts:382` 在最终结果里剥离）。流式渲染时要用同一个正则剥掉，**还要藏住尾部未闭合的 `[[src`**。收到 `done` 后用服务端返回的 `cleanText` 替换全文。
3. 两个调用点都改用流式：`WebAssistantDrawer.tsx:175` 和 `PlatformLearningContainer.tsx:929`（`AiAssistant`）。组件卸载 / 切课时 → `abort()`。
4. 不做 EventSource（只支持 GET，且不能带 Authorization header），也不做非流式自动降级。即使代理缓冲了，流也只是变成"一次性到达"，功能不坏。

**测试**：API spec 覆盖 delta→done、中途 abort 有部分文本 → 落库、abort 无文本 → 清理 user 消息、provider 抛错 → `error` 事件。Web 覆盖 SSE 切帧（跨 chunk）、标记剥离（含尾部半截）、401 刷新重试一次。

**部署验证项（验收时必须做）**：生产 `www.secondplanet.cc` 前面如果有腾讯云 CDN/EdgeOne 回源 `/api`，要确认它不缓冲 `text/event-stream`。上线后用 `curl -N` 打一次 stream 端点，确认增量到达。

---

### 3.3 batch-6 — chat AI 闸门：C-09'（重写）+ A-08 + P3-3

**C-09'（替代原 C-09）**：让 chat 和课程生成网关遵守同一套运行时开关。
- 抽 `assertChatAllowed(userId)`：先确定凭据来源（BYOK / platform）；如果是 platform 且 `aiRuntimeControl.platformProviderBudgetDisabled`，抛 `429 AI_PLATFORM_BUDGET_DISABLED`（与 `ai-model-gateway.service.ts:67-68` 同码）。不配 key 时抛 `503 AI_PROVIDER_NOT_CONFIGURED`。
- `answer()` 和 stream 都要调用（stream 在写 SSE 头之前调，保证错误还能以普通 HTTP 状态码返回）。
- `personalCoursesDisabled` **不**用于 chat。它是个人课程功能的开关，不是全站 AI 的开关。
- **不做** "BYOK key 失效时回退到平台"。那样会在用户不知情的情况下花平台的钱。
- `friendlySendError` 补两个码的文案。

**A-08 前置拦截**：
- `GET /api/v1/chat/capabilities` → `{ enabled: boolean, reason?: 'NOT_CONFIGURED' | 'BUDGET_DISABLED' }`，内部复用 `assertChatAllowed` 的判断（同一函数，返回值形式）。需登录，chat controller 本来就要求登录。
- 前端一个 `useChatCapability()`（react-query，`staleTime` 60s）；两处输入框 `disabled` + placeholder 改"AI 助教暂未启用"。

**P3-3 访问权限重查**（batch-4 backlog #3）：**做，不接受这个限制**。安全路径，代价只有每条消息多 1 次查询，而 chat 已经限流 1/s。`answer()`/stream 在 session 带 `courseId` 时重调 `hasFullContentAccess`，拒绝 → 403。controller 需要把 `role` 传进 `answer`。

**测试**：budget 关 + 无 BYOK → 429；budget 关 + 有 BYOK → 放行；退款后旧 session → 403；capabilities 三种状态。

---

### 3.4 batch-7 — 课程完成闭环：A-05 + A-04 + C-05

**顺序**：先做 A-05 的相似课程接口，C-05 要复用它。

**A-05（M → 实际约 S+S）**：
- 后端：`GET /api/v1/courses/:id/similar?limit=4`。同 category 或 tag 有交集、已发布、排除自己，按 tag 交集数 + 评分排序。用 Prisma 查询，不做向量。公开接口（课程详情页访客也能看）。
- 前端：`CourseDetailPage.tsx:147` 的 tab union 加 `'reviews'`，渲染 `ReviewsSection`，用 `reviewsApi.listByCourse/create/markHelpful`，发评资格以后端校验为准。tags footer 上方加 `SimilarCourses`，复用现有课程卡片组件。

**A-04（S）**：
- 后端：返回值加 `courseJustCompleted: boolean = isRewardEligible && isFirstCompletion && courseProgress.isCompleted`（`progress.service.ts`，与 `:224` 的通知条件一致）。改共享类型（如果在 shared-types 里）。
- 前端：`CompleteLessonResponse` 补 `certificate`、`degreeCertificates`、`courseJustCompleted`；`onSuccess(data)` 在 `courseJustCompleted` 时弹完成卡片。A-10 的 90% 自动完成走同一个 mutation，自动覆盖。

**C-05（M → S，不用 LLM）**：
- 完成卡片文案用**模板**："恭喜完成《X》，这是你的第 N 张证书"。N 来自现有证书列表接口的 count；查看证书链接用 `certificate.id`；学位证书有就一并列出；"下一步"展示 `similar` 接口的前 2 门课。
- **不做** review 设想的 `getLearningRecommendation` + AI 生成祝贺。这个函数并不存在；为一条祝贺语多付一次 LLM 调用的延迟和费用，换不到更多信息。真要做个性化，等 C-07 有了学习目标数据再说。

**测试**：`courseJustCompleted` 的 3 个分支（首次完成最后一课 / 已完成后重标 / ai_personal 课程）；similar 排除自身 + 只返回已发布；卡片只在 `courseJustCompleted` 时出现。

---

### 3.5 batch-8 — C-03 admin AI 运维（前端 only，可并行）

- **在现有 `AdminAiPage` 内加 tab**，不新开路由：`配置`（现有内容原样移入）/ `运行开关` / `指标` / `DLQ` / `告警`。
- **运行开关**：`GET /admin/ai-operations/runtime-control` + 两个 `PATCH`（`:70`、`:84`），请求带当前版本做 CAS；遇 409 `AI_RUNTIME_CONTROL_STALE` → toast "已被他人修改" + refetch。关闭前用 `confirm` 二次确认。
- **指标**：`GET /metrics?windowMinutes=`，用 60 / 1440 两档切换 + 数字卡片。不画图，YAGNI。
- **DLQ**：`GET /dlq`（cursor 分页）+ 每行 `POST /dlq/:jobId/replay`（202）。
- **告警**：按钮 `POST /alerts/evaluate`，结果原样列出。
- review 说的 `aiCourseCapability.tsx` 里的 kill-switch 组件，侦察时没找到可复用的 → 直接写。
- **验收退出条件**（来自 review §E）：SRE 能只用 UI 完成 kill switch 开关（不再靠 SQL）。

---

### 3.6 batch-9 — C-06 ⌘K 命令（前端 only，可并行）

现状：`CommandPalette.tsx`（492 行）只有搜索 + 最近 5 条搜索历史（B-08 已完成）+ CMS 热搜。
- 加一个静态 `COMMANDS` 数组：`{ id, label, keywords, roles?, run: (navigate) => void }`。普通用户：我的学习 / 证书 / 订单 / 新建 AI 课程 / 切换深色模式。admin：每个 admin 页 + "AI 运行开关"（深链到 batch-8 的 tab）。
- 输入 `>` 前缀只显示命令；无前缀时命令和搜索结果混排，命令放在顶部分组。复用现有键盘导航。
- **不做**命令注册 schema / 插件化，也不在 ⌘K 里直接执行 mutation（例如开关 kill switch）。高危操作只导航到对应页面，由页面上的确认框兜底。
- 这里的数组就是 review §D-2 "AI Action 协议"的替代方案，满足退出条件"⌘K 命令可执行"。

---

### 3.7 batch-10 — A-09 续播位置 + YouTube 进度

1. **读取侧（先做，`<video>` 立刻受益）**：`GET /api/v1/learning-events/me/lessons/:lessonId/position` → `{ positionSec | null }`，取该用户该课时最近一条带 `positionSec` 的事件。现有 `@@index([userId, createdAt])` 够用，不加索引、不加迁移。前端：`onLoadedMetadata` 时如果 `position > 5 && position < duration*0.95` 就 seek，并 toast"已从 X:XX 继续"。
2. **YouTube**：CSP 拦 `iframe_api` 脚本，**默认方案是不放宽 CSP**，用 postMessage 协议：`normalizeEmbeddedVideoUrl` 给 YouTube 加上 `enablejsapi=1&origin=<location.origin>`；iframe `onLoad` 后发 `{"event":"listening"}`；监听 `message` 事件（校验 `origin === 'https://www.youtube.com'`）里的 `infoDelivery.currentTime`，每 5s 推入现有 `eventBufferRef`。现有 buffer 已处理 `visibilitychange`/`pagehide`/`sendBeacon`（`learningEventsApi.ts:120-169`）。续播：URL 加 `start=<sec>`。顺带让 A-10 的 90% 自动完成也作用于 YouTube（`infoDelivery.duration`）。
   - 代码里要标注：`// ponytail: 依赖 YouTube 未文档化的 postMessage 协议；若失效，改为在 script-src 放行 https://www.youtube.com 后用官方 iframe_api`
3. **Bilibili**：⛔ **阻塞，无解**。`player.bilibili.com` 没有对外的进度 API / postMessage 协议。记为已知限制：B 站课时不同步进度，只能手动标完成。
4. **决策点**：如果产品更想要官方 API，就需要同时改 `index.html:23` 和 `nginx.conf:21` 两处 CSP。这是安全面变更，要用户拍板。

---

### 3.8 C-07 AI onboarding — ⛔ 等产品决策

review 方案要加 `User.learningGoal` 字段 + 迁移。现有能力已覆盖大半：`CourseQuestionComposer` 的提交会创建 `LearningProject`，而 `LearningProject` 本身就带 `learningGoal`（`schema.prisma:1281`）。

- **方案 A（推荐，S，无迁移）**：注册成功后跳 `/ai-courses/new?onboarding=1`，顶部一行"告诉 AI 你想学什么"，可跳过。"个性化首页"条件 = 用户名下有 `LearningProject`，学习首页已有项目卡片就足够。
- **方案 B（M，需迁移）**：独立的 `User.learningGoal`，学习目标与具体项目解耦，供 C-05 / 推荐使用。只有在产品明确要"不建课也存目标"时才选 B。

**需要你决定 A 或 B，然后排为 batch-11。**

---

## 4. 全量账本（§A/§B/§C 每一项的终态）

| 项 | 终态 |
| --- | --- |
| A-01 A-02 A-03 A-07 A-10 A-11 A-12 | ✅ batch-1~3（A-02 关闭，A-11 原本已完成） |
| A-04 | batch-7 |
| A-05 | batch-7 |
| A-06 | = C-03 → batch-8 |
| A-08 | batch-6 |
| A-09 | batch-10（Bilibili 已知阻塞） |
| B-01 | 产品决策；默认接受现状并关闭（§1） |
| B-02~B-09 B-11 B-12 | ✅ 已完成（B-04/B-08/B-09 原本已完成） |
| B-10 | ❌ 不做（右侧抽屉） |
| C-01 | ✅ batch-3/4 |
| C-02 | batch-5a + 5b |
| C-03 | batch-8 |
| C-04 | → v1.10 |
| C-05 | batch-7（模板化，不用 LLM） |
| C-06 | batch-9 |
| C-07 | ⛔ 等决策 → batch-11 |
| C-08 | ✅ 已关闭（核实） |
| C-09 | 重写为 C-09' → batch-6 |
| batch-4 P3 a/b/2/4/5 | batch-5a |
| batch-4 P3 #3 | batch-6（做，不接受限制） |

## 5. 需要用户拍板的 3 件事

1. **C-07**：方案 A（无迁移）还是方案 B（`User.learningGoal` 迁移）？
2. **A-09 YouTube**：postMessage（默认，不动 CSP）还是放宽 CSP 用官方 `iframe_api`？
3. **B-01**：同一份 assessment 能否重做并计入 mastery？不能 → 关闭；能 → 判分后不再返回 `correctAnswer`（S，可塞进任意批）。

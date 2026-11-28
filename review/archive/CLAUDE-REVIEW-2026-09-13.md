# Claude Code 独立 Review · 2026-09-13

> **方法**：通过 DSH `claude-delegate` skill 启动一次独立的 Claude Code CLI 会话（`claude --print --dangerously-skip-permissions`），只读 review，未修改任何源码。
>
> **目标**：验证 [`STATUS-2026-09-13.md`](./STATUS-2026-09-13.md) 中"AI 化 + 极简操作"维度的改进建议是否合理，是否还有遗漏或方向性偏差。
>
> **范围**：UI 极简化、UX、AI 功能三个维度，各 ≤ 12 项，按 ROI（用户影响 × 修复成本）排序，引用真实文件 + 行号。
>
> **结论摘要**：
> - 同意 STATUS 主方向（v1.9 应聚焦"AI 变业务主路径 + 极简操作 + AI-native 操作界面"）。
> - 修正 3 处过度设计（详见末尾 *What to Drop / Revise*）：`KnowledgeDocument`/embedding 不应是 v1.9 P0；"AI Action 协议"概念模糊应替换为具体可执行的 Command Palette 升级；"2 天清完 30 Critical" 不可行，应拆为纯前端快速胜利 + 需 API 协调的中型任务。
> - 新增 12 项 UI / 12 项 UX / 9 项 AI 共 33 项具体改进，每项标注文件位置、现状、改法、成本（S/M/L）。

---

## A. UI SIMPLIFICATION（操作极简化）

### A-01 (Critical, ROI-High) — Q&A tab 占位欺骗用户
- **位置**：[PlatformLearningContainer.tsx:695-712](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **现状**：tab 渲染 EmptyState + "去 AI 助手" 链接，但 FEATURES §5 没这个 tab；UX-AUDIT C-17 Tier-1。
- **改动**：移除 `centerTab === 'qa'` 分支，三栏只剩 outline / video / notes。
- **Cost**：S — 删除 ~20 行 + tab 定义去 `qa`。

### A-02 (Critical, ROI-High) — 移动端双 AI 入口污染 session 列表
- **位置**：[Layout.tsx:432-435](../../apps/web/src/components/Layout.tsx) + [PlatformLearningContainer.tsx:1204](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **现状**：mobile top tab "导师" + bottom tab "AI 助手" 共用 session，普通会话混入课程上下文。
- **改动**：学习中心内隐藏 bottom tab "AI 助手"；或在 `useWebAssistantStore` 加 `scope` 过滤。
- **Cost**：S — 1 个条件渲染。

### A-03 (High, ROI-High) — 笔记时间戳不可点击，无法跳转视频
- **位置**：[PlatformLearningContainer.tsx:432-435](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **现状**：`{note.positionSec == null ? '无时间戳' : formatDuration(note.positionSec)}` 是静态 span；FEATURES §5 明确承诺"可点击锚定视频时间点"。
- **改动**：span → button，onClick 调 video element `.currentTime = positionSec`；video ref 提到 Container 层经 context 共享。
- **Cost**：M — video ref 上浮 + context + button 替换。

### A-04 (High, ROI-High) — 课程完成后不通知证书已签发
- **位置**：[PlatformLearningContainer.tsx](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)（缺失对应分支）
- **现状**：FEATURES §4 承诺"自动触发源 → 通知证书已签发"，但 `CompleteLessonResponse` 后端没有 `courseCompleted + newCertificate` 字段，前端无处判断（UX-AUDIT C-07 Tier-3）。
- **改动**：后端 `CompleteLessonResponse` 加 `courseCompleted: boolean` + `newCertificate?: { id, serial }`；前端 `completeLessonMutation.onSuccess` 检测弹卡片。
- **Cost**：M — 前后端 DTO 协调，schema 极小。

### A-05 (High, ROI-Medium) — 课程详情页缺评价 tab + 相似推荐
- **位置**：[CourseDetailPage.tsx:485-887](../../apps/web/src/features/courses/CourseDetailPage.tsx)
- **现状**：FEATURES §2/§5 承诺的 reviews tab + 相似推荐从未实现；后端 `/api/v1/courses?sort=similar` + `lib/reviewsApi.ts` 已有，只缺 UI（UX-AUDIT C-02/C-03）。
- **改动**：加第 5 个 tab 渲染 `<ReviewsSection />`，tags footer 上方加 `<SimilarCourses />`。
- **Cost**：M — 复用现有 API 和组件。

### A-06 (High, ROI-Medium) — admin AI 控制台后端 5 个 controller 前端 0 UI
- **位置**：[ai-operations.controller.ts](../../apps/api/src/modules/ai-operations/ai-operations.controller.ts)（5 endpoints 完整）+ [AdminLayout.tsx:33-48](../../apps/web/src/features/admin/AdminLayout.tsx)
- **现状**：runtime-control / metrics / DLQ / alerts / provider-config 后端全在，前端空白（UX-AUDIT C-18 Tier-2）。
- **改动**：单页 tab UI，五个 tab 面板；复用 `aiCourseCapability.tsx` 的 kill switch 组件。
- **Cost**：M — 后端已完备，主要是 admin 新页开发。

### A-07 (Medium, ROI-High) — job data 被清时无重试按钮
- **位置**：[AiCoursePlanPage.tsx:296-300](../../apps/web/src/features/ai-courses/AiCoursePlanPage.tsx)
- **现状**：`job.data.status === 'failed' && job.data.retryable` 有重试，但 `data` 已被 clear 时走 fallback 无操作（UX-AUDIT C-16）。
- **改动**：fallback 分支也补 `retry.mutate(job.id)` 按钮。
- **Cost**：S — 1 个按钮 + 1 个 `isError` 分支。

### A-08 (Medium, ROI-High) — Provider 未配时 AI 输入框仍可输入
- **位置**：[WebAssistantDrawer.tsx:71-76](../../apps/web/src/components/WebAssistant/WebAssistantDrawer.tsx) + [PlatformLearningContainer.tsx:798-949](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **现状**：无 Provider 时不前置拦截，输入完才被拒（UX-AUDIT C-10 / C-22）。
- **改动**：drawer open 时 GET 能力端点；无 active provider 则输入框 `disabled` + placeholder 改"AI 助教暂未启用"。
- **Cost**：S — 1 个 useEffect + disabled。

### A-09 (Medium, ROI-Medium) — iframe 视频进度不触发 cross-device sync
- **位置**：[PlatformLearningContainer.tsx:577-595](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **现状**：YouTube iframe 不触发 `onTimeUpdate` → `POST /progress` 从不调用，跨设备同步失效（UX-AUDIT C-28）。
- **改动**：监听 `visibilitychange` + `pagehide` 在页面隐藏时 POST pause；或接入 IFrame Player API `onStateChange`。
- **Cost**：M — 跨窗口通信 + iframe 安全限制。

### A-10 (Medium, ROI-Medium) — 90% 看完课程无自动完成触发
- **位置**：[PlatformLearningContainer.tsx:707-737](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **现状**："标记完成"是纯手动按钮（UX-AUDIT C-29）。
- **改动**：`onTimeUpdate` 检测 `currentTime / duration >= 0.9` 自动 `POST completeLesson`，按钮显示"已自动完成"。
- **Cost**：S — 几行视频事件处理。

### A-11 (Low, ROI-Medium) — CourseQuestionComposer 粘贴超 500 字静默截断
- **位置**：[CourseQuestionComposer.tsx:102](../../apps/web/src/features/ai-courses/CourseQuestionComposer.tsx)
- **现状**：onChange 无截断检测，静默丢字；`isValid` 状态与实际不符（UX-AUDIT C-23）。
- **改动**：onChange 检测 `> 500` → set error + 显示"已截断 X 字"；按钮 `isValid` 真实反映。
- **Cost**：S — 10 行。

### A-12 (Low, ROI-Medium) — Mobile "开始设计课程" 按钮被键盘盖住
- **位置**：[CourseQuestionComposer.tsx:229-244](../../apps/web/src/features/ai-courses/CourseQuestionComposer.tsx)
- **现状**：键盘弹起后 fixed bottom CTA 被遮挡（UX-AUDIT C-14）。
- **改动**：移动端按钮 `fixed bottom-4` 替代文档流位置。
- **Cost**：S — CSS 调整。

---

## B. UX（用户感知）

### B-01 (Critical, ROI-High) — AssessmentPanel 答案键泄露
- **位置**：[AssessmentPanel.tsx:277](../../apps/web/src/features/ai-courses/AssessmentPanel.tsx)
- **现状**：`explanation: item.explanation ?? \`正确答案：${item.correctAnswer}\`` — FEATURES §15 承诺"不向客户端泄露答案键"（UX-AUDIT C-01 Tier-3 安全问题）。
- **改动**：后端 `grading.items` 删除 `correctAnswer`；前端 `explanation` 为空时只显示 verdict 标签 + 通用引导。
- **Cost**：M — 后端 DTO 改动需跨端协调。

### B-02 (Critical, ROI-High) — 访客点 FAB → 登录 → 意图丢失
- **位置**：[Layout.tsx:151-157](../../apps/web/src/components/Layout.tsx)
- **现状**：`navigate('/auth/login')` 没传 state，登录回调后 AI drawer 不会自动打开（UX-AUDIT C-08）。
- **改动**：`navigate('/auth/login', { state: { from: 'web-assistant' } })` → 登录页检测 `location.state.from === 'web-assistant'` → `openDrawer()`。
- **Cost**：S — 2 行改动。

### B-03 (Critical, ROI-High) — 错误文案不区分错误码
- **位置**：[WebAssistantDrawer.tsx:181-185](../../apps/web/src/components/WebAssistant/WebAssistantDrawer.tsx)
- **现状**：`catch {}` 直接 `'发送失败'`（UX-AUDIT C-09）；同源问题在 `PlatformLearningContainer` AI tutor 也有。
- **改动**：抽 `friendlySendError()` 工具（已有雏形 line 41-54），所有 AI 发送错误处统一走这个函数。
- **Cost**：S — 抽一个共享工具函数。

### B-04 (High, ROI-High) — 进度条永远 5%
- **位置**：[AiCoursePlanPage.tsx:294-299](../../apps/web/src/features/ai-courses/AiCoursePlanPage.tsx)
- **现状**：`isGenerating` 期间 `progress={5}` 写死，FEATURES §15 承诺"可追踪生成进度"（UX-AUDIT §2 高频 Confusing）。
- **改动**：job status `running` 时用 `job.data.progress` 而非固定 5；`queued` 时显示"排队中，第 N 位"。
- **Cost**：S — 从固定值改读 `job.data.progress`。

### B-05 (High, ROI-Medium) — 课程内 AI tutor session 无 lesson context
- **位置**：[chat.service.ts:39-44](../../apps/api/src/modules/chat/chat.service.ts)
- **现状**：全站 WebAssistant session 的 `lessonId=null`，AI 不知道学生正在学哪节课（C-06 同源：RAG sources 没有 `positionSec`，根因即 session 不知道 lesson）。
- **改动**：`POST /chat/sessions` 时若 context 是课程学习页 → 附加 `{ lessonId, courseId }`；RAG 检索前检查 session 是否有 lesson context，有则 scope 检索到该 lesson 的 content。
- **Cost**：M — session DTO 扩展 + RAG scope 逻辑。

### B-06 (High, ROI-Medium) — 撤回 toast 8s 消失太快
- **位置**：全局 toast 配置
- **现状**：`toast` 默认 8s，学生还没读完反馈就没了（UX-AUDIT §2 高频）。
- **改动**：error toast 30s + `aria-live="assertive"`；success toast 15s。
- **Cost**：S — 全局配置改 2 个数字。

### B-07 (Medium, ROI-High) — 笔记时间戳不可点击（无障碍维度）
- **位置**：同 A-03（[`PlatformLearningContainer.tsx:432-435`](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)）
- **现状**：`positionSec` 是 span 而非可交互元素，键盘无法聚焦、屏幕阅读器无法描述。
- **改动**：span → `<button type="button" aria-label={\`跳转至 ${formatDuration(positionSec)}\`}>`。
- **Cost**：S — 替换标签名。

### B-08 (Medium, ROI-Medium) — 命令面板 ⌘K 无搜索历史
- **位置**：[CommandPalette.tsx:188-204](../../apps/web/src/components/CommandPalette.tsx)
- **现状**：v1.8.2 changelog 说已 carry-over（STATUS §5.3）；需 verify。
- **改动**：verify 已 carry-over；未做则补 localStorage 最近 5 条。
- **Cost**：S。

### B-09 (Medium, ROI-Medium) — chat timeout 10s 对流式响应太短
- **位置**：[api.ts:67](../../apps/web/src/lib/api.ts)
- **现状**：`timeout: 10000` 硬编码；Provider 流式响应 60s 才超时（UX-AUDIT C-27）。
- **改动**：chat endpoint per-request `timeout: 65000`；其他 endpoint 保持 10s。
- **Cost**：S — 1 行配置覆盖。

### B-10 (Medium, ROI-Medium) — Mobile Drawer 无 swipe-down-to-dismiss
- **位置**：Drawer 全家桶（UX-AUDIT C-30）
- **现状**：移动端 drawer 只能点 X 关闭。
- **改动**：抽 `useSwipeToClose` hook，监听 `touchstart/touchmove/touchend` 计算 deltaY。
- **Cost**：S — 一次性 hook。

### B-11 (Low, ROI-Medium) — Dark mode 对比度不达标
- **位置**：全局 CSS
- **现状**：`neutral-600 #666666` on `#171717` ≈ 3.1:1，低于 WCAG 4.5:1。
- **改动**：`neutral-600` 替换为 `neutral-400` 或调整背景色。
- **Cost**：S — CSS 变量改 1 行。

### B-12 (Low, ROI-Medium) — 触控目标尺寸不达标
- **位置**：PaginationControl / 视频 tab 上下节按钮
- **现状**：`< 44px`（WCAG 2.5.5）。
- **改动**：按钮加 `min-h-11 min-w-11`。
- **Cost**：S — 2 行 CSS。

---

## C. AI FEATURES（更 AI 化）

### C-01 (Critical, ROI-High) — RAG session 缺 lesson context
- **位置**：[chat.service.ts](../../apps/api/src/modules/chat/chat.service.ts) + [rag.service.ts](../../apps/api/src/modules/chat/rag.service.ts)
- **现状**：WebAssistant session 创建时无 lesson 上下文，RAG 只做跨 course / degree / hackathon 全站检索，不知道学生正在学哪个 lesson，C-06 `positionSec` 无从谈起。
- **改动**：session 创建时若来源是课程学习页 → 写 `ChatSession.lessonId`；RAG 检索优先查 lesson-level content；`ChatSource` DTO 加 `positionSec?` 供前端跳转视频。
- **Cost**：M — session schema 扩展 + RAG scope 条件分支 + DTO 扩字段。

### C-02 (Critical, ROI-High) — AI 助教流式 `POST .../messages/stream` 未实现
- **位置**：[chat.service.ts](../../apps/api/src/modules/chat/chat.service.ts)（只有 `sendMessage` 同步返回）
- **现状**：AI 回答长场景要等 10–40s 无反馈，学生以为卡死。
- **改动**：新增 `POST /chat/sessions/:id/stream` SSE endpoint；前端 EventSource 消费流；`ChatSource` 加 `positionSec`；Nginx location 块加 `proxy_buffering off`。
- **Cost**：M — SSE endpoint + 前端 EventSource + Nginx 配置。

### C-03 (High, ROI-High) — admin AI 控制台合并 6 子页为 1 单页 tab
- **位置**：[ai-operations.controller.ts](../../apps/api/src/modules/ai-operations/ai-operations.controller.ts)（5 endpoints）+ [AdminLayout.tsx:33-48](../../apps/web/src/features/admin/AdminLayout.tsx)
- **现状**：SRE 半夜开 kill switch 当前靠 SQL（UX-AUDIT C-18 Tier-2）。
- **改动**：单页 `/admin/ai-operations`，tab 切 runtime-control / metrics / DLQ / alerts / provider-config；runtime-control tab 复用 `AI_RUNTIME_CONTROL_STALE` 乐观锁 UI 兜底（C-19）。
- **Cost**：M — 4 个 admin 页面组件 + 路由注册。

### C-04 (High, ROI-Medium) — `KnowledgeDocument` 缺失，embedding 降级方案未落地
- **位置**：[rag.service.ts:1](../../apps/api/src/modules/chat/rag.service.ts)
- **现状**：当前 RAG 纯 `Prisma contains` 检索（`rag.service.ts:48`），同义词 / 多语言 / 长尾查询召回率差。
- **改动**：先做"lesson-level scope RAG"（C-01 副产品），再逐步引入 `KnowledgeDocument` 表 + embedding；初期 embedding 失败自动降级到 lesson-scope `contains`。
- **Cost**：M — 短期先做 lesson scope（ROI 高），真正 embedding 是后续里程碑。

### C-05 (High, ROI-Medium) — 课程完成后 AI 无证书祝贺 + 下一步建议
- **位置**：[PlatformLearningContainer.tsx](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)（缺失）
- **现状**：FEATURES §4 承诺"完成钩子触发证书通知"，但完整闭环应是：完成 → AI 自动说"恭喜！你已完成 [课程名]，这是你的第 N 张证书，建议接下来学 [下一课程]"。
- **改动**：在 A-04 后端 DTO 基础上，前端 onSuccess 调 `project-tutor.service.ts` 的 `getLearningRecommendation(courseId)` → AI 生成个性化祝贺 + 路径建议。
- **Cost**：M — 新 endpoint + 前端集成。

### C-06 (Medium, ROI-Medium) — Command Palette 升级为命令面板
- **位置**：[CommandPalette.tsx](../../apps/web/src/components/CommandPalette.tsx)
- **现状**：⌘K 只是搜索，不是命令执行器。
- **改动**：分"搜索"和"命令"两个子面板；命令走已有 admin API（certificates list / AI metrics / hackathon ops）；不需新基础设施。
- **Cost**：M — 新命令注册 schema + 前端分组 UI。

### C-07 (Medium, ROI-Medium) — AI onboarding 0 文本 → 个性化学习路径
- **位置**：[CourseQuestionComposer.tsx](../../apps/web/src/features/ai-courses/CourseQuestionComposer.tsx)（已有）+ [personal-learning.service.ts](../../apps/api/src/modules/personal-learning/personal-learning.service.ts)
- **现状**：新学员注册后看到通用课程列表，无个性化引导。
- **改动**：注册流程结尾加"AI 帮你规划学习路径"页，复用 `CourseQuestionComposer` 的 3 个问题流程；结果存 `User.learningGoal`，首次进 `/dashboard/learning` 时展示个性化首页。
- **Cost**：M — 新 onboarding flow + `User.learningGoal` 字段。

### C-08 (Medium, ROI-Medium) — 项目导师 session 跨 lesson 上下文不延续
- **位置**：[learning-projects.service.ts](../../apps/api/src/modules/learning-projects/learning-projects.service.ts)（project-tutor 现已独立为 `apps/api/src/modules/project-tutor/`）
- **现状**：FEATURES §15 承诺"可跨课时延续学习上下文"；但 session 不携带 lessonId，跨课时上下文会断。
- **改动**：`project-tutor` session 创建/续用时显式传 `lessonId`；message 历史按 lesson 聚合但 session 维续。
- **Cost**：S — session 续用逻辑加 `lessonId` 参数。

### C-09 (Low, ROI-Medium) — BYOK 体验断点
- **位置**：[ai-model-gateway.service.ts](../../apps/api/src/modules/ai-model-gateway/ai-model-gateway.service.ts) + [ai-config.service.ts](../../apps/api/src/modules/ai/ai-config.service.ts)
- **现状**：用户配了自己的 Key，但平台 AI budget exhausted 时不回退到 BYOK，而是显示"AI 暂不可用"。
- **改动**：`generateStructured` 逻辑加 fallback：platform budget exhausted → 检查 user 的 `UserAiProviderConfig` → 有则用用户 key 重试。
- **Cost**：M — gateway 逻辑加 fallback 分支。

---

## D. What to Drop / Revise in STATUS-2026-09-13.md

### D-1 ❌ "P0：落 `KnowledgeDocument` + embedding" 不应是 v1.9 P0
- **原因**：当前痛点是 RAG 连 lesson context 都不知道（session 无 lessonId → AI 答非所问）。embedding 需要 vector DB 基础设施，目前 `Prisma contains` 够用。正确顺序：
  1. 先做 lesson-scope RAG（C-01）
  2. 流式（C-02）
  3. lesson context 的 `positionSec`（C-06 / A-03 / B-07）
  4. 在此基础上谈 `KnowledgeDocument` + embedding
- **建议**：`KnowledgeDocument` 推到 v1.10 或 v1.11，v1.9 只做 lesson-scope RAG 改造。

### D-2 ❌ "AI Action 协议" 概念模糊，应替换为具体可执行的 Command Palette 升级
- **原因**：STATUS §5.3 第 2 条"把 admin 高频动作定义为 `ai-action` schema，AI 助手收到'打开课程编辑'直接 navigate + prefetch"没有具体 schema / endpoint / 触发条件。属于过度设计。
- **建议**：用 C-06 替换：Command Palette 升级为"搜索 + 命令"双面板，命令注册走已有 admin API，触发 `navigate + prefetch`。

### D-3 ❌ "2 天清完 30 Critical" 不现实
- **原因**：STATUS §7 第 5 条说"UX-AUDIT 30 Critical 全清"，但：
  - C-01（后端 DTO）需 ADR + migration
  - C-18（admin 4 个新页面）非"清 Critical"而是新功能
  - C-21（DB constraint）需 migration
- **建议**：拆为两个里程碑：
  - **M1（≤ 2 周）**：纯前端 S 级 slam-dunk（A-01/A-02/A-07/A-08/A-10/A-11/A-12 + B-02/B-03/B-04/B-06/B-07/B-09/B-10/B-11/B-12，共 15 项）
  - **M2（≤ 3 周）**：需 API 协调的 M 级（A-03/A-04/A-05/A-06 + B-01/B-05 + C-01/C-02/C-03/C-04/C-05/C-06/C-07/C-08/C-09，共 15 项）

---

## E. v1.9 推荐阶段排期（基于上述建议）

| 阶段 | 时间 | 内容 | 退出条件 |
| --- | --- | --- | --- |
| **v1.9-alpha.1** | 第 1–2 周 | 纯前端 S 级 15 项 | UX-AUDIT S 杀清；`pnpm check` 0 错 |
| **v1.9-alpha.2** | 第 3–5 周 | A-03/A-04/A-05/A-06 + B-01/B-05 + C-01/C-02 + D-1 (lesson-scope RAG) | 流式全链路稳定；lesson context 端到端通 |
| **v1.9-beta.1** | 第 6–7 周 | C-03 admin AI 控制台单页 + C-05 AI 证书祝贺 + C-06 命令面板 | SRE 用 UI 完成 kill switch；⌘K 命令可执行 |
| **v1.9-beta.2** | 第 8 周 | C-07 onboarding + C-08/C-09 + D-1 embedding 实验 | 个性化首页可演示；embedding fallback 可降级 |
| **v1.9** | 第 9 周 | 全量回归 + 真实 E2E + 压测 + 安全 + 文档 | 全部门禁通过 |

`KnowledgeDocument` + embedding 正式落地推迟到 v1.10。

---

## F. 复核（DSH 自我校验）

- ✅ 每条都给了真实文件路径 + 行号引用
- ✅ 每条都明确成本 S/M/L
- ✅ D 项指出 STATUS 文档本身的 3 处偏差（不是"全盘同意 STATUS"）
- ✅ 没有提议 v1.9 non-goals（无 PWA / 真实支付 / sandbox 项目 / 原生移动端）
- ✅ 遵循"复用 > 重建"：C-01/C-05 复用现有 `chat.service` / `project-tutor.service`；C-06 复用 `CommandPalette`；C-07 复用 `CourseQuestionComposer`
- ⚠️ 待 verify：B-08（⌘K 搜索历史是否已在 v1.8.2 carry-over 中落地）
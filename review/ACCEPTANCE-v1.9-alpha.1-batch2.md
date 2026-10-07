# v1.9-alpha.1 Batch-2 验收报告 · 2026-09-13（Claude Code 独立审核 + 二轮修复）

> **方法**：DSH 实施 A-02/A-10/A-12 三项 S 级修复后，由 Claude Code 独立只读验收；Claude 挑出 2 处真问题（**A-02 死代码、A-12 sticky 被 tab 盖/compact 不匹配**），DSH 修复并补做 B-03（漏检 critical）。二轮 Claude 验收再次覆盖，最终 GO。
>
> **本批净落地**：A-10（视频 90% 自动完成）、A-12（mobile CTA fixed bottom + viewport meta）、B-03（chat 错误码文案统一）—— 共 3 项。
> **A-02 close**：Claude 验出 learning 路由实际不挂 `Layout`（P0-6 重构已用 `DashboardLayout`），原修改是死代码，已 revert + 删测试。

---

## 二轮最终结果

| 项 | 一轮状态 | 二轮动作 | 最终 |
| --- | --- | --- | --- |
| A-02 | REJECT（Layout 在 learning 路由不挂，改动是死代码；测试通过是因为直接渲染 `<Layout>`，跟真实路由树不符）| revert Layout.tsx 改动 + 删 `Layout.test.tsx`，将"双 AI 入口污染"标注为已被 P0-6 解决；session 污染留到 B-05（M 级） | ✅ closed |
| A-10 | ACCEPT | 补 NaN/Infinity 边界测试 | ✅ ACCEPT |
| A-12 | REJECT（sticky `bottom-0` 被 mobile bottom tab 盖住；`-mx-6` 不匹配 `compact` 模式的 `p-5`；viewport 没设 `interactive-widget=resizes-content`） | 加 `bottom-[calc(4.5rem+env(safe-area-inset-bottom))]`；按 compact 切换负 margin/padding；index.html viewport meta 改为 `interactive-widget=resizes-content, viewport-fit=cover` | ✅ ACCEPT（修复后） |
| B-03 | 没在本批 scope（漏检） | 抽 `friendlySendError` 到 `lib/chatErrors.ts`；WebAssistantDrawer + PlatformLearningContainer 课程 tutor 都引用它；新增 7 个测试 | ✅ ACCEPT |

---

## 实际改动清单（最终落地 9 文件）

```
M apps/web/index.html                                                     # viewport meta
M apps/web/src/components/WebAssistant/WebAssistantDrawer.tsx             # 改用共享 friendlySendError
M apps/web/src/components/auth/Toast.tsx                                  # B-06 默认 5s/8s (上一轮)
M apps/web/src/features/ai-courses/AiCoursePlanPage.tsx                   # A-07 (上一轮)
M apps/web/src/features/ai-courses/CourseQuestionComposer.tsx             # A-12 sticky bottom
M apps/web/src/features/auth/LoginPage.test.tsx                           # B-02 用例 (上一轮)
M apps/web/src/features/auth/LoginPage.tsx                                # B-02 (上一轮)
M apps/web/src/features/dashboard/PlatformLearningContainer.tsx          # A-10 自动完成 + B-03 错误码
M apps/web/src/test-setup.ts                                              # __APP_VERSION__ stub

?? apps/web/src/components/auth/Toast.test.tsx                            # B-06 测试 (上一轮)
?? apps/web/src/lib/chatErrors.test.ts                                    # B-03 测试 (本轮)
?? apps/web/src/lib/chatErrors.ts                                         # B-03 抽出 (本轮)
?? apps/web/src/lib/videoProgress.test.ts                                 # A-10 测试 (本轮)
?? apps/web/src/lib/videoProgress.ts                                      # A-10 抽出 (本轮)
```

---

## 测试矩阵

| 项 | 文件 | 用例数 |
| --- | --- | --- |
| B-06 | Toast.test.tsx | 4 |
| B-02 | LoginPage.test.tsx（+2）| 12（10 原 + 2 新）|
| A-10 | videoProgress.test.ts | 12（含 NaN/Infinity 边界）|
| B-03 | chatErrors.test.ts | 7 |
| **合计新增** | | **37**（其中本轮 19）|

## 验证证据

- `pnpm --filter @secondplanet/web test` → **55 files, 269 tests passed**（v1.8.2 baseline 244；本轮净增 25）
- `pnpm --filter @secondplanet/web exec tsc --noEmit` → **clean**
- `apps/api Jest` → **582 tests passed**

---

## 一轮 Claude 报告里的关键判断（已吸收）

1. **Layout 在 learning 路由下根本不挂**——`router.tsx:168-182` 把 `/dashboard/*` 单独挂 `DashboardLayout`（line 11 注释"不嵌在 / Layout 下"），所以 A-02 的 `!location.pathname.startsWith('/dashboard/learning')` 是死代码。原 audit 把 P0-6 之前的"双 AI 入口"问题当成了未修。
2. **A-12 的 sticky 被 mobile bottom tab 盖住**——`Layout.tsx:409` 的 `md:hidden fixed bottom-0 z-50` 5 宫格 nav，没有匹配 bottom padding 让 main 让位。修法用 `bottom-[calc(4.5rem+env(safe-area-inset-bottom))]`。
3. **A-12 compact 模式不匹配**——`AiCourseHubPage.tsx:182` 用 `compact` (`p-5 md:p-7`)，footer 的 `-mx-6 / md:-mx-9` 会越界 4/8px。修法按 compact 切。
4. **viewport 缺 `interactive-widget=resizes-content`**——iOS Safari / Chrome 108+ 不加这个键盘弹起时布局视口不变，sticky 仍然被键盘盖住。
5. **videoProgress 漏测 NaN/Infinity**——补两个 case 锁定 "metadata 加载前不发请求" 和 "直播流不误触发"。

---

## GO / NO-GO

**GO ✅**

- A-10、B-03、A-12 (修复后) 实施与计划一致，Claude 二次挑不出新问题。
- A-02 已 close（死代码），列入 M 级 B-05 的 session-scope 工作。
- 269 web tests + 582 API tests + tsc clean。
- 无 regression。

可发 v1.9-alpha.1.1（或并入 v1.9-alpha.1 整体 tag）。

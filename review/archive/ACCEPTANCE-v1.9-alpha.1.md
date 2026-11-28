# v1.9-alpha.1 验收报告 · 2026-09-13（Claude Code 独立审核）

> **方法**：DSH 实施 4 项修复后，通过 `claude-delegate` skill 启动独立 Claude Code CLI 会话做只读验收。
> **范围**：A-01 / A-07 / B-02 / B-06 四项实际改动 + B-11 / A-08 的延后判断。
> **结论**：**GO ✅** — 所有改动与计划一致，无回归。

---

## ACCEPT / REJECT per item

### A-01 — ACCEPT ✅
- **位置**：[PlatformLearningContainer.tsx:303](../../apps/web/src/features/dashboard/PlatformLearningContainer.tsx)
- **实际**：`CenterTab = 'notes' | 'cc' | 'resources'`，`'qa'` 已删；`tabs` 数组（line 550）剩 3 项；qa 分支渲染块已移除；`HelpCircle` import 已清理。
- **判断**：类型、数组初始化、tab-bar 渲染、注释 4 处全部一致。删除干净。

### A-07 — ACCEPT ✅
- **位置**：[AiCoursePlanPage.tsx:301-313](../../apps/web/src/features/ai-courses/AiCoursePlanPage.tsx)
- **实际**：重试按钮条件 `(job.data?.status === 'failed' && job.data.retryable) || (detail.status === 'failed' && detail.currentJobId)`；onClick 调 `retry.mutate(job.data?.id ?? detail.currentJobId!)`。`!` 非空断言由条件 gating 保证安全。
- **判断**：与计划完全一致。

### B-02 — ACCEPT ✅
- **位置**：[Layout.tsx:154](../../apps/web/src/components/Layout.tsx) 仍传 `{ state: { from: 'web-assistant' } }`；[LoginPage.tsx:42](../../apps/web/src/features/auth/LoginPage.tsx) 读 `stateFrom`；line 92 检测 `stateFrom === 'web-assistant'` 触发 `openDrawer()`。
- **测试**：[LoginPage.test.tsx:176-199](../../apps/web/src/features/auth/LoginPage.test.tsx) 新增 2 用例覆盖 `state.from === 'web-assistant'`（→ openDrawer）和 `state.from === '/path'`（→ 仅 navigate）。两条都过。
- **判断**：半修复补完，2 行改动的实质到位。

### B-06 — ACCEPT ✅
- **位置**：[Toast.tsx:52-59](../../apps/web/src/components/auth/Toast.tsx)
- **实际**：`effectiveDuration = typeof durationMs === 'number' ? durationMs : variant === 'error' ? 8000 : 5000;`
- **测试**：[Toast.test.tsx](../../apps/web/src/components/auth/Toast.test.tsx)（NEW）4 用例覆盖 success=5000 / error=8000 / info=5000 / 显式 durationMs 覆盖。
- **判断**：默认时长按 variant 分桶，覆盖路径保留，与 UX-AUDIT §2 高频反馈对齐。

---

## NEW ISSUES SPOTTED

- **`AiCoursePlanPage.tsx:307` `detail.currentJobId!` 非空断言** 仅在条件 gating 内安全，代码可读性略弱但**不是 bug**。可后续改成 `detail.currentJobId ?? ''` 早 return；本次不动。
- 无其他新问题。

---

## REGRESSION RISK

**Low。**
- `'qa'` tab 删除：无其他文件引用该字面量为 `CenterTab`，grep 0 结果。
- Toast 默认时长：纯新增行为，旧 `durationMs > 0` 路径保留。
- LoginPage `location.state.from`：纯新增 sentinel，原 `params.get('from')` 路径保留。
- API 后端没碰，582 Jest 全过。

---

## 延后判断（DSH 已解释，Claude 确认）

- **A-08 Provider 前置拦截**：需新增后端 capability 端点 → 升级到 M 级，推到 v1.9-alpha.2。
- **B-11 dark mode 对比度**：实测 `--neutral-600` dark-mode 值为 `#A8A6A0`，对 `#0D0C0A` 背景对比度 ≈ 8:1，已达 WCAG AA。UX-AUDIT 描述里的 `#666666` 是 light 模式色算到了 dark 背景上，本身描述不准确。**审计报告本身需要勘误**（推到 ROADMAP-1.6.md 的 v1.9 更新中处理）。

---

## GO / NO-GO

**GO ✅** — 4 项实施与计划一致，无回归，可打 v1.9-alpha.1 tag。

| 指标 | 数字 |
| --- | --- |
| Web tests | 53 files / 250 tests（+6 vs v1.8.2）|
| API tests | 77 files / 582 tests（不变）|
| `tsc --noEmit` | clean |
| Web lint | clean |

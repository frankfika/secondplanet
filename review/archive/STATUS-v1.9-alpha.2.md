# SecondPlanet v1.9-alpha.2 交付状态

> 整理时间：本轮 commit 后（基于 v1.8.2 → v1.9-alpha.2 工作树）
>
> 与 `STATUS-2026-09-13.md`（v1.8.2 视角，已过期）并列；本文件反映真实代码状态。
>
> Ref: `PLAN-v1.9-batches-5-plus.md` 规划；`CLAUDE-REVIEW-2026-09-13.md` 复核 5 缺陷。

## 0. 一句话

**v1.9-alpha.2 已落地：批-7/8/9/10 全部完成 + 本轮 C-07/B-01/A-09 收尾。
plan §5 的三件决策已全部拍板并实施。B-10 不做。C-04 划入 v1.10。**

## 1. plan §4 全量账本（实绩）

| 项 | 计划 | 实绩 | commit |
|---|---|---|---|
| A-04 | batch-7 | ✅ | eada843 + 4149e93 |
| A-05 | batch-7 | ✅ | 4b93733 + 4149e93 |
| A-06 = C-03 | batch-8 | ✅ | 4149e93 |
| A-09 (续播 + YouTube) | batch-10 | ✅（baseline）→ ✅（iframe_api 升级，本轮） | 4149e93 |
| B-01 | 决策 | ✅ 开放重做 + 判分后不返 `correctAnswer` | 4b93733 + 4149e93 |
| B-02~B-09, B-11, B-12 | ✅ | ✅ 历史已完成 | — |
| B-10 | 不做 | ✅ | — |
| C-01 | ✅ | ✅ 历史 batch-3/4 | — |
| C-02 | batch-5a/b | ✅ | 4b93733 + 4149e93 |
| C-03 | batch-8 | ✅ | 4149e93 |
| C-04 | v1.10 | 🔲 划入下版本 | — |
| C-05 | batch-7 | ✅ 笔记 positionSec 锚点跳转（A-03） | 4149e93 |
| C-06 | batch-9 | ✅ CommandPalette 静态命令 + `>` 前缀 | 4149e93 |
| C-07 | batch-11 | ✅ 方案 A：注册跳 onboarding，已有项目跳过 | 4149e93 |
| C-08 | 已关闭 | ✅ | — |
| C-09' | batch-6 | ✅ chat 错误码细化 + 课时上下文 | 4b93733 + 4149e93 |

## 2. 本轮 commit 落地清单

```
eada843 feat(api): 多 Provider 统一抽象 + MiniMax transport
4149e93 feat: web v1.9-alpha.2 — admin AI 运维 5 tab + chat 流式 + ⌘K
              命令 + 答案键隔离 + onboarding + YouTube iframe_api
4b93733 feat: backend v1.9-alpha.2 — chat streaming + RAG + 课程完成闭环
              + B-01 答案键隔离
```

累计：**7292 行新增 / 267 行删除**（4861 baseline + 829 本轮），零回退。

## 3. 复核缺陷修复（D1-D5）

`CLAUDE-REVIEW-2026-09-13.md` 5 缺陷全部修复（commit 4149e93）：

| ID | 描述 | 修复 |
|---|---|---|
| D1 | runtime-control 假预算 checkbox | 真状态徽章 + 锁定 AI_RUNTIME_CONTROL_STALE 409 |
| D2 | admin/ai 死 invalidate keys | 改用真实 student-side query keys（chat-capabilities / ai-personal-courses） |
| D3 | 单行 updatedAt 编辑互踩 | dirty ref guard + 409 拒绝 clobber |
| D4 | TabPanel 卸载丢 tab 状态 | Tabs 新增 `keepMounted` 可选 prop（只 admin 启用） |
| D5 | "已有项目继续运行" 失实 | 改文案：in-flight 503 失败 + BYOK 不受影响 |

每个都有 vitest 回归测试锁住。

## 4. 安全面变更（A-09 拍板）

放行 CSP（最小集）：
- `apps/web/index.html`：`script-src` 加 `https://www.youtube.com`；新增 `frame-src https://www.youtube.com`
- `deploy/nginx.conf`：同步 `script-src`

未放宽任何其它域。

## 5. 测试 / 构建 / 类型

| 检查 | 结果 |
|---|---|
| `apps/web` tsc | 0 错 |
| `apps/api` tsc | 0 错 |
| `apps/web` vitest | 326 passed / 9 skipped（61 文件） |
| `apps/api` jest | 646 passed / 9 skipped（79 套件） |
| `vite build` | ✅ 4.10s |
| `pnpm e2e` (Playwright) | **35 passed / 10 failed / 3 skipped**（本地无 API dev server 栈） |
| `pnpm e2e:real` | ⚠️ 本机未跑（缺 Docker daemon：MySQL/Redis/MinIO 三件套） |
| `AI_REAL_INTEGRATION=1 test:ai-course:integration` | ⚠️ 本机未跑（同上 + 需真实 AI provider key） |

**e2e 10 个失败的根因**：vite dev server 的 `/api/v1/*` proxy 转发到 `:8080` 后端时 ECONNREFUSED —— 本机没起 API dev server + 没数据库。失败用例都是渲染依赖 API 数据的页面（如 `getByRole('heading', { name: /与 AI 一起/ })`），**不是代码回归**。

CI 的 `api-integration` job + `e2e-real-flow` 是真实业务流门禁，必须在有完整 dev 栈（Docker 三件套 + API + migrate + seed）的环境下跑。本机无 Docker daemon 时跑不了，**发版前需在 CI 或具备 Docker 栈的环境跑一遍**。

## 6. 已 commit、未 push

3 个 commit 都在本地 `main` 上，未推 GitHub。需要 push 时：

```bash
git push https-origin main
# 或走 community remote / 内部 PR 流程
```

## 7. 剩下要做的事

- 🔲 C-04（v1.10 范围）
- 🔲 UX-AUDIT 30 Critical 收尾（v1.9-beta 路径）
- 🔲 `pnpm e2e:real` + `AI_REAL_INTEGRATION=1 pnpm test:ai-course:integration` —— **本机无 Docker daemon 跑不了**，需在 CI 或有 Docker 栈的环境跑
- 🔲 push 到 `https-origin`（等你指令）
- 🔲 push 到 `https-origin`（等你指令）

## 8. 给接手 AI 的提醒

- **本轮未动 review/ 目录文档** —— 是规划/评审记录，不进代码仓。
- **本轮未动 baseline v1.8.2 → v1.9-alpha.2 的 carry-over 工作** —— 已在 3 个 commit 里分组提交。
- **CSP 改动仅 YouTube 域** —— 不要顺手加其它域到 frame-src / script-src。

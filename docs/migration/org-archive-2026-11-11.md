# 组织仓库归档：SecondPlanet/enterprise

> 本文件是仓库从组织 `SecondPlanet/enterprise` 迁往个人账号 `frankfika/secondplanet` 时
> 对旧仓 issue / pull request 讨论记录的导出备份。GitHub 的 issue 与 PR 讨论无法跨仓库迁移，
> 旧仓删除后原始链接失效，此处保留内容。
>
> 导出时间：2026-11-11

## Issue（3 个，均为未关闭的路线图议题）

### #2 Add Community-to-Enterprise compatibility CI

- 状态：open
- 创建：2026-08-23
- 作者：frankfika

Record an immutable Community tag and SHA in an Enterprise manifest. CI must run the unchanged Community suite, Enterprise extension tests, expand-only migration checks, package/import boundary scans, secrets/PII scans and image/SBOM validation before an Enterprise release.

### #3 Introduce edition and entitlement extension interfaces

- 状态：open
- 创建：2026-08-23
- 作者：frankfika

Create compile-time extension points for Community and Enterprise. Enterprise-only modules include organizations, SSO/SCIM, advanced RBAC/audit, AI cost governance, HA operations and white-label delivery. Community must never import a proprietary package; feature flags alone are not an edition boundary.

### #4 Extract the Community core from the current Enterprise baseline

- 状态：open
- 创建：2026-08-23
- 作者：frankfika

Move the reusable course, learning, basic CMS/auth and BYOK AI-course capabilities behind public core boundaries. Produce an allowlisted export with no customer data, secrets, Enterprise packages or private Git history. Do not publish source until the Community build is independently green.

## Pull Request（5 个）

### #1 fix: harden auth, uploads, and release checks

- 状态：已合并
- 分支：`agent/documentation-release` → `main`
- 作者：frankfika
- 创建：2026-07-31
- 合并：2026-08-01

## Summary
- Prevent soft-deleted or unlinked identities from authenticating, and require verified OAuth emails before account linking.
- Validate completed upload object metadata and disallow public SVG sponsor logos.
- Add static-host security headers, safe course URLs, updated deployment guidance, and release CI gates.
- Update vulnerable dependency resolutions and add focused regression tests.

## Validation
- `pnpm check`
- `pnpm e2e`
- `prisma validate`
- dependency audit (RSC-only advisory explicitly ignored because this Vite SPA does not use RSC)

### #5 chore(repo): 单仓化 —— 合并 Community 历史，拆除发行版拆分机制

- 状态：已合并
- 分支：`chore/single-repo-merge` → `main`
- 作者：frankfika
- 创建：2026-11-08
- 合并：2026-11-09

## Summary

- Community v1.10.0（公开 AGPL 技术预览）的 14 条提交以 merge commit 并入 `main`，代码基线仍以 Enterprise 为准；`community/v1.10.0` 标签保留原 SHA
- 拆除发行版拆分机制：删除 `COMMUNITY_SYNC.md` / `edition-manifest.json` / `deploy/edition-manifest.test.mjs`，`docs/OPEN_CORE_STRATEGY.md` 重写为 `docs/PRODUCT_STRATEGY.md`，移除 `community` remote
- 并入社区治理文件（CONTRIBUTING / SECURITY / TRADEMARKS / PR 模板）与密钥+依赖协议扫描 `scripts/scan.sh`（按私有仓口径裁剪：去掉公开仓专用的 PII / 生产域名 / 企业标识规则，依赖白名单不再放行 AGPL），CI quality job 接入
- 前台 hero、页脚与 prisma seed 的「GitHub 开源仓库」入口改指组织主页 `github.com/SecondPlanet`（源码仓已私有化，旧链接会 404）

## Why

社区版从未形成独立发布线，代码在 v1.11 基线上已完成重构（`ai-capabilities` → `ai-operations`、`user-ai-provider` → `ai-config` 等模块均已迁移），继续维护两个仓库只剩同步成本。

## Test plan

- [x] `pnpm test` — deploy 17/17、API 81 suites / 666 tests、Web 64 files / 339 tests 全绿
- [x] `bash scripts/scan.sh` — 密钥与依赖协议扫描通过（本次扫出并抹掉 Go 迁移文档里遗留的 refresh_token）
- [x] `pnpm --filter @secondplanet/web exec vitest run src/features/home/HomePage.test.tsx`
- [ ] CI quality job（含新增 scan 步骤）通过

## 后续（不在本 PR）

- GitHub 上 `SecondPlanet/community` 归档为只读
- 本地仓库从 `SecondPlanet/enterprise/` 上提到 `SecondPlanet/`，该目录下只剩这一个项目

### #6 ci: 加 automerge 机器人（打标签即随 CI 自动合并）

- 状态：已合并
- 分支：`chore/auto-merge-bot` → `main`
- 作者：frankfika
- 创建：2026-11-08
- 合并：2026-11-08

## Summary

- 新增 `.github/workflows/auto-merge.yml`：任何工作流跑完就重读该 PR head commit 上的 pull_request 运行，CI 必须 success、其余 pull_request 运行必须绿，才用 merge commit 合并那个 commit
- 显式 opt-in：PR 必须带 `automerge` 标签才会被合并

## Why

GitHub 内置 auto-merge 依赖仓库设置里的 "Allow auto-merge"，本仓 API（REST / GraphQL / `gh repo edit`）都无法开启该开关，所以用 `workflow_run` 实现等价能力。

## Test plan

- [x] YAML 语法校验通过
- [ ] 合并后在带 `automerge` 标签的 PR 上验证一次完整链路

### #7 fix(ci): automerge 机器人补 actions: read 权限

- 状态：已合并
- 分支：`fix/auto-merge-perms` → `main`
- 作者：frankfika
- 创建：2026-11-09
- 合并：2026-11-09

## 问题

PR #5 的所有检查都已通过、也打了 `automerge` 标签，但 Auto merge 工作流连续失败。日志里是：

```
GET /repos/SecondPlanet/enterprise/actions/runs?head_sha=...
403 Resource not accessible by integration
```

## 原因

工作流声明了 `contents: write` 和 `pull-requests: write`，声明式 permissions 会把未列出的作用域全部清零，`GITHUB_TOKEN` 因此没有 `actions: read`，列不出该 commit 的工作流运行。

## 修复

补一行 `actions: read`。

### #8 docs(readme): 中英文 README 对齐单仓口径并回填实测指标

- 状态：已合并
- 分支：`docs/readme-refresh` → `main`
- 作者：frankfika
- 创建：2026-11-10
- 合并：2026-11-10

## 改了什么

单仓化之后 README 还停留在「Enterprise / Community」分版口径，且指标停留在 v1.7.0 时期。这次一次性对齐：

**口径**
- 标题与简介去掉「企业版 / Community Edition」分版表述，改成单一产品口径
- 两份 README 顶部补仓库信息表：Git 地址（私有）、`main` 唯一长期分支 + 不可变 tag、专有许可证、治理文件入口
- 许可证段从「未声明开源许可证」改成指向仓库里的专有 [LICENSE](../../LICENSE)，并补商标声明
- 代码地图补 `scripts/`（setup-demo / scan.sh / gitleaks / ai-course 门禁）与 `.github/workflows/`

**指标（本地实测，不是抄旧值）**
- API：81 suites / 666 tests（9 skip）—— 原写 72 / 541
- Web：64 files / 339 tests（9 skip）—— 原写 45 / 197
- deploy 校验：17/17 —— 新增这一行
- Prisma 索引 119 → 121，迁移 22 → 29，API domain 26 → 37，web 业务域 14 → 15
- pnpm 11.12+ → 11.18.0（对齐 `packageManager`）

**结构**
- 中英文版都补上 clone 步骤、`pnpm setup:demo`、`bash scripts/scan.sh`、automerge 机器人说明
- 中文版把误插在「13. 贡献」里的「AI 自建课程后端」挪成独立第 14 节

## 验证

- `pnpm test` 全绿（deploy 17/17 + API 666 + Web 339）
- 两份 README 里的相对链接全部可解析，无死链

🤖 Generated with [Claude Code](https://claude.com/claude-code)

# Release QA Report — SecondPlanet v1.11.0 上线前终审

> 日期：2026-11-29 ｜ 分支：`chore/review-cleanup-docs`（工作树干净）｜ 方式：4 个并行 agent 分域审查（后端 / 前端 / 构建门禁 / 回归与发版配置）

## Summary

- **总体就绪度：🟡 Needs fixes**（无 P0，2 项 P1 需发版前处理）
- 门禁全绿：Web 400 单测、API 771 单测、Go vet/build/test、全量构建、docs:check（152 篇 0 断链）、deploy 17/17
- 黑客松功能：报名→组队→提交→评审→发证全链路**可上线**；eb689d4 / f4815b4 / 667791c 三个修复提交逐一复核无回归

## 门禁验证结果

| 检查项 | 结果 | 数字 |
|---|---|---|
| Web 单测（vitest） | ✅ | 73 文件，400 通过 / 0 失败 / 9 跳过（其中黑客松 9 文件 41 例全过） |
| Web 类型检查（tsc --noEmit） | ✅ | 0 错误 |
| API 单测（jest） | ✅ | 84 suites，771 通过 / 780，0 失败 |
| Go API（check:go） | ✅ | vet / build / test 全过（含 hackathons registrationGuard 7 例） |
| 全量构建（pnpm build） | ✅ | web vite build 40.6s，api nest build、shared-types 均成功 |
| 文档门禁（docs:check） | ✅ | 152 个 Markdown，0 失效引用 |
| 部署单测 | ✅ | 17/17 |
| 生产环境变量校验 | ⚠️ | 环境受限（本地无完整 .env.production 组合，未执行） |

## Critical Blockers（P0）

无。

## P1（发版前必须处理）

| # | 问题 | 证据 | 建议 |
|---|------|------|------|
| 1 | **版本错位**：git tag `v1.11.0` 已存在（2026-11-06），HEAD 已领先 61 个提交，大量内容（7 P0 + 14 P1 修复）仍在 CHANGELOG「Unreleased」段，`package.json` 仍为 1.11.0 | `CHANGELOG.md:9,53`、`package.json:3` | 发版前 bump 至 v1.11.1（或 v1.12.0）并落 CHANGELOG 版本段；顺带决策是否补齐 `docs/releases/` v1.8–v1.11 断档 |
| 2 | **队长退队可造成孤儿作品**：`leaveTeam`（队长退队即解散）没有 `cancelRegistration` 同款的"已提交作品禁止"校验——队伍已有 submitted/under_review/winner 作品时队长仍可解散，作品 teamId 被 SetNull、其余队员被无同意踢出 | `apps/api/src/modules/hackathons/hackathons.service.ts:771-775` 对比 `:457-474`；spec 无 leaveTeam 用例 | 在 `leaveTeam` 补 lockedSubmission 阻断（复用 :457-474 逻辑）+ 补单测 |

## 条件性 P1

- **api-go 状态口径漂移**：NestJS 自 9d559d0 起 `judging→finished`、过期→finished（`hackathons.service.ts:126-144`）；Go 仍保留 judging、过期→judging 且单测固化旧行为（`apps/api-go/internal/hackathons/hackathons.go:430-444`）。667791c 的 registrationGuard 本身与 NestJS 完全一致。**仅当 api-go 实际承载黑客松流量时才需处理**；若 Go 服务当前不对外，可列为已知项延后。

## P2（可延后）

| # | 问题 | 证据 |
|---|------|------|
| 1 | 外链报名模式未按活动状态隐藏报名 CTA（judging/finished/cancelled 仍展示有效报名按钮） | `HackathonDetailPage.tsx:290-299` vs `RegistrationFlow.tsx:57` |
| 2 | 作品/组队编辑只看 deadline 不看活动状态，提前进入 judging 时前端仍放行（后端有拦截，属防御缺口） | `SubmissionSection.tsx:70`、`TeamSection.tsx` |
| 3 | `createTeam`/`joinTeam` 不校验活动状态，finished 活动仍可组队 | `hackathons.service.ts:675,723` |
| 4 | `judgeSubmission` 无活动阶段校验，可提前评 winner 发证；改判后旧证书不回收 | `hackathons.service.ts:934-977` |
| 5 | 邀请创建无频控/数量上限，可刷表 | `hackathons.service.ts:1526` |
| 6 | 邀请积分 `inviteRewardMaxCount` 并发计数非原子，可轻微超额 | `hackathons.service.ts:1880-1891` |
| 7 | 附件无前置大小/类型校验，依赖后端报错后转提示 | `AttachmentUpload.tsx:71-79` |
| 8 | 通知触发点（@提及/报名/截止提醒）仍是 TODO，站内通知未接入业务事件 | `notification.service.ts:182` |

## 复核确认无回归的关键修复

- **f4815b4**（邀请链接重试/错误态）：前端 InviteDrawer 守卫 + 重试按钮，后端 acceptMatchingInvitations 定向邮箱校验（`service.ts:1817-1823`），spec :1814 防抢领用例。✅
- **eb689d4**（teamId 传递 + reviewed 锁定）：前端 SubmissionSection 新建携带 teamId，服务端成员校验 :818-826、锁定 :877-882。✅
- **667791c**（api-go registrationGuard）：cancelled/judging/finished/截止日四路与 NestJS 逐条对齐，单测锁定。✅
- 越权面：选手 DTO 仅 draft/submitted 无法自封 winner；后台路由均 admin / fail-closed；非管理员邀请响应剥离 inviteeUser；取消后重报重置审核态。✅
- 迁移 `20261128070000_sync_missing_hackathon_invitation_schema` 纯加法补齐，外键级联与 schema 一致。✅

## 其他通过项

- 密钥入库：仅 `.env.example` / `.env.production.example` 被跟踪；`scripts/scan.sh` 内置模式 0 命中（gitleaks 因 Docker 未运行未执行）
- 登录/注册/OAuth 回跳均校验 `startsWith('/') && !startsWith('//')`，无开放重定向
- CMS 后台、uploads、points 控制器守卫齐备；无生产硬编码 localhost（除 Ollama 用户可改默认值）
- Dockerfile 健康检查、compose 端口、api 不对外暴露与前端同源代理设计一致
- lockfile 与 package.json 无漂移；`docs/PRODUCT_STRATEGY.md` 单仓化收尾完整

## Recommended Next Steps

1. 修复 P1-2（leaveTeam 锁定校验，约 10 行 + 单测），合入后再发版
2. bump 版本号（建议 v1.12.0，功能量够 minor）并落 CHANGELOG 版本段
3. 确认 api-go 是否承载真实流量，以决定条件性 P1 是否本次处理

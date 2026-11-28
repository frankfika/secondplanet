# 黑客松全流程 · Hackathon Lifecycle

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/hackathons/` · `apps/web/src/features/hackathons/` · `apps/web/src/features/admin/hackathons/`
>
> 一句话定位：从报名、组队、提交作品到评审发证的一次性活动生命周期。

---

## 1. 定位

黑客松是平台上唯一带「名额竞争」属性的功能域：报名要过审核，队伍有人数上限，作品有提交截止，评审结果决定谁拿证书。

它横跨四张核心表：`hackathons`（活动与状态）、`hackathon_registrations`（报名与审核结论）、`teams` / `team_members`（组队）、`submissions`（作品与评分）。活动编排与评审（后台 7 页签工作区）、学员报名 / 邀请 / 组队 / 提交（详情页）已在本域闭环，尚缺公开获奖榜单与独立评委前端工作台。

与「通知」域的边界：审核结论、获奖证书都以通知为载体投递，发送方在本域，被投递方在通知域。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 浏览活动列表 / 详情、公告、队伍列表 | 报名、组队、提交作品 |
| 学员 | 报名、取消报名、发起/接受邀请、建队 / 入队 / 退队（队长退队即解散）、提交与修改草稿/已提交作品 | 评审作品、管理活动、修改已进入评审/出结果的作品 |
| 管理员 | 活动 CRUD、公告、报名审核、评委/赞助商 CRUD、作品评审与发证 | — |
| 评委 | 评审作品、管理该活动评委名单（后端按 `judges.userId` 放行） | 前端 `/admin/*` 受 `requireAdmin` 守卫拦截，非 admin 评委暂无独立前端工作台 |

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 活动生命周期 | `upcoming / active / judging / finished / cancelled` 五态（`prisma/schema.prisma:723`） | 已上线 |
| 自定义报名表 | 字段类型 `text / textarea / select / multiselect / number / url / file`（`apps/api/src/modules/hackathons/hackathons.dto.ts:37`） | 已上线 |
| 私有文件题 | `file` 类型答案走对象存储核对并盖 `uploadedBy` 章（`apps/api/src/modules/hackathons/hackathons.service.ts:1279`） | 已上线 |
| 报名审核 | `pending / approved / waitlisted / rejected` 四态 + 通知（`prisma/schema.prisma:736`） | 已上线 |
| 组队 | 建队 / 加入 / 退出，队长退出即解散队伍（`apps/api/src/modules/hackathons/hackathons.service.ts:675-779`、`apps/web/src/features/hackathons/TeamSection.tsx:35`） | 已上线 |
| 作品提交 | 标题 + 描述必填，demo / repo / video 链接与最多 10 个附件；网页端由 `SubmissionSection` 回查队伍自动带上 `teamId`、展示全部 6 种评审状态徽章并在进入评审/终态后锁定编辑（`apps/api/src/modules/hackathons/hackathons.service.ts:809-914,1298`、`apps/web/src/features/hackathons/SubmissionSection.tsx:36-49,232`） | 已上线 |
| 邀请与邀请奖励 | 邀请链接、定向邮箱邀请、撤销邀请、每邀请 1 人奖励积分（`apps/api/src/modules/hackathons/hackathons.service.ts:1526-1930`、`apps/web/src/features/hackathons/HackathonInviteDrawer.tsx:22`） | 已上线 |
| 评委管理 | `GET/POST/PATCH/DELETE /api/v1/hackathons/:id/judges` + 后台「评委」tab（`apps/api/src/modules/hackathons/hackathons.controller.ts:429-482`、`apps/web/src/features/admin/hackathons/JudgesSponsorsPanel.tsx:50`） | 已上线 |
| 评审作品 | `POST /api/v1/hackathons/:id/submissions/:submissionId/judge` + 后台「作品/评审」tab（`apps/api/src/modules/hackathons/hackathons.controller.ts:388`、`apps/web/src/features/admin/hackathons/SubmissionsPanel.tsx:52`） | 已上线（admin 后台可用；非 admin 评委暂无独立前端工作台） |
| 黑客松证书 | 作品判为 `winner` 时给负责人与全体队员签发证书并跳过已持证成员的重复通知（`apps/api/src/modules/hackathons/hackathons.service.ts:1005-1062`） | 已上线 |
| 活动删除守卫 | 存在任何报名记录（含已取消）、队伍或作品时拒绝物理删除，需下架请改为取消活动 | 已上线 |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 对外状态按日期推导 | `now < startDate` → upcoming；`now ≤ endDate` → active；否则 finished | `apps/api/src/modules/hackathons/hackathons.service.ts:141` |
| judging 被折叠为 finished | 库里的 `judging` 对外一律呈现为 finished（前端徽章同样归一）；后台编辑保留 `judging`（「评审中」） | `apps/api/src/modules/hackathons/hackathons.service.ts:137-138`、`apps/web/src/features/admin/AdminHackathonsPage.tsx:36-40` |
| 报名闸门 | 外部报名模式 / 已取消 / judging / finished / 超过报名截止 → 403 | `apps/api/src/modules/hackathons/hackathons.service.ts:345-365` |
| 报名幂等 | 答案与表单快照未变且未取消 → 直接返回既有记录，不覆盖审核结论 | `apps/api/src/modules/hackathons/hackathons.service.ts:385-388` |
| 取消后重报重置审核 | 状态从 cancelled 恢复或内容变化 → 审核结论重置为 pending | `apps/api/src/modules/hackathons/hackathons.service.ts:398-401` |
| 取消报名与队伍清理 | 若所在队伍已有 `submitted` / `under_review` / `winner` 作品则拒绝取消；否则事务内退队（末人退队删队、队长退队自动顺延） | `apps/api/src/modules/hackathons/hackathons.service.ts:433-507` |
| 审核列表过滤已删 | `listRegistrations` 强制过滤 `deletedAt: null`（含 JSON 搜索路径） | `apps/api/src/modules/hackathons/hackathons.service.ts:530,540` |
| 审核终态保护 | 已通过 / 已拒绝是终态，改态需显式 `force` | `apps/api/src/modules/hackathons/hackathons.service.ts:579-585` |
| 审核通知 | 审核后向学员发通知；发送失败只写日志，不回滚审核 | `apps/api/src/modules/hackathons/hackathons.service.ts:606-623` |
| 表单答案校验 | 未定义字段直接拒；必填项缺失报错；select 必须在 options 内；multiselect 不可重复 | `apps/api/src/modules/hackathons/hackathons.service.ts:1138-1200` |
| file 题必须先传对象 | 答案 key 必须匹配 `前缀/hackathonId/userId/`，大小与 MIME 与存储一致 | `apps/api/src/modules/uploads/uploads.service.ts:521-543` |
| 建队前置条件 | 报名必须 `approved`；同名队伍拒绝；一人只能进一支队伍 | `apps/api/src/modules/hackathons/hackathons.service.ts:680-699` |
| 队伍人数上限 | 事务内重查成员数，达到 `maxTeamSize` 即拒；事务为 SERIALIZABLE | `apps/api/src/modules/hackathons/hackathons.service.ts:729-756` |
| 提交窗口 | 活动未开始 → 「提交尚未开始」；超过 endDate 或 submissionDeadline → 「提交已截止」 | `apps/api/src/modules/hackathons/hackathons.service.ts:1332-1348` |
| 参赛者作品状态锁 | 参赛者创建/更新仅允许 `draft` / `submitted`；进入 `under_review` / `winner` / `rejected` 后前后端同步锁定禁止选手修改 | `apps/api/src/modules/hackathons/hackathons.service.ts:799-807,877-882`、`apps/web/src/features/hackathons/SubmissionSection.tsx` |
| 作品附件上限 | 最多 10 个，key 不可重复，需与对象存储核对 | `apps/api/src/modules/hackathons/hackathons.service.ts:1254-1276` |
| 非 admin 邀请脱敏 | 非管理员创建/列出/撤销邀请时剥离 `inviteeUser` 与 `inviteeUserId`，不泄露受邀人账号信息 | `apps/api/src/modules/hackathons/hackathons.service.ts:1509-1524,1619` |
| 邀请 token 邮箱绑定 | 定向邀请仅允许匹配 `inviteeUserId` 或 `inviteeEmail` 的当前登录用户核销；通用分享链接保持可复用并按人落 accepted 记录 | `apps/api/src/modules/hackathons/hackathons.service.ts:1816-1863` |
| 评审权限 | admin 或该活动的评委（`judges.userId` 命中），拿不到评审人身份一律拒绝 | `apps/api/src/modules/hackathons/hackathons.service.ts:983-999` |
| 获奖发证与去重通知 | 判为 `winner` 时给作品负责人 + 全部队员各签一张「黑客松证书」；已有未撤销证书者跳过重复通知 | `apps/api/src/modules/hackathons/hackathons.service.ts:1005-1062` |
| **删除守卫（报名数据保全）** | `DELETE /api/v1/hackathons/:id` 前先数三类关联：报名记录（**含已取消的**）、队伍、作品；只要总数 > 0 就抛 400 并提示「已有…的黑客松不能删除; 如需下架请改为取消活动(cancelled)」。报名行是数据保全凭证 —— 外键 `onDelete: Cascade` 会连同 `answers` / `formSnapshot` 一起级联清空，宁可让活动删不掉也不丢报名数据 | `apps/api/src/modules/hackathons/hackathons.service.ts:314-333` |

## 5. 用户旅程

1. 打开 `/hackathons` → 列表按状态分页（正在报名 / 往期活动）。
2. 进入 `/hackathons/:id` → 查看详情、公告与报名入口；若开启邀请可在「邀请好友 / 邀请有奖」抽屉生成链接 / 邮箱邀请 / 邀请海报（`apps/web/src/features/hackathons/HackathonDetailPage.tsx`、`apps/web/src/features/hackathons/HackathonInviteDrawer.tsx:22`）。
3. 填写报名表（含 file 题时先走预签名上传）→ 提交 → 状态变为「待审核」。
4. 审核通过后在详情页「我的队伍」区建队、加入已有队伍或分享 `?joinTeam=` 邀请链接（`apps/web/src/features/hackathons/TeamSection.tsx:35`、`apps/web/src/features/hackathons/participantApi.ts:51`）。
5. 提交作品：在「我的作品」区填标题 / 描述 / 链接（已入队时自动绑定 `teamId` —— 详情页**不**向下传 `teamId`，由 `SubmissionSection` 自己回查 `GET /api/v1/hackathons/:id/teams` 找到本人所在队伍后写进新建草稿的 payload，见 `apps/web/src/features/hackathons/SubmissionSection.tsx:36-49,122,232`），上传附件后选「提交」；卡片实时展示 6 种评审状态徽章，进入评审或终态后编辑与提交入口自动锁定（`apps/web/src/features/hackathons/HackathonDetailPage.tsx`、`apps/web/src/features/hackathons/SubmissionSection.tsx`）。
6. 管理员在 `/admin/hackathons` 的 7 个工作区 tab（基础信息 / 报名表 / 报名审核 / 人员邀请 / 赞助商 / 评委 / 作品评审）完成审核、评委指派、作品打分与 `winner` 发证（`apps/web/src/features/admin/AdminHackathonsPage.tsx:44-52`）。

失败/降级态：列表加载失败走 `QueryErrorState` 重试（`apps/web/src/features/hackathons/HackathonListPage.tsx:162-163`）；报名截止后提交返回「报名已截止」；未通过审核不能建队与提交；队伍满员返回「队伍已满」；重复报名返回既有报名而不是报错；附件上传失败保留已填表单内容；队伍已有 `submitted` / `under_review` / `winner` 作品时取消报名被拒。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/hackathons` | 公开（可选登录） | 活动列表（对外状态已折叠） |
| GET | `/api/v1/hackathons/:id` | 公开（可选登录） | 活动详情 |
| POST / PATCH / DELETE | `/api/v1/hackathons` · `/:id` | admin | 活动 CRUD（DELETE 受删除守卫限制：存在报名记录/队伍/作品即拒绝，见第 4 节「删除守卫」） |
| POST | `/api/v1/hackathons/:id/register` | 登录 | 报名（可带邀请 token） |
| POST | `/api/v1/hackathons/:id/cancel` | 登录 | 取消报名 |
| GET | `/api/v1/hackathons/:id/my-registration` | 登录 | 我的报名状态 |
| GET | `/api/v1/hackathons/:id/registrations` | admin | 报名审核列表（支持答案 JSON 搜索） |
| PATCH | `/api/v1/hackathons/:id/registrations/:registrationId/review` | admin | 审核报名 |
| GET | `/api/v1/hackathons/:id/registrations/:registrationId/attachments/:fieldId` | 本人 / admin | 报名私有附件下载地址 |
| GET / POST | `/api/v1/hackathons/:id/announcements` | 公开 / admin | 公告列表 / 发布 |
| GET / POST | `/api/v1/hackathons/:id/teams` | 公开 / 登录 | 队伍列表 / 建队 |
| POST | `/api/v1/hackathons/:id/teams/:teamId/join` · `/leave` | 登录 | 加入 / 退出队伍 |
| GET / POST | `/api/v1/hackathons/:id/submissions` | 登录 | 我的作品 / 创建作品 |
| GET | `/api/v1/hackathons/:id/submissions/all` | admin | 全部作品 |
| PATCH | `/api/v1/hackathons/:id/submissions/:submissionId` | 登录 | 更新作品 |
| POST | `/api/v1/hackathons/:id/submissions/:submissionId/judge` | 该活动评委 / admin | 评审作品（见第 8 节） |
| GET | `/api/v1/hackathons/:id/submissions/:submissionId/attachments/:index` | 作品相关人 / admin | 作品附件下载地址 |
| GET / POST / DELETE | `/api/v1/hackathons/:id/invitations` | 登录 | 邀请列表 / 发起 / 撤销 |
| GET | `/api/v1/hackathons/invitations/mine` · `/invitations/token/:token` | 登录 / 公开 | 我收到的邀请 / 按 token 查看 |
| GET / POST / PATCH / DELETE | `/api/v1/hackathons/:id/judges` · `/:judgeId` | 该活动评委 / admin | 评委名单 CRUD（含绑定评委 `userId`） |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `hackathons` | `status`、`startDate`、`endDate`、`registerDeadline`、`submissionDeadline`、`minTeamSize` / `maxTeamSize`、`registrationMode`、`registrationFields` | 活动主体与时间闸门 |
| `hackathon_registrations` | `answers` JSON、`formSnapshot`、`reviewStatus`、`reviewNote`、`reviewedAt` | 报名与审核结论 |
| `teams` / `team_members` | `captainId`、`role`（captain / member） | 组队与成员 |
| `submissions` | `title`、`description`、`demoUrl` / `repoUrl` / `videoUrl`、`attachments` JSON、`status`、`scoredBy` | 作品与评审结果 |
| `judges` | `hackathonId`、`userId`、`name`、`role`（judge / advisor / host） | 评委名单 |
| `announcements` / `sponsors` | `isPinned`、`tier` | 公告与赞助商 |

## 8. 边界与当前限制

- **`judging` 状态对外不可见**：服务端 `effectiveStatus` 把 `judging` 折叠成 `finished`（`apps/api/src/modules/hackathons/hackathons.service.ts:137-138`），前台徽章也把两者归一为「已结束」（`apps/web/src/features/hackathons/HackathonStatusBadge.tsx:28`）；后台编辑页已恢复保留 `judging` 选项（`apps/web/src/features/admin/AdminHackathonsPage.tsx:36-40`）。
- **非 admin 评委无独立前端入口**：评委名单 CRUD 与 `SubmissionsPanel` 评审面板已在 `/admin/hackathons/:id` 上线（`apps/web/src/features/admin/hackathons/JudgesSponsorsPanel.tsx:50`、`apps/web/src/features/admin/hackathons/SubmissionsPanel.tsx:52`），但 `/admin/*` 受 `AuthGuard requireAdmin` 拦截，非管理员评委尚无独立前端工作台。
- **无公开结果公布区与后台公告/队伍面板**：详情页没有专门的获奖榜单区块，后台暂无公告发布与队伍管理 tab（`createAnnouncement` 仅有 API 封装，无后台表单调用）。
- 私有附件下载只有「本人 / admin」；队伍成员之间作品附件可互相下载，上传者退队后队友仍可下载（`apps/api/src/modules/uploads/uploads.service.ts:500-514`）。
- 报名审核的通知失败只写日志，学员可能收不到审核结果（`apps/api/src/modules/hackathons/hackathons.service.ts:618-623`）。

> **已收口**：网页端提交的作品会自动带上所属队伍 `teamId`（`winner` 判奖可自动给全队发证 —— 详情页不传 `teamId`，由 `SubmissionSection` 回查 `GET /api/v1/hackathons/:id/teams` 找本人队伍后写入 payload，见 `apps/web/src/features/hackathons/SubmissionSection.tsx:36-49,122,232`）、全 6 种作品评审状态徽章展示，以及进入 `under_review` / `winner` / `rejected` 后的前端编辑锁定已全部落地。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [用户手册：黑客松](../USER_MANUAL.md)
- [后台手册](../ADMIN_MANUAL.md)
- [术语表](../GLOSSARY.md)

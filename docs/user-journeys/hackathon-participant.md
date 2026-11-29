# 黑客松参赛 · Hackathon Participant Journey

> 角色：学员（`UserRole.student`） · 入口：`/hackathons` · 目标：发现一场黑客松、拿到入场票、提交作品、知道结果

---

## 旅程概览

黑客松是平台上唯一带「名额竞争」属性的活动：报名要过审核，可邀请好友报名拿积分，审核通过后即可在详情页提交个人作品（已支持全 6 态评审徽章与审后编辑锁），评审结果决定谁拿证书。目前详情页的报名、邀请与作品提交流均已打通，主要剩余「公开获奖榜单公布区」「`judging` 状态对外可见」等展示层缺口。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 发现活动 | `/hackathons` 列表页 | `GET /api/v1/hackathons`（状态按日期推导，`judging` 折叠为 `finished`） |
| 2. 报名与邀请 | `/hackathons/:id` → 「立即报名」抽屉 / 「邀请好友」抽屉 | `POST /api/v1/hackathons/:id/register`（支持 `?invite=<token>` 核销与奖励积分） |
| 3. 等审核 | 详情页报名状态卡 | `GET /api/v1/hackathons/:id/my-registration`，管理员改态后发通知 |
| 4. 提交作品 | `/hackathons/:id` 内「我的作品」section | `GET/POST/PATCH /api/v1/hackathons/:id/submissions` |
| 5. 等结果与领证 | 通知中心 / 我的证书（详情页暂无公开获奖榜单） | 后台「作品/评审」`POST .../judge`，`winner` 自动发证 |

## 1. 发现活动

**用户目标**：找一场现在还能报名的黑客松。

**操作步骤**：1) 打开 `/hackathons`（`apps/web/src/router.tsx:106`）；2) 在「正在报名 / 往期活动」两个 tab 间切换，或用搜索框过滤（`apps/web/src/features/hackathons/HackathonListPage.tsx:17-20`）。

**用户看到什么**：头部有「N 场正在开放报名」计数；有 tagline 的活动会作为「HOT · 主赛场焦点」置顶，附「直达主赛场」按钮（`HackathonListPage.tsx:98-127`）。卡片是海报票据样式，每页 24 张。

**背后发生**：`GET /api/v1/hackathons` 按 `now < startDate → upcoming`、`now ≤ endDate → active` 推导对外状态；库里状态是 `judging` 时一律返回 `finished`（`apps/api/src/modules/hackathons/hackathons.service.ts:137-138`）。

**失败/降级态**：加载失败渲染 `QueryErrorState` 并提供重试按钮（`HackathonListPage.tsx:162-163`）；列表为空提示「没有找到符合条件的黑客松」并给「清除筛选」（`HackathonListPage.tsx:202-214`）。`cancelled` 活动被过滤，不在任何 tab 出现（`HackathonListPage.tsx:46`）。

## 2. 报名与邀请（含自定义表单、私有文件、`?invite=` 与奖励积分）

**用户目标**：填完组织者的附加问题把报名交上去，或邀请好友一起参赛拿积分。

**操作步骤**：
1) **发起邀请**（当活动开启 `allowInvitations`）：在 `/hackathons/:id` 点「邀请好友」/「邀请有奖」（`apps/web/src/features/hackathons/HackathonDetailPage.tsx:306-323`）打开 `HackathonInviteDrawer`（`apps/web/src/features/hackathons/HackathonInviteDrawer.tsx:22`），可复制通用分享链接（`/hackathons/:id?invite=<token>`）、发送定向邮箱邀请（`inviteeEmail` / `inviteeName` / `message`）、切换生成邀请海报，或撤销待接受邀请（`HackathonInviteDrawer.tsx:58-108,135-147`）。若开启 `inviteRewardEnabled`，抽屉顶部展示每人奖励积分、单人上限及已获奖励统计（`HackathonInviteDrawer.tsx:156-181`）。
2) **带邀请访问与报名**：被邀请人打开 `/hackathons/:id?invite=<token>` 时，页面调用 `getInvitationByToken` 展示「`<邀请人> 邀请你参加这场黑客松`」横幅并把 `inviteToken` 传入报名流（`HackathonDetailPage.tsx:69-77,248-262,288`）。点「立即报名」（未登录时跳 `/auth/login?from=…` 回跳自动打开）在抽屉逐题作答并提交（`apps/web/src/features/hackathons/RegistrationFlow.tsx:108-144`）。

**用户看到什么**：抽屉标题「拿票报名 · <活动名>」，表单按组织者配置的字段渲染：文本、长文本、单选、多选、数字、URL、文件。姓名/昵称类字段自动用账号资料预填（`RegistrationFlow.tsx:61-70`）。填过的答案存 `localStorage`，重开显示「已恢复草稿」与「清空重填」（`RegistrationFlow.tsx:420,432`）。必填项没填在字段下方报「请填写<字段名>」并聚焦首个错误项（`RegistrationFlow.tsx:389-396`）。

**背后发生**：`file` 类型题目走 `AttachmentUpload`，scope 是 `hackathon-application-file`（`RegistrationFlow.tsx:498`）；提交时后端逐题校验 —— 未定义字段直接拒、必填缺失报错、select 必须在 options 内（`apps/api/src/modules/hackathons/hackathons.service.ts:1138`）；文件答案要与对象存储核对 key 与 MIME（`hackathons.service.ts:1279`）。报名落库后 `reviewStatus` 重置为 `pending`（`hackathons.service.ts:398-401`）。非管理员邀请响应统一剥离 `inviteeUser` / `inviteeUserId` 防用户信息泄露（`hackathons.service.ts:1509-1524,1619`）；核销 `?invite=<token>` 时，定向邮箱邀请校验 `inviteeUserId` 与 `inviteeEmail` 匹配当前登录用户，防止无关账号抢领他人邀请，通用链接则为每位报名成功者各自落一条 `accepted` 记录并按活动配置给邀请人发放积分与通知（`hackathons.service.ts:1766-1926`）。

**失败/降级态**：外部报名返回「该黑客松使用外部报名」；已取消 / 评审中 / 已结束 / 超过报名截止都返回 403，按钮同步置灰成「报名未开放」「报名已截止」（`apps/api/src/modules/hackathons/hackathons.service.ts:345-365`、`RegistrationFlow.tsx:108`）。答案没变时重复提交幂等，直接返回既有报名，不覆盖审核结论（`hackathons.service.ts:385-388`）。

## 3. 等待审核

**用户目标**：知道报上没、什么时候能提交作品。

**操作步骤**：回到 `/hackathons/:id`，报名区已被状态卡替换（`RegistrationFlow.tsx:193`）。

**用户看到什么**：状态卡标题在「已拿到入场票」和「已报名 · 待审核 / 候补 / 未通过」之间切换（`RegistrationFlow.tsx:193`、`participantApi.ts:93-98`）；审核备注直接显示在卡片里；点「详情」展开自己填的答案。

**背后发生**：`GET /api/v1/hackathons/:id/my-registration`（`hackathons.service.ts:509`）。管理员在后台改态后，系统给学员发一条 `hackathon` 类型通知，链接回 `/hackathons/:id`（`hackathons.service.ts:606-617`）。

**失败/降级态**：通知发送失败只写日志、不回滚审核（`hackathons.service.ts:618-623`），学员可能收不到通知需回详情页自查。取消报名走确认弹窗「取消后需要重新报名，已提交的作品可能受影响」（`RegistrationFlow.tsx:150`）；取消后重新报名即使内容未变也会重置为 `pending`（`hackathons.service.ts:377-401`）。

## 4. 提交作品

**用户目标**：把作品交上去并确认已被接收。

**操作步骤**：1) 审核通过后、活动开始后，详情页 `#participation` 下方出现「参赛作品」section；2) 点「新建作品」，填作品标题、介绍、演示/仓库/视频三个链接，上传私有附件（`apps/web/src/features/hackathons/SubmissionSection.tsx`）；3) 点「保存」；4) 在作品卡片上点「提交作品」正式参赛。

**用户看到什么**：标题和介绍带红色星号，缺一个报「请填写作品标题」「请填写作品介绍」并聚焦。卡片左上角完整展示 6 种状态徽章（未提交 / 已提交 / 评审中 / 已获奖 / 未入选等）；进入 `under_review` / `winner` / `rejected` 后前端自动隐藏/锁定编辑与提交按钮。附件行可「下载附件」。活动未开始时提示「活动 X 月 X 日 开始后可在此提交参赛作品」，不显示新建入口。

**背后发生**：`POST /api/v1/hackathons/:id/submissions` 建草稿、`PATCH .../submissions/:submissionId` 更新或改状态为 `submitted`（`hackathons.controller.ts:353,366`）。后端限定选手仅可提交 `draft` / `submitted`，进入 `under_review` / `winner` / `rejected` 后前后端同步锁定禁止选手修改（`hackathons.service.ts:799-807,877-882`、`SubmissionSection.tsx`）；要求标题与描述必填（`hackathons.service.ts:1298-1308`）、附件最多 10 个（`hackathons.service.ts:1254-1276`）；提交窗口由 `ensureSubmissionOpen` 判定（`hackathons.service.ts:1332-1348`）。

**失败/降级态**：活动未开始返回「提交尚未开始」，超过 `endDate` 或 `submissionDeadline` 返回「提交已截止」（`hackathons.service.ts:1338-1346`）；超过截止后前端把整块变只读并提示「提交已截止，作品现为只读状态」（`SubmissionSection.tsx:34,67`）。

## 5. 等结果与领证

**用户目标**：知道自己有没有获奖并拿到证书。

**操作步骤**：管理员或评委在后台「作品/评审」tab 调用 `POST /api/v1/hackathons/:id/submissions/:submissionId/judge` 评分定级后（`hackathons.controller.ts:388`、`apps/web/src/features/admin/hackathons/SubmissionsPanel.tsx:52`），获奖者会收到站内通知并在「我的证书」看到黑客松证书；但详情页本身尚无公开的获奖名单区块。

**用户看到什么**：详情页在提交区之下只有「活动说明」「规则与交付」「公告」「奖项说明」四块（`HackathonDetailPage.tsx:348-404`）。「奖项说明」是组织者事先写好的奖品描述，不是最终获奖名单。

**背后发生**：判为 `winner` 时后端给作品作者本人签一张「黑客松证书」并发通知，对已持有效证书的作者跳过重复通知（`hackathons.service.ts:1005-1062`）。

**失败/降级态**：详情页看不到公开榜单，参赛者需去通知中心或 `/dashboard/certificates` 查看个人获奖结果，或依赖组织者在公告中公布名单。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 没有公开结果公布区 | 信息缺失 | `apps/web/src/features/hackathons/HackathonDetailPage.tsx:348-404` | 详情页看不到最终获奖名单，只有事先写好的奖品说明与公告 |
| 没有 `/hackathons/:id/submit` 路由 | 路由缺失 | `apps/web/src/router.tsx:106-107` | 提交是详情页内的一个 section，不是独立页面，无法直接分享提交链接 |
| `judging` 状态对外不可见 | 状态折叠 | `apps/api/src/modules/hackathons/hackathons.service.ts:137-138`、`apps/web/src/features/hackathons/HackathonStatusBadge.tsx:28` | 评审期活动在前台列表与详情都显示为「已结束」，参赛者以为活动已截止 |
| 列表只有 2 个 tab | 信息架构 | `apps/web/src/features/hackathons/HackathonListPage.tsx:17-20,45-49` | `upcoming` 与 `active` 混在「正在报名」里，无「评审中」独立筛选 |
| 审核结论可能收不到 | 降级吞错 | `apps/api/src/modules/hackathons/hackathons.service.ts:618-623` | 通知发送失败只写日志，学员不知审核结果 |

> **近期收口**：补齐 `HackathonInviteDrawer` 邀请流与定向邮箱防抢领、`HackathonListPage` 补充 `QueryErrorState` 错误重试、`cancelRegistration` 增加已提交作品提示，并已解决 6 态评审状态徽章展示及审后前端编辑锁（与服务端状态锁对齐）。

## 相关文档

- 功能域：[黑客松全流程](../features/hackathon-lifecycle.md)
- 旅程索引：[用户旅程 README](./README.md)

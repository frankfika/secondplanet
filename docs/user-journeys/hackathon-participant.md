# 黑客松参赛 · Hackathon Participant Journey

> 角色：学员（`UserRole.student`） · 入口：`/hackathons` · 目标：发现一场黑客松、拿到入场票、组队、提交作品、知道结果

---

## 旅程概览

黑客松是平台上唯一带「名额竞争」属性的活动：报名要过审核，可邀请好友报名拿积分，审核通过后可在详情页组队与提交作品（已支持自动关联 `teamId`、全 6 态评审徽章与审后编辑锁），评审结果决定谁拿证书。目前详情页的组队、邀请与团队作品提交流均已打通，主要剩余「公开获奖榜单公布区」「`judging` 状态对外可见」等展示层缺口。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 发现活动 | `/hackathons` 列表页 | `GET /api/v1/hackathons`（状态按日期推导，`judging` 折叠为 `finished`） |
| 2. 报名与邀请 | `/hackathons/:id` → 「立即报名」抽屉 / 「邀请好友」抽屉 | `POST /api/v1/hackathons/:id/register`（支持 `?invite=<token>` 核销与奖励积分） |
| 3. 等审核 | 详情页报名状态卡 | `GET /api/v1/hackathons/:id/my-registration`，管理员改态后发通知 |
| 4. 组队 | `/hackathons/:id` 内「我的队伍」section | `GET/POST /api/v1/hackathons/:id/teams`、`/join`、`/leave`（支持 `?joinTeam=<id>`） |
| 5. 提交作品 | `/hackathons/:id` 内「我的作品」section | `GET/POST/PATCH /api/v1/hackathons/:id/submissions` |
| 6. 等结果与领证 | 通知中心 / 我的证书（详情页暂无公开获奖榜单） | 后台「作品/评审」`POST .../judge`，`winner` 自动发证 |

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

**失败/降级态**：通知发送失败只写日志、不回滚审核（`hackathons.service.ts:618-623`），学员可能收不到通知需回详情页自查。取消报名走确认弹窗「取消后需要重新报名，已提交的作品可能受影响」（`RegistrationFlow.tsx:150`）；后端若检测到所在队伍已有 `submitted` / `under_review` / `winner` 作品会拒绝取消（「所在队伍已提交作品，无法取消报名」），否则同步清理退队或顺延队长（`hackathons.service.ts:433-507`）；取消后重新报名即使内容未变也会重置为 `pending`（`hackathons.service.ts:377-401`）。

## 4. 组队

**用户目标**：拉几个人一起做，或者加入别人建的队。

**操作步骤**：1) 报名审核通过后，详情页 `#participation` 区域渲染「我的队伍」section（`apps/web/src/features/hackathons/HackathonDetailPage.tsx:334-340`、`apps/web/src/features/hackathons/TeamSection.tsx:35`）；2) 点「创建队伍」填队伍名称与口号，或点他人队伍卡片的「加入」（`TeamSection.tsx:120-169,200-220`）；3) 队长可点「邀请成员」复制 `/hackathons/:id?joinTeam=<teamId>` 链接，队友打开后出现专属「加入该队伍」横幅（`TeamSection.tsx:74-83,172-185`）；4) 退队点「退出队伍」走 `ConfirmDialog` 二次确认（`TeamSection.tsx:224-231`）。

**用户看到什么**：已加入队伍高亮卡显示成员列表与 `队长` 标记，以及 `{count} / {maxTeamSize} 人` 容量（`TeamSection.tsx:127-144,236-250`）；满员队伍按钮置灰为「已满员」。

**背后发生**：组队接口 `GET/POST /api/v1/hackathons/:id/teams`、`POST .../join`、`/leave`（`apps/api/src/modules/hackathons/hackathons.controller.ts:285-331`）。建队前置是报名 `approved`，同名队伍与「一人只能进一支队伍」在 `SERIALIZABLE` 事务里判定（`hackathons.service.ts:675-721`）；人数到 `maxTeamSize` 返回「队伍已满」（`hackathons.service.ts:746-748`）；队长退队即解散队伍（`hackathons.service.ts:771-775`）。

**失败/降级态**：队伍列表加载失败显示「队伍列表加载失败。重新加载」（`TeamSection.tsx:190-196`）；创建队伍未填名称行内报「请填写队伍名称」（`TeamSection.tsx:90-93`）。

## 5. 提交作品

**用户目标**：把作品交上去并确认已被接收。

**操作步骤**：1) 审核通过后详情页 `#participation` 下方同时出现「我的作品」section（`HackathonDetailPage.tsx:341-344` 渲染 `<SubmissionSection>` 时**并不传** `teamId`；`SubmissionSection` 自己回查 `GET /api/v1/hackathons/:id/teams` 找到本人所在队伍后，把 `teamId` 写进新建草稿的 payload —— `apps/web/src/features/hackathons/SubmissionSection.tsx:36-49,122,232`）；2) 点「新建草稿」，填作品标题、介绍、演示/仓库/视频三个链接，上传私有附件（`apps/web/src/features/hackathons/SubmissionSection.tsx`）；3) 点「保存草稿」；4) 在作品卡片上点「提交作品」。

**用户看到什么**：标题和介绍带红色星号，缺一个报「请填写作品标题」「请填写作品介绍」并聚焦。卡片左上角完整展示 6 种状态徽章（草稿 / 已提交 / 评审中 / 已获奖 / 未入选等）；进入 `under_review` / `winner` / `rejected` 后前端自动隐藏/锁定编辑与提交按钮。附件行可「下载附件」。

**背后发生**：`POST /api/v1/hackathons/:id/submissions` 建草稿（已入队时自动携带 `teamId`）、`PATCH .../submissions/:submissionId` 更新或改状态为 `submitted`（`hackathons.controller.ts:353,366`）。后端限定选手仅可提交 `draft` / `submitted`，进入 `under_review` / `winner` / `rejected` 后前后端同步锁定禁止选手修改（`hackathons.service.ts:799-807,877-882`、`SubmissionSection.tsx`）；要求标题与描述必填（`hackathons.service.ts:1298-1308`）、附件最多 10 个（`hackathons.service.ts:1254-1276`）；提交窗口由 `ensureSubmissionOpen` 判定（`hackathons.service.ts:1332-1348`）。

**失败/降级态**：活动未开始返回「提交尚未开始」，超过 `endDate` 或 `submissionDeadline` 返回「提交已截止」（`hackathons.service.ts:1338-1346`）；超过截止后前端把整块变只读并提示「提交已截止，作品现为只读状态」（`SubmissionSection.tsx:34,67`）。

## 6. 等结果与领证

**用户目标**：知道自己有没有获奖并拿到证书。

**操作步骤**：管理员或评委在后台「作品/评审」tab 调用 `POST /api/v1/hackathons/:id/submissions/:submissionId/judge` 评分定级后（`hackathons.controller.ts:388`、`apps/web/src/features/admin/hackathons/SubmissionsPanel.tsx:52`），获奖者会收到站内通知并在「我的证书」看到黑客松证书；但详情页本身尚无公开的获奖名单区块。

**用户看到什么**：详情页在提交区之下只有「活动说明」「规则与交付」「公告」「奖项说明」四块（`HackathonDetailPage.tsx:348-404`）。「奖项说明」是组织者事先写好的奖品描述，不是最终获奖名单。

**背后发生**：判为 `winner` 时后端给作品负责人和 `teamId` 关联的全体队员各签一张「黑客松证书」并发通知，对已持有效证书成员跳过重复通知（`hackathons.service.ts:1005-1062`）。网页端提交的作品会自动带上所属队伍 `teamId`（详情页不传，由 `SubmissionSection` 回查 `GET /api/v1/hackathons/:id/teams` 得到本人队伍后写入 payload，`apps/web/src/features/hackathons/SubmissionSection.tsx:36-49,122,232`），所以团队作品判为 `winner` 时全体队员均可自动获得证书。

**失败/降级态**：详情页看不到公开榜单，参赛者需去通知中心或 `/dashboard/certificates` 查看个人获奖结果，或依赖组织者在公告中公布名单。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 没有公开结果公布区 | 信息缺失 | `apps/web/src/features/hackathons/HackathonDetailPage.tsx:348-404` | 详情页看不到最终获奖名单，只有事先写好的奖品说明与公告 |
| 没有 `/hackathons/:id/submit` 路由 | 路由缺失 | `apps/web/src/router.tsx:106-107` | 提交是详情页内的一个 section，不是独立页面，无法直接分享提交链接 |
| `judging` 状态对外不可见 | 状态折叠 | `apps/api/src/modules/hackathons/hackathons.service.ts:137-138`、`apps/web/src/features/hackathons/HackathonStatusBadge.tsx:28` | 评审期活动在前台列表与详情都显示为「已结束」，参赛者以为活动已截止 |
| 列表只有 2 个 tab | 信息架构 | `apps/web/src/features/hackathons/HackathonListPage.tsx:17-20,45-49` | `upcoming` 与 `active` 混在「正在报名」里，无「评审中」独立筛选 |
| 审核结论可能收不到 | 降级吞错 | `apps/api/src/modules/hackathons/hackathons.service.ts:618-623` | 通知发送失败只写日志，学员不知审核结果 |

> **近期收口**：详情页已挂回 `TeamSection` 组队区、补齐 `HackathonInviteDrawer` 邀请流与定向邮箱防抢领、`HackathonListPage` 补充 `QueryErrorState` 错误重试、`cancelRegistration` 增加已提交作品锁定与自动退队，并已解决作品自动带 `teamId`（由 `SubmissionSection` 回查队伍后写入 payload）、6 态评审状态徽章展示及审后前端编辑锁（与服务端状态锁对齐）。

## 相关文档

- 功能域：[黑客松全流程](../features/hackathon-lifecycle.md)
- 旅程索引：[用户旅程 README](./README.md)

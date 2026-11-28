# 黑客松运营 · Admin Hackathon Operations

> 角色：管理员（`UserRole.admin`） · 入口：`/admin/hackathons` · 目标：建赛、配置报名表、审核报名、收作品、评审、发证

---

## 旅程概览

后台是黑客松唯一的编排台面。八步链路里建赛、配置报名表、审核报名、评委名单、收作品、作品评审与 `winner` 自动发证均已在后台 7 页签工作区接通；目前仍缺失「后台组队管理面板」「后台公告发布面板」「公开获奖榜单」。

> **访问前提（桌面端）**：整个 `/admin/*` 由 `AdminLayout` 包裹，**视口宽度 < 768px（`< md`）时只渲染 `MobileBlocked` 拦截页**（标题「请用桌面访问」+「复制当前链接到桌面浏览器」按钮），后台内容被 `hidden md:block` 隐藏（`apps/web/src/features/admin/AdminLayout.tsx:48-49`、`apps/web/src/components/MobileBlocked.tsx:48-72`）。在手机 / 小平板上按本文档找不到入口是**设计如此**，请用桌面浏览器访问。

| 阶段 | 界面入口 | 后端动作 | 可用性 |
| --- | --- | --- | --- |
| 1. 建赛 | `/admin/hackathons` → 基础信息 | `POST /api/v1/hackathons` | 可用 |
| 2. 配置报名表 | 同页「报名表」tab | `PATCH /api/v1/hackathons/:id` | 可用 |
| 3. 审核报名 | 同页「报名审核」tab | `PATCH .../registrations/:registrationId/review` | 可用 |
| 4. 组队 | —— | `GET/POST .../teams` | 后台无面板（参赛者在详情页可组队） |
| 5. 收作品 | 同页「作品/评审」tab | `GET .../submissions/all` | 可用 |
| 6. 评审 | 同页「评委」「作品/评审」tab | `GET/POST/PATCH/DELETE .../judges` · `POST .../judge` | 管理员后台可用；非 admin 评委无独立前端工作台 |
| 7. 公布结果 | —— | —— | 无结果字段、无公开获奖榜单、无后台公告面板 |
| 8. 发证 | 「作品/评审」tab 判 `winner` | `issueHackathonCertificates` 自动签发证书与通知 | 可用 |

## 1. 建赛

**用户目标**：创建一场黑客松并把时间闸门定好。

**操作步骤**：1) 打开 `/admin/hackathons`，点「新增黑客松」（`apps/web/src/features/admin/AdminHackathonsPage.tsx:326-333`）；2) 在「基础信息」填标题、地点、状态（保留 `upcoming / active / judging / finished / cancelled` 五态）、Hook 台词、双尺寸海报（横版 16:10 + 竖版 3:4）（`AdminHackathonsPage.tsx:36-43,356-460`）；3) 填四个时间闸门、团队人数上下限、规则、交付要求、奖项说明；4) 点保存。

**用户看到什么**：编辑区顶部是 7 个 tab：基础信息 / 报名表 / 报名审核 / 人员邀请 / 赞助商 / 评委 / 作品评审（`AdminHackathonsPage.tsx:44-52`）；新建态下后五个需要活动 ID 的 tab 禁用，必须先保存活动（`AdminHackathonsPage.tsx:348`）。台词输入框带 120 字计数与「主舞台实时预览」（`AdminHackathonsPage.tsx:362-389`）。保存成功弹「黑客松已创建，可继续配置报名表与海报」（`AdminHackathonsPage.tsx:191`）。列表加载失败渲染 `QueryErrorState` 重试（`AdminHackathonsPage.tsx:508-514`）。

**背后发生**：`POST /api/v1/hackathons`（`apps/api/src/modules/hackathons/hackathons.controller.ts:90`），字段含 `registrationMode`、`registrationFields`、四个时间与 `minTeamSize`/`maxTeamSize`。

**失败/降级态**：标题或介绍为空报「请填写标题和活动介绍」；时间非法报「请填写有效时间，结束时间必须晚于开始时间」；报名截止晚于开始报「报名截止时间不能晚于活动开始时间」；提交截止不在活动周期内报「作品提交截止时间必须位于活动周期内」（`AdminHackathonsPage.tsx:279-300`）。

## 2. 配置报名表

**用户目标**：决定参赛者要填哪些题。

**操作步骤**：切到「报名表」tab，用表单构建器加字段。

**用户看到什么**：字段类型可选文本、长文本、单选、多选、数字、URL、文件（`apps/web/src/features/admin/hackathons/RegistrationFormBuilder.tsx:13`、`146`）；单选/多选必须配选项（逗号分隔填写，`RegistrationFormBuilder.tsx:151`）；有「必填字段」勾选（`RegistrationFormBuilder.tsx:155`）。

**背后发生**：保存时把 `registrationFields` 整组写进活动记录，后端校验「单选和多选字段至少需要一个选项」（`RegistrationFormBuilder.tsx:23-26`）。

**失败/降级态**：报名方式选「外部报名」但没填外链，报「外部报名需要填写外链 URL」（`AdminHackathonsPage.tsx:293-296`）。

## 3. 审核报名

**用户目标**：按报名表答案决定放谁进来。

**操作步骤**：切到「报名审核」tab，按状态筛选或搜姓名/邮箱/昵称，点眼睛图标打开详情抽屉（`apps/web/src/features/admin/hackathons/RegistrationsPanel.tsx:46-70`）。

**用户看到什么**：表格四列 —— 报名人、提交时间、审核状态徽章、审核备注（`RegistrationsPanel.tsx:61-62`）。抽屉展示「提交时表单快照」，file 题渲染成可下载按钮（`RegistrationsPanel.tsx:154-158`）。底部三按钮：「通过报名」「设为候补」「拒绝报名」，当前态显示「当前：已通过」（`RegistrationsPanel.tsx:16-20`、`170`）。列表空态写「暂无报名 — 在「报名表」里配置题目后, 参赛者即可在站内提交报名」（`RegistrationsPanel.tsx:75`）。

**背后发生**：`PATCH /api/v1/hackathons/:id/registrations/:registrationId/review`（`hackathons.controller.ts:226`），列表查询已过滤 `deletedAt: null`（`hackathons.service.ts:530,540`）。已通过/已拒绝是终态，后端要求显式 `force`，否则抛 409 并提示「如需变更请使用强制改态并二次确认」（`apps/api/src/modules/hackathons/hackathons.service.ts:579-585`）；前端也先弹 `confirm` 再带 `force: true`（`RegistrationsPanel.tsx:136-144`）。改态后给学员发通知（`hackathons.service.ts:606-617`）。

**失败/降级态**：通知发送失败只写日志，不回滚审核（`hackathons.service.ts:618-623`）；附件下载链接获取失败弹「附件下载链接获取失败」（`RegistrationsPanel.tsx:127`）。

## 4. 组队

**用户目标**：看谁跟谁一队，必要时调整。

**用户看到什么**：后台没有队伍面板。7 个 tab 里没有「队伍」。

**背后发生**：`GET /api/v1/hackathons/:id/teams` 是公开端点（`hackathons.controller.ts:285`），后台侧只能自行调用或前往前台详情页查看。

**失败/降级态**：建队前置是报名必须 `approved`（`apps/api/src/modules/hackathons/hackathons.service.ts:681`），同名队伍与重复入队都在事务里拦截（`hackathons.service.ts:687-700`）；人数满返回「队伍已满」（`hackathons.service.ts:746-748`）。这些校验目前仅在前台详情页 `TeamSection` 触发。

## 5. 收作品

**用户目标**：看到所有队伍和个人交上来的作品。

**操作步骤**：切到「作品/评审」tab（`AdminHackathonsPage.tsx:51,502`、`apps/web/src/features/admin/hackathons/SubmissionsPanel.tsx:52`）。

**用户看到什么**：作品列表展示标题、队伍/提交人、状态标签（草稿 / 已提交 / 评审中 / 入围 / 获奖 / 未通过）、评分、评语与评审人（`SubmissionsPanel.tsx:92-120`）。

**背后发生**：`GET /api/v1/hackathons/:id/submissions/all`（`hackathons.controller.ts:343`、`apps/api/src/modules/hackathons/hackathons.service.ts:916-928`），统一序列化 `score` 为 number。

**失败/降级态**：加载失败显示「作品加载失败」+「重试」（`SubmissionsPanel.tsx:86-90`）。

## 6. 评审

**用户目标**：配置评委名单、给作品打分、定 winners。

**操作步骤**：1) 在「评委」tab 管理评委名单，绑定 `userId`（`AdminHackathonsPage.tsx:50,501`、`apps/web/src/features/admin/hackathons/JudgesSponsorsPanel.tsx:50`）；2) 在「作品/评审」tab 点击操作列展开打分表单（0–100 分、评语、状态选择 `under_review` / `shortlisted` / `winner` / `rejected`），若选 `winner` 会弹二次确认「获奖会立即签发黑客松证书」（`SubmissionsPanel.tsx:30-35,202`）。

**用户看到什么**：`JudgesPanel` 提示「填『评委账号 userId』后，该账号登录即可在作品评审里打分；留空只作为展示名片」（`JudgesSponsorsPanel.tsx:112-114`）；`SubmissionsPanel` 提交后 toast「评审已提交」并刷新列表（`SubmissionsPanel.tsx:62-71`）。

**背后发生**：评委 CRUD 走 `GET/POST/PATCH/DELETE /api/v1/hackathons/:id/judges`（`hackathons.controller.ts:429-482`、`hackathons.service.ts:1365-1442`）；评审走 `POST /api/v1/hackathons/:id/submissions/:submissionId/judge`（`hackathons.controller.ts:388`）。评审权限是 admin 或该活动评委，拿不到评审人身份一律拒绝「你不是该黑客松的评委, 无法评审作品」（`hackathons.service.ts:983-999`）。评审写审计日志 `HACKATHON_SUBMISSION_JUDGE`（`hackathons.service.ts:963-969`）。

**失败/降级态**：非 admin 评委虽然在后端有权限，但 `/admin/*` 受 `AuthGuard requireAdmin` 拦截跳转 `/403`（`AuthProvider.tsx:309-311`），没有独立前端评委工作台路由。

## 7. 公布结果

**用户目标**：让参赛者看到谁获奖。

**用户看到什么**：没有结果发布区。管理员能填的「奖项说明」只是活动简介的一部分（`AdminHackathonsPage.tsx:472`）。

**背后发生**：黑客松表没有结果字段，controller 没有发布结果端点；公告接口存在（`POST .../announcements`，`hackathons.controller.ts:266`）但 `apps/web` 里只有列表页读取、没有后台创建调用（`apps/web/src/lib/hackathonsApi.ts:192`）。

**失败/降级态**：公开结果榜单缺失，公告后台同样没有发布面板。

## 8. 发证

**用户目标**：给获奖者发证书。

**操作步骤**：在「作品/评审」tab 将作品状态判为 `winner` 并确认提交（`SubmissionsPanel.tsx:202`），证书即出现在学员「我的证书」页的「黑客松」分类（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:50`）。

**用户看到什么**：获奖者收到站内通知「黑客松获奖证书已签发」，点击跳转 `/dashboard/certificates/:id`（`hackathons.service.ts:1054-1060`）。

**背后发生**：判为 `winner` 时自动给作品负责人与 `teamId` 关联的全体队员各签一张「黑客松证书」，对已持有未撤销证书的成员跳过重复通知（`hackathons.service.ts:1005-1062`）。

**失败/降级态**：网页端提交的作品会自动带上 `teamId`（详情页不传该字段，由 `SubmissionSection` 回查 `GET /api/v1/hackathons/:id/teams` 找到本人所在队伍后写入新建草稿的 payload，`apps/web/src/features/hackathons/SubmissionSection.tsx:36-49,122,232`），因此队友同样能自动获证。**前提**：队伍成员关系要能查到 —— 若参赛者尚未建队 / 入队，或用了绕过前端直接调 `POST /api/v1/hackathons/:id/submissions` 的方式且未自带 `teamId`，则只有提交人本人能拿证。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 非 admin 评委没有独立前端工作台 | 入口缺失 | `apps/web/src/lib/auth/AuthProvider.tsx:309-311`、`apps/api/src/modules/hackathons/hackathons.controller.ts:388,429` | 后端支持按 `judges.userId` 放行评委，但前端评审与评委面板都在 `/admin/hackathons/:id` 内，非管理员被跳到 `/403` |
| 后端把 `judging` 折叠为 `finished` | 状态折叠 | `apps/api/src/modules/hackathons/hackathons.service.ts:137-138`、`apps/web/src/features/hackathons/HackathonStatusBadge.tsx:28` | 后台已能保留并保存 `judging`（「评审中」），但前台公开接口与徽章仍一律折成 `finished`（「已结束」） |
| 没有结果公布机制 | 信息缺失 | `apps/api/src/modules/hackathons/hackathons.controller.ts:266` | 无结果字段、无公开获奖榜单端点与面板；参赛者详情页看不到获奖名单 |
| 公告无后台发布面板 | 入口缺失 | `apps/web/src/lib/hackathonsApi.ts:192` | `createAnnouncement` 只有 API 封装，后台 7 个 tab 里无公告管理界面 |
| 后台无队伍管理面板 | 入口缺失 | `apps/api/src/modules/hackathons/hackathons.controller.ts:285` | 后台无法在工作区内直接查看或调整队伍 |

> **近期收口**：Wave 1 已补齐后台「评委」（`JudgesPanel` + `.../judges` CRUD）与「作品/评审」（`SubmissionsPanel` + `.../judge` 触发 `winner` 发证）两个 tab、`AdminHackathonsPage` 保留 `judging` 状态并补充列表 `QueryErrorState`、非 admin 访问 `/admin/*` 跳 `/403`（不再静默回首页）、以及 `listRegistrations` 过滤 `deletedAt: null` 和获奖重复通知抑制。

## 相关文档

- 功能域：[黑客松全流程](../features/hackathon-lifecycle.md)
- 旅程索引：[用户旅程 README](./README.md)

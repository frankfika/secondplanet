# 黑客松改进方案（synthesis）

- 日期：2026-12-05
- 依据：`review/HACKATHON-REVIEW-2026-12-05.md`（观察 + 实测），本文件只写「改成什么」
- 范围：邀请与积分、后台管理、对外展示、导出能力
- 排序原则：**先修「让外面的人看到错东西 / 让账对不上」的，再修「后台干不了活」的，最后修「不好用」的。**

---

## 1. 需要你拍板的 4 个决策

### D1 邀请积分口径：取消报名后，邀请人那笔积分怎么办？

现状：受邀者报名成功 → 邀请人立刻 +N 分；**受邀者取消报名 → 积分不回收**（`hackathons.service.ts:517-553` 只写 `status='cancelled'`，不碰账）；抽屉里「已获得 N 积分」把已取消的也算进去（`HackathonInviteDrawer.tsx:45`）。账和实际有效报名对不上。

| 选项 | 做法 | 代价 |
|---|---|---|
| **A（推荐）取消即回收** | `cancelRegistration` 在同一事务里：软删那笔 `point_transactions`（`schema.prisma:1267` 注释已写明「修正错账 / 退积分」走 `deletedAt`）+ 扣减邀请人余额 + 重算等级 + 把 `rewardPointsAwarded` 置 0 + 通知邀请人 | 需要处理「回收后再报名」：现在 `award` 的幂等键是 `(userId, refType, refId)`，软删后 `findUnique` 仍会命中（`points.service.ts:73-84`），会导致**回收后重新报名不再发分**。要么幂等查询加 `deletedAt: null` 过滤，要么明确接受「回收后不重发」 |
| B 活动结束后统一结算 | 报名期间只记「待发」，活动结束后按有效报名一次性发放 | 邀请人要等很久才拿到分（演出站这种跑到 2027-02 的活动尤其明显）；需要新增待发账本 + 结算任务 |
| C 保持不回收，只补可见性 | 后台能查到「已发但报名已取消」的记录，支持人工冲正 | 账仍然对不上，靠人工 |

### D2 报名要不要真审核？

现状：报名即通过（`hackathons.service.ts:475-485` 写死 `reviewStatus: approved`），`reviewStatus`/`reviewNote`/`reviewedAt` 字段还在但没有写入路径；后台报名面板**完全只读**（无任何 mutation）；`checked_in` 状态全仓无写入代码，界面上的「已签到」徽章永远出现不了；`docs/QA_TEST_GUIDE.md:127-128` 还在写「对学员的报名执行 通过 / 拒绝 / 候补 / 签到 操作」——文档描述的是不存在的功能。

- 选「不做审核」：删掉 `reviewStatus` 相关展示与文案，后台只补 **签到 + 代取消 + 状态筛选**。
- 选「做审核」：恢复审核流（待审/通过/拒绝/候补），报名按钮改为「提交申请」，工作量明显更大。

### D3 活动发布态怎么加？

现状：模型里没有草稿/发布字段，`findAll` 的 `where` 只有搜索条件（`hackathons.service.ts:185-192`），测试活动和已取消活动与真实活动同一口径对外（实测线上列表 7 场里有 2 场测试活动 + 1 场已取消）。

- **A（推荐）加 `published Boolean @default(true)`**：一次迁移，列表/详情默认只出 `published = true`，后台可一键下架。改动面小、语义清晰。
- B 给 `HackathonStatus` 加 `draft` 枚举：会污染 `effectiveStatus()`（`:160-178`）、`register()` 的状态拦截（`:400-410`）和所有状态判断，风险大。
- C 复用 `isFeatured`：语义不同，会把「精选」和「是否公开」混在一起。

### D4 评委/赞助商面板：挂载还是删掉？

现状：`JudgesSponsorsPanel.tsx`（333 行，含完整 CRUD + 二次确认）全仓唯一引用是它自己的测试，**后台没有任何入口**；而 `assertCanJudge`（`hackathons.service.ts:891-908`）要求非 admin 必须命中 `Judge` 记录 → 没有 UI 就无法任命外部评委，评审只能 admin 一个人扛。链路本身是通的：`CreateJudgeDto.userId`（`hackathons.dto.ts:475-479`）支持绑定登录账号，且有自评拦截（`:917-925`）。

- **推荐挂载**（成本极低，直接解决「评审只能 admin 扛」）。
- 若短期不用评委，就删掉面板和 `docs` 里的相关描述，别留半截功能。

---

## 2. P0 —— 现在就在对外造成错误认知

### P0-1 列表没有发布态，测试活动对外可见
- 现状：线上 `/hackathons` 挂着「测试专用黑客松（QA 验收场）」「测试黑客松」，「N 场正在开放报名」指向的是 QA 场；API 还会返回已取消活动。
- 改成：按 D3 加 `published`，`findAll` 默认过滤 `published = true` 且排除 `cancelled`；后台列表保留全部并加「已下架」标识；把现有 3 场测试活动下架。
- 涉及：`prisma/schema.prisma`、`hackathons.service.ts:180-225`、`HackathonListPage.tsx:48-58`、`AdminHackathonsPage.tsx`。

### P0-2 邀请归因只对「首次报名」生效，静默丢归因
- 现状：`hackathons.service.ts:442` 与 `:513` 都被 `if (!existing)` 卡住 —— 已报名（含已取消）的用户带码提交会**静默跳过**校验与归因，报名成功、零提示；前端还写着「报名后推荐关系固定，请确认推荐码无误」（`RegistrationFlow.tsx:503-505`）。实测复现见 review §7 第 4/5 步。
- 改成：
  1. 归因判定从「有没有报名记录」改为「有没有**已归因**记录」：`priorAttribution`（`:1920-1923`）已经在查 `inviteeUserId = userId AND status='accepted'`，把外层的 `!existing` 去掉、统一走这个判断即可，取消后重报能正常归因。
  2. 带码但无法归因时，给用户**明确提示**而不是静默：报名成功后 toast「你已有报名记录，本次未关联邀请人」。
  3. 前端文案改成实际情况，别再承诺「推荐关系固定」。
- 涉及：`hackathons.service.ts:442-456`、`:513`、`RegistrationFlow.tsx:490-507`。

### P0-3 「我收到的邀请」永远是空的，且接受后即消失
- 现状：后端只返回 `status='pending'` 且指定了受邀人的邀请（`:1730-1736`）；而创建邀请的 DTO 只能填附言（`hackathons.dto.ts:275-281`），生成的都是受邀人字段为 NULL 的通用链接 → 实测三个账号全部返回 `[]`。即使将来支持指定受邀人，邀请一旦被接受也会立刻从列表消失。
- 改成：
  1. 列表口径从「pending」改成「与我相关」：通用链接不按人过滤，改为**按 `?invite=token` 访问时记录访问关系**，或更简单——个人中心展示「我通过邀请报名的活动」（从 `hackathon_invitations` 里 `inviteeUserId = 我` 的 accepted 记录反查），而不是「待我接受的邀请」。
  2. 保留 pending 列表用于「还没报名但被邀请」的场景，同时把已接受的移到「我通过邀请参加的活动」，不再消失。
- 涉及：`hackathons.service.ts:1722-1757`、`ProfilePage.tsx:104-118`、`:407-437`。

### P0-4 积分账实不符（见 D1）
- 改成：按 D1 选定的口径执行；同时把抽屉的「已获得 N 积分」改成**净获得**（扣掉已回收的），并在后台邀请统计里单列「已发 / 已回收 / 净额」三列。
- 涉及：`hackathons.service.ts:517-553`（取消）、`:2004-2030`（发放）、`HackathonInviteDrawer.tsx:45`、`InvitationRecords.tsx:37-67`（导出列）。

### P0-5 「黑客松演出站」的配置本身让报名和邀请都不可用
- 现状（生产实测）：`register_deadline = 2026-11-29` 已过、活动跑到 2027-02-23、`allow_invitations = 0`、0 人报名。前台显示「报名已截止」，任何邀请链接/推荐码在这场都直接无效。
- 这不是代码缺陷，是配置。但后台看不出来：编辑页不会提示「报名已截止但活动仍在进行」「邀请未开启」。
- 改成：后台活动列表与编辑页加三个**状态警示**——「报名已截止但活动未结束」「活动进行中但 0 报名」「邀请未开启」；列表页把「报名中 / 报名已截止 / 邀请开 / 邀请关」做成显式列。
- 涉及：`AdminHackathonsPage.tsx:565-656`（列表列）、`:296-340`（保存前校验提示）。

---

## 3. P1 —— 后台干不了活 / 导出太一般

### P1-1 报名管理只读
- 现状：`RegistrationsPanel.tsx` 全文无任何 mutation，只有搜索 + 「查看报名详情」；后端只有 GET（`hackathons.controller.ts:254-261`，summary 却写「报名审核列表」）。
- 改成（按 D2）：
  - 必做：**签到**（`checked_in` 现在全仓无写入路径）、**代取消**（带二次确认 + 写审计）、**按状态筛选**（有效/已取消/已签到）、**批量导出所选**。
  - 若 D2 选「做审核」：再加 通过/拒绝/候补。
- 涉及：`RegistrationsPanel.tsx`、新增 `PATCH /hackathons/:id/registrations/:registrationId`、`hackathons.dto.ts:283-301`（加状态筛选）。

### P1-2 评委/赞助商面板未挂载
- 按 D4 挂载到后台（推荐），入口放在「活动管理」页签里，和「邀请」同级。
- 涉及：`AdminHackathonsPage.tsx` 或 `AdminHackathonPeoplePage.tsx` 的 TabPanel。

### P1-3 邀请记录在后台不可见、不可撤销
- 现状：`getInvitationSummary` / `listInvitations(scope=all)` / `revokeInvitation` 后端齐备（`hackathons.controller.ts:154-235`），web 端**只有定义、从不调用**；`InvitationsPanel` 只有配置 + 生成自己那条链接。
- 改成：后台「邀请」页签补一张**邀请记录表**（邀请人 / 类型（通用链接 or 指定邮箱）/ 状态 / 受邀人 / 积分 / 创建时间 / 操作[撤销]），并把 `getInvitationSummary` 的双口径（记录条数 vs 去重人数）直接写在表头。
- 涉及：`InvitationsPanel.tsx:212-250`、新增记录表组件。

### P1-4 导出能力矩阵（这块最欠缺）

| 数据 | 现状 | 要补什么 |
|---|---|---|
| 报名名单 | ✅ CSV（`hackathons.service.ts:1822-1888`），列 = 报名人ID/姓名/邮箱/状态/邀请人ID/邀请人/报名时间 + 各字段答案 | 状态列中文化（现在导出 `registered`/`cancelled`/`checked_in` 英文原值）；加**签到时间**、**审核状态**；支持**按当前筛选导出**（现在永远全量）；联系方式单独成列（现在混在答案列里） |
| 邀请统计 | ✅ 客户端生成 CSV（统计 + 明细，`InvitationRecords.tsx:37-67`） | 表头写清口径（记录条数 vs 去重人数）；明细加**邀请码**与**积分是否已回收**；加「待接受 / 已撤销」列 |
| 参赛作品 | ❌ 没有 | 作品名 / 作者 / 邮箱 / 状态 / 评分 / 评语 / 材料链接 / 提交时间；支持按状态筛选导出 |
| 用户 | ❌ 没有 | 按当前筛选导出（现在列表写死 100 条、无分页、无截断提示） |
| 积分流水 | ❌ 没有全站视图 | 用户详情只有最近 20 条（`AdminUsersPage.tsx:743-749`）；需要全站流水 + 按活动/来源筛选 + 导出（做 D1 回收时必须有，否则无法对账） |
| 审计日志 | ❌ 没有 | 现有页面 20 条/页、无导出；做 P1-5 后建议一并支持导出 |

通用问题：所有导出都是「点一下直接下载」，**无进度、无失败重试**（失败只有一句 toast，`AdminHackathonPeoplePage.tsx:88-89`）；大活动全量导出没有分片或异步任务。

### P1-5 审计日志查不到「谁改了什么」
- 现状（生产实测）：`HACKATHON_UPDATE` 的 `details` 只有 `{"title":"…"}`；报名创建/取消、邀请创建/撤销**完全没有审计**；前端「黑客松」页签只传 `entity=hackathon`，而 `list()` 是精确匹配（`audit-log.service.ts:97-106`），作品评审与公告记录看不到。
- 后果：演出站那 4 次 PATCH 无法还原是否动过邀请开关。
- 改成：`HACKATHON_UPDATE` 记**字段级 diff**（改前/改后，只记变更字段）；报名/取消/邀请创建/撤销/积分发放与回收全部写审计；前端页签按 entity 分组时把 `announcement`/`submission`/`hackathon_registration`/`hackathon_invitation` 一并纳入。
- 涉及：`hackathons.service.ts:278-281`、`:334-336`、`:517-553`、`:1477-1516`、`:1652-1679`、`AdminAuditLogsPage.tsx:30-37`。

### P1-6 列表类页面无搜索/分页，后端硬顶 100
- 黑客松后台列表（`AdminHackathonsPage.tsx:173-176`）、用户列表（`AdminUsersPage.tsx:153-173`）、课程列表（`AdminCoursesPage.tsx:110-116`）、参赛作品（`SubmissionsPanel.tsx:70-73`）都是「一次拉全量 / 写死 100 条」，且**无截断提示**；超过 100 场后连深链接编辑都失效。
- 改成：统一分页（后端 `skip/take` + 返回 `total`）+ 搜索 + 「仅显示前 N 条」提示；作品列表加状态筛选。

### P1-7 危险操作与状态丢失
- 课程删除单击即删、无确认、成功失败都无提示（`AdminCoursesPage.tsx:585-591`、`:146-152`）；改用户角色/重置密码无二次确认（`AdminUsersPage.tsx:579-597`）。
- 切页签丢评审草稿与筛选条件（`Tabs.tsx` 默认卸载，`AdminHackathonPeoplePage.tsx:136-161` 未传 `keepMounted`）。
- 系统设置页保存一行会清掉其他未保存的修改（`AdminSettingsPage.tsx:237-260`、`:307-337`）。
- 改成：删除/改角色/重置密码统一走 `ConfirmDialog`；mutation 统一 `onError` toast；人员页三个 TabPanel 传 `keepMounted`；设置页改成「显式脏数据 + 批量保存部分成功时列出失败项」。

---

## 4. P2 —— 对外展示与报名体验

### P2-1 详情页缺三块内容
- 现状：赞助商（`hackathons.controller.ts:520-525` 有公开接口）、评委（详情接口已返回 `judges`）、作品数（`_count.submissions`）**前端全都没渲染**；未报名用户看不到任何作品区（`HackathonDetailPage.tsx:343`）。
- 改成：详情页补「评委阵容」「赞助商」「作品墙（已提交作品列表，公开只显示标题+作者+简介，材料链接按权限）」三块；报名人数与作品数分开显示。

### P2-2 展示正确性
- 活动不存在时显示「请检查网络后重试」（`HackathonDetailPage.tsx:151-162` 覆盖了 404 专用文案，`:168-177` 的「黑客松不存在」分支不可达）→ 改成按 status 分流。
- JSON-LD 硬编码「如期举行 / 线上」（`:221-222`）→ 按 `status` 与 `eventFormat` 映射，已取消活动输出 `EventCancelled`。
- 同一活动在不同接口状态不一致（列表/详情用 `effectiveStatus()` 按日期重算，邀请预览返回数据库原值 `hackathons.service.ts:1713`）→ 统一走 `effectiveStatus()`。
- 列表卡片日历角标用本地时区、正文用北京时间（`HackathonPosterTicket.tsx:74-76`）→ 统一北京时间。
- 兜底封面依赖列表内序号（`HackathonListPage.tsx:140` 传 `seed={idx}`）→ 改成按活动 id 哈希，翻页/切页签不再变图。
- 横版 banner 失败会连带降级竖版海报（`HackathonPosterTicket.tsx:121-124`）→ 两个 fallback 拆开。

### P2-3 列表与首页性能
- 首页黑客松区块拉 3 次全量列表（`HomePage.tsx:299-302`、`:320`），后端 status 过滤在 JS 里做（`hackathons.service.ts:185-224`），每次都传全量正文与表单 JSON → 后端把 status 过滤下推到 SQL，并给首页一个只含卡片字段的轻量接口。
- 列表搜索无 debounce，输入时整块闪成「加载中」（`HackathonListPage.tsx:39-46`、`:133-134`）→ 加 300ms debounce + `placeholderData: keepPreviousData`。

### P2-4 报名体验
- 限流弹英文 `ThrottlerException: Too Many Requests`（`hackathons.controller.ts:137` + `all-exceptions.filter.ts:25-31` + `apiError.ts:44-53`）→ 后端给 429 统一中文 message，前端报名链路加 429 分支（同仓 `AiGeneratePanel.tsx:225-227` 已有现成写法）。
- 限流 2 次/秒/IP 会让同时提交的第二个人失败 → 报名接口按用户维度限流（或放宽 short 限额），并对 429 做自动重试一次。
- URL 题前端零校验（`RegistrationFlow.tsx:411-428`、`:436` `noValidate`）→ 提交前补协议校验，行内报错。
- 必填附件题被前端静默丢弃（`:303`）、后端对 file 题「有值报错、缺省跳过」（`hackathons.service.ts:1079-1082`）→ 表单上明确提示「该题已停用」，或后台保存时强制把 file 题转成链接题。
- 推荐码永久驻留 localStorage（`:307-315`、`:349-357`）→ 报名成功后清掉；失效码导致整次报名 400（`hackathons.service.ts:442-455`）→ 改成「码无效时提示并允许去掉码继续报名」，不要用一个选填项阻断整单。
- 跨过截止瞬间抽屉静默消失（`:56` + `:144`）→ 关闭前提示「报名已截止」。

---

## 5. 建议的落地顺序

| 批次 | 内容 | 预估 | 验收方式 |
|---|---|---|---|
| **第 1 批：对外正确性** | P0-1（发布态 + 下架测试活动）、P0-5（后台配置警示）、P2-2（404 文案 / JSON-LD / 状态口径） | 1–2 天 | 线上 `/hackathons` 只剩真实活动；点开已删除活动显示「活动不存在」；后台列表能一眼看出「报名已截止 / 邀请未开」 |
| **第 2 批：邀请与积分** | P0-2（归因口径）、P0-3（我收到的邀请）、P0-4（按 D1 回收积分）、P1-3（后台邀请记录表 + 撤销） | 2–3 天 | 复跑 review §7 的 7 步实验：取消后重报能归因、积分净额正确、后台能看到并撤销邀请 |
| **第 3 批：后台管理与导出** | P1-1（签到/代取消/筛选）、P1-2（挂载评委面板）、P1-4（导出矩阵）、P1-5（字段级审计）、P1-6（分页搜索） | 3–5 天 | 每类数据都能按筛选导出；外部评委账号能登录并评审；改邀请开关后审计里能看到改前改后 |
| **第 4 批：体验打磨** | P2-1（详情页三块）、P2-3（性能）、P2-4（报名体验）、P1-7（确认与状态丢失） | 2–3 天 | 详情页能看到评委/赞助商/作品；搜索不闪动；429 与失效推荐码都有中文提示 |

**依赖关系**：第 2 批的积分回收依赖第 3 批的积分流水视图才能对账，建议 P1-4 里的「积分流水」提前到第 2 批一起做；P0-1 的 `published` 迁移要先在生产备份后执行（当前生产 7 场活动、21 条报名、8 条邀请）。

---

## 6. 这份方案里我不确定、需要你确认的地方

1. **D1–D4 四个决策**（积分口径 / 是否恢复审核 / 发布态方案 / 评委面板去留）—— 不同选择会改变第 2、3 批的工作量。
2. **「作品墙」是否要公开**：现在作品列表接口是 admin-only（`hackathons.controller.ts:335-338`），公开展示需要新增脱敏接口（不暴露材料链接与提取码）。这是产品决定，不是技术决定。
3. **邀请是否要支持「指定受邀人」**：现在只能生成通用链接（`hackathons.dto.ts:275-281`）。如果要做「我收到的邀请」的真实语义（待我接受），就需要加 `inviteeEmail`/`inviteeUserId` 入参并改归因逻辑；不做的话，个人中心应该改成展示「我通过邀请参加的活动」。
4. **演出站的报名截止是否要延长**：这是运营决定，改完记得同时确认邀请开关（当前关闭）。

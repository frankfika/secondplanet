# 黑客松「报名 / 展示 / 邀请 / 后台」完整 review

- 日期：2026-12-05
- 审查对象：工作区 HEAD `1b8d745`（v1.13.2）
- **生产实测**：`/opt/secondplanet-enterprise/current` → `releases/1b8d745…`，`package.json` version = 1.13.2，api/web 容器镜像 tag = `1b8d745…`，已运行 4 天。**本地 HEAD 与生产同版本**，本报告所有代码结论对线上成立。
- 手段：读码 + 生产库只读查询 + 线上公开接口只读调用。**未修改任何代码，未做任何写操作，未做浏览器/压测验证。**
- 证据标记：
  - `[已复核]` = 我本人读过该行或生产实测
  - `[读码]` = 子 agent 报告，行号未逐条复核
  - `[推测]` = 需运行时验证

---

## 0. 生产现状（实测事实，先看这个）

线上 `hackathons` 表共 7 场，`GET /api/v1/hackathons` 公开返回全部 7 场：

| 活动 | 状态 | 报名截止 | 活动结束 | 邀请 | 报名数 |
|---|---|---|---|---|---|
| 测试专用黑客松（QA 验收场） | upcoming | 2026-12-18 | 2026-12-31 | **开** | 6 |
| QA回归临时场-1796088060337 | cancelled | 2026-12-09 | 2026-12-10 | 关 | 0 |
| **黑客松演出站** | active | **2026-11-29（已过）** | 2027-02-23 | **关** | **0** |
| 测试黑客松 | finished | 2026-11-30 | 2026-11-30 | 关 | 12 |
| LLM 应用开发大赛 | finished | 2026-08-23 | 2026-08-25 | 关 | 0 |
| 多模态 Hackathon | finished | 2026-08-17 | 2026-08-21 | 关 | 0 |
| 开源模型微调挑战 | finished | 2026-07-08 | 2026-07-24 | 关 | 0 |

`[已复核]` 由此直接得出的三件事：

1. **唯一开了邀请的活动是 QA 验收场**。真实活动「黑客松演出站」`allow_invitations = 0`。
2. **「黑客松演出站」现在报不了名**：报名截止 2026-11-29 12:34 已过（活动本身跑到 2027-02-23，作品截止 2026-12-31），前台按钮渲染为「报名已截止」，`register()` 会 403。0 人报名。
3. **公开列表里挂着两场测试活动**，且「N 场正在开放报名」这个计数当前指向的是 QA 验收场（唯一 `isHackathonRegistrationOpen` 为真的活动）。

`hackathon_invitations` 表共 8 行，全部属于 QA 验收场：5 条 pending（均为 `invitee_email IS NULL` 的通用分享链接）、3 条 accepted。**演出站没有任何邀请记录。**

`audit_logs` 共 77 行，最后一条 2026-12-01 01:29；演出站在 11-30 09:19 与 12-01 01:19/01:20 共被 PATCH 过 4 次。

---

## 1. 报名

### 1.1 一个「选填」的推荐码可以让整次报名 400 失败 `[已复核]`

- 现象：用户带着推荐码（或浏览器里存着旧推荐码）报名，填完整张表点提交，直接失败，提示「推荐码无效或已停用，请核对后重试」——但推荐码是选填项，用户不会想到要清掉它。
- 证据：`apps/api/src/modules/hackathons/hackathons.service.ts:442-455`。只要 `!existing && inviteToken` 非空，服务端就校验令牌，任何一条不满足即 `BadRequestException`，**阻断整次报名**而不是忽略该字段：
  - `!hackathon.allowInvitations`（活动没开邀请）
  - 令牌不存在 / `hackathonId` 不匹配
  - `invitation.status !== 'pending'`
  - `invitation.inviterId === userId`（自己用自己的码）

### 1.2 推荐码被永久存在浏览器里，失效后一直预填、一直阻断 `[已复核]`

- 现象：用户曾经用某个邀请链接报过名（或手填过推荐码），之后该码失效（活动关了邀请 / 链接被撤销），用户再次报名时表单里仍然自动填着这个旧码，提交就一直报 1.1 的错。
- 证据：`apps/web/src/features/hackathons/RegistrationFlow.tsx:307-315`（初始值优先取 URL 的 `invite`，否则读 `localStorage`）+ `:349-357`（每次输入都写回 `localStorage`，**从不清理**，只有报名成功才删 `:371-378`）。key = `sp_hackathon_reg_draft_<hackathonId>:<userId>:recommendation`。

### 1.3 取消后重新报名，推荐码被静默忽略 `[已复核]`

- 现象：用户取消报名后带着同一个邀请链接重新报名，页面上推荐码还在、也提示「报名已提交」，但邀请归因不建立、邀请人拿不到积分，双方都没有任何提示。
- 证据：邀请校验与归因都被 `!existing` 卡住 —— `hackathons.service.ts:442`（`if (!existing && inviteToken?.trim())`）与 `:513`（`if (!existing) await this.acceptMatchingInvitationsLocked(...)`）。取消后 `existing` 一定存在（`status='cancelled'`），两条路径全部跳过。

### 1.4 取消报名不回收邀请积分 `[已复核]`

- 证据：`cancelRegistration`（`hackathons.service.ts:517-553`）只写 `status: 'cancelled'`，不碰 `HackathonInvitation.rewardPointsAwarded`；积分发放后全仓无撤销路径。`[读码]` 发放点在 `:2018-2043`。

### 1.5 报名被限流时弹英文技术串，且按 IP 分桶 `[已复核]`

- 现象：用户提交报名看到 toast「ThrottlerException: Too Many Requests」。`[推测]` 若限流按出口 IP 分桶，公司/校园/活动现场同一 WiFi 下的用户会共用 20 次/分钟这一个桶。
- 证据：`apps/api/src/modules/hackathons/hackathons.controller.ts:137` `@Throttle({ short: { limit: 2, ttl: 1000 }, medium: { limit: 20, ttl: 60000 } })`；`apps/api/src/common/filters/all-exceptions.filter.ts:25-31` 把 HttpException 的字符串 body 原样当 message；`apps/web/src/lib/apiError.ts:44-53` 直接取 `response.data.message`（该英文串不在 `:26-27` 的通用英文兜底正则里，所以不会被替换成中文）；`apps/web/src/hooks/useApiMutation.ts:65-71` 默认 toast。同仓 `apps/web/src/components/AiGeneratePanel.tsx:225-227` 有 429 专用中文分支，报名链路没有。`[读码]` 分桶：`apps/api/src/main.ts:21` `trust proxy = 1`，无自定义 tracker。

### 1.6 必填的附件题被前端静默丢弃，后端对 file 题「有值报错、缺省跳过」`[已复核]`

- 现象：活动表单里配了必填的附件题（如 QA 验收场的「简历附件」`required: true`），用户在前台**完全看不到这一题**，报名照样成功，附件永远收不到，表单没有任何说明。
- 证据：前端 `RegistrationFlow.tsx:303` `configuredFields.filter((field) => field.type !== 'file')`；后端 `hackathons.service.ts:1079-1082`（file 题有值 → 抛「报名不支持上传附件」；缺省 → `continue`，连 `required` 都不校验）。生产实测 QA 验收场 `registration_fields` 里仍有 1 个 file 题且 `required: true`。

### 1.7 URL 题前端零格式校验 `[已复核]`

- 现象：用户在「作品集/GitHub 链接」这类题里填 `github.com/xxx`（不带协议），提交后才被后端拒「必须是安全的 http/https URL」，表单里没有行内提示。
- 证据：`RegistrationFlow.tsx:411-428` 的提交校验只有联系方式/必填/长度三项；`:436` `noValidate` 关掉了浏览器原生校验；url 题渲染为 `<input type="url">` 但无自定义校验（约 `:663-672`）；后端强制协议 `hackathons.service.ts:1117-1121`。

### 1.8 跨过报名截止的瞬间，报名抽屉连同表单静默消失 `[已复核]`

- 现象：用户在截止前一秒还在填表，抽屉和表单直接消失，页面没有任何说明（答案还在 localStorage 草稿里，但用户不知道）。
- 证据：`RegistrationFlow.tsx:56` 每秒重算 `closed`（`useRegistrationClock.ts` 1s interval）；`:144` Drawer 的 `open` 条件含 `!closed`；`[读码]` `Drawer.tsx:59` `if (!open) return null` 卸载子树。

### 1.9 报名时间窗完全用客户端时钟 `[已复核]`

- 证据：前端 `apps/web/src/features/hackathons/registrationAvailability.ts:13-15` 与 `useRegistrationClock.ts` 都用本地 `Date.now()`；后端 `hackathons.service.ts:412-418` 用服务端 `Date.now()`。全链路无服务端时间同步。用户电脑时间偏差会在截止点附近造成「按钮可点但提交被拒」或反之。`[推测]` 实际触发概率。

### 1.10 报名状态查询失败时，深链用户拿不到报名表单 `[已复核]`

- 现象：用户从「立即报名」深链进入，但 `my-registration` 请求失败时，只看到「报名状态加载失败」卡片，既没有报名按钮也没有抽屉，`?register=1` 也不会被清掉。
- 证据：`RegistrationFlow.tsx:95-96`（isError 分支）、`:106-114`（按钮只在非 error 分支渲染）、`:144`（Drawer 条件含 `!isError`）、`:82-90`（深链 effect 遇 isError 直接 return）。

### 1.11 其他 `[读码]`

- 活动行级排他锁 + 前端 10s 超时：`hackathons.service.ts:377-382` 对活动行 `FOR UPDATE`，整个事务串行化同一活动的所有报名；`apps/web/src/lib/api.ts:67` `timeout: 10000`。超时会被判成通用英文错误落到「操作失败」，而服务端可能已成功。幂等逻辑（`:469-471`）保证重试不重复发积分。`[推测]` 是否真会超时需压测。
- 取消报名被作品挡住时没有出路：`hackathons.service.ts:529-546` 拦截 submitted/under_review/winner；作品无 DELETE/撤回路由，报错文案没告诉用户可以先改回 draft。
- 已签到用户仍可取消报名：`RegistrationFlow.tsx:103` 只排除 `cancelled`，后端 `cancelRegistration` 不校验 `status`/`checkedInAt`。
- 文本/URL 长度上限前后端不一致：前端只在配置了 `maxLength` 时校验（`:420`），后端有默认值（`:1094` text 10000 / `:1119` url 2048）。
- 数字题把 NaN/Infinity 判为「已填」：`RegistrationFlow.tsx:254-265` 对 number 一律返回 false。
- 请求体 100kb 上限：`apps/api/src/main.ts:41`，超限落到 500「Internal server error」或 413，前端显示「操作失败」。
- 联系方式查重是全表扫：`hackathons.service.ts:425-435` 把该活动所有其他报名的 `answers` 拉出来在内存里比。`[推测]` 数据量上来后的耗时。

---

## 2. 展示

### 2.1 公开列表没有发布态，测试活动与真实活动同一口径对外 `[已复核]`

- 现象：任何访客打开 `/hackathons` 都能看到「测试专用黑客松（QA 验收场）」（简介原文：「供测试人员验收使用…数据无需清理」）和「测试黑客松」；`GET /api/v1/hackathons` 还会返回已取消的「QA回归临时场-1796088060337」。
- 证据：`apps/api/src/modules/hackathons/hackathons.service.ts:180-225` 的 `findAll` —— `where` 只在有 `search` 时才构造（`:185-192`），**没有任何状态/可见性条件**；`status` 过滤是拉完全表后在 JS 里做的（`:224`）；`take: 100`（`:213`）。前端 `HackathonListPage.tsx:50` 只在客户端把 `cancelled` 过滤掉，测试活动照常展示。模型里也没有 draft/published 字段可用（`prisma/schema.prisma` 的 `Hackathon`）。

### 2.2 详情页完全不渲染赞助商和评委 `[已复核]`

- 现象：访客在活动详情页看不到任何赞助商 logo/名称，也看不到评委阵容——尽管这两块在后台是能配的。
- 证据：后端公开接口存在且无鉴权 `hackathons.controller.ts:520-525`（sponsors）、`:432-483`（judges CRUD），详情接口也返回 `judges: true`（`hackathons.service.ts:233`）；但 `apps/web/src/features/hackathons/` 全目录 grep `sponsor|judges` **0 命中**，唯一消费者是后台面板 `features/admin/hackathons/JudgesSponsorsPanel.tsx`。

### 2.3 未报名/未登录用户看不到任何参赛作品 `[已复核]`

- 现象：活动详情页对未报名用户完全没有作品区，也看不到「已有 N 个作品」。
- 证据：`HackathonDetailPage.tsx:343` `{user && registered && (...)}` 才渲染 `SubmissionSection`；作品列表接口是 admin-only（`hackathons.controller.ts:335-338`）；后端返回的 `_count.submissions`（`hackathons.service.ts:237`）前端未使用，详情页只取了 `registrations`（`HackathonDetailPage.tsx:186`）。公开路由只有列表与详情两条。

### 2.4 活动不存在时显示「请检查网络后重试」`[已复核]`

- 现象：用户点开已删除/失效的活动链接，看到「无法加载黑客松详情 / 请检查网络后重试」，而不是「活动不存在」。
- 证据：`HackathonDetailPage.tsx:151-162` 的 isError 分支硬编码 title/description，覆盖了 `components/QueryErrorState.tsx:50-55` 的 404 专用文案；后端不存在时抛 NotFound（`hackathons.service.ts:243`），因此 `:168-177` 的「黑客松不存在」分支实际不可达。

### 2.5 结构化数据对已取消/线下活动说谎 `[已复核]`

- 现象：已取消的活动、线下活动，对搜索引擎仍然声明「如期举行」和「线上」。
- 证据：`HackathonDetailPage.tsx:221-222` 硬编码 `eventStatus: 'https://schema.org/EventScheduled'` 与 `eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode'`，不读 `status` 与 `eventFormat`。

### 2.6 首页黑客松区块要拉 3 次全量活动列表 `[已复核]`

- 现象：打开首页，黑客松区块发 3 次 `GET /hackathons`（active / upcoming / finished），每次都传回全部活动的完整正文、规则、奖品、报名表单 JSON。
- 证据：`apps/web/src/features/home/HomePage.tsx:299-302`（active + upcoming 并行）与 `:320`（finished）；后端 `findAll` 的 status 过滤在 JS 里做（`hackathons.service.ts:185-224`），`select` 走 `baseSelect` 含 `description`/`rules`/`submissionRequirements`/`submissionConfig`/`prizes`/`registrationFields`，`take: 100`。`[推测]` 实际首屏耗时未测。

### 2.7 列表搜索无 debounce，输入时整块列表闪成「加载中」`[已复核]`

- 证据：`HackathonListPage.tsx:39-46` 把 `search` 放进 queryKey 且无 debounce（`:120-121` onChange 直连 `setSearch`）；`:133-134` isLoading 时整段替换为「加载中…」。

### 2.8 同一活动在不同接口的 status 不是同一个来源 `[已复核]`

- 现象：同一场活动在列表/详情显示的状态，和邀请预览里显示的状态可能不同。
- 证据：列表与详情用 `effectiveStatus()` 按日期重算（`hackathons.service.ts:216-224`、`:254`）；`getInvitationByToken` 直接返回数据库原始 `status`（`:1713`）。生产实测：QA 验收场列表显示 `upcoming`，邀请预览接口返回 `active`。而 `register()` 的状态拦截用的又是数据库原始值（`:400-410`）。

### 2.9 其他 `[读码]`

- 列表卡片日历角标用浏览器本地时区（`HackathonPosterTicket.tsx:74-75`），同卡片的日期区间用 `Asia/Shanghai`（`:76`），详情页与截止时间也都用北京时间 → 角标可能比正文早一天。
- 兜底封面图依赖列表内序号：`HackathonListPage.tsx:140` 传 `seed={idx}`，`WorkspaceCovers.tsx:91` 按 `hashTitle(haystack, seed)` 取图 → 切换页签/翻页时同一活动的封面会变。
- 横版 banner 加载失败会连带把可用的竖版海报也降级成通用插画（`HackathonPosterTicket.tsx:121-124` 同时置两个 fallback）。
- 详情页 `retry: 0`（`HackathonDetailPage.tsx:89`），弱网下一次失败直接整页错误；首页同类查询是 `retry: 1`。
- 公告接口失败时公告区整块不出现，无法区分「没公告」和「加载失败」（`:92-96` 未取 isError，`:381` 仅在有数据时渲染）。
- 活动超过 100 场时列表显示「共 100 条」且翻不到更早的（`hackathons.service.ts:213` 固定 `take: 100`、无分页参数）。

---

## 3. 邀请

### 3.1 邀请码本身没有有效期 —— 「失效」只可能来自四个开关 `[已复核]`

- `prisma/schema.prisma:703-726` 的 `HackathonInvitation` **没有 `expiresAt`/TTL 字段**（对比同文件 `:126-134` 的 refresh token 有 `expiresAt`）；全仓无任何定时任务处理邀请（`apps/api/src` 内只有 ai-jobs/ai-operations 的 `setInterval`）。
- 也就是说：**没有任何机制会让一个邀请码「过一会儿自己失效」**。它只会在下面四种情况之一变成不可用，且每一种都发生在服务端校验点：

| 触发 | 现象 | 证据 |
|---|---|---|
| 活动 `allowInvitations` 被关掉 | 链接预览 404「邀请链接无效或已关闭邀请」；报名带码 400「推荐码无效或已停用」 | `hackathons.service.ts:1707-1709`、`:446-450` |
| 链接被撤销（`status='revoked'`） | 同上 | `:1707`、`:447` |
| 邀请人自己用自己的链接报名 | 预览正常，报名 400「推荐码无效或已停用」 | `:448` `invitation.inviterId === userId` |
| 码属于另一场活动 | 报名 400 | `:447` `invitation.hackathonId !== hackathonId` |

- 通用分享链接**不会**因为有人用过而失效：`acceptMatchingInvitationsLocked`（`:1973-2001`）对无邮箱的通用链接是「保持 pending，另建一条 accepted 记录」。生产 8 条邀请记录里 5 条 pending 全是这种通用链接。**实测见 §7。**

### 3.2 关掉「开启人员邀请」会立刻让所有已发出的链接失效，且没有任何提示 `[已复核]`

- 现象：后台邀请面板里取消勾选「开启人员邀请功能」再点保存，此前发出去的所有邀请链接、推荐码当场全部作废；面板没有二次确认，也没有「已有 N 条邀请链接将失效」的提示。
- 证据：`apps/web/src/features/admin/hackathons/InvitationsPanel.tsx:140-149`（checkbox）+ `:66-88`（保存直接 PATCH `allowInvitations`，无确认、无影响说明）；服务端 `hackathons.service.ts:1707-1709`、`:446-450` 立即生效。
- 生产实测：演出站 `allow_invitations = 0`，且在 11-30/12-01 被 PATCH 过 4 次。审计 `details` 只记了 `{"title":"黑客松演出站"}`，**无法还原这四次里是否动过邀请开关**。

### 3.3 活动没开邀请时，带 `?invite=` 的链接静默无效 `[已复核]`

- 现象：受邀者点开邀请链接，页面正常显示活动，但**不会**出现「XXX 邀请你参加这场黑客松」的横幅，也没有任何「邀请已关闭」的说明；报名时推荐码被直接丢弃，邀请人拿不到归因，双方都以为邀请生效了。
- 证据：预览查询 404 后不处理错误（`HackathonDetailPage.tsx:98-106` `retry: 0`，isError 未使用），横幅只在 `invitePreview` 存在时渲染（`:268-282`）；`RegistrationFlow.tsx:308` 在 `!allowInvitations` 时推荐码初值强制为 `''`，`:361` 提交时也直接不带码；分享按钮在 `canInvite` 为假时退化成「复制活动链接」（`HackathonDetailPage.tsx:291-297`）。

### 3.4 后台生成的专属链接只存在组件内存里 `[已复核]`

- 现象：管理员生成专属邀请链接后，切到别的页签或刷新页面，链接和「复制微信邀请文案」按钮就消失了，只能重新生成（重新生成拿到的是同一条 pending 链接，不会丢数据）。
- 证据：`InvitationsPanel.tsx:62` `useState` + `:90-107`；面板随 TabPanel 卸载（`AdminHackathonsPage.tsx:535-553` 未传 `keepMounted`，`[读码]` `Tabs.tsx:175,179-191` 默认卸载非激活面板）。
- 另外只能给**管理员自己**生成：创建时 payload 为空、邀请人固定为当前登录用户（`InvitationsPanel.tsx:92` + `hackathons.service.ts:1505-1514`），无法替某个用户生成。

### 3.5 后台看不到邀请记录、无法撤销邀请 `[已复核]`

- 现象：管理员想知道「有多少邀请还没被接受 / 有多少条通用分享链接 / 某条邀请是谁发的」，或想作废一条发错的邀请，后台没有任何入口。
- 证据：`hackathonsApi.getInvitationSummary`（`apps/web/src/lib/hackathonsApi.ts:207-213`）与 `listInvitations`/`revokeInvitation`（`:315-334`）在 web 端**只有定义**：全仓 grep 显示 `listInvitations` 只被参赛者侧的 `useMyHackathonInviteLink.ts:66`（`scope='mine'`）和测试调用，`revokeInvitation` 只被测试调用。后端 admin 的 `scope=all` 列表与撤销接口齐备（`hackathons.controller.ts:154-235`、`hackathons.service.ts:1518-1536`、`:1652-1679`）。
- 后端专门算清了「邀请记录条数 ≠ 邀请人数」两种口径并在注释里说明（`hackathons.service.ts:1538-1598`），但这个口径在界面上从来没被展示过。

### 3.6 未登录打开邀请抽屉拿不到码；「已获得积分」把已取消报名的也算进去 `[已复核]`

- 现象：未登录用户打开邀请抽屉，复制按钮是禁用的，文案框只显示「登录后生成包含本人邀请码的邀请文案。」，需要先点登录链接。
- 证据：`HackathonInviteDrawer.tsx:36` `enabled: open && !!user && invitationsEnabled`（未登录不发任何请求）；`:47` `canCopy = !invitationsEnabled || personalLinkReady`；`:59` 未登录文案；`:95-102` 提供登录链接（`/auth/login?from=…`，保留当前路径与 query）。
- 现象：抽屉里「已获得 N 积分」把邀请人已取消报名的积分也算进去（取消不回收，见 1.4）。
- 证据：`HackathonInviteDrawer.tsx:45` `invitations.reduce((total, item) => total + (item.rewardPointsAwarded ?? 0), 0)`，不区分报名是否仍有效。

### 3.7 「我收到的邀请」入口在当前 API 能力下永远是空的，且邀请一旦被接受就从列表里消失 `[已复核]`

- 现象：用户在个人中心永远看不到「收到的黑客松邀请」，即使朋友确实把专属链接发给了他；**而且任何一条邀请只要被接受（有人报名成功），就会立刻从这个列表里消失** —— 受邀者那边不留任何痕迹。
- 证据链：
  1. 创建邀请的 DTO 只有附言，**无法指定受邀人**：`apps/api/src/modules/hackathons/hackathons.dto.ts:275-281`（只有 `message`）；`createInvitation` 也只 find-or-create `inviteeEmail: null` 的通用链接（`hackathons.service.ts:1498-1514`）。全仓唯一写 `inviteeEmail`/`inviteeUserId` 的地方是报名成功后的归因流程（`:1962-1996`），写出来的行 `status` 一定是 `accepted`。
  2. 「我收到的邀请」只匹配**指定了受邀人**的 pending 记录：`hackathons.service.ts:1730-1736` —— `status: 'pending'` 且 `OR: [{ inviteeUserId: userId }, { inviteeEmail: email }]`。通用分享链接这两个字段都是 NULL，永远匹配不上；带受邀人字段的记录又都是 `accepted`，被第一个条件过滤掉。
  3. **生产实测**：`test-newcomer`（本次实验里刚被邀请成功）、`test-veteran`、`test-student` 三个账号调 `GET /api/v1/hackathons/invitations/mine` **全部返回 `[]`**。
  4. 生产库：8 条邀请里 5 条 pending 的 `invitee_email` 与 `invitee_user_id` 全为 NULL，3 条 accepted 才带邮箱 —— 与上面的推导一致。
  5. 前端在该列表为空时整块不渲染：`apps/web/src/features/profile/ProfilePage.tsx:407`（`receivedInvitations.length > 0 &&`）。
- 附带：即使将来支持指定受邀人，受邀者报名成功后邀请变 accepted，也会立刻从这个列表里消失（后端只返回 pending），用户会理解为「邀请用完就没了」。

---

## 4. 后台

### 4.1 报名管理完全只读 `[已复核]`

- 现象：管理员处理报名名单时只能搜索、翻页、点开看答案；不能审核、拒绝、代取消、签到、批量改状态，也不能按状态筛选。
- 证据：`apps/web/src/features/admin/hackathons/RegistrationsPanel.tsx` 全文**没有任何 mutation**（grep `useMutation|mutationFn|api.(post|patch|delete|put)` 0 命中），每行只有一个「查看报名详情」按钮；后端控制器只有 GET（`hackathons.controller.ts:254-261`，`:258` 的 summary 却写着「报名审核列表」）；`reviewStatus`/`checkedInAt` 字段存在（`[读码]` `prisma/schema.prisma:759-763`），但报名即自动 approved（`hackathons.service.ts:475-485`），全仓没有任何写入 `checked_in` 的代码 → 界面上的「已签到」徽章永远产生不了。

### 4.2 评委/赞助商面板写了但没挂载 `[已复核]`

- 现象：管理员想给某场活动加评委或赞助商，后台任何页面都找不到入口；非 admin 评审必须命中 Judge 记录，没有 UI 就无法产生 → 评审只能由 admin 一个人扛。
- 证据：`features/admin/hackathons/JudgesSponsorsPanel.tsx`（333 行，含完整 CRUD 与二次确认）在全仓的唯一引用是它自己的测试 `JudgesPanel.test.tsx:5`；`AdminHackathonsPage.tsx` 与 `AdminHackathonPeoplePage.tsx` 的 import 列表里都没有它。后端接口齐备（`hackathons.controller.ts:442-483`、`:527-559`）。

### 4.3 评分填越界值时静默失败 `[已复核]`

- 现象：管理员填 120 分点「提交评审」→ 确认弹窗关闭 → 什么都没发生，也没有任何报错。
- 证据：`SubmissionsPanel.tsx:259-264` 先 `setPendingSubmit(null)` 再校验，越界直接 `return`；按钮是 `type="button"` 且不在 form 内（`:235-242`），`min/max` 只写在 input 上（`[读码]` `AdminForm.tsx:143-144`），浏览器约束校验不会触发。

### 4.4 切页签会丢掉正在写的评审草稿和筛选条件 `[读码]`

- 现象：管理员在「参赛作品」写了一半评语，或在「报名人员」翻到第 3 页搜了关键词，切去别的页签再回来，输入全部清空、回到第 1 页。
- 证据：`components/ui/Tabs.tsx:175,179-191` 默认卸载非激活面板；`AdminHackathonPeoplePage.tsx:136-161` 三个 TabPanel 都没传 `keepMounted`；被丢的 state：评审草稿 `SubmissionsPanel.tsx:64-68`、报名搜索/页码 `RegistrationsPanel.tsx:22-24`、邀请人搜索与展开 `InvitationRecords.tsx:23-24`。

### 4.5 审计日志查不到「谁改了配置」，报名/邀请全无审计 `[已复核]`

- 现象：管理员想查「谁把邀请关了 / 谁把报名截止改了 / 谁取消了报名 / 谁发的邀请」，审计日志里查不到。
- 证据（生产实测）：`audit_logs` 的 action 分布里只有 `HACKATHON_CREATE`(6)/`HACKATHON_UPDATE`(20)/`HACKATHON_DELETE`(5)/`HACKATHON_SUBMISSION_JUDGE`(2)/`HACKATHON_REGISTRATION_REVIEW`(1) 等，**没有任何报名创建/取消、邀请创建/撤销的记录**；且 `HACKATHON_UPDATE` 的 `details` 全部只有 `{"title":"…"}`，不记字段级变更。代码侧：`hackathons.service.ts` 只有 5 处写审计（`:278-281`、`:334-336`、`:364-366`、`:678-681`、`:868-871`）。前端「黑客松」页签只传 `entity=hackathon`（`[读码]` `AdminAuditLogsPage.tsx:30-37`），而后端是精确匹配（`audit-log.service.ts:97-106`），作品评审与公告记录看不到。

### 4.6 列表类页面普遍无搜索/分页，后端硬顶 100 条 `[读码]`

- 黑客松后台列表不带任何参数、无搜索框/分页（`AdminHackathonsPage.tsx:173-176`、`:565-656`），后端 `take: 100` 无 skip（`hackathons.service.ts:194-214`）；深链接编辑必须先在列表里命中才进入编辑态（`:186-191`）→ 超过 100 场后深链接失效。
- 用户列表写死 `limit: 100`、无分页、无「仅显示前 100」提示（`AdminUsersPage.tsx:153-173`、`:344-411`），后端其实返回 `total`（`users.service.ts:73-86`）但前端丢弃。
- 课程列表无搜索/分页（`AdminCoursesPage.tsx:110-116`），后端 `take: 100`（`courses.service.ts:156-174`）。
- 参赛作品列表一次性拉全量、无搜索/筛选/分页（`SubmissionsPanel.tsx:70-73`、`:134`；后端 `hackathons.service.ts:821-832`）。

### 4.7 危险操作缺二次确认或缺反馈 `[读码]`

- 课程删除单击即删、无二次确认，删成功没提示、删失败也静默（`AdminCoursesPage.tsx:585-591`、`:146-152`；全局 queryClient 无 mutation 错误兜底 `lib/queryClient.ts:3-13`，axios 只处理 401 `lib/api.ts:119-154`）。
- 改用户角色、重置密码都没有二次确认（`AdminUsersPage.tsx:579-597`），对比同页「停用账号」是有确认弹窗的（`:449-459`）；重置出的临时密码只在 toast 里显示 15 秒（`:231-243`）。

### 4.8 系统设置：保存任意一行会清掉其他未保存的修改 `[读码]`

- 现象：管理员改了 3 个 key，点其中一行的保存图标，另外两行的修改和新加的 key 直接消失；批量保存部分失败时只弹一句「保存失败」，不知道哪些落库了。
- 证据：草稿是本地 state 并被 `useEffect([siteList])` 整体覆盖（`AdminSettingsPage.tsx:237-260`）；单行保存会 invalidate 触发重拉（`:278-283`）；批量保存用 `Promise.all`，任一失败即整体 catch（`:307-337`）。

### 4.9 口径与文案 `[读码]`

- 「报名数」在相邻两页口径不同：活动列表用 active（仅 registered/checked_in 且未软删，`AdminHackathonsPage.tsx:605` + `hackathons.service.ts:201`），报名面板标题用 total（含已取消，`RegistrationsPanel.tsx:58` + `hackathons.service.ts:645-652`）。
- 导出 CSV 的状态列是 `registered`/`cancelled`/`checked_in` 英文原值，且没有签到时间（`hackathons.service.ts:1855-1877`）。
- 数据看板的「查看活动状态、报名审核与人员邀请」文案指向不存在的审核功能（`AdminDashboardPage.tsx:189-193`）；看板待办不含黑客松（`admin.service.ts:183-187` 注释里列为未做）。

---

## 5. 本次核查中排除的三条（避免误判）

1. **「未配报名截止时间的活动，前端永不关闭报名」不成立**。该缺陷存在于 v1.13.0（前端 `closed = !!registerDeadline && ...`，为空时恒为 false，而后端按 `endDate` 回退拒绝）。生产实测已是 v1.13.2，`registrationAvailability.ts:11-16` 与后端 `:412-418` 同口径，此问题已修。
2. **「列表搜索大小写敏感（搜 ai 匹配不到 AI）」不成立**。生产是 MySQL 8.0，`hackathons.title/description/location` 排序规则为 `utf8mb4_unicode_ci`（不区分大小写），实测 `LIKE '%ai%' OR LIKE '%llm%'` 能命中。
3. **「登录回跳会丢掉邀请参数」不成立**。`apps/web/src/lib/auth/oauthCallback.ts:74-81` 的 `safeLoginReturnTo` 保留完整 query 与 hash，单测 `oauthCallback.test.ts` 断言 `/hackathons/h1?invite=tok&register=1#participation` 原样保留（本次实跑通过）。

---

## 6. 未验证 / 风险

- 全程未起服务、未做浏览器 UI 操作、未压测；标注 `[推测]` 的条目（首页耗时、搜索闪动幅度、锁等待超时、客户端时钟偏差）需要跑起来量。邀请链路已做 API 级实测，见 §7。
- **本次实跑了 `pnpm --filter web test`：94 个文件 / 579 passed / 9 skipped，全绿**。也就是说本报告列出的缺陷没有一条被现有单测覆盖 —— 全绿不代表这些路径没问题。
- 「邀请码失效」的具体触发原因无法从数据单独判定：邀请码没有 TTL，而审计日志不记字段级变更，因此**无法还原演出站那四次 PATCH 里是否动过邀请开关**。需要知道具体是哪一场活动、哪一个链接/推荐码（或是不是「我收到的邀请」那个入口），才能定位属于 3.1 表格里的哪一种、或 3.7。
- 标注 `[读码]` 的行号来自子 agent 报告，我未逐条复核；标注 `[已复核]` 的行号与生产数据是我本人读过/查过的。
- 「邀请码失效」的具体触发原因无法从数据单独判定：邀请码没有 TTL，而审计日志不记字段级变更，因此**无法还原演出站那四次 PATCH 里是否动过邀请开关**。需要知道具体是哪一场活动、哪一个链接/推荐码，才能定位属于 3.1 表格里的哪一种。

---

## 7. 实测复现：邀请码「用一次就失效」到底发生了什么

2026-12-05 01:29，用 `docs/QA_TEST_GUIDE.md` 里的公开测试账号，在**「测试专用黑客松（QA 验收场）」**（`f25d370d…`，该场描述明确写着「请随意报名/审核/取消/提交作品/评分，数据无需清理」）上跑了一轮真实 API 请求。**未触碰任何真实活动，未改动任何代码。**

邀请人 = `test-student@secondplanet.cc`，其专属码 `EqhSMEFMlJXDa32F2jvtIA`（实验前这条链接已经被成功用过 3 次）。

| # | 操作 | 实测结果 |
|---|---|---|
| 1 | 邀请人再次 `POST /hackathons/:id/invitations` | 返回**同一条** pending 链接、**同一个 token**（find-or-create 生效） |
| 2 | 账号 B（`test-newcomer`，无报名记录）带码报名 | 201 成功；新增 1 条 accepted 邀请记录 + 50 积分 |
| 3 | 账号 C（`test-veteran`，无报名记录）用**同一个码**报名 | 201 成功；新增 1 条 accepted 邀请记录 + 50 积分 |
| 4 | 账号 D（`test-participant`）先不带码报名，再带同一个码报名 | 两次都 201；**没有任何邀请记录**（码被静默忽略） |
| 5 | 账号 B 取消报名后，带同一个码重新报名 | 201 成功；**没有新增邀请记录**（仍只有第 2 步那一条） |
| 6 | 邀请人自己带自己的码报名 | 201 成功（其本就有报名记录，校验被跳过）；无邀请记录 |
| 7 | 第 5/6 步在 1 秒内连续发请求 | **429 `ThrottlerException: Too Many Requests`** |

库内证据（邀请人 `test-student` 的邀请记录，实验后）：1 条 pending 通用链接 + 5 条 accepted（`qa-invitee`、`qa-browser`、`test-admin2`、`test-newcomer`、`test-veteran`），每条各 50 积分；**没有 `test-participant` 的记录，也没有 `test-newcomer` 的第二条记录。**

### 结论

1. **码本身不是一次性的。** 同一个 token 累计已被成功使用 **5 次**，每次都建了 accepted 记录并各发 50 积分，链接始终 pending。
2. **但它只对「这个人在这场活动的第一次报名」生效。** 只要该用户在这场活动已有报名记录（**包括已取消的**），带码提交会静默跳过校验与归因：`hackathons.service.ts:442`（`if (!existing && inviteToken?.trim())`）+ `:513`（`if (!existing) await this.acceptMatchingInvitationsLocked(...)`）。前端没有任何提示，推荐码输入框下方还写着「从邀请链接进入时已自动填写。报名后推荐关系固定，请确认推荐码无误。」（`RegistrationFlow.tsx:503-505`），实测第 4/5 步都是 201、零提示。
   → **从邀请人和管理员的视角，这正是「这个码用一次就失效了」**：第一个人用完，之后的人（尤其是已经自己报过名的、或取消后重报的）就再也带不来归因和积分，而界面上一切正常。
3. **两个人几乎同时提交会撞限流。** register 是 2 次/秒/IP（`hackathons.controller.ts:137`），第 7 步实测 429，前端原样弹出英文 `ThrottlerException: Too Many Requests`（见 1.5）。群里多人同时点链接报名时，后点的人看到的是这个，而不是码的问题。
4. **「黑客松演出站」是另一种「失效」，与上面都不同。** 该场 `allow_invitations = 0`，任何邀请链接/推荐码在这场都直接无效（预览 404「邀请链接无效或已关闭邀请」、报名 400「推荐码无效或已停用」），而且该场报名截止 2026-11-29 已过，现在谁都报不了名。

### 仍无法从数据判定的一件事

演出站在 11-30 09:19 与 12-01 01:19/01:20 被 PATCH 过 4 次，审计 `details` 只记了 `{"title":"黑客松演出站"}`（见 4.5），因此**无法还原这四次里是否有人动过邀请开关**。如果邀请码曾经在这场生效、后来失效，就是 3.2 那条（关掉开关会立刻作废所有已发链接，且无任何提示）。

# 企业采购咨询 · Enterprise Procurement Journey

> 角色：企业采购决策人（平台外） · 入口：`/enterprise` · 目标：提交采购咨询，由顾问跟进后开通课程访问

---

## 旅程概览

平台没有企业角色、没有企业组织模型。企业采购走的是「表单 → 人工 → 逐个账号授权」：付费课的真实成交路径不是自助下单，而是咨询表单 + 管理员在用户后台手工开通。

| 阶段 | 界面入口 | 后端动作 | 承载角色 |
| --- | --- | --- | --- |
| 1. 了解企业方案 | `/enterprise` | `GET /api/v1/site/stats` + CMS 页面文案 | 游客 |
| 2. 提交咨询表单 | 同页右侧表单 | `POST /api/v1/enterprise/inquiries`（限流 3 次/分钟） | 游客 |
| 3. 后台处理咨询 | `/admin/enterprise` | `GET/PATCH/DELETE /api/v1/enterprise/inquiries` | admin |
| 4. 人工开通访问 | `/admin/users` → 授权课程 | `POST /api/v1/users/:id/grant-course`、`grant-degree` | admin |

## 1. 了解企业方案

**用户目标**：判断这家公司能不能满足自己团队的需要。

**操作步骤**：打开 `/enterprise`（`apps/web/src/router.tsx:108`），浏览 hero、方法论、案例与数据条。

**用户看到什么**：数据条展示活跃学员、课程数、项目数、学位数四个数字（`apps/web/src/features/enterprise/EnterprisePage.tsx:299-302`）；咨询区块副标写「填写右侧表单,我们的解决方案顾问会在 1 个工作日内联系你,提供 1v1 定制咨询」（`EnterprisePage.tsx:177`）；联系方式走环境注入，没配就不显示那一行（`EnterprisePage.tsx:183`）。

**背后发生**：`GET /api/v1/site/stats`（`EnterprisePage.tsx:99-107`）；页面文案全部走 CMS `page_settings` 的 `enterprise` 页（`EnterprisePage.tsx:111-120`）。

**失败/降级态**：统计接口失败时 `retry: 1` 后静默留空，没有错误态（`EnterprisePage.tsx:99-107`）。

## 2. 提交咨询表单

**用户目标**：把团队规模、关注点和需求说清楚。

**操作步骤**：1) 填联系人姓名、工作邮箱、公司名称、电话；2) 点选团队规模胶囊（1-10 / 11-50 / 51-200 / 201-1000 / 1000+）；3) 填咨询主题与详细需求；4) 提交。

**用户看到什么**：表单标题「告诉我们你的需求」（`EnterprisePage.tsx:507`）；姓名、邮箱、公司、主题四项标红星号（`EnterprisePage.tsx:517`、`524`、`535`、`574`）；团队规模是胶囊按钮而非下拉（`EnterprisePage.tsx:549-565`）。提交成功后整块表单换成成功态：「我们的解决方案顾问会在 1 个工作日内通过邮件或电话联系你」，附「再次提交 →」（`EnterprisePage.tsx:491-497`）。

**背后发生**：`POST /api/v1/enterprise/inquiries`（`apps/web/src/features/enterprise/EnterprisePage.tsx:223`）。DTO 字段为 name / email / company / teamSize / phone / topic / description，其中 `teamSize` 必须是枚举值之一（`apps/api/src/modules/enterprise/enterprise.dto.ts:5-34`）。端点带限流 `@Throttle({ short: { limit: 1, ttl: 10000 }, medium: { limit: 3, ttl: 60000 } })`（`apps/api/src/modules/enterprise/enterprise.controller.ts:24`）。

**失败/降级态**：前端先做行内校验 —— 姓名空报「请填写联系人姓名」、邮箱格式不对报「请输入有效邮箱」、公司空报「请填写公司名称」、主题空报「请填写咨询主题」（`EnterprisePage.tsx:214-218`）；提交失败优先展示服务端返回的 `response.data.message`，兜底「提交失败，请稍后再试」（`EnterprisePage.tsx:229-231`）。

**降级事实**：已登录用户表单会自动用账号的姓名与邮箱预填（`EnterprisePage.tsx:76-87`），但 DTO 里没有 `userId` 字段 —— 提交的咨询与平台账号之间不建立关联。

## 3. 后台处理咨询

**用户目标**：知道有哪些线索在跟、每条走到哪一步了。

**操作步骤**：1) 打开 `/admin/enterprise`（`apps/web/src/router.tsx:135`）；2) 用状态筛选器过滤；3) 点行展开详情；4) 在状态下拉里改结论。

**用户看到什么**：表格七列 —— 序号、企业、联系人、主题、团队规模、状态、操作（`apps/web/src/features/admin/AdminEnterprisePage.tsx:81-88`）；行可点开展开（`AdminEnterprisePage.tsx:99`）；状态是一个下拉，选项为 pending / contacted / qualified / closed / archived（`AdminEnterprisePage.tsx:23`、`117-130`），显示文案走 CMS 枚举 `inquiry_status`（`AdminEnterprisePage.tsx:30`）；空态是「暂无企业咨询」（`AdminEnterprisePage.tsx:205`）。

**背后发生**：`GET /api/v1/enterprise/inquiries`、`PATCH /api/v1/enterprise/inquiries/:id/status`、`DELETE /api/v1/enterprise/inquiries/:id`，三条都要求 admin（`apps/api/src/modules/enterprise/enterprise.controller.ts:31-50`）。改态接口**只返回更新后的咨询记录本身**（`id`、`status`、`company`、`topic`、`createdAt` / `updatedAt` 等字段，见 `prisma/schema.prisma` `model EnterpriseInquiry`），**不返回 from / to**；改态前后的 from / to 记在**审计日志的 details** 里（`details: { from: existing.status, to: dto.status }`，`apps/api/src/modules/enterprise/enterprise.service.ts:49-54`），要在 `/admin/audit` 里查（`apps/api/src/modules/enterprise/enterprise.service.ts:44-56`）。

**失败/降级态**：删除是硬删除，弹窗写明「…的咨询记录将彻底删除,不可恢复。」（`AdminEnterprisePage.tsx:218-221`）。状态只有五个枚举值，没有「已成交」「已开通」这类与履约挂钩的状态 —— 咨询与实际开通之间没有状态关联。

## 4. 人工开通访问

**用户目标**：让企业成员真的能看课。

**操作步骤**：1) 打开 `/admin/users`，找到该企业的成员账号；2) 在用户详情里展开「授权新课程」或「开通学位」，输入对应 ID 并提交（`apps/web/src/features/admin/AdminUsersPage.tsx:186-215,734-840`）。

**用户看到什么**：成功弹「已授权 N 门课程」或「已开通 N 个学位」，失败弹服务端错误或兜底提示（`AdminUsersPage.tsx:191-214`）。

> **访问前提（桌面端）**：`/admin/*` 由 `AdminLayout` 包裹，视口宽度 < 768px（`< md`）时只渲染 `MobileBlocked` 拦截页（标题「请用桌面访问」），后台内容被 `hidden md:block` 隐藏（`apps/web/src/features/admin/AdminLayout.tsx:48-49`、`apps/web/src/components/MobileBlocked.tsx:48-72`）—— 手机上找不到「授权新课程 / 开通学位」入口是设计如此，请用桌面浏览器。

**背后发生**：`POST /api/v1/users/:id/grant-course`（`apps/api/src/modules/users/users.controller.ts:148-158`）。后端把每门课 upsert 成一条 `enrollment`，`source: 'direct'`、`expiresAt: null`（`apps/api/src/modules/users/users.service.ts:350-361`），同时写一条 `enrollment_grant` 授权记录（`apps/api/src/modules/users/users.service.ts:366-373`）并记审计日志 `USER_GRANT_COURSE`（`users.service.ts:375-381`）。学位同理走 `grant-degree`（`users.controller.ts:160-170`、`users.service.ts:389-429`）。

**ID 格式要求**：`grant-course` 的 `courseIds` 与 `grant-degree` 的 `degreeIds` 都是 `@IsUUID('4', { each: true })` 校验（`apps/api/src/modules/users/users.dto.ts:69-81`），**必须填 UUID v4 格式的课程 / 学位 ID**（不是课程标题、slug 或其它形态的 ID）。前端输入框不做格式校验（`apps/web/src/features/admin/AdminUsersPage.tsx:186-215`），格式不对由服务端的全局 `ValidationPipe` 拦下并返回 400（`apps/api/src/main.ts:51-55`），后台 toast 显示服务端返回的 message。

**失败/降级态**：直授记为 `direct` 授权，后续订单退款只撤订单那条授权，不会收走管理员直授的访问权（`users.service.ts:364-365`）。开通是逐个用户操作，没有按公司批量开通的入口。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 没有企业角色模型 | 模型缺失 | `prisma/schema.prisma:117-121` | `UserRole` 只有 admin / student / instructor；企业采购方在系统里没有任何身份，只能是「还没注册的访客」或「被逐个开通的学员」 |
| 没有企业组织模型 | 模型缺失 | `prisma/schema.prisma:369-414`、`:955` | 没有 Organization / Company / Tenant 表；schema 里唯一的 `Team` 是黑客松队伍，与企业无关 |
| 咨询记录不关联平台账号 | 数据断链 | `apps/api/src/modules/enterprise/enterprise.dto.ts:5-34`、`apps/web/src/features/enterprise/EnterprisePage.tsx:76-87` | 已登录用户虽然被预填姓名邮箱，但 DTO 无 `userId`；顾问拿到线索后无法直接定位到账号，只能靠邮箱人工比对 |
| 开通只能逐个账号手改 | 操作缺失 | `apps/web/src/features/admin/AdminUsersPage.tsx:186-215` | 20 人的企业要在用户后台输 20 次课程/学位 ID，没有按公司批量授权、没有成员批量导入 |
| 咨询状态与履约状态脱节 | 流程断链 | `apps/api/src/modules/enterprise/enterprise.dto.ts:36-38` | 状态只有 pending/contacted/qualified/closed/archived，没有「已开通」；顾问改完状态与谁拿到课之间没有任何记录 |
| 咨询表单无分配与跟进记录 | 信息缺失 | `apps/api/src/modules/enterprise/enterprise.controller.ts:31-43` | 列表只有单条状态，没有负责人字段、没有跟进记录、没有备注写入 |
| 付费课无法自助成交 | 边界 | `docs/user-journeys/README.md:31-32` | 支付在生产环境返回「支付未开放」，企业采购只能靠这条人工链路 |

> **近期收口**：Wave 1 已补齐 `EnterpriseController` 的 `short + medium` 双窗口限流（`enterprise.controller.ts:24`）、`/admin/users` 的「开通学位」UI（`AdminUsersPage.tsx:747-840`），且非 admin 访问 `/admin/enterprise` 已改为跳转 `/403`（`AuthProvider.tsx:309-311`）。

## 相关文档

- 功能域索引：[功能域文档索引](../features/README.md)
- 旅程索引：[用户旅程 README](./README.md)

# 管理后台 · Admin Console

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/admin/` · `apps/api/src/modules/audit/` · `apps/web/src/features/admin/` · `apps/web/src/router.tsx`
>
> 一句话定位：平台管理员的单一工作台——12 个后台页共用一套角色边界与一套审计流水，所有越权敏感操作都留痕。

---

## 1. 定位

后台不是一个 API，而是**一组共用权限模型的页面集合**。每个业务域（课程、学位、黑客松、徽章、AI、白标）都有自己的 controller 和前端页，只有「看板统计」和「审计日志」是后台专属模块（`apps/api/src/modules/admin/`、`apps/api/src/modules/audit/`）。

路由层用 `AuthGuard requireAdmin` 把整个 `/admin` 子树圈起来（`apps/web/src/router.tsx:121`），API 层每个 admin 接口自己挂 `@Roles(UserRole.admin)` + `JwtAuthGuard` + `RolesGuard`。两层独立：**前端拦截只是体验，后端 guard 才是权限边界**。

**后台是当前平台唯一的运营入口。** 付费课程的实际成交路径是「游客填企业咨询 → 管理员在 `/admin/enterprise` 跟进 → 人工开通」，因此企业咨询的待回复数是看板的一级待办项（`apps/api/src/modules/admin/admin.service.ts:118-120,183-187`）。支付通道未在生产开放、`AI_PERSONAL_COURSES_ENABLED` 默认关闭，也都意味着后台是唯一能改这些状态的地方。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 无 | 访问任何 `/admin/*` 页面与 `/api/v1/admin/*` 接口 |
| 学员 | 无（`AuthGuard requireAdmin` 跳转到 `/403` `ForbiddenPage`） | 进后台、读看板、读审计日志 |
| 讲师 | 无（与学员同级，后台无讲师视图） | 同上 |
| 管理员 | 后台全部 12 页；读审计日志；改用户角色；重置密码；发放课程 / 学位授权；管理课程 / 学位 / 黑客松（含评委与作品评审） / 徽章 / AI Provider / 白标配置 | 读取审计日志里已脱敏的原始 IP 末段与完整 UA；看到平台 API Key 明文（只返末 4 位） |

**角色模型只有三个值。** `UserRole` 枚举是 `admin` / `student` / `instructor`（`prisma/schema.prisma:117`），**没有企业角色**。企业相关能力目前只有「企业咨询表单」这一条对外通路（`POST /api/v1/enterprise/inquiries`），咨询记录本身不是用户账号。

`RolesGuard` 是 fail-closed 的：handler 上没有 `@Roles` 元数据时直接抛 403 而不是放行（`apps/api/src/common/guards/roles.guard.ts:22`）。允许角色是「或」关系，`requiredRoles.some(role => user?.role === role)`（`apps/api/src/common/guards/roles.guard.ts:26`）。

## 3. 能力清单

后台页面清单**以 `router.tsx` 为准**（`apps/web/src/router.tsx:125`）：
| 页面 | 路由 | 覆盖范围 | 状态 |
| --- | --- | --- | --- |
| 数据看板 | `/admin/dashboard` | 4 KPI + 4 图表 + 待办 + 系统状态，60s 自动刷新 | 已上线 |
| 课程管理 | `/admin/courses` | 课程 CRUD、章节 / 课时编排、讲师绑定 | 已上线 |
| 讲师管理 | `/admin/instructors` | 讲师 CRUD、专长（expertise）、课程关联 | 已上线 |
| 学习路径 | `/admin/degrees` | 学位 CRUD、选课编排 | 已上线 |
| 用户管理 | `/admin/users` | 用户列表 / 详情、改角色、重置密码、发放课程与开通学位（`grant-degree`）、积分流水展示、删除与恢复 | 已上线 |
| 黑客松管理 | `/admin/hackathons`、`/admin/hackathons/:id` | 建赛（保留 `judging` 态）、报名审核、人员邀请、评委 / 赞助商、作品评审与发证 | 已上线 |
| 企业咨询 | `/admin/enterprise` | 咨询列表、改状态、删除 | 已上线 |
| 徽章管理 | `/admin/badges` | 徽章 CRUD、发放统计（支持简单规则与嵌套 DSL） | 已上线 |
| 评价管理 | `/admin/reviews` | 评价列表、管理员删除 | 已上线 |
| 审计日志 | `/admin/audit` | 审计流水列表、7 类 entity 页签（大小写兼容） / action / userId 过滤、分页 | 已上线 |
| AI 配置 | `/admin/ai` | Provider 配置 + 5 页签运维台（见 `ai-operations.md`） | 已上线 |
| 系统设置 | `/admin/settings` | 白标 / CMS 配置（见 `white-label-cms.md`） | 已上线 |
| 旧路径重定向 | `/admin/audit-logs` → `/admin/audit`；`/admin/cms` → `/admin/settings` | 兼容旧书签 | 已上线（`apps/web/src/router.tsx:138-139`） |

侧栏导航项与路由一一对应，共 12 项（`apps/web/src/features/admin/AdminLayout.tsx:29`）。所有后台页都是 `lazy` 分包，主包不含后台代码（`apps/web/src/router.tsx:12`）。

## 4. 业务规则

### KPI 定义

| KPI / 指标 | 口径 | 生效位置 |
| --- | --- | --- |
| 今日 GMV | 当日 `status='paid'` 订单金额求和 | `apps/api/src/modules/admin/admin.service.ts:48-52,126` |
| 今日 GMV 环比 | 与昨日（`yesterdayStart` ~ `todayStart`）同口径相比；昨日为 0 时取 0 | `apps/api/src/modules/admin/admin.service.ts:128-130` |
| 新增用户 | 当日 `user.createdAt >= todayStart` 的用户数 | `apps/api/src/modules/admin/admin.service.ts:59` |
| 活跃学员 DAU | 当日有 `progressRecord.updatedAt` 的去重用户数 | `apps/api/src/modules/admin/admin.service.ts:71-77` |
| 今日完成课时 | 当日 `progressRecord.status='completed'` 的条数 | `apps/api/src/modules/admin/admin.service.ts:79-81` |
| 订单总数 | 全量 `status='paid'` 订单计数 | `apps/api/src/modules/admin/admin.service.ts:97-101,158-163` |
| 进行中有效报名 | `enrollment` 中 `deletedAt IS NULL` 且未过期计数 | `apps/api/src/modules/admin/admin.service.ts:107-112` |
| 已完成报名（课程证书） | `certificate` 中 `revokedAt IS NULL` 且 `type='course'` 计数 | `apps/api/src/modules/admin/admin.service.ts:114-116` |
| 报名完成率 | `min(100, completedEnrollments / activeEnrollments * 100)`；`activeEnrollments=0` 时取 0 | `apps/api/src/modules/admin/admin.service.ts:178-181` |
| 待办 · 企业咨询 | `enterpriseInquiry.status='pending'` 计数 | `apps/api/src/modules/admin/admin.service.ts:118-120` |
| 待办 · 草稿课程 | `course.status='draft'` 计数 | `apps/api/src/modules/admin/admin.service.ts:186` |
| 系统状态 · 数据库 | `SELECT 1` 成功为 `ok`，异常为 `down` | `apps/api/src/modules/admin/admin.service.ts:122` |
| 系统状态 · API 版本 | `APP_VERSION` → `npm_package_version` → 「未提供」 | `apps/api/src/modules/admin/admin.service.ts:190` |
| 用户增长曲线 | 近 30 天按天分桶的用户注册数 | `apps/api/src/modules/admin/admin.service.ts:194-211` |

### 权限与审计

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 看板限流 | `@Throttle({ short: { limit: 5, ttl: 1000 } })`，5 req/s | `apps/api/src/modules/admin/admin.controller.ts:35` |
| 看板并行查询 | 15 个 Prisma 查询 + 用户增长查询用 `Promise.all` 并行 | `apps/api/src/modules/admin/admin.service.ts:46` |
| 日期在应用侧算 | `todayStart` / `yesterdayStart` / `thirtyDaysAgo` 在 Node 进程算 | `apps/api/src/modules/admin/admin.service.ts:24` |
| 审计日志只读 | 只有 `GET /audit-logs`，无写 / 删接口 | `apps/api/src/modules/audit/audit-log.controller.ts:25` |
| 审计分页与统一上限 | `parsePage` / `parseLimit`：`page >= 1`，`limit` 夹在 1–`MAX_PAGE_SIZE`(100)，默认 20；各列表接口共用 `pagination.ts` 有界分页 | `apps/api/src/modules/audit/audit-log.service.ts:92-93`、`apps/api/src/common/pagination.ts:17-34` |
| 审计实体大小写兼容 | `entity` 过滤同时匹配原值、全小写与首字母大写三种变体 | `apps/api/src/modules/audit/audit-log.service.ts:97-105` |
| 审计排序 | 按 `createdAt` 倒序 | `apps/api/src/modules/audit/audit-log.service.ts:117` |
| 审计 IP 脱敏 | IPv4 保留前 3 段末段置 0；IPv6 保留前 4 组；异常格式 → `unknown:<长度>` | `apps/api/src/modules/audit/audit-log.service.ts:30-44` |
| 审计 UA 脱敏 | 只留浏览器家族 + OS 家族，截断到 64 字符 | `apps/api/src/modules/audit/audit-log.service.ts:46-58` |
| 审计详情 | `details` 以 JSON 字符串落库，读时 `JSON.parse` 还原 | `apps/api/src/modules/audit/audit-log.service.ts:76,126` |
| 审计关联查询 | `relatedUserId` 命中 `userId` 或 `entity='user'` 且 `entityId` 相同 | `apps/api/src/modules/audit/audit-log.service.ts:107-112` |
| 事务内审计 | 安全敏感操作走 `logInTransaction`，与业务写入同事务 | `apps/api/src/modules/audit/audit-log.service.ts:66-69` |
| 改角色权限 | `PATCH /users/:id` 里只有 admin 能改 `role` 字段 | `apps/api/src/modules/users/users.controller.ts:107` |
| 自己改自己 | 非 admin 只能改自己的资料，且不能改 `role` | `apps/api/src/modules/users/users.controller.ts:104` |
| 公开咨询限流 | `POST /enterprise/inquiries` 限 `short: 1 次/10s`、`medium: 3 次/分钟` | `apps/api/src/modules/enterprise/enterprise.controller.ts:24` |
| URL 导入限流 | 单条 `short: 2/1s`、`medium: 10/60s`；批量 `short: 2/1s`、`medium: 5/60s` | `apps/api/src/modules/url-import/url-import.controller.ts:23,67` |
| 课时学习事件仅 admin | `GET /learning-events/lesson/:lessonId` 收紧为 `@Roles(UserRole.admin)` | `apps/api/src/modules/learning-events/learning-events.controller.ts:63-65` |
| 讲师公开统计与脱敏 | 公开讲师列表/详情剥离 `contactEmail` 与 `notes`；`getStats` 仅统计公开课并把 `completionRate` 夹在 `[0, 1]` | `apps/api/src/modules/instructors/instructors.service.ts:105-112,646-710` |
| 简单徽章解锁规则 | 非 DSL 徽章（`criteriaJson` 为空）按 `target > 0 && current >= target` 正确判定解锁 | `apps/api/src/modules/badges/badges.service.ts:95-99` |
| 前端 admin 拦截 | `requireAdmin && user.role !== 'admin'` → 跳 `/403`（`ForbiddenPage`） | `apps/web/src/lib/auth/AuthProvider.tsx:309-311` |

## 5. 用户旅程

1. 管理员登录后访问 `/admin`，index 路由重定向到 `/admin/dashboard`（`apps/web/src/router.tsx:126`）。
2. 侧栏 / 移动端横滑胶囊选页，共 12 项；当前页高亮用 `location.pathname.startsWith(path)`（`apps/web/src/features/admin/AdminLayout.tsx:57`）。
3. 在**数据看板**看 4 KPI（今日 GMV / 新增用户 / DAU / 订单总数）与 4 张内联 SVG 图表；页面每 60s 自动刷新（`apps/web/src/features/admin/AdminDashboardPage.tsx:85`）。
4. 在**待办区**点「待回复企业咨询」→ 跳 `/admin/enterprise`；点「草稿课程待发布」→ 跳 `/admin/courses`（`apps/web/src/features/admin/AdminDashboardPage.tsx:172`）。
5. 在**用户管理**选一个用户 → 改角色 / 改资料 / 重置密码 / 「授权新课程」与「开通学位」（`grant-degree`） / 查看积分流水（`p.amount ?? p.delta ?? 0`） / 删除与恢复（`apps/web/src/features/admin/AdminUsersPage.tsx:709-840`）。
6. 在**审计日志**用「全部 / 订单 / 评价 / 课程 / 用户 / 学位 / 黑客松」7 个 entity 页签切换，叠加 `userId` 与 `action` 过滤，翻页查看（`apps/web/src/features/admin/AdminAuditLogsPage.tsx:24-37`）。
7. 在**黑客松管理**查看列表（失败时展示 `QueryErrorState` 重试）并在 7 页签工作区编辑活动（保留 `judging` 态）、管理评委与评审作品（`apps/web/src/features/admin/AdminHackathonsPage.tsx:36-52,508-514`）。

失败 / 降级态：非 admin 访问 `/admin/*` → 前端 `AuthGuard` 跳 `/403`（`ForbiddenPage`）；绕过前端直接调 API → `RolesGuard` 抛 403；看板 / 黑客松列表加载失败 → `QueryErrorState` 提供重试；审计日志加载失败 → 表格区显示「加载失败」；空数据 → 「暂无日志」；企业咨询公开提交被限流 → 429。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/stats` | admin | 看板 KPI / 图表 / 待办 / 系统状态（5 req/s） |
| GET | `/api/v1/audit-logs` | admin | 审计日志列表，支持 `userId` / `entity` / `action` / `relatedUserId` / `page` / `limit` |
| GET | `/api/v1/users` | admin | 用户列表 |
| GET | `/api/v1/users/:id` | admin | 用户详情 |
| POST | `/api/v1/users` | admin | 创建用户 |
| PATCH | `/api/v1/users/:id` | admin / 本人 | 改资料；只有 admin 能改 `role` |
| POST | `/api/v1/users/:id/reset-password` | admin | 重置密码并返回临时密码 |
| POST | `/api/v1/users/:id/grant-course` | admin | 发放课程访问权（`courseIds` 需 UUID v4 格式，`apps/api/src/modules/users/users.dto.ts:69-74`） |
| POST | `/api/v1/users/:id/grant-degree` | admin | 发放学位访问权（`degreeIds` 需 UUID v4 格式，`apps/api/src/modules/users/users.dto.ts:76-81`） |
| DELETE | `/api/v1/users/:id` | admin | 软删除用户 |
| POST | `/api/v1/users/:id/restore` | admin | 恢复被删用户 |
| GET | `/api/v1/enterprise/inquiries` | admin | 企业咨询列表 |
| PATCH | `/api/v1/enterprise/inquiries/:id/status` | admin | 改咨询状态 |
| DELETE | `/api/v1/enterprise/inquiries/:id` | admin | 删咨询 |
| POST | `/api/v1/enterprise/inquiries` | 公开 | 提交咨询（3 次/分钟） |
| GET | `/api/v1/courses` / `/api/v1/courses/:id` | admin | 课程列表 / 详情（管理侧） |
| GET / POST / PATCH / DELETE | `/api/v1/degrees`、`/api/v1/degrees/:id`、`/api/v1/degrees/:id/courses` | admin | 学位 CRUD 与选课编排 |
| GET / POST / PATCH / DELETE | `/api/v1/badges`、`/api/v1/badges/:id` | admin | 徽章 CRUD（读 `/badges/me` 与 `/badges/admin/stats` 另算） |
| GET | `/api/v1/reviews`、`/api/v1/courses/:id/reviews` | admin | 评价列表 |
| DELETE | `/api/v1/reviews/:id` | admin | 管理员删除评价 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/instructors/expertises` | admin | 讲师专长 CRUD（公开读走 `/api/v1/instructors/expertises`） |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/*` | admin | 白标 / CMS 配置（见 `white-label-cms.md`） |
| GET / POST / PUT / DELETE / POST verify | `/api/v1/admin/ai/config*` | admin | 平台 AI Provider 配置（见 `ai-operations.md`） |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `audit_logs` | `userId` / `action` / `entity` / `entityId` / `details` / `ipAddress` / `userAgent` / `createdAt` | 全平台敏感操作流水（`prisma/schema.prisma:1115`） |
| `users` | `role`（`UserRole`） / `email` / `status` | 后台可管理的账号主体（`prisma/schema.prisma:11`） |
| `enterprise_inquiries` | `status` / 联系方式 / 需求描述 | 企业采购线索，是付费课程的实际成交入口 |
| `orders` | `status` / `amount` / `paidAt` | 看板 GMV 与订单总数来源 |
| `enrollments` | `expiresAt` | 区分「进行中报名」与「已完成（有证书）报名」 |
| `certificates` | 证书记录 | 完成率分子（已完成报名数） |

## 8. 边界与当前限制

- **没有企业角色模型**：`UserRole` 只有 `admin` / `student` / `instructor`（`prisma/schema.prisma:117`）。企业侧只能以「咨询表单 + 管理员人工开通」成交，没有企业管理员、企业席位、企业计费这些概念。
- **讲师没有自助台面**：`instructor` 角色在前端没有专属后台页，`/admin/instructors` 只能由 admin 操作。
- **审计 action 命名不统一**：同时存在大写下划线（`COURSE_CREATE`、`USER_CREATE`、`AI_CONFIG_UPSERT`，见 `apps/api/src/modules/users/users.service.ts:186`）与小写点号（`course.create`、`order.pay`、`review.admin_remove`）两套风格，按 `action` 过滤时必须知道具体模块用哪一套。
- **审计 entity 命名仍存在大小写两套（查询已兼容）**：库内同时存在大写单数（`Course` / `Order` / `Review`）与小写下划线（`course` / `enterprise_inquiry` / `hackathon`）；`AuditLogService` 现已同时匹配原值 / 小写 / 首字母大写（`apps/api/src/modules/audit/audit-log.service.ts:97-105`），前台页签扩展至 7 个常用 entity（`apps/web/src/features/admin/AdminAuditLogsPage.tsx:24-37`），但其余实体（如 `ai_config` / `enterprise_inquiry`）仍需在「全部」下查看。
- **审计写入不阻塞业务**：`log()` 独立于业务事务，只有安全敏感路径走 `logInTransaction`（`apps/api/src/modules/audit/audit-log.service.ts:66-69`）。
- **看板 GMV 口径窄**：只统计 `status='paid'` 的订单。生产支付通道未开放时该数字长期为 0（付费靠人工开通），看板不能反映真实成交。
- **看板没有「AI token 成本」KPI**：源码注释写 4 KPI 含「AI token 成本」（`apps/api/src/modules/admin/admin.service.ts:5`），但实际第 4 个 KPI 是「订单总数」（`apps/api/src/modules/admin/admin.service.ts:158`），AI 成本在 `ai-operations.md` 的成本页签里另算。
- **审计日志只读且不可导出**：没有写 / 删接口、没有 CSV 导出，保留策略由数据库层决定。
- **`apiVersion` 与 `lastDeploy` 常为「未提供」**：依赖 `APP_VERSION` / `DEPLOYED_AT` 环境变量（`apps/api/src/modules/admin/admin.service.ts:181`）。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [AI 运维与成本](./ai-operations.md)
- [白标与 CMS](./white-label-cms.md)
- [后台手册](../ADMIN_MANUAL.md)
- [用户旅程索引](../user-journeys/README.md)

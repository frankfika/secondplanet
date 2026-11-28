# SecondPlanet 全仓 Code Review、清理、文档与测试合并报告

> **版本**：`v1.11.0` · **分支**：`chore/review-cleanup-docs`（基线 `main@1dbf93f`）· **日期**：`2026-11-28`  
> **执行模式**：双并发多 Agent 会话协同审计 + 分域隔离整改 + 真库迁移演练 + 独立门禁与 E2E 验证  
> **提交状态**：工作树共 271 项改动（211 个已跟踪文件 `+6,620 / −6,652` 行，另有 47 个新增未跟踪文件），**全部未 `commit` / 未推送**

---

## 1. 执行摘要与合并总账

本报告将同一分支上的两个互补会话（**架构/数据完整性/卫生/E2E 收尾会话** 与 **安全/权限/隐性逻辑/旅程断点/文档同步会话**）全面合并去重，形成 SecondPlanet 截至 `v1.11.0` 的唯一权威整改总账：

| 维度 | 合并结果 | 归属与说明 |
| --- | --- | --- |
| **P0 严重缺陷** | **7 项全部修复并补测** | 3 项数据正确性/防重（会话 A）+ 4 项安全/权限/限流/徽章阻断（会话 B），**交集为零** |
| **P1 高优问题** | **14 项全部修复并补测** | 5 项交易/生命周期/评审路由（会话 A）+ 9 项安全/SSRF/分页/前端旅程断点（会话 B），**交集为零** |
| **P2 与体验细节** | **全面收口** | 合并 3 次重复查询、修正看板统计口径、归一化评审下拉初始状态、表单 `aria-hidden`、IP/UA 脱敏等 |
| **死代码与工程卫生** | **前端净删 4,301 行；0 警告 / 0 残留** | 清理 9 个死文件（其中 [`MobileBlocked.tsx`](../apps/web/src/components/MobileBlocked.tsx) 已恢复并接线）+ 16 个未用导出；CMS 27 处 `as never` 与后台 29 处裸 `any` 清零；全仓唯一 ESLint 警告清零；45 篇旧审计迁至 [`review/archive/`](./archive/README.md) |
| **数据库迁移演练** | **30 条迁移在 MySQL 8.0 真库通过** | 修复 `enrollment_grants` 66 字符索引超限；**补回 1 条漏写的黑客松邀请迁移**（否则线上 500）；清除未用 `I18nMessageCategory` 枚举 |
| **产品与用户旅程文档** | **新建 20 篇 + 刷新 6 份存量文档** | 10 份功能域规格 + 10 份角色端到端旅程 + 双语 README/手册/贡献指南/PR 模板；63 条断言抽检 **PASS**；`pnpm docs:check` **0 失效引用** |
| **测试与发布门禁** | **全量单测 / 构建 / Go / E2E 全绿** | API `84/85 suites (771 passed)`、Web `70/71 files (392 passed)`、Deploy `17/17`、Go `10 包 ok`、E2E **`46 passed / 0 failed / 6 skipped`** |

---

## 2. 双会话协同流水线与归属矩阵

两个并发会话在同一工作树上从不同视角切入，发现清单完全正交（零重复）：

```mermaid
flowchart LR
  subgraph SA["会话 A：架构、数据完整性、卫生与 E2E"]
    A1["6 路只读审计<br/>死代码 / API 契约 / Go / 正确性 / 文档 / 卫生"]
    A2["W1–W6 & H1–H2 整改<br/>EnrollmentGrant / 证书防重 / CMS 映射 / Go 冻结"]
    A3["MySQL 8.0 真库迁移演练<br/>+ 63 条文档抽检 + WCAG E2E 收尾"]
  end

  subgraph SB["会话 B：安全、权限边界、旅程断点与文档同步"]
    B1["3 路只读审计<br/>死代码与 P0/P1 / 缺失功能规格 / 10 条用户旅程"]
    B2["Wave 1 三路并行修复<br/>徽章 / 自封 winner / PII / 限流 / SSRF / 注册死胡同"]
    B3["Wave 2–3 文档对齐与验证<br/>10+10 文档回写 / README / API & Web & Go 门禁"]
  end

  M["合并总账：7 P0 + 14 P1 + 30 迁移<br/>151+ Markdown 0 断链 + 全门禁 0 失败"]

  A1 --> A2 --> A3 --> M
  B1 --> B2 --> B3 --> M
```

| 来源 | 核心覆盖范围 | 独立产出与边界 |
| --- | --- | --- |
| **会话 A** | `EnrollmentGrant` 授权账本、证书防重/撤销占坑、`Order.pendingKey`、CMS 映射、前端净删 4,301 行、`MobileBlocked` 恢复接线、Go 冻结与防漂移、45 篇审计归档、中文文件 ASCII 化、MySQL 8.0 迁移演练、WCAG 对比度批量修复（E2E `8 failed → 0 failed`） | §3.1（3 P0）、§4.1（5 P1）、§5、§6.2–6.4 |
| **会话 B** | 基础徽章解锁、黑客松提交自封 `winner`、公开讲师 PII 剥离、限流器命名修复、`getStats` 算法、Ollama SSRF、邀请防枚举/防劫持、学位删除守卫、遥测收口、安全分页、上传窗口、前端注册/订单/个人页/后台断点、Wave 2 全量文档与断点回写 | §3.2（4 P0）、§4.2（9 P1）、§7、§6.1 |

---

## 3. P0 严重缺陷合并清单（共 7 项，零重叠）

### 3.1 数据正确性与并发不变量（会话 A，3 项）

| # | 位置 | 根因 | 修复方案 |
| --- | --- | --- | --- |
| **P0-1** | [`prisma/schema.prisma`](../prisma/schema.prisma)<br>[`apps/api/src/common/enrollment-grants/`](../apps/api/src/common/enrollment-grants/enrollment-grants.service.ts) | `Enrollment` 上 `@@unique([userId, courseId])` 仅存单列 `source`，学位报名 upsert 会覆盖原 `source`；退款按 `source` 过滤既撤不掉被覆盖订单的授权，又会误撤用户从别处获得的访问权 | 新增 `EnrollmentGrant` 授权账本模型（同一目标可并存 `order`/`degree`/`direct` 多条来源）；退款仅撤销 `(source='order', refId=orderId)`，保留其他有效来源访问权 |
| **P0-2** | [`prisma/schema.prisma`](../prisma/schema.prisma)<br>[`certificates.service.ts`](../apps/api/src/modules/certificates/certificates.service.ts) | 证书签发采用 `findFirst → create`，无事务与唯一约束，并发重复完成课时可签出多张同号证书 | 新增 `@@unique([userId, type, refId])`，签发迁入事务并做 `P2002` 冲突兜底 |
| **P0-3** | [`certificates.service.ts`](../apps/api/src/modules/certificates/certificates.service.ts) | 幂等查询过滤 `revokedAt: null`，导致已撤销证书被当成“无证书”，用户再次完课可重新获发新流水号证书 | 唯一键不包含 `revokedAt`，撤销行永久占位，命中已撤销记录时直接返回该撤销记录 |

### 3.2 安全、权限边界与核心规则（会话 B，4 项）

| # | 位置 | 根因 | 修复方案 |
| --- | --- | --- | --- |
| **P0-4** | [`badges.service.ts`](../apps/api/src/modules/badges/badges.service.ts) | `criteriaJson` 为 `null`（全部 10 个内置简单徽章）时构造 `{ ...computeProgress(), passed: false }`，导致 `false ?? (current >= target)` 恒为 `false`，**基础徽章 100% 无法解锁** | 改为显式计算 `passed: p.target > 0 && p.current >= p.target`，并在 [`badges.service.spec.ts`](../apps/api/src/modules/badges/badges.service.spec.ts) 补全达标/未达标/零目标单测（18/18 通过） |
| **P0-5** | [`hackathons.dto.ts`](../apps/api/src/modules/hackathons/hackathons.dto.ts)<br>[`hackathons.service.ts`](../apps/api/src/modules/hackathons/hackathons.service.ts) | 提交 DTO 使用 `@IsEnum(SubmissionStatus)`，参赛者可直接传 `status: "winner"` 自封获奖并绕过校验；`updateSubmission` 缺少审批状态复核与终态锁 | DTO 收窄为 `@IsIn([SubmissionStatus.draft, SubmissionStatus.submitted])`；Service 新增 `assertParticipantSubmissionStatus`，`updateSubmission` 强制 `ensureApproved` 并禁止修改 `under_review`/`winner`/`rejected` 作品 |
| **P0-6** | [`instructors.service.ts`](../apps/api/src/modules/instructors/instructors.service.ts) | `findAll` 与 `findBySlug` 在 `publishedOnly: true` 分支直接返回 Prisma 原始行，将仅限后台的 `contactEmail` 与 `notes` 暴露给匿名访客 | 新增 `stripPrivateFields`，公开查询分支严格剥离 `contactEmail` 与 `notes` 并补测 |
| **P0-7** | [`enterprise.controller.ts`](../apps/api/src/modules/enterprise/enterprise.controller.ts)<br>[`url-import.controller.ts`](../apps/api/src/modules/url-import/url-import.controller.ts)<br>[`app.module.ts`](../apps/api/src/app.module.ts) | 全局限流器仅定义了 `short` 与 `medium`，控制器上 `@Throttle({ default: ... })` 被 `@nestjs/throttler` **静默忽略**，导致企业咨询与 URL 导入失去专属限流 | 统一改为 `@Throttle({ short: ..., medium: ... })`，确保企业咨询（`3 req/min`）与 URL 导入限流生效 |

---

## 4. P1 与 P2 缺陷修复合并清单（共 14 项 P1 + P2）

### 4.1 交易与生命周期闭环（会话 A，5 项）

| # | 位置 | 问题根因 | 修复方案 |
| --- | --- | --- | --- |
| **P1-1** | [`orders.service.ts`](../apps/api/src/modules/orders/orders.service.ts) | 并发双击可创建多条 `pending` 订单 | 新增可空唯一列 `Order.pendingKey`（仅 `pending` 写入，终结置 `NULL`），兼容 MySQL 约束同一用户同一商品仅一条未支付订单 |
| **P1-2** | [`hackathons.service.ts`](../apps/api/src/modules/hackathons/hackathons.service.ts) | 取消报名后重新报名未重置 `reviewStatus`，残留脏审核态 | 取消后重报显式重置审核状态 |
| **P1-3** | [`hackathons.controller.ts`](../apps/api/src/modules/hackathons/hackathons.controller.ts) | 作品评审路由缺失、评委绑定无入口、`winner` 不会自动发证 | 暴露 `POST .../submissions/:submissionId/judge` + 评委 CRUD 路由 + `winner` 自动签发黑客松证书 |
| **P1-4** | [`course-access-policy.service.ts`](../apps/api/src/common/course-access/course-access-policy.service.ts) | 移课时误撤用户从其他有效来源获得的课程访问权 | 移课仅撤销「本学位来源」对应授权 |
| **P1-5** | [`enrollments.service.ts`](../apps/api/src/modules/enrollments/enrollments.service.ts) | 免费学位报名未包裹事务，中途失败会留下半截数据 | 免费学位报名与旗下课程授权纳入同一事务 |

### 4.2 权限、边界防护与用户体验断点（会话 B，9 项）

| # | 位置 | 问题根因 | 修复方案 |
| --- | --- | --- | --- |
| **P1-6** | [`instructors.service.ts`](../apps/api/src/modules/instructors/instructors.service.ts) | `getStats(id)` 未校验 `publishedAt != null`，混算私有课与软删报名，且以「完成课时 / 报名人数」算出 `>100%` 完课率 | 草稿讲师返 `404`；限定 `PUBLIC_COURSE_WHERE` 与未删报名/评价；改用非撤销课程证书数除以有效报名数并钳制 `[0, 1]` |
| **P1-7** | [`ai-config.service.ts`](../apps/api/src/modules/ai/ai-config.service.ts)<br>[`ai-user-config.controller.ts`](../apps/api/src/modules/ai/ai-user-config.controller.ts) | `assertSafeAiBaseUrl` 无条件放行 `ollama` 访问 `localhost` 存在 SSRF 风险；`UpdateAiConfigDto` 为纯 TS 接口绕过 `ValidationPipe`；`upsertForUser` 缺密钥就绪校验；`verify` 无独立限流 | 本地 Ollama 仅允许 `NODE_ENV !== 'production' && ALLOW_LOCAL_OLLAMA === 'true'`；DTO 改 `class-validator` 类；补 `crypto.checkReady()`；`verify` 加 `@Throttle` |
| **P1-8** | [`hackathons.service.ts`](../apps/api/src/modules/hackathons/hackathons.service.ts)<br>[`hackathons.controller.ts`](../apps/api/src/modules/hackathons/hackathons.controller.ts) | 非管理员查询/创建邀请返回 `inviteeUser` 导致账号枚举；按 `token` 接受邀请未校验定向邮箱存在劫持风险 | 非管理员剥离 `inviteeUser` 与 `inviteeUserId`；`acceptMatchingInvitations` 强制匹配 `inviteeEmail`（大小写不敏感） |
| **P1-9** | [`degrees.service.ts`](../apps/api/src/modules/degrees/degrees.service.ts) | `delete` 缺报名/订单守卫；`linkCourses` 未校对学位存在性、未去重、无审计日志；`degreeInclude` 计入已删章节与隐藏课时 | 补删除拦截、存在性校验、`courseId` 去重、`DEGREE_LINK_COURSES` 审计及可见课时过滤 |
| **P1-10** | [`hackathons.service.ts`](../apps/api/src/modules/hackathons/hackathons.service.ts)<br>[`AdminHackathonsPage.tsx`](../apps/web/src/features/admin/AdminHackathonsPage.tsx) | 取消报名未清队伍成员；`listRegistrations` 缺 `deletedAt: null`；复评 `winner` 重复发获奖通知；后台保存吞掉 `judging` 状态 | 事务内拦截已提交作品退赛并清理/顺延队长；补软删过滤；发证前查重抑制重复通知；恢复「评审中」选项与 `QueryErrorState` |
| **P1-11** | [`learning-events.controller.ts`](../apps/api/src/modules/learning-events/learning-events.controller.ts) | 任意 `instructor`（与 `Instructor` 表无绑定）均可读取全站公开课学员的原始遥测 | `listByLesson` 收紧为仅 `@Roles(UserRole.admin)` |
| **P1-12** | [`pagination.ts`](../apps/api/src/common/pagination.ts)<br>[`audit-log.service.ts`](../apps/api/src/modules/audit/audit-log.service.ts)<br>[`AdminAuditLogsPage.tsx`](../apps/web/src/features/admin/AdminAuditLogsPage.tsx) | `parseInt`/`Number` 缺 `NaN` 与上限保护可致 Prisma 500；企业咨询/实践进度无 `take` 上限；审计实体大小写过滤漏数 | 抽出 `parsePage`/`parseLimit`；`enterprise`/`practices` 加 `take: 200` 并透传角色；审计支持大小写变体匹配 |
| **P1-13** | [`uploads.service.ts`](../apps/api/src/modules/uploads/uploads.service.ts) | 赛事进 `judging`/`finished` 后仍可预签报名附件；未校验作品提交时间窗口；写回遇已删记录抛 `P2025` 500 | 预签窗口与 `register()`/`ensureSubmissionOpen()` 对齐；捕获 `P2025` 转为 `404` |
| **P1-14** | [`RegisterPage.tsx`](../apps/web/src/features/auth/RegisterPage.tsx)、[`OrderDetailPage.tsx`](../apps/web/src/features/dashboard/orders/OrderDetailPage.tsx)、[`AdminUsersPage.tsx`](../apps/web/src/features/admin/AdminUsersPage.tsx) 等 | 注册后在 AI 自建课关闭的生产环境直撞死胡同；订单详情渲染死按钮与不可达 `failed` 重试；列表/个人页吞错或错标角色；用户抽屉缺「开通学位」且积分误读 `delta` | 接入 `useAiCourseCapability()` 分流；订单详情改用企业咨询直链、完善缓存失效与退款提示；补 `QueryErrorState`、修正 `BindingsPage` 文案与 `ProfilePage` 徽章；后台补 `grant-degree` 并改读 `amount` |

### 4.3 追加 P2 与代码质量优化（双会话汇总）

- **单次查询与看板校准**：[`progress.service.ts`](../apps/api/src/modules/progress/progress.service.ts) `getLearningStats` 3 次重复查询合并为 1 次；[`admin.service.ts`](../apps/api/src/modules/admin/admin.service.ts) 过滤软删报名并修正有效证书/完课率分母。
- **评审状态与表单无障碍**：[`SubmissionsPanel.tsx`](../apps/web/src/features/admin/hackathons/SubmissionsPanel.tsx) `beginReview` 将非评审下拉状态（如 `submitted`）归一为 `'under_review'`；[`AdminForm.tsx`](../apps/web/src/features/admin/components/AdminForm.tsx) 必填 `*` 补 `aria-hidden="true"`。
- **黑客松提交表单闭环收口**：[`HackathonDetailPage.tsx`](../apps/web/src/features/hackathons/HackathonDetailPage.tsx) 向 [`SubmissionSection.tsx`](../apps/web/src/features/hackathons/SubmissionSection.tsx) 自动透传当前用户所在队伍 `teamId`（确保 `winner` 判奖可覆盖全体队员自动发证）；作品卡片支持全 6 态评审状态徽章展示，并在进入 `under_review` / `winner` / `rejected` 后前端同步锁定编辑与提交操作。
- **路由与认证细节**：[`courses.service.ts`](../apps/api/src/modules/courses/courses.service.ts) 相似课程过滤源课程公开态；[`lessons.controller.ts`](../apps/api/src/modules/courses/lessons.controller.ts) 过滤软删 `resources`；[`chapters.controller.ts`](../apps/api/src/modules/courses/chapters.controller.ts) 校验 `courseId`；[`practices.service.ts`](../apps/api/src/modules/practices/practices.service.ts) 校验 `isActive`；[`audit-log.service.ts`](../apps/api/src/modules/audit/audit-log.service.ts) IP/UA 脱敏；[`auth.controller.ts`](../apps/api/src/modules/auth/auth.controller.ts) 与 [`email-password.provider.ts`](../apps/api/src/modules/auth/providers/email-password.provider.ts) 对齐 `clearCookie`、注册模式限流与邮箱小写归一。

---

## 5. 死代码清理、契约收敛与仓库卫生

### 5.1 前端净删 4,301 行与 `MobileBlocked` 恢复接线
- **删除死文件（8 个彻底清理 + 1 个恢复接线）**：清理了 `CanvasDetailViews.tsx`（1,611 行）、`home-flow.css`（1,119 行）、`CourseMatchCard.tsx`、`OpenCsgXFeed.tsx`、`AiTwitterPulseCard.tsx`、`HackathonCard.tsx`、`ParticipantHub.tsx`、`admin/hackathons/ui.tsx`。其中 [`MobileBlocked.tsx`](../apps/web/src/components/MobileBlocked.tsx) 并非废弃而是 `AdminLayout` 漏接，已按设计恢复并在 [`AdminLayout.tsx`](../apps/web/src/features/admin/AdminLayout.tsx) 正式接线。
- **Token 单一事实源**：[`tailwind.config.js`](../apps/web/tailwind.config.js) 改用 `tokens.css` CSS 变量，经 PostCSS 逐条比对确认**零视觉偏移**（1329 规则集 / 427 font-family 一致）。
- **清理冗余导出**：移除 16 处以上未被引用的 `export` 与 helper；`AdminSettingsPage` 裸 `any` 从 29 降为 **0**。

### 5.2 API 契约收敛与 Go API 冻结
- **CMS 27 处 `dto as never` 清零**：新建 [`cms-content.mapper.ts`](../apps/api/src/modules/cms/cms-content.mapper.ts) 实现白名单字段映射（`desc → description` 等），非法多余字段丢弃并 warn。
- **类型单一事实源**：通知类型统一收敛到 [`notifications.ts`](../packages/shared-types/src/notifications.ts)；AI 学习偏好收敛为 `DEFAULT_LEARNING_PREFERENCES`；BullMQ 队列前缀与分页常量分别收敛至 [`ai-job-queue.constants.ts`](../apps/api/src/modules/ai-jobs/ai-job-queue.constants.ts) 与 [`pagination.ts`](../apps/api/src/common/pagination.ts)。
- **清理孤立代码与警告**：删除业务目录下孤立脚本 `certificates/seed.ts`、`in-memory-ai-job-queue.ts`；清零 [`points.service.spec.ts`](../apps/api/src/modules/points/points.service.spec.ts) 全仓唯一 ESLint 警告；移除未用枚举 `I18nMessageCategory`。
- **Go API 冻结策略**：删除孤儿包 `internal/metrics/`，在 [`apps/api-go/README.md`](../apps/api-go/README.md)、[`cmd/server/main.go`](../apps/api-go/cmd/server/main.go) 及 [`apps/api-go/docs/README.md`](../apps/api-go/docs/README.md) 明确 `FROZEN` 边界，并收敛黑客松 `registrationGuard` 规则漂移；因 `run-contracts.mjs` 与 CI 发布门禁仍依赖 `go build ./...`，暂保留目录。

### 5.3 仓库卫生与历史审计归档
- 将 35 篇旧审计 MD 与 8 个 HTML 原型稿移入 [`review/archive/`](./archive/README.md)（共 45 项）；删除被误跟踪的构建产物 `apps/web/dist/wechat-qr.jpg` 与临时种子脚本 `scripts/seed-test-*.js`；去除测试指南里的明文口令。
- 将 5 个中文文件名文档 ASCII 化并迁至 `docs/`，更新 `CHANGELOG.md` 路径与 81 处相对链接；补全 `.gitignore` 忽略规则。

---

## 6. 综合透视：两轮审计共同暴露的 5 大系统性根因

1. **数据库与状态机缺硬约束，过度依赖应用层自觉**：如单列 `source` 被覆盖、证书并发双发、改 Schema 漏写 Migration、索引名超 64 字节上限——必须依靠唯一索引/账本表与真库 `migrate deploy` 演练兜底。
2. **权限、限流与输入校验呈现“默认开放”**：公开接口直接吐 Prisma 行、提交 DTO 复用全量枚举、限流器名字写错静默失效、回环 SSRF 与角色越权——必须强制执行“公开白名单 DTO + 可写状态子集 + 默认拒绝”。
3. **规则引擎与聚合口径缺乏边界单测**：`false ?? (current >= target)` 让基础徽章静默死亡、完课率算破 100%、分页 `NaN` 崩溃——单测必须强制覆盖空值、软删、撤销与非法边界。
4. **契约多头定义与开关未联动**：27 处 `as never`、注册直跳停用页面、死代码误删漏接组件的 `MobileBlocked`——跨端契约须进 `@secondplanet/shared-types`，功能开关必须测通“开/关”双路径。
5. **产品未交付边界与实现缺口长期混淆**：如支付恒 503、SAML 未完备、无独立讲师台面与企业角色模型——通过本轮建立的「功能域 + 用户旅程断点矩阵」与 CI 门禁 `pnpm docs:check` 形成硬性防漂移机制。

---

## 7. 产品文档、GitHub 文档与用户旅程体系

### 7.1 顶层与门禁体系
- **双语 README 对齐**：[`README.md`](../README.md) 与 [`README.zh-CN.md`](../README.zh-CN.md) 全面以代码为唯一事实源（移除“支付自动发证”“SAML 已启用”误导，补全 37 个 API 模块、72 Models / 149 索引与唯一约束 / 30 迁移、12 页后台、`${API_IMAGE}`/`${WEB_IMAGE}` 与 `ai-worker` 架构）。
- **手册同步与 CI 体检**：更新 [`FEATURES.md`](../docs/FEATURES.md)、[`FEATURES.zh-CN.md`](../docs/FEATURES.zh-CN.md)、[`USER_MANUAL.md`](../docs/USER_MANUAL.md)、[`ADMIN_MANUAL.md`](../docs/ADMIN_MANUAL.md) 至 `v1.11.0`；在 [`package.json`](../package.json)、[`CONTRIBUTING.md`](../CONTRIBUTING.md)、[`.github/pull_request_template.md`](../.github/pull_request_template.md) 及 CI 中接入 `pnpm docs:check`。

### 7.2 10 份功能域规格 + 10 份用户旅程

| 功能域文档（[`docs/features/`](../docs/features/README.md)） | 对应用户旅程（[`docs/user-journeys/`](../docs/user-journeys/README.md)） | 诚实边界与当前主要保留缺口 |
| --- | --- | --- |
| [`identity-and-sso.md`](../docs/features/identity-and-sso.md) | [`visitor-browsing.md`](../docs/user-journeys/visitor-browsing.md)<br>[`student-account-and-preferences.md`](../docs/user-journeys/student-account-and-preferences.md) | SAML SP-initiated start 恒 400（未交付）；浅色模式锁定；个人页无自删账号 |
| [`learning-workspace.md`](../docs/features/learning-workspace.md) | [`student-learning-and-certificate.md`](../docs/user-journeys/student-learning-and-certificate.md)<br>[`instructor-publishing.md`](../docs/user-journeys/instructor-publishing.md) | 信任制完课（不校验视频观看时长）；字幕 Tab 占位；列表下 `.svg` 证书、详情打 PDF；`UserRole.instructor` 无自助发布台面 |
| [`degrees-and-access.md`](../docs/features/degrees-and-access.md)<br>[`payments-and-orders.md`](../docs/features/payments-and-orders.md) | [`student-enrollment-and-payment.md`](../docs/user-journeys/student-enrollment-and-payment.md)<br>[`enterprise-procurement.md`](../docs/user-journeys/enterprise-procurement.md) | **支付生产恒 503**，走企业咨询 + 后台人工开通；无企业组织/席位角色模型 |
| [`hackathon-lifecycle.md`](../docs/features/hackathon-lifecycle.md) | [`hackathon-participant.md`](../docs/user-journeys/hackathon-participant.md)<br>[`admin-hackathon-operations.md`](../docs/user-journeys/admin-hackathon-operations.md) | `SubmissionSection` `teamId` 自动透传、6 态徽章与审后编辑锁已收口；剩余 `judging` 对外折叠为 `finished`、`submissions` 单值 `score`（无 per-judge 评分行）、缺公开获奖榜单与非管理员评委路由 |
| [`ai-course-generation.md`](../docs/features/ai-course-generation.md)<br>[`ai-operations.md`](../docs/features/ai-operations.md) | [`student-ai-self-course.md`](../docs/user-journeys/student-ai-self-course.md) | 生产默认关闭；已有课时缺「重新生成」按钮；解释变体无历史列表；RAG 引用 `[[src:...]]` 无时间戳 |
| [`uploads-and-imports.md`](../docs/features/uploads-and-imports.md)<br>[`admin-console.md`](../docs/features/admin-console.md)<br>[`white-label-cms.md`](../docs/features/white-label-cms.md) | [`admin-content-and-cms.md`](../docs/user-journeys/admin-content-and-cms.md) | CMS 生效依赖 5–10 分钟前端 `staleTime`；缺批量 URL 导入 UI；暂无后台审批流 |

---

## 8. 综合验证与真库演练结果

### 8.1 全量自动化门禁

| 检查项 | 实测结果 | 备注 |
| --- | --- | --- |
| **NestJS API 单元测试** | **84 suites / 771 passed**（1 suite / 9 skipped） | 含新增徽章、讲师、黑客松、上传、学位、审计、AI 配置单测 |
| **Web Vitest 单元测试** | **70 files / 392 passed**（1 file / 9 skipped） | `JudgesPanel.test.tsx`、`SubmissionsPanel.test.tsx`、`ParticipantFlow.test.tsx`、`RegisterPage.test.tsx` 等全部通过 |
| **Deploy 验证测试** | **17 / 17 passed** | `node --test deploy/*.test.mjs` |
| **Go API 校验与单测** | **Passed（10 个包 ok）** | `go vet` + `go build ./...` + 非 dockertest 单测 |
| **Lint / Type / Build / Tokens** | **全部 Passed** | API ESLint **0 warnings**；Web `tsc` 0 错误；`tokens:check` **0 残留**；前后端生产 build 成功 |
| **Markdown 链接体检** | **`pnpm docs:check` 0 失效引用** | 覆盖全仓 151+ 篇 Markdown |

### 8.2 MySQL 8.0 真库迁移演练与文档抽检
- **真库迁移（端口 13306）**：30 条迁移在真实 MySQL 8.0 上全量 `prisma migrate deploy` 成功；修复 66 字符索引名超限；**补齐 `20261128070000_sync_missing_hackathon_invitation_schema` 缺失迁移**；回填/去重脏数据校验通过；记录 `quick_prompts.emoji` utf8mb3 读取假阳性。
- **独立文档抽检**：抽检 63 条 `file:line` 断言 + 27 项数字断言，误报率 4.8%（3/63）已全部修平，**VERDICT: PASS**。

### 8.3 Playwright E2E 收敛（`38/8 failed → 46 passed / 0 failed / 6 skipped`）
对首跑暴露的 8 项预存失败按根因精准分层处置：
1. **真实 WCAG 缺陷（改产品代码）**：在 `admin` 与 `hackathons` 29 个文件替换 136 处浅底对比度（`text-brand-700 → text-brand-900`、`text-neutral-400 → text-neutral-500`），[`RegistrationFlow.tsx`](../apps/web/src/features/hackathons/RegistrationFlow.tsx) 暗底补 `dark:text-neutral-600`，[`AdminLayout.tsx`](../apps/web/src/features/admin/AdminLayout.tsx) 恢复接入 `MobileBlocked`（**未改 `tokens.css` 原始定义值**）。
2. **用例前提失效（改用例）**：`ai-course-dark.spec.ts` 改为页面加载后显式挂 `.dark` 扫描（尊重全局固定亮色策略）；`hackathon-axe.spec.ts` 对齐当前详情页结构；`full-pages.spec.ts` 改用 `:visible` 避免命中移动端 `md:hidden` 隐藏导航，并将非管理员后台跳转断言更新为 `/403`。

---

## 9. 提交前检查清单与待决策事项

### 9.1 提交前必做动作
1. **重点复核重叠文件 `git diff`**：两个会话均修改过 [`hackathons.service.ts`](../apps/api/src/modules/hackathons/hackathons.service.ts)、[`hackathons.dto.ts`](../apps/api/src/modules/hackathons/hackathons.dto.ts)、[`degrees.service.ts`](../apps/api/src/modules/degrees/degrees.service.ts)、[`pagination.ts`](../apps/api/src/common/pagination.ts)、[`README.md`](../README.md) 与 [`README.zh-CN.md`](../README.zh-CN.md)，提交前请集中审阅确认无互相覆盖。
2. **建议拆分为 5 个原子 Commit**：
   1. `chore(prisma): 授权账本、唯一约束与补齐黑客松邀请缺失迁移`
   2. `fix(api): 7 项 P0 与 14 项 P1 安全/业务逻辑修复及 CMS 契约收敛`
   3. `refactor(web): 死代码清理、旅程断点修复、WCAG 对比度与 E2E 对齐`
   4. `chore(api-go): 冻结标记、移除孤儿 metrics 包与报名状态漂移收敛`
   5. `docs: 20 篇功能域与用户旅程文档、双语 README 刷新、docs:check 门禁与历史归档`

### 9.2 仍需人工拍板的 3 项决策
1. **退款语义（并集 vs 付费优先）**：当前采用**并集**（退课程订单仅撤该订单授权，若学位/直授仍覆盖则保留访问权）；若产品期望「退款即彻底收回访问权」，需另行评审立项。
2. **Go API 去留**：当前为**冻结保留**；若决定彻底移除，需先解耦 `scripts/ai-course/run-contracts.mjs` 与 `.github/workflows/ci.yml` 中的 `go build ./...` 发布链。
3. **分支提交与视觉确认**：确认 `admin`/`hackathons` 136 处文本色阶加深及移动端 `AdminLayout` 拦截页符合预期后，即可将 `chore/review-cleanup-docs` 拆分提交并发起 PR。

# AICourse 全栈性能 / UX / Bug 缺口 audit

> 时间: 2026-08-15 13:56 CST
> 范围: `apps/api` (NestJS, 191) + `apps/api-go` (Go, 208) + `apps/web` (React, 164)
> 角色: audit (纯观察, 无建议) | 基准: v1.5.6 / Phase 2 迁移完成

## 1. 性能热点

- **客户端分页扛全表**: `apps/web/src/hooks/usePagination.ts:5-18` 自述"客户端分页 (每页 24)", `CourseListPage.tsx:209-234` 服务端一次拉全量, 客户端 6 维 filter (cost/level/duration/tags/instructors/rating) + tag 频次聚合 (241-256). 课程破千时单页拿 1MB+ JSON 跟 6 维 O(n) filter.
- **Admin 分页口径乱**: `AdminUsersPage.tsx:153` 写死 `limit: 100` 不用 hook; `AdminReviewsPage.tsx` / `reviewsApi.ts` 注释承诺 `?page=&limit=` 但前端请求实未传参, 后端可能直返全量.
- **学习中心一组件 6+ useQuery**: `apps/web/src/features/dashboard/DashboardPage.tsx:303-989` 同时拉 notes/courses/course/progress/chat sessions, 无 prefetch / dedupe, 进 lesson 首屏 6 路并发.
- **Go 限流 100/min/IP 多实例分裂**: `cmd/server/main.go` 走 `fiber/limiter` + IP, 注释 "Phase 1 swap to Redis-backed" 未兑现; NestJS 端已用 `@nest-lab/throttler-storage-redis` 跨实例统一, **两边配额口径不一致**.
- **业务层 0 cache**: NestJS `apps/api` 全树 grep `CacheModule / @CacheTTL` 0 命中, 仅 `health.controller.ts:92` 拿 Redis 做 `ping`; Go 端同样 0 cache 引用. 课程/讲师/学位/CMS 静态配置每次直打 MySQL.

## 2. UX 缺口

- **学员 A 在 768px iPad 想看"我的学习进度"**: 概览是 `HomePage`, 但学习中心是 `DashboardLayout` + `DashboardPage` 全屏播放器 (`features/dashboard/DashboardLayout.tsx:1-12` 注释 "full-screen 沉浸式"); 学员从首页找不到进度入口, 只能从课程详情点进.
- **学员 B 在弱网打开 `/courses`**: 服务端全量拉 + 客户端 6 维 filter (`CourseListPage.tsx:213-234`), LCP 极差; 失败只显示 `QueryErrorState`, 无 "重新拉这页" 按钮.
- **管理员 C 翻 admin 列表找一条订单**: `AdminOrdersPage` 等 `limit: 100`, 超过 100 **没"下一页"**, 也搜不到, 必须改 SQL.
- **学员 D 学完一节课想看证书**: `CourseDetailPage.tsx:224-229` 完成 lesson 只 invalidate progress, 证书触发只对 degree (`orders.service.ts:275`), UI **无"距证书差 N 课"提示**, 学员不知道 degree 证书触发逻辑.
- **游客 E 未登录进 `/dashboard`**: `AuthGuard` 跳 login, 回 `/dashboard` 后 `params.courseId` 拿不到, 4 个 useQuery 全 401, **只 console.warn 不渲染错误 UI** (`DashboardLayout.tsx:53/55/72/74`).

## 3. 功能 bug 嫌疑

- **NestJS orders 取消 / 退款无原子保护**: `orders.service.ts:288-306` `cancel()` 跟 324-336 `refundOrder()` 都先 `findUnique` 查状态再 update, **两操作无锁 / 无互斥 status 转换表**; race: 用户 A cancel 拿到 pending → B 几乎同时 mockPay → 两边都过 status check → 一边改 paid 一边改 expired, 终态不确定.
- **Go 端 `*sql.DB` 故意不 Close**: `cmd/server/main.go` mountAuth/mountUsers 注释 ("intentionally leaked") 承认 startup 后第一个请求会 "sql: database is closed", **正确做法是 `app.ShutdownWithContext` 时统一 Close**, 不该在注释认怂.
- **Phase 0/1 历史注释残留**: `handler/health.go:3-44`, `auth/sso.go:3-5`, `metrics/metrics.go:3-4`, `handler/auth.go:3,46` 仍写 "Phase 0 smoke test" / "Phase 1 will...", 88 端点早已 Phase 2 跑完, **注释不删也不标"历史 / 完成"**, oncall 误以为 roadmap 缺口.
- **前端 console.warn 残留**: `DashboardLayout.tsx:53/55/72/74` 4 个 console.warn (4 useQuery 全失败), `lib/auth/AuthProvider.tsx` 2 个同样模式. 生产应接 Sentry 静默上报, **不是 dev 控制台噪音**.
- **Admin 硬编码中文按钮**: `AdminEnterprisePage.tsx title="删除"`, `AdminBadgesPage.tsx '更新'/'保存'`, 全裸中文, **自研 i18n (i18n_messages + useI18n) 没接 admin 后台**, 切语言无效.

## 4. 卡住场景 / 一致性缺口

- **"Dashboard" 3 个不同概念同名**: `HomePage` = 学员概览 (P0-5), `DashboardLayout + DashboardPage` = 学习中心 (P0-6), `AdminDashboardPage` = 管理员. URL `/dashboard` 跟 `/admin` 各指代一套, 新成员 / 学员都会卡.
- **i18n 注释 vs 实际脱节**: `ErrorShell.tsx:38-41` 说 "不引 useTranslation 库", 实际自研 hook 叫 `useI18n` (在 `lib/cms.ts`), **全树 grep useTranslation 285 命中是误中** (Course/Degree 字面量), 真实 hook 仅 `useI18n` + `<I18nText>`. Oncall 找不到"为啥没 i18next"的答案.
- **OAuth/SAML 切流量两套分裂**: NestJS 端 `auth.service.ts:113` 走 email 找 user; Go 端 `internal/auth/sso.go` 完整 SAML 2.0 (`crewjam/saml`); state store NestJS 走 Redis / Go 走 memory (非 prod), **灰度切流量没有 provider 配置 / 回调 URL 对照表**.
- **mockPay prod 拒绝前端无 UI 提示**: Go 端 `handler/orders.go:42 prodBlock: env=="production"`, NestJS 端同样; 前端 purchase 按钮**无"生产环境不可用"提示**, 用户点完才看到 503.
- **prisma schema 13 份副本**: 根 + `.worktrees/*` 12 个 worktree 各一份 `prisma/schema.prisma`, 任何一个 worktree 改 schema 其他仍是旧版, CI 取决于 worktree 状态.

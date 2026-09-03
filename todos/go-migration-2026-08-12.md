# Go Migration 体检 (2026-08-12 01:52)

**作者**: Mavis
**给**: Frank
**状态**: 进行中, 等 Frank 决策下一步

## 范围
AICourse 后端从 NestJS/TypeScript 迁到 Go (apps/api-go/), 30+ module, 200+ e2e test。
本审计不重写代码, 只体检。

## 已完成

### 1. 编译 / 静态
- `go build ./...` — 0 错
- `go vet ./...` — 0 错

### 2. 测试 harness 修复 (memory 漏的 lesson)
- 31 个 `test/e2e/*_test.go` 缺 `pool.MaxWait`, 默认 60s, MySQL 启动经常超时
- 全部补到 180s (跟 memory 里 AICourse lesson 一致)
- 已知设了 MaxWait 的 7 个文件 (admin/audit/cms/enterprise/expertises/hackathons/urlimport) 跳过
- 4 个 stub 文件 (auth_oauth/chat) build tag 跳过, 4 个 in-process 文件 (health/setup/...) 不需要, 4 个 hackathons sub-test 走父 setup, sitemap 走 cms helper

### 3. e2e 缺口补齐
- **learning_events**: 之前完全没有 e2e, handler 注册 4 endpoint, sqlc query 有, main.go mount 了
- 写 `apps/api-go/test/e2e/learning_events_test.go` (471 行, 7 个 test)
- 跑通 7/7 绿: Unauth_401, CreateOne_And_ListMine, InvalidEventType_400, BatchCreate_AtLeast2, CrossUserIsolation, ListByLesson_RoleGate, ListByLesson_AdminSeesAll

### 4. 单 module 跑通 (12 个, 无并发, MaxWait 180s)
| module | 结果 | 备注 |
|---|---|---|
| Health | ✅ 0.6s | in-process |
| AuthFlow | ✅ 78s | (重试 1 次) |
| Users | ✅ 98s | (重试 1 次) |
| Courses | ✅ 75s | |
| Orders | ✅ 100s | (重试 1 次) |
| Practices | ✅ 150s | |
| AI | ✅ 155s | |
| Lessons | ✅ 70s | |
| Audit | ✅ 86s | |
| Admin | ✅ 44s | |
| Sitemap | ✅ 54s | 走 cms helper |
| Instructors | ✅ 8s×8 | 全 8 个 sub_test 单跑都过, 之前 5min timeout 是 pool 撑爆 |
| LearningEvents | ✅ 77s×7 | 新写的 |

## 未完成 / 待 Frank 决策

### 没跑过的 module (12 个中小 + 2 个大)
- 中小 (单 module 5-180s): Badges, Certificates, Chapters, Degrees, Notes, Points, Progress, Resources, Reviews, Uploads, Site, Notifications, Enrollments
- 大 module: **CMS** (80 routes), **Hackathons** (29+ routes, 5 个 test 文件)

### 已观察的 bug
- **没有真 code bug**。所有 fail 全是 dockertest "reached retry deadline" / "mysql never came up", retry 后过
- 真根因: host load 高 (>8 慢, >12 必崩)
- 写进 agent memory: "dockertest 在 Mac dev box 上不能并发跑"

## 路由覆盖总账
- Go 端: 255 个真实 HTTP method 注册 (跨 30 个 handler + main.go 直接挂 3 个 health/sitemap)
- NestJS 端: 227 个 `@Get/@Post` 装饰器 (38 个 controller)
- main.go mount 28 个 module 函数 (cmd/server/main.go:146-174)
- 多出来的 28 routes 主要是 hackathons sub-resource + cms 细分

## 之前的坑
1. 派 3 个 background agent 跑全集 + 自己串行跑单 module, 4 个进程同时抢 dockertest 池
2. Mac dev box 撑到 host load 12, MySQL 启动 8s → 60s+, 全 timeout
3. 已 abort 全部 3 个 agent + 清干净所有 docker container + go test 进程
4. 教训写进 memory, 跨项目适用

## 下一步建议 (待 Frank 选)
1. **单 agent 慢跑全集**: 1 个 background agent 单跑, 1-2 小时, 期间 Frank 电脑有负载但不卡
2. **挑代表性 module 验**: 跑剩下 12 个中小 + 大 module 各抽 2-3 个 sub_test 验, 30-60 分钟
3. **现状收着**: 不跑剩下的, 把已有 12 个 module + learning_events 整理成绿表存档

## 改了哪些文件
- `apps/api-go/test/e2e/{ai,auth,badges,certificates,chapters,courses,degrees,enrollments,instructors,learning_events,lessons,notes,notifications_orders_integration,notifications,orders_refund,orders,points,practices,progress,resources,reviews,uploads,users}_test.go` 全部加 `pool.MaxWait = 180 * time.Second`
- `apps/api-go/test/e2e/learning_events_test.go` 新建 (471 行, 7 个 test)
- `apps/api-go/test/e2e/chat_test.go` 仍 stub (build tag stub_disabled)
- `apps/api-go/test/e2e/auth_oauth_test.go` 仍 stub (build tag stub_disabled)

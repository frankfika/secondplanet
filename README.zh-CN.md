# 第二星球 SecondPlanet

[English](./README.md) | **简体中文**

> 第二星球是一套 AI 原生学习与知识探索平台 —— 平台课程 / AI 自建课程 / 学位 / 黑客松 / 实践项目 / 证书 / AI 助教，端到端可上线。
> pnpm monorepo，React 19 SPA + NestJS 主 API + 独立 BullMQ AI Worker + MySQL/Redis/MinIO；Go API 仍是实验性迁移目标。

> **单仓单产品**：本仓库包含第二星球平台的全部能力 —— 组织治理、高级身份、AI 成本控制、高可用运维、企业白标和商业支持。不再单独发布 Community Edition；原公开的 AGPL-3.0 仓库已归档，历史已合并入本仓库。详细规则见 [产品策略](./docs/PRODUCT_STRATEGY.md)。

| 仓库信息 | 值 |
| --- | --- |
| Git | `git@github.com:frankfika/secondplanet.git`（私有） |
| 分支 | `main` 是唯一长期分支；发布走不可变 tag `vX.Y.Z` |
| 许可证 | 专有授权，保留所有权利，见 [LICENSE](./LICENSE) |
| 治理 | [产品策略](./docs/PRODUCT_STRATEGY.md) · [贡献指南](./CONTRIBUTING.md) · [安全策略](./SECURITY.md) · [商标声明](./TRADEMARKS.md) |

| 指标 | 数字 |
| --- | --- |
| API 测试 | **81 suites / 666 tests** 全过（9 skip） |
| Web 测试 | **64 files / 339 tests** 全过（9 skip） |
| Deploy 校验 | **17/17** 全过 |
| AI 课程浏览器门禁 | **5/5 通过**，Axe serious/critical = 0 |
| API modules | **37 个域**（auth / courses / ai-jobs / learning-projects / tutor / ...） |
| Prisma models | **70** / 索引 **121** |
| 真实 AI 故障恢复 | **9/9 通过**（MySQL + Redis + Worker crash/retry/checkpoint） |
| Go API 迁移 | **实验性迁移实现，禁止生产切流**：仍有 AI/URL 导入占位实现、生产上传未接通，完整 Docker E2E 尚未形成稳定门禁 |

> **v1.7.0 AI 自建课程**：用户可以从一个问题、关键词、主题或一本书创建自己的私人课程，先编辑课程蓝图，再生成结构化讲义、理解测评、不同解释版本，并由课程级 AI Tutor 持续辅助学习。生产环境默认关闭，必须完成真实 Provider staging 门禁后再开启。

> 📚 **产品功能书**：完整、按产品域的功能清单（功能名 / 角色 / 用途 / 功能点 / 业务规则 / 入口）见 [**FEATURES.zh-CN.md**](./docs/FEATURES.zh-CN.md) · [English FEATURES.md](./docs/FEATURES.md)。

> **支付状态**:开发环境用 mock 流程;**生产环境 mock 接口 503**,购买/付款/退款需求走企业咨询工单(可追踪)。真实支付 + webhook 验证在后续 release 单独发布。

---

## v1.7.0：AI 自建课程

v1.7.0 新增完整的个人 AI 学习闭环：

- **从任意问题建课**：输入问题、关键词、主题或书名，并设置目标水平、可用时间、语言、数学/代码偏好和讲解深度。
- **先审蓝图再生成**：AI 生成章节、课时、概念关系与时长；用户可以改标题、排序、隐藏课时，再确认生成。
- **结构化讲义**：支持稳定深链、阅读位置恢复、按需生成下一课和保留旧版本的安全重生成。
- **三种解释动作**：简单一点、深入一点、换个例子，结果会持久保存。
- **理解测评**：每次固定三题，提供逐题反馈、误区、掌握度证据和唯一下一步建议，不向客户端泄露答案键。
- **课程 AI Tutor**：按项目保存会话，自动理解当前课时，可跨课时延续学习上下文。
- **严格私有隔离**：只有创建者和管理员可访问；不会进入搜索、推荐、Sitemap、学位、公开证书、积分或徽章体系。
- **成本与可靠性保护**：数据库 Outbox、独立 Worker、幂等重试、Provider checkpoint、并发限制、预算预留/结算、BYOK 隔离和管理员 kill switch。

功能由 `AI_PERSONAL_COURSES_ENABLED` 和数据库运行时开关共同控制。关闭时 Web 会隐藏入口，API/Worker fail-closed，但历史在途请求仍会由 janitor 完成保守成本结算。

---

## 1. 架构总览

```mermaid
flowchart LR
  subgraph CLIENT["客户端 (apps/web, React 19 SPA)"]
    UI["路由 + 页面<br/>(React Router 7)"]
    STATE["Zustand stores<br/>+ React Query cache"]
  end

  subgraph API["API (apps/api, NestJS 11)"]
    AUTH["Auth<br/>(email / OAuth / SAML)"]
    DOMAIN["37 domain modules<br/>courses / learning projects / AI jobs<br/>orders / progress / assessments<br/>tutor / operations / ai / ..."]
    CMS["CMS<br/>(16 张配置表,<br/>后台可改零硬编码)"]
    HEALTH["/api/v1/health + /api/v1/health/ready<br/>(redis / mysql / minio 三件套)"]
    WORKER["独立 AI Worker<br/>BullMQ / budget / checkpoint"]
  end

  subgraph DATA["数据 & 基础设施"]
    MYSQL[("MySQL 8.0<br/>70 models")]
    REDIS[("Redis 7<br/>throttler store")]
    S3[("MinIO / S3<br/>对象存储")]
  end

  LLM["OpenAI-compatible Provider<br/>(管理员配置 + Verify 后启用)"]
  OAUTH["Google / GitHub OAuth<br/>SAML IdP"]

  UI -->|HTTPS / JWT| AUTH
  UI -->|HTTPS| DOMAIN
  UI -->|HTTPS| CMS
  UI -->|可选| LLM
  AUTH -->|可选| OAUTH
  DOMAIN --> MYSQL
  DOMAIN --> REDIS
  DOMAIN --> S3
  DOMAIN -->|AI 调用| LLM
  DOMAIN --> REDIS --> WORKER
  WORKER --> MYSQL
  WORKER -->|AI 调用| LLM
  AUTH --> MYSQL
  AUTH --> REDIS
  CMS --> MYSQL
```

**关键设计原则**:
- **配置驱动**:后台可改的文案/枚举/导航/品牌色全部走 16 张 CMS 表,**源码零硬编码**(white-label 可改名/换色/换文案不改代码)
- **可插拔 auth**:`AUTH_PROVIDERS` 列表配置,email / OAuth Google / OAuth GitHub / SAML 任意组合
- **横向扩展**:Redis throttler store 让多实例部署时 rate limit 共享计数
- **白盒 + 闭源友好**:mock 支付 / 退款在生产 503,真实业务依赖 webhook(未启用前关闭)
- **可观测**:`/api/v1/health/ready` 暴露 mysql/redis/minio 三件套状态
- **渐进式 Go 迁移**:`apps/api-go` 仅用于迁移验证；NestJS 是唯一生产 API。AI、URL 导入、对象存储和完整 E2E 未通过切流门禁前，禁止将流量路由到 Go 实现。
- **设计 token 收口**:全站颜色只走 `apps/web/src/styles/tokens.css`（规则见 `apps/web/DESIGN.md`）。恒定深底（黑卡 / hero / toast）只用 `bg-neutral-950` + `text-ink-fg`（墨色永远配浅字，两主题恒亮）；其余 neutral 全部随主题翻转。`node apps/web/scripts/migrate-ink-surface.mjs --check` 校验表面/文字配对。
- **字体自托管**:不依赖外部 CDN，`@fontsource` + 本地 Satoshi，OFL-1.1 已入扫描白名单。

---

## 2. 代码地图

```text
secondplanet/                              pnpm monorepo（仓库根目录）
├── apps/
│   ├── api/                                NestJS 11 REST API (port 8080)
│   │   ├── src/main.ts                     入口 + helmet CSP + 全局 ValidationPipe
│   │   ├── src/worker.ts                   独立 BullMQ AI Worker 入口
│   │   ├── src/app.module.ts               根 module + ThrottlerModule(Redis store)
│   │   ├── src/modules/                    37 domain modules（见 §4）
│   │   ├── src/common/                     共享: guards / filters / pipes / redis / prisma
│   │   └── prisma/                         seed 脚本 (seed.ts / seed-cms / bootstrap-production)
│   │
│   ├── api-go/                             Go/Fiber 实验性迁移实现（禁止生产切流）
│   │   ├── cmd/server/                     服务入口 + 路由挂载
│   │   ├── internal/                       handler / service / repo / middleware
│   │   ├── db/                             sqlc queries + SQL migration
│   │   ├── api/                            OpenAPI 契约 + 生成代码
│   │   └── test/e2e/                       dockertest 真实 MySQL 回归
│   │
│   └── web/                                React 19 SPA (port 5500)
│       ├── src/router.tsx                  React Router 7 路由树 + lazy split
│       ├── src/features/                   15 个业务域: home / courses / degrees / hackathons / auth / admin / ...
│       ├── src/components/                 共享 UI: Layout / WebAssistant / 错误页 / 卡片
│       ├── src/stores/                     Zustand: auth / theme / webAssistant
│       ├── src/lib/                        api 客户端 / 各域 api wrapper / auth 适配器
│       └── e2e/                            Playwright 浏览器 smoke
│
├── packages/
│   └── shared-types/                       前后端共享 TS 类型 (zero deps)
│
├── prisma/
│   ├── schema.prisma                       70 models / 121 索引
│   └── migrations/                         29 已提交迁移
│
├── deploy/                                 生产部署工具集
│   ├── api-entrypoint.sh                   API 容器启动（不执行 migration）
│   ├── migration-entrypoint.sh             一次性 migrate deploy → seed cms → bootstrap
│   ├── generate-production-env.mjs         生成 .env.production (random secrets)
│   ├── validate-production-env.mjs         校验生产 env 占位符
│   ├── nginx.conf                          反向代理 + SPA fallback + 静态资源
│   └── README.md                           完整发布 / 回滚 / 备份 SOP
│
├── scripts/                                本地装配、发布门禁与扫描
│   ├── setup-demo.sh                       一键本地环境（docker + install + migrate + seed）
│   ├── scan.sh                             密钥 + 依赖协议扫描（发布门禁）
│   ├── gitleaks.toml                       gitleaks 规则与白名单
│   ├── scan-license-allow.txt              允许的宽松依赖协议白名单
│   ├── e2e-real-flow.mjs                   真实依赖业务流 E2E
│   └── ai-course/                          AI 课程门禁脚本
│
├── .github/workflows/                      CI / Go API / 生产部署 / automerge 机器人
├── docs/                                   用户 / 管理员 / 术语表 / 产品策略 / 路线图
├── docker-compose.yml                      dev: mysql + redis + minio
├── docker-compose.production.yml           prod: MySQL / Redis / MinIO / migration / API / AI Worker / Web
├── .env.example                            dev 模板
├── .env.production.example                 prod 模板
├── pnpm-workspace.yaml
└── package.json                            根 scripts (dev / test / check / e2e / deploy:*)
```

---

## 3. 业务能力矩阵(按用户角色)

| 角色 | 能做什么 | 入口 |
| --- | --- | --- |
| **未登录访客** | 浏览课程 / 学位 / 黑客松 / 讲师,搜索,查看公开讲师统计,公开证书验证 | `/`, `/courses`, `/degrees`, `/hackathons`, `/instructors/:slug`, `/verify/:serial` |
| **学员(student)** | 上述 + 注册报名 / 下单(mockPay) / 自动获得报名 / 进度跟踪 / 笔记 / 评价 / helpful 投票 / 站内通知 / 课程 / 学位 / 黑客松 证书 | `/auth/login`, `/dashboard/*` |
| **讲师(instructor)** | 学员所有能力 + 公开讲师墙展示(自动从 `Course.instructor` 字符串回填,admin 可编辑) | `/instructors/:slug` |
| **管理员(admin)** | 所有学员能力 + 课程/讲师/用户/徽章/黑客松/企业咨询/审计/AI 配置/CMS 16 张表 CRUD + 草稿生成(AI) | `/admin/*` |

**关键业务规则**:
- 课程层级:`Course → Chapter(模块) → Lesson(课时) → Resource(资源)`,NanoDegree 统计课程数+课时数(不再把模块叫"章节")
- 报名获得:`order.mockPay()` / 课程完成钩子 / hackathon judge → 自动 issueCertificate
- 订单状态机:`pending → paid → (refunded)`,并发 pay 走 `updateMany + status guard` 原子化
- 笔记:lesson 级 + 可选 `positionSec`(视频时间点)
- AI 兜底:平台没有 Verified + Active 配置或上游报错 → 返回固定提示,不伪造生成结果

---

## 4. API 模块地图(37 个 domain)

API 前缀 `/api/v1`,Swagger 在 `/api/docs`。

| 域 | 端点关键能力 | 鉴权 |
| --- | --- | --- |
| **auth** | 注册 / 登录 / refresh rotation / logout / `/:providerId/{start,callback}` OAuth / 密码重置 | 公开 + Bearer |
| **users** | CRUD + 软删(不用物理 delete) + 改密 / 改角色 / 改密(管理员) / 恢复账号 / 授权课程 / 授权学位 | 公开 + admin |
| **courses** | 列表(4 种 sort) / 详情 / 模块+课时+资源 CRUD / 评分 / helpful / 评价防重 | 公开 + admin |
| **degrees** | 学位 CRUD / 课程关联 / 学员进度 | 公开 + admin |
| **enrollments** | 报名 / 重复幂等 / 软删 | Bearer |
| **progress** | 课时完成 / 跨设备同步 / 课程 100% 触发证书 | Bearer |
| **notes** | lesson 笔记 CRUD(本人编辑) | Bearer |
| **reviews** | 评价 CRUD / helpful 投票去重 | Bearer |
| **orders** | 创建 / mockPay(开发) / 取消 / 退款(mock) | Bearer |
| **hackathons** | 赛程 CRUD / 报名 / 团队 / 作品提交 / 评审 / 公告 / 赞助商 | 公开 + Bearer + admin |
| **instructors** | 公开讲师墙(仅 published) / 统计 / 专长 | 公开 + admin |
| **badges** | 学员徽章 / admin CRUD | 公开 + admin |
| **points** | 积分流水 / 排行榜 | Bearer |
| **certificates** | 颁发 / 公开验证 `/verify/:serial` | 公开 + Bearer |
| **practices** | 实践项目 CRUD / 学员开始+完成 / 评测结果 | Bearer + admin |
| **chat** | WebAssistant 会话 / 消息 / RAG 检索(Prisma contains 兜底) | Bearer |
| **ai** | 草稿生成(课程/学位) / 管理员 OpenAI-compatible provider 配置与 Verify / 用户级 provider 配置 | Bearer + admin |
| **notifications** | 站内信 / 4 类 enum / 未读计数 | Bearer |
| **learning-events** | 客户端学习事件上报(用于分析) | Bearer |
| **enterprise** | 企业咨询 / 询价工单 / 邮件通知 | 公开 + admin |
| **uploads** | 预签名上传到 S3/MinIO | Bearer |
| **url-import** | URL 解析(用于课程内容导入) | Bearer |
| **audit** | 审计日志(谁在什么时间操作了什么) | admin |
| **admin** | 看板 KPI / 用户管理 / 课程管理 / 设置 | admin |
| **cms** | 16 张配置表(enum_translations / site_settings / page_settings / industries / testimonials / ...) | admin |
| **health** | `GET /api/v1/health` (liveness) / `GET /api/v1/health/ready` (mysql+redis+minio) | 公开 |

完整 Swagger:<http://localhost:8080/api/docs>

---

## 5. 数据模型速览

```mermaid
erDiagram
  User ||--o{ Enrollment : "1:N"
  User ||--o{ Order : "1:N"
  User ||--o{ Note : "1:N"
  User ||--o{ Review : "1:N"
  User ||--o{ Certificate : "1:N"
  User ||--o{ Notification : "1:N"
  User ||--o{ PointTransaction : "1:N"
  User ||--o{ UserBadge : "1:N  (through Badge)"
  User ||--o{ UserAiProviderConfig : "1:N"

  Course ||--o{ Chapter : "1:N (模块)"
  Chapter ||--o{ Lesson : "1:N (课时)"
  Lesson ||--o{ Resource : "1:N"
  Lesson ||--o{ Note : "1:N"
  Course ||--o{ Review : "1:N"
  Course ||--o{ Enrollment : "1:N"
  Course ||--o{ Order : "1:N (type=course)"
  Course ||--o{ CourseInstructorLink : "M:N (through Instructor)"

  NanoDegree ||--o{ DegreeCourse : "M:N (through Course)"
  NanoDegree ||--o{ Enrollment : "1:N (type=degree)"
  NanoDegree ||--o{ Order : "1:N (type=degree)"

  Hackathon ||--o{ HackathonRegistration : "1:N"
  Hackathon ||--o{ Team : "1:N"
  Team ||--o{ TeamMember : "1:N"
  Team ||--o{ Submission : "1:N"
  Hackathon ||--o{ Judge : "1:N"
  Hackathon ||--o{ Sponsor : "1:N"

  PracticeProject ||--o{ PracticeCompletion : "1:N"

  ChatSession ||--o{ ChatMessage : "1:N"
  LearningEvent }o--o{ Lesson : "client telemetry"

  AuditLog }o--|| User : "actor (nullable for system)"
  Notification }o--|| User : "recipient"
```

设计要点：119 个索引、软删（`deletedAt`）统一策略、order/pay 走 `updateMany + status guard` 防并发、`AuditLog` 记录所有管理操作。

---

## 6. 快速开始(5 分钟)

### 前置

- Node.js 20+
- pnpm 11.18.0 (`corepack enable`)
- Docker Desktop / Compose

### 一气呵成(推荐)

```bash
git clone git@github.com:frankfika/secondplanet.git secondplanet
cd secondplanet
bash scripts/setup-demo.sh     # 自动: .env + docker up + pnpm install + migrate + 灌完整 demo
pnpm dev                        # api :8080 + web :5500
```

`scripts/setup-demo.sh` 会自动:
1. 从 `.env.example` 复制 `.env`, 用 `openssl rand -hex 32` 生成 JWT_SECRET
2. `docker compose up -d` 启 mysql / redis / minio 并等 health check
3. `pnpm install` 装根 + 所有 workspace 依赖
4. `pnpm db:generate` + `pnpm db:migrate` 应用所有迁移
5. `pnpm db:seed:demo` 灌 6 步 demo 数据(用户 / CMS 16 表 / 讲师 / 学员 / 选课 / 订单)

### 手动版(想自己看每一步的)

```bash
git clone git@github.com:frankfika/secondplanet.git secondplanet
cd secondplanet
pnpm install
cp .env.example .env            # 已含 dev 默认值, 改 JWT_SECRET 即可
docker compose up -d            # 启动 mysql :3307 + redis :6380 + minio :9010
pnpm db:generate
pnpm db:migrate                 # 应用迁移
pnpm db:seed:demo               # 完整 demo 数据 (admin / 16 讲师 / 6 课程 / 学员 / 订单 / 徽章)

pnpm dev                        # api :8080 + web :5500
```

启动后会拿到:

| 服务 | 地址 |
| --- | --- |
| **Web 前端** | <http://localhost:5500> |
| **API 后端** | <http://localhost:8080/api/v1> |
| **Swagger API 文档** | <http://localhost:8080/api/docs> |
| **健康检查(redis/mysql/minio 三件套)** | <http://localhost:8080/api/v1/health/ready> |

> **局域网访问**:把 `localhost` 换成机器 IP(同 WiFi 下手机/另一台电脑可看)。Mac 用 `ifconfig | grep "inet "` 查。

---

## 7. 演示指南(给"非技术"同事 / 投资人 / 客户)

> 不用装任何东西、不用懂代码。浏览器打开 4 个页面就行。

### 3 步进系统

1. **打开** <http://localhost:5500>(让服务跑的人给你地址)
2. **登录**(任选一个账号,都已写库 — 见下方账号清单)
3. **点对应的路径** — 5 分钟看完所有能力

### 账号清单(3 个核心 + 10 个额外演示学员,任选登)

**核心账号** — `db:seed:demo` 必出,演示必用:

| 角色 | 邮箱 | 密码 | 用途 |
| --- | --- | --- | --- |
| **管理员 (主)** | `admin@opencsg.com` | `admin123` | 登 `/admin/*` 看后台所有功能 |
| **管理员 (备)** | `admin@secondplanet.local` | `admin123` | 原始 seed 账号,跟老版兼容 |
| **学员 (主)** | `student@test.com` | `123456` | 看前台,演示主用 — 已下 1 单 mockPay paid(¥79.99) |

**10 个额外演示学员** — `db:seed:demo` 必出,给首页 KPI 凑数(让"已学完课程" / "总学习时长" / "成就徽章" 看上去真实):

| 邮箱 | 密码 | 备注 |
| --- | --- | --- |
| `alice@secondplanet.local` ~ `jack@secondplanet.local` | `123456` | 10 人 (Alice / Bob / Carol / David / Emma / Frank / Grace / Henry / Ivy / Jack),各有不同选课/实践完成/徽章组合 |

> **biztest 系列学员** (`biztest1785...@academy.test`) — **不是 seed 出来的**,是 `pnpm e2e` 跑 Playwright 时落库的,演示用得上,新部署的 demo 环境里没有。生产 seed 行为不同(强制改密 + 强密码)。

> 所有 demo 账号的 `passwordResetRequired` 已设成 `false`,登进去不会被强制改密。

### 5 条必看路径

| # | 角色 | 路径 | 看什么 |
| --- | --- | --- | --- |
| 1 | **访客**(不用登) | <http://localhost:5500/> | 首页 8 段位、热门课程、CTA 按钮 |
| 2 | **访客** | <http://localhost:5500/courses> | 6 个 seed 课程,4 种排序(newest/recent/rating/popular) |
| 3 | **学员**(`student@test.com`) | <http://localhost:5500/dashboard/orders> | "我的订单" — 1 笔真实 mock 支付订单(¥79.99 · 白帽黑客:数字防御) |
| 4 | **学员**(`biztest1785846398673@academy.test`) | <http://localhost:5500/dashboard/orders> | 同上,已付 paid,可演示证书验证 |
| 5 | **管理员**(`admin@secondplanet.local`) | <http://localhost:5500/admin/dashboard> | 后台看板:KPI / 课程管理 5 tab / 用户管理 Drawer / 审计日志 / AI 配置 |

### 管理员后台完整路径(10 个子页面)

> 全部在 `/admin/*` 命名空间下,登管理员账号后直接点侧边栏访问。

| # | 路径 | 作用 | 看点 |
| --- | --- | --- | --- |
| 1 | <http://localhost:5500/admin/dashboard> | 看板首页 | KPI / 图表 / 待办 / 系统状态 |
| 2 | <http://localhost:5500/admin/courses> | 课程管理 | 5 tab 编辑(info / chapters / practices / pricing / publish) |
| 3 | <http://localhost:5500/admin/degrees> | 学位管理 | 学位 CRUD + 关联课程 |
| 4 | <http://localhost:5500/admin/users> | 用户管理 | 列表 + 行内 Drawer(6 section:基本/学习/订单/证书/积分/活动日志) |
| 5 | <http://localhost:5500/admin/badges> | 徽章管理 | 徽章 CRUD |
| 6 | <http://localhost:5500/admin/hackathons> | 黑客松管理 | 赛程/报名/团队/作品提交/评审 |
| 7 | <http://localhost:5500/admin/enterprise> | 企业询价 | 咨询工单列表 + 状态流转 |
| 8 | <http://localhost:5500/admin/reviews> | 评价审核 | 学员评价列表 + helpful 统计 |
| 9 | <http://localhost:5500/admin/audit> | 审计日志 | 谁在什么时间操作了什么(下完单会写 `order.create` / `order.pay`) |
| 10 | <http://localhost:5500/admin/ai> | AI 配置 | 管理员配置任意 OpenAI-compatible 服务，保存、掩码展示并 Verify |

### 演示一条完整业务流(2 分钟)

跟着点一遍,展示从访客到学员到管理员的全链路:

1. 打开 `/`,点首页"开始学习" → 跳到 `/courses`
2. 点任一课程 → 跳到 `/courses/:id` 详情页
3. 点"立即报名" → 跳到 `/auth/login` 注册 / 登录
4. 学员登录后 → 回课程详情,再点"立即报名"
5. 跳到 `/dashboard/orders` → 看到刚下的订单
6. 点"支付"按钮 → mockPay 立即把订单标 paid
7. 自动跳转 → 显示已获得课程报名、证书已颁发
8. **切换管理员** → `/admin/audit` 看到刚才那条 `order.create` + `order.pay` 审计记录
9. 切到 `/admin/users` → 在 Drawer 看刚才那学员的订单/证书/积分记录
10. 切到 `/admin/courses` → 编辑课程定价 / 模块 / 资源,改完保存

### 7 个更多可点的(可选)

| 路径 | 角色 | 卖点 |
| --- | --- | --- |
| `/hackathons` | 公开 | 6 个黑客松,有 `upcoming` 的能点"报名" |
| `/instructors/sky-walker` | 公开 | 讲师墙详情页(从 `Course.instructor` 字符串回填的 6 个讲师) |
| `/instructors?expertise=Rust` | 公开 | 讲师墙按专长 chip 筛选(16 讲师 14 专长) |
| `/degrees` | 公开 | 2 个学位项目(自动统计关联课程数) |
| `/verify/:serial` | 公开 | 公开证书验证 — 学员下完单会自动签发证书,管理员可在 `/admin/courses` 找 |
| `/admin/courses` | admin | 课程编辑 5 tab(info / chapters / practices / pricing / publish) |
| `/admin/users` | admin | 用户管理 Drawer — 6 个 section(基本信息 / 学习概况 / 订单 / 证书 / 积分 / 活动日志) |
| `/admin/ai` | admin | 平台 AI 配置 — 任意 OpenAI-compatible Provider，保存并 Verify 后启用 |

### 演示数据快照

```
users: 13 (2 admin + 1 student + 10 extra)    courses: 6          degrees: 2   hackathons: 6
instructors: 16 (15 published + 1 draft)      expertises: 14      badges: 10
instructor↔expertise links: 37               course↔instructor links: 13
enrollments: 22     practice completions: 6    paid orders: 2     user badges: 8
```

### 已知边界(演示时直接告诉对方,别装作没事)

| 功能 | 当前状态 | 原因 |
| --- | --- | --- |
| **真实支付** | mock 流程,生产环境 503 | 没接 Stripe / 微信 / 支付宝,真实支付 + webhook 验证在后续 release 单独发 |
| **AI 助手对话** | 后台没有 Verified + Active 配置时回"AI 服务暂不可用" | 管理员在 `/admin/ai` 填写 Base URL / Model / Key 并 Verify |
| **OAuth Google/GitHub / SAML** | 默认只启 `email_password` | 在 `.env` 配 `AUTH_PROVIDERS=...` + 对应 client id/secret 即可 |
| **真实邮件发送** | 询价通知默认只落库 | 设 `RESEND_API_KEY` + `MAIL_FROM` 即发邮件 |

### 启停命令速查

```bash
# 启动
pnpm dev                          # API + Web(热更新)
pnpm dev:api                      # 只 API
pnpm dev:web                      # 只 Web

# 看进程
lsof -iTCP:8080 -iTCP:5500 -sTCP:LISTEN

# 停
pkill -f "nest\|vite"

# 跑测试
pnpm check          # lint + test + build
pnpm e2e            # Playwright 浏览器 smoke (前端壳层 + 路由)
pnpm e2e:real       # 真实依赖 E2E 业务流 (需先起 MySQL+Redis+MinIO+API)
```

---

## 8. 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 同时起 API + Web (热更新) |
| `pnpm dev:api` / `pnpm dev:web` | 单独起一个 |
| `pnpm test` | API Jest + Web Vitest + deploy 校验 |
| `pnpm check` | lint + 全量测试 + 前后端生产构建(发版前必跑) |
| `pnpm lint` | 全 workspace lint/typecheck |
| `pnpm build` | API + Web 单独构建(产物到 `apps/*/dist/`) |
| `pnpm e2e` | Playwright 浏览器 smoke(自动起 dev server) |
| `pnpm e2e:real` | 真实依赖 E2E 业务流(MySQL+Redis+MinIO+API 启动后跑, CI 自动) |
| `pnpm db:migrate` | 开发环境迁移 |
| `pnpm db:migrate:prod` | 生产环境迁移(只 apply,不创建新迁移) |
| `pnpm db:seed` | dev 种子数据(6 课程 / 2 学位 / 6 黑客松) |
| `pnpm db:seed:demo` | 完整 demo 数据(6 步: 用户 / CMS / 16 讲师 / 学员 / 选课 / 订单 / 徽章) |
| `pnpm setup:demo` | **新同事开箱** — `bash scripts/setup-demo.sh` 一键(docker + install + migrate + seed) |
| `bash scripts/scan.sh` | 密钥 + 依赖协议扫描(发布门禁) |
| `pnpm db:studio` | Prisma Studio |
| `pnpm deploy:generate-env` | 生成 `.env.production`(random secrets + image SHA) |
| `pnpm deploy:validate` | 校验生产 env 配置(无占位符 / 必填项) |
| `cd apps/api-go && go build ./... && go vet ./...` | Go API 编译 + 静态检查 |

---

## 9. 环境变量(关键)

完整模板:[`.env.example`](./.env.example) / [`.env.production.example`](./.env.production.example)

| 变量 | 用途 | 必填 | 生产要求 |
| --- | --- | --- | --- |
| `DATABASE_URL` | MySQL 连接 | ✓ | 独立账号,非 root |
| `JWT_SECRET` | JWT 签名 | ✓ | ≥32 字符,`openssl rand -hex 32` |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | 缓存 + 限流 | ✓ | 独立密码实例 |
| `CORS_ORIGIN` | Web 来源白名单 | ✓ | 只填正式域名 |
| `AUTH_PROVIDERS` | 启用的登录方式列表 | ✓ | `email_password` / `oauth.google` / `oauth.github` 逗号分隔 |
| `AUTH_OAUTH_*` | Google / GitHub OAuth | 可选 | 生产回调用 HTTPS |
| `AUTH_SSO_SAML_*` | SAML IdP | 可选 | 配置证书后再启用 |
| `MINIO_*` / `S3_*` | 对象存储 | ✓ | 生产用 S3, dev 用 MinIO |
| `AI_KEY_ENCRYPTION_KEY` | 加密后台/用户 AI key 的服务端主密钥（不是 Provider Key） | ✓ | 64 位 hex(32 字节) |
| `BOOTSTRAP_DATA` | 首次启动写 admin + 示例学员 | 可选 | 首次 `true`,之后 `false` |
| `ENTERPRISE_NOTIFY_EMAIL` | 企业询价通知邮箱 | 可选 | 不填则只落库 |

### 可插拔 auth 示例

```bash
# 仅邮箱密码
AUTH_PROVIDERS=email_password

# 邮箱 + Google OAuth
AUTH_PROVIDERS=email_password,oauth.google
AUTH_OAUTH_GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
AUTH_OAUTH_GOOGLE_CLIENT_SECRET=xxx
AUTH_OAUTH_GOOGLE_REDIRECT_URI=https://secondplanet.example.com/auth/oauth/callback

# 全部
AUTH_PROVIDERS=email_password,oauth.google,oauth.github,sso.saml
```

---

## 10. 部署架构

```mermaid
flowchart TB
  USER(["用户浏览器"])
  NGINX["Nginx<br/>(reverse proxy + TLS)"]
  WEB["Web container<br/>(dist/ 静态)"]
  API["API container<br/>(Node 20, port 8080)"]
  MYSQL[("MySQL 8.0<br/>持久化")]
  REDIS[("Redis 7<br/>限流 + 缓存")]
  MINIO[("MinIO / S3<br/>对象存储")]

  USER -->|HTTPS| NGINX
  NGINX -->|/static| WEB
  NGINX -->|/api/*| API
  NGINX -->|/ai-academy/*| MINIO
  API --> MYSQL
  API --> REDIS
  API --> MINIO
```

**8 个服务**:`docker-compose.production.yml` 一键起,镜像来自 `ghcr.io/frankfika/secondplanet-{api,web}` 与 `ghcr.io/frankfika/aicourse-runtime`,**不可变部署**(镜像 SHA 跟 git commit 绑定)。

**发布流程**:
1. `pnpm check` 必过
2. `pnpm deploy:generate-env --domain secondplanet.example.com --admin-email x --student-email y --image-sha $(git rev-parse HEAD)` 生成 `.env.production`
3. `pnpm deploy:validate` 校验
4. `scp` 上传 + `docker compose -f docker-compose.production.yml up -d`
5. 一次性 `migration` 服务完成 `prisma migrate deploy` + `seed-cms` + `bootstrap-production`(空库首次)，成功后 API 与独立 `ai-worker` 才启动；API/Worker 自身不执行 migration

完整 SOP + 回滚 + 备份:见 [`deploy/README.md`](./deploy/README.md)

**支付上线前置条件**(未完成前不要开启):
1. 接入真实支付网关 SDK
2. 服务端校验 webhook 签名 / 金额 / 币种 / 订单号 / 幂等键
3. 支付成功**只能**由可信 webhook 改变订单状态
4. 完成 1-3 前,生产 mock 接口 503,UI 把购买/付款/退款转入企业咨询

---

## 11. 质量门(发版前必过)

```bash
pnpm check       # lint + test + build  (全 workspace 0 错)
pnpm e2e         # Playwright 浏览器 smoke  (真后端 + 真前端)
pnpm deploy:validate   # 生产 env 校验
```

| 维度 | 当前 | 触发条件 |
| --- | --- | --- |
| API Jest | 81 suites / 666 tests 全过 | `apps/api` 改 controller / service / dto |
| Web Vitest | 64 files / 339 tests 全过 | `apps/web` 改组件 / hook / lib |
| deploy 校验 | 17/17 全过 | `deploy/` 改校验 / 入口 / 生成脚本 |
| AI 课程 Playwright | 5/5，无 Axe serious/critical 豁免 | AI Hub / 学习工作台 / 鉴权 / capability 改动 |
| 真实业务流 E2E | 9/9 全过 | API / DB / Redis / MinIO 业务链路改动 |
| Go API | build / vet / 非 Docker race + 串行 dockertest 验证通过 | `apps/api-go` 改动；完整 e2e 禁止并发跑 |
| TS check | 0 错 | `pnpm -r lint` |
| Vite build | 0 错(主 bundle 不暴露 dev-only 路由) | `apps/web` 任何改动 |
| Nest build | 0 错 | `apps/api` 任何改动 |
| deploy validate | 0 占位符 | 改 `.env.production` 后必跑 |
| 密钥与协议扫描 | `bash scripts/scan.sh` 0 泄漏 | 任何引入依赖或配置文件的改动 |

---

## 12. 文档地图

| 文档 | 适用 | 内容 |
| --- | --- | --- |
| [产品与仓库策略](./docs/PRODUCT_STRATEGY.md) | 全员 | 仓库角色 / 单仓口径 / 许可证边界 / 版本与发布 |
| [贡献指南](./CONTRIBUTING.md) | 开发者 | 分支、测试、合并约定 |
| [安全策略](./SECURITY.md) | 开发者 / 报告者 | 漏洞私下披露流程 |
| [商标声明](./TRADEMARKS.md) | 商务 | SecondPlanet / 第二星球 商标使用边界 |
| [用户手册](./docs/USER_MANUAL.md) | 学员 | 注册 / 选课 / 学习 / 笔记 / 证书 / 黑客松报名 |
| [管理员手册](./docs/ADMIN_MANUAL.md) | admin | 课程上架 / 审核 / 黑客松编排 / CMS / 审计 |
| [术语表](./docs/GLOSSARY.md) | 全员 | 模块 / 课时 / 学位 / NanoDegree / 实践项目 |
| [产品路线图](./docs/ROADMAP-1.6.md) | 产品/技术 | 当前进度 + v1.5.5 收口 + v1.6.0 AI 学习闭环规划 |
| [Go 迁移最终验证](./apps/api-go/docs/FINAL-VALIDATION-2026-08-12.md) | 后端/测试 | Phase 2 本地验证结果、已知生产边界与切流前事项 |
| [Go 迁移执行计划](./docs/go-migration-execution-plan.md) | 架构/后端 | NestJS → Go 的 OpenAPI-first / Strangler Fig 路径 |
| [生产部署运行手册](./deploy/README.md) | 运维 | 容器编排 / Nginx / TLS / 备份 / 回滚 |
| [完整 Changelog](./CHANGELOG.md) | 全员 | 每个 release 详细 notes(命名 `vMAJOR.MINOR.PATCH`) |
| [v1.7.0 Release Notes](./docs/releases/v1.7.0.md) | 全员 | AI 自建课程版本亮点与启用说明 |
| [AI 自建课程研发计划](./docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md) | 产品 / 研发 / 运维 | 产品范围、架构、API、预算与发布门禁 |
| [AI 自建课程前端规格](./docs/AI_SELF_COURSE_FRONTEND_SPEC.md) | Web | 路由、组件、状态、响应式与无障碍规范 |
| [AI 自建课程测试策略](./docs/AI_SELF_COURSE_TEST_STRATEGY.md) | QA / 发布 | 权限矩阵、故障注入、CI 与证据规范 |
| [Prisma Schema](./prisma/schema.prisma) | 开发 | 70 model + 121 index 完整定义 |
| [v1.10 测试指南](./docs/TEST-GUIDE-v1.10.zh-CN.md) | QA | v1.10 版本的测试范围与用例约定 |
| [产品功能书（中文）](./docs/FEATURES.zh-CN.md) | 产品/研发/QA/销售 | 完整功能清单：功能名 / 角色 / 用途 / 功能点 / 业务规则 / 入口，按 19 个产品域组织 |
| [Product Feature Catalog（English）](./docs/FEATURES.md) | product/eng/QA/sales | The same feature catalog, organized by 19 product domains |
| Swagger | 开发 | 启动 API 后看 `/api/docs`(在 `/api/docs-json` 拿 JSON) |

---

## 13. 贡献

```bash
git checkout -b feature/your-change
pnpm check                    # 必过
git add <specific files>      # 不要 git add . (避免误带 .env / untracked)
git commit -m "feat: ..."
git push origin feature/your-change
```

PR 必须说明:
- 行为变化(用户可见)
- 数据库迁移(`prisma migrate dev` 产物)
- 环境变量变化(更新 `.env.example` / `.env.production.example`)
- 验证结果(`pnpm check` + `pnpm e2e` 输出)

打上 `automerge` 标签的 PR,会在该 commit 上的所有工作流转绿后由 `.github/workflows/auto-merge.yml` 自动合并。详细 release notes 模板见 [`CHANGELOG.md`](./CHANGELOG.md)。

---

## 14. AI 自建课程后端（贡献者参考）

该功能采用 API + 独立 BullMQ Worker + DB outbox：创建项目返回 `202`，固定 jobId 入队，Worker 以 lease/CAS、用户并发信号量和预算 reservation 驱动 course plan、讲义、3 题测评、评分和内容变体。生产默认 `AI_PERSONAL_COURSES_ENABLED=false`；开启前必须部署 migration service 与 `ai-worker`，配置平台日预算和 Provider timeout。

Swagger `/api/docs` 包含学习项目和管理员运维接口。管理员可从规范路径 `/api/v1/admin/ai-course-metrics` 读取聚合指标，并从 `/api/v1/admin/ai-operations/dlq` 安全重放最终失败执行；Worker 健康使用独立 `/api/v1/health/ai-worker`，不会污染主站 readiness。完整上线、kill switch 与故障处理见 [管理员手册](./docs/ADMIN_MANUAL.md) 和 [生产部署手册](./deploy/README.md)。

---

## License

专有授权，保留所有权利：[`LICENSE`](./LICENSE)。SecondPlanet / 第二星球 商标不随源码许可证授权，见 [`TRADEMARKS.md`](./TRADEMARKS.md)。

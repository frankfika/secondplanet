# SecondPlanet 产品说明书

> **版本**：`v1.11.0` · **更新日期**：`2026-11-28` · **定位**：面向产品、研发、QA、售前与企业客户的 SecondPlanet 全平台产品说明书  
> **单仓策略**：本仓库承载完整的 SecondPlanet 平台（见 [产品与仓库策略](./PRODUCT_STRATEGY.md)），无独立社区版分叉。

---

## 1. 产品定位与核心价值

**SecondPlanet（第二星球）** 是一个 **AI 原生学习与知识探索平台**，将结构化课程学习、微学位体系、黑客松赛事协同、可验证证书、AI 自建个人课程与白标内容管理（CMS）整合在同一套多端架构中。

- **对个人学习者**：提供「发现课程/微学位 → 在线三栏沉浸式学习（目录 / 视频与讲义 / AI 助教）→ 笔记时间戳回跳 → 积分与徽章激励 → 结课/学位证书与公开核验」的完整闭环。
- **对赛事组织者与参赛者**：提供「自定义报名表 → 审核与候补 → 邀请码/邮箱邀约 → 自由组队 → 私有附件提交 → 评委评分留痕 → 获奖自动发证」的端到端黑客松平台。
- **对 AI 深度自学者（开关受控）**：一句话输入问题、关键词、主题或书名，生成**可编辑课程蓝图**，按需生成讲义、局部讲解变体、三题理解测评与项目感知 AI 助教，且与公开课程体系严格隔离。
- **对平台运营与企业交付方**：提供 12 页一体化管理后台、16 张 CMS 白标配置表、AI 预算熔断/DLQ 重放运维台、全链路审计与脱敏，以及私有化 Docker Compose 交付能力。

---

## 2. 角色体系与权限矩阵

平台通过 `UserRole`（`student` / `instructor` / `admin`）配合后端 `RolesGuard` **默认拒绝（fail-closed）** 机制控制权限（未加 `@Roles(...)` 的受保护端点一律返回 `403`）：

| 角色 | 典型使用场景 | 核心可执行能力 | 明确边界 / 不可执行 |
| --- | --- | --- | --- |
| **游客（未登录）** | 浏览门户、课程/学位/讲师/黑客松目录、搜索与核验证书 | 浏览已发布公开内容、查看预览课时、`/verify/:serial` 核验证书、提交企业采购咨询 | 下单、报名、学习私有课时、使用 AI 助教、下载私有附件 |
| **学员（`student`）** | 选课学习、参与黑客松、管理账号偏好与 BYOK 密钥 | 免费课/学位自助报名、三栏学习与笔记、AI 助教问答、黑客松报名/邀约/组队/提交、查看订单/证书/积分/徽章、配置个人 BYOK | 进入 `/admin/*`（统一跳 `/403`）、查看他人订单/学习项目、修改他人或已进评审的作品、自封 `winner` |
| **讲师（`instructor`）** | 平台展示型授课讲师账号 | 拥有学员全部学习能力；作为公开讲师名片展示于 `/instructors/:slug`（后台由管理员维护） | **当前无独立自助发课/改课台面**，不能读取他人学习遥测（`learning-events/lesson` 已收口仅管理员） |
| **管理员（`admin`）** | 内容运营、赛事组织、用户开通、AI 运维与白标配置 | 进入 12 页 `/admin/*` 后台：课程/章节/学位/讲师/徽章/评价管理、用户封禁与 `grant-course`/`grant-degree` 人工开通、黑客松建赛/审核/评审、AI 运维开关与 DLQ 重放、16 表 CMS 配置、审计日志检索 | 绕过生产支付关闭限制（mock 支付/退款在生产恒返回 `503`） |
| **企业采购方** | 团队培训采购或付费课程购买咨询 | 免登录通过 `/enterprise#inquiry` 提交采购/付款协助表单，由管理员在后台跟进并人工开通课程或学位 | **当前无独立企业组织/席位管理员模型** |

---

## 3. 十大核心功能域全景

每项功能域均配有独立规格文档（固定 9 节结构，包含路由、接口、数据表、业务规则与当前限制），索引见 [`docs/features/README.md`](./features/README.md)：

| 功能域 | 核心能力与关键业务规则 | 详细规格 |
| --- | --- | --- |
| **1. 身份与登录** | 邮箱密码注册登录（12–128 位强密码 + 大小写/数字/符号）、Google/GitHub OAuth、强制首次改密引导、账号绑定/解绑、注册后按 AI 开关智能导流（`/ai-courses/new?onboarding=1` 或 `/dashboard`） | [`identity-and-sso.md`](./features/identity-and-sso.md) |
| **2. 学习工作台** | 公开课程浏览与相似推荐、三栏学习工作台（大纲 / 视频与笔记 / 课程 RAG AI 助教）、笔记时间戳跳转、完课 10 积分、简单与组合徽章自动解锁、讲师统计 | [`learning-workspace.md`](./features/learning-workspace.md) |
| **3. 学位与访问** | 微学位编排与有序学习路径、基于 `EnrollmentGrant` 多来源授权账本的权限合并与精确撤权、全部公开必修课完课后自动签发学位证书 | [`degrees-and-access.md`](./features/degrees-and-access.md) |
| **4. 黑客松全流程** | 站内/外链双模式、7 类字段自定义报名表、审核（`pending`/`approved`/`waitlisted`/`rejected`）、邀请码与邮箱防劫持、组队与退赛队长顺延、作品提交自动附 `teamId` 与 6 态徽章、评审留痕与获奖自动发证 | [`hackathon-lifecycle.md`](./features/hackathon-lifecycle.md) |
| **5. 订单与支付** | `pending`/`paid`/`expired`/`refunded` 订单状态机、`Order.pendingKey` 并发去重、免费内容同事务开通、付费内容生产引导至企业咨询与人工开通（`grant-course`/`grant-degree`） | [`payments-and-orders.md`](./features/payments-and-orders.md) |
| **6. AI 自建课程** | 生产默认关闭；开启后支持「一句话诉求 → 可编辑蓝图 → 批准物化 → 逐节讲义 → 三种解释变体（`simplify`/`deepen`/`new_example`）→ 三题理解测评（不泄答案键）→ 项目 AI 导师」，严格私有隔离 | [`ai-course-generation.md`](./features/ai-course-generation.md) |
| **7. AI 运维与成本** | 平台/BYOK AES-256-GCM 密钥加密、HTTPS/DNS SSRF 防护、每日 USD/Token 原子预算预留与自动熔断、BullMQ 3 次退避重试、DLQ 人工重放、CAS 乐观锁运行时开关、5 分钟窗口 8 项自动告警 | [`ai-operations.md`](./features/ai-operations.md) |
| **8. 上传与导入** | MinIO/RustFS S3 预签名直传（12 个 scope 分级控制公开与私有桶访问）、黑客松报名/提交时间窗预签校验、从外部 URL 自动解析导入课程草稿 | [`uploads-and-imports.md`](./features/uploads-and-imports.md) |
| **9. 管理后台** | 12 个功能子页（仪表盘 4 KPI+4 图表、课程、讲师、学位、用户抽屉含开通课程/学位、黑客松 7 工作区、企业咨询、徽章、评价、审计日志、5 标签 AI 运维、13 标签 CMS），移动端访问展示桌面提示拦截页 | [`admin-console.md`](./features/admin-console.md) |
| **10. 白标与 CMS** | 16 张配置表（全局/页面设置、9 类枚举多语言、导航/页脚、行业、案例、快捷 Prompt、热门搜索、Auth Provider 展示、i18n 文案、日期格式），`64 KB`/深度 10 校验、安全路径白名单与字段显式映射 | [`white-label-cms.md`](./features/white-label-cms.md) |

---

## 4. 核心端到端用户旅程

平台将产品路径按角色拆分为 **10 条端到端用户旅程**（总索引见 [`docs/user-journeys/README.md`](./user-journeys/README.md)），每篇文档均追踪「入口页面 → 交互动作 → 后端调用 → 异常降级 → 真实断点」。

```mermaid
flowchart LR
  V["游客浏览与检索<br/>/courses · /degrees · /hackathons"] --> AUTH["注册 / OAuth 登录<br/>能力开关智能分流"]
  AUTH --> FREE["免费课/学位<br/>事务即时开通"]
  AUTH --> PAID["付费课/学位<br/>引导 /enterprise#inquiry"]
  PAID --> ADMIN["管理员后台<br/>人工开通课程/学位"]
  FREE --> LEARN["三栏学习工作台<br/>视频 · 笔记 · AI 助教"]
  ADMIN --> LEARN
  LEARN --> CERT["100% 完课自动发证<br/>/verify/:serial 公开核验"]

  AUTH --> HACK["黑客松报名与审核<br/>自定义表单 · 私有附件"]
  HACK --> TEAM["邀请与自由组队<br/>提交作品自动附 teamId"]
  TEAM --> JUDGE["后台评审打分留痕<br/>winner 自动发奖证"]
```

| 角色 | 旅程文档 | 覆盖关键路径 |
| --- | --- | --- |
| **游客** | [`visitor-browsing.md`](./user-journeys/visitor-browsing.md) | 首页工作区、目录检索、`⌘K` 全局搜索、课程/学位详情预览、`/verify/:serial` 核验 |
| **学员** | [`student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md) | 免费报名、付费引导企业咨询、订单列表与详情「付款/退款协助」 |
| **学员** | [`student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md) | 续学恢复、音视频播放、笔记时间锚点、AI 助教、积分徽章、证书下载与核验 |
| **学员** | [`student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md) | 注册登录、强制改密重登、OAuth 绑定、个人主页、BYOK 密钥与通知中心 |
| **学员** | [`student-ai-self-course.md`](./user-journeys/student-ai-self-course.md) | 提问建课、蓝图审改、逐节生成、变体与三题测评、项目导师、归档恢复 |
| **参赛者** | [`hackathon-participant.md`](./user-journeys/hackathon-participant.md) | 站内报名、邀请码/邮箱邀约、审批跟踪、组队/退队、作品草稿/提交、评审锁审 |
| **讲师** | [`instructor-publishing.md`](./user-journeys/instructor-publishing.md) | 管理员代为创建讲师名片与上架课程，前台 `/instructors/:slug` 聚合展示 |
| **管理员** | [`admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md) | 建赛配表、报名审核与私有附件下载、邀请管理、评委绑定、作品评分与发证 |
| **管理员** | [`admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md) | 课程/章节/实践上架、URL 导入、微学位编排、13 标签 CMS 白标配置、AI 运维 |
| **企业** | [`enterprise-procurement.md`](./user-journeys/enterprise-procurement.md) | 咨询提交（`3 req/min` 限流）、后台线索流转、`/admin/users` 开通课程或学位 |

---

## 5. 可靠性、安全与成本保障机制

- **授权账本与退款防误撤**：`EnrollmentGrant` 记录每条 `order` / `degree` / `direct` 来源；订单退款仅撤销该订单自身授权，保留学位或人工开通的有效权限。
- **证书与订单并发不变量**：`Certificate` 强制 `@@unique([userId, type, refId])` 且撤销记录永久占位，防止重复完课刷出新证；`Order.pendingKey` 防止并发双击重复建单。
- **状态机与越权防护**：黑客松参赛提交 DTO 仅允许 `draft` / `submitted`，评审中/获奖/未通过作品禁止编辑；非管理员邀请响应剥离受邀人 PII 且校对定向邮箱；公开讲师接口严格剥离 `contactEmail`/`notes`。
- **限流与防 SSRF**：企业咨询、URL 导入、认证注册与 AI Verify 均绑定具名 `short`/`medium` 限流器；AI Base URL 强制 HTTPS 与 DNS 私有网段过滤，本地 Ollama 仅限非生产且显式 `ALLOW_LOCAL_OLLAMA=true`。
- **异步 AI 与预算熔断**：采用数据库 Outbox + 独立 BullMQ Worker + 用户级信号量 + `SERIALIZABLE` 预算预留事务 + Provider 超时保守记账，超限自动熔断平台额度而不影响用户 BYOK。
- **审计与脱敏**：后台关键操作与运行开关切换写入 `AuditLog`（支持大小写兼容筛选），记录前自动将 IPv4/IPv6 与 User-Agent 脱敏。

---

## 6. 技术架构与部署交付

```text
Browser (React 19 + Vite + Tailwind + Design Tokens)
   │
   ▼
Nginx / TLS (请求体限制、静态资源与 /api/v1 反向代理)
   ├──► NestJS API (37 个领域模块，Prisma ORM)
   │       ├──► MySQL 8 (72 Models, 149 索引与唯一约束, 30 条迁移)
   │       ├──► Redis (限流、用户并发信号量、告警冷却)
   │       └──► S3 / MinIO / RustFS (公开与私有双桶预签名)
   └──► 独立 BullMQ AI Worker (消费 Redis 队列，结算 AI 预算与检查点)

注：apps/api-go 已冻结于 Phase 3，不承接任何生产流量，仅保留编译以通过发布门禁。
```

- **部署形态**：提供标准化 [`docker-compose.yml`](../docker-compose.yml)（本地研发）与 [`docker-compose.production.yml`](../docker-compose.production.yml)（8 容器生产编排 + 一次性迁移容器 + 生产 env 自动生成与校验脚本）。
- **白标交付**：支持通过 `/admin/settings`（13 个后台标签页）无代码定制品牌文案、导航页脚、行业案例、多语言枚举与界面提示，全站设计色值统一由 Design Token 门禁校验（0 硬编码残留）。

---

## 7. 当前产品边界与路线图透明说明

为确保产品、销售与客户预期一致，以下当前系统边界与待演进项在所有文档中保持透明：

1. **生产支付通道未开放**：`POST /orders/:id/pay` 与 `/refund` 在生产环境恒返回 `503`；付费课程与学位当前统一通过「企业采购咨询 → 线下成交 → 管理员后台开通」闭环交付。
2. **SAML SSO 尚未完全交付**：`sso.saml` 尚未实现 SP-initiated 重定向授权，登录页仅开放邮箱密码及已配置的 Google / GitHub OAuth。
3. **AI 自建课程默认关闭**：需在目标环境通过真实 Provider 验收与环境变量/运行时双开关激活后方对学员开放。
4. **视频完课为信任制**：后端记录学习事件与播放进度断点，但 `completeLesson` 暂不强制校验视频播放时长百分比。
5. **讲师与企业组织模型尚在路线图**：`UserRole.instructor` 尚未关联 `Instructor` 表与独立发课工作台；平台暂无企业多租户/席位管理员模型。
6. **黑客松后续体验补强**：后台已具备评委绑定与作品评审打分，前台仍缺独立的非管理员评委工作台与公开获奖榜单展示；`judging` 状态在公开列表折叠显示为「已结束」。

---

## 8. 配套文档导航

| 文档 | 适用对象 | 说明 |
| --- | --- | --- |
| [中文仓库总览 README](../README.zh-CN.md) · [English README](../README.md) | 全体成员 | 架构地图、本地启动、演示账号、环境变量与 CI 门禁 |
| [中文产品功能清单](./FEATURES.zh-CN.md) · [English Catalog](./FEATURES.md) | 产品 / 销售 / QA | 按 19 个产品域整理的逐项能力与规则表 |
| [功能域规格目录](./features/README.md) | 研发 / QA / 产品 | 10 篇分域深度规格说明书 |
| [用户旅程索引](./user-journeys/README.md) | 产品 / 设计 / QA | 10 篇按角色拆分的端到端操作旅程与断点追踪 |
| [学员使用手册](./USER_MANUAL.md) | 终端学员 / 演示 | 账号、选课、学习、拿证、黑客松与个人中心操作指南 |
| [管理员运维手册](./ADMIN_MANUAL.md) | 运营 / 管理员 | 后台 12 个功能子页 SOP、审核规范与 AI 运维操作 |
| [产品术语表](./GLOSSARY.md) | 全员 | 课程、微学位、实践项目、授权账本与黑客松统一术语 |
| [生产部署手册](../deploy/README.md) · [AI 上线指南](../deploy/AI_GO_LIVE.md) | 运维 / SRE | 容器部署、迁移、备份回滚与 AI 激活预检 |

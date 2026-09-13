# SecondPlanet Enterprise — 产品功能书

> **版本**：v1.7.0 · 2026-08-30
> **定位**：AI 原生学习与知识探索平台 —— 平台课程 / AI 自建课程 / 学位 / 黑客松 / 实践项目 / 证书 / AI 助教，端到端可上线。
> **这是什么**：系统性、按产品域的功能清单。每个功能以「功能名 · 面向角色 · 用途 · 功能点 · 业务规则 · 入口」形式描述，供产品、研发、QA、销售、客户查阅。
> **英文版**：[FEATURES.md](../FEATURES.md) ｜ 中文版：[本文](../FEATURES.zh-CN.md)

---

## 0. 角色总览

| 角色 | 权限定位 | 主要场景 |
| --- | --- | --- |
| **访客 (visitor)** | 未登录，只读 | 浏览课程 / 学位 / 黑客松 / 讲师，搜索，公开证书验证 |
| **学员 (student)** | 登录用户 | 报名 / 下单 / 学习 / 笔记 / 评价 / 积分 / 证书 / 通知 |
| **讲师 (instructor)** | 学员 + 公开讲师墙 | 以讲师身份亮相（后台自动回填 + admin 可编辑） |
| **管理员 (admin)** | 全部 + 后台 | 看板 / 内容治理 / 用户 / 审计 / CMS / AI 配置 |

---

## 1. 身份与账号

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **邮箱注册** | 访客→学员 | 邮箱 + 密码 + 昵称注册 | 密码 ≥8 位且含字母+数字 | `/auth/register` · `POST /api/v1/auth/register` |
| **邮箱登录** | 学员 | 邮箱密码登录 | Access Token 15 分钟 / Refresh Token 7 天(httpOnly Cookie) | `/auth/login` · `POST /api/v1/auth/login` |
| **OAuth 登录** | 学员 | Google / GitHub 第三方登录 | 由 `AUTH_PROVIDERS` 配置，全家桶 email+OAuth+SAML 可组合 | `/auth/oauth/callback` · `/api/v1/auth/:providerId/{start,callback}` |
| **SAML 单点登录** | 学员(企业) | 对接 IdP | 需配置证书后启用 | `/api/v1/auth/sso/saml/*` |
| **JWT 自动续期** | 学员 | Access 过期前端自动用 Refresh 续 | refresh rotation，防重放 | 前端拦截器自动 |
| **登出** | 学员 | 清内存 token + 销毁 refresh session | 多设备踢下线处理 | `/api/v1/auth/logout` |
| **找回 / 重置密码** | 学员 | 邮箱发重置链接 | 链接 30 分钟有效 | `/auth/forgot` · `/auth/reset` |
| **修改密码** | 学员 | 自助改密 | 需验证旧密码 / 或管理员代改 | `/dashboard/settings/password` |
| **账号软删与恢复** | 学员 / admin | 用户走软删(`deletedAt`)不物理删除 | 删除会清除学习数据；admin 可恢复 | `/api/v1/users/:id` · admin UI |
| **角色管理** | admin | 更改学员 / 讲师 / 管理员角色 | 权限边界后台隔离 | `/admin/users` |

---

## 2. 公开浏览与首页

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **首页 8 段位** | 访客 | Hero+数据点 / 热门课程 / 学位 / 黑客松倒计时 / AI 助教 CTA / 讲师墙 / Footer / FAB | 讲师墙按 `orderIndex` 排序；API 出错不静默降级，显示错误态+重试 | `/` |
| **课程列表** | 访客 | 左侧多条件筛选 + 右侧排序 | 4 种排序（newest/recent/rating/popular）与筛选全部 URL 同步可分享 | `/courses` |
| **课程详情** | 访客 | 封面 / 学习要点 / 价格卡 / 章节大纲 / 试看 / 相关评价 / 相似推荐 | 免费/付费/公益三态 | `/courses/:id` |
| **全局搜索 (⌘K)** | 访客 | 命令面板弹出搜索，按类型分组（课程/学位/黑客松/讲师） | 200ms debounce；键盘导航 ↑↓/Enter/⌘Enter/Esc | 顶部搜索图标 · `/search` |

---

## 3. 课程学习核心

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **课程内容层级** | 全体 | `Course → Chapter(模块) → Lesson(课时) → Resource(资源)` | 层级固定；NanoDegree 统计课程数+课时数 | `/api/v1/courses` |
| **报名** | 学员 | 免费/公益课直接报名；付费课走订单 | 报名幂等，重复报名不重复 | `/api/v1/enrollments` |
| **三栏学习中心** | 学员 | 左章节大纲 / 中视频+笔记+字幕+资源 / 右 AI 助教 | 三层响应式断点 | `/dashboard/learning/:courseId` |
| **课时完成** | 学员 | 「完成本节」+ 视频看完 → 100% | 完成钩子可触发证书 | `POST /api/v1/progress/lessons/:lessonId/complete` |
| **跨设备进度同步** | 学员 | 进度后端持久化多设备一致 | — | `/api/v1/progress` |
| **AI 助教(RAG)** | 学员 | 基于当前课程的 LLM 问答，回答带引用(可跳回视频时间戳) | AI 回答可跳回课程引用；无配置时回"暂不可用" | 学习中心右栏 / 右下 FAB |

---

## 4. 评估与证书

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **单元测评 / 评估** | 学员 | 课时级测评；进度挂钩 | 评估结果驱动分数 / 证书条件 | 学习中心 |
| **证书签发** | 学员 | 课程 / 学位 / 黑客松三类证书 | 自动触发源：`order.pay` / 课程完成钩子 / hackathon judge | `/dashboard/certificates` |
| **公开证书验证** | 访客 | 任何人凭序列号验证证书真伪 | 持有者脱敏；可追溯 | `/verify/:serial` |
| **证书下载** | 学员 | PDF / 复制验证链接 | 浏览器打印另存为 PDF | `/dashboard/certificates/:id` |

---

## 5. 笔记与评价

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **课时笔记** | 学员 | lesson 级 markdown 笔记 | 本人编辑；可选 `positionSec`(视频时间点) 锚定 | `/api/v1/notes` |
| **课程评分与评价** | 学员 | 打分 + 文字评价 | 评价防重（一学员一课一次）；helpful 投票去重 | `/api/v1/reviews` · `/admin/reviews` |

---

## 6. 订单与支付

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **下单** | 学员 | 付费课 / 付费学位 / 黑客松报名费创建订单 | 订单状态机 `pending → paid → (refunded)` | `/dashboard/orders` |
| **支付 (mockPay)** | 学员 | 开发环境 mock 支付；生产 mock 接口 503 | **未接真实网关前生产购买转企业咨询**；并发 pay 走 `updateMany + status guard` 原子化 | `/api/v1/orders/:id/mockPay` |
| **取消订单** | 学员 | 待支付订单取消 | — | `/dashboard/orders` |
| **退款** | 学员 | 按退款规则返回 `refundAmount`(已扣手续费) | 课程：未开始全退 / 开始<7天且进度<20%退95% / 否则不退；学位：任一课开始即不退；黑客松：开赛24h前可退 | `/api/v1/orders/:id/refund` |
| **订单审计落点** | admin | 下单/支付写入 `order.create` / `order.pay` 审计 | — | `/admin/audit` |

---

## 7. 学位路径 (NanoDegree)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **学位管理** | admin / 访客 | 4-8 门课系统化学习路径，独立 SKU | 完成全部课程 + capstone 才发学位证书 | `/degrees` · `/api/v1/degrees` |
| **学位-课程关联** | admin | 关联课程并自动统计课程数 / 课时数 / 预估学时 | 可单独购买其中一门课但拿不到学位 | `/admin/degrees` |
| **学位进度** | 学员 | 学习路径 stage 化展示 + 进度跟踪 | — | `/degrees/:id` |

---

## 8. 黑客松 (Hackathon)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **赛程浏览** | 访客 | 5 状态 tab：全部/报名中/进行中/评审中/已结束 | 状态机流转 `upcoming→active→judging→finished` | `/hackathons` |
| **报名组队** | 学员 | 单人/组队（队长确认），有队伍人数 min-max 限制 | 比赛开始后不能跨队 | `/hackathons/:id` |
| **作品提交** | 学员 | 标题 / 仓库URL / 演示URL / 描述 | 提交后锁定不可改，最终队长确认 | `/hackathons/:id` |
| **评审与结果** | admin | 评审打分分数冻结 → 公布结果 | 获奖自动颁发「黑客松证书」（参与/前三） | `/admin/hackathons` |
| **公告 / 赞助商** | admin | 组委会公告与赞助商奖品展示 | — | `/api/v1/hackathons` |

---

## 9. 实践项目

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **实践项目 CRUD** | admin | 配置实践项目 | — | `/admin/courses`(practices tab) |
| **学员完成与评测** | 学员 | 开始 + 完成实践项目、评测结果 | 与课程完成 / 就业挂钩 | `/api/v1/practices` |

---

## 10. 积分与徽章

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **积分体系** | 学员 | 完成课时/课程/学位/黑客松获奖累加积分（本人积分流水，当前只读不消耗） | 本人积分 `GET /api/v1/points/me`（积分流水） | `/api/v1/points` |
| **徽章体系** | 学员 / admin | 课程/学位/黑客松/成就徽章；admin CRUD；**积分排行榜**（含用户排名） | 解锁条件走规则 DSL；排行榜由 badges 服务聚合返回 | `/admin/badges` · `/api/v1/badges` |

---

## 11. 通知

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **站内信** | 学员 | 系统 / 互动通知，未读计数 | 4 类 enum；30s 轮询未读 badge | `/dashboard/notifications` |
| **通知管理** | 学员 | 标记已读 / 删除 | 单人 / 全部 | `/api/v1/notifications` |

---

## 12. 搜索

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **命令面板搜索** | 访客 | ⌘K 弹层跨类型搜索，键盘导航 | 200ms debounce；结果分组 | 顶部搜索图标 |
| **搜索结果页** | 访客 | 全功能搜索页（分页/全部结果/筛选） | URL `?q=` 可分享 | `/search?q=` |

---

## 13. AI 助手与 RAG（WebAssistant）

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **AI 会话** | 学员 | WebAssistant 会话与消息 | 按会话存取 | `/api/v1/chat/sessions` |
| **RAG 检索** | 学员 | 基于当前课程的问答，带引用 | Prisma `contains` 兜底检索；平台无 Verified+Active 配置时回"AI 服务暂不可用" | 学习中心右栏 / FAB |

---

## 14. AI 内容生成（课程/学位草稿）

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **草稿生成** | 学员/admin | 从课程/学位大纲生成内容草稿 | 由管理员配置的 Provider 驱动 | `/api/v1/ai/*` |
| **管理员 AI Provider 配置** | admin | 配置任意 OpenAI-compatible Provider Base URL / Model / Key | 保存+Verify 后启用；Key 服务端加密 | `/admin/ai` |
| **用户级 Provider (BYOK)** | 学员 | 用自己的 Key 覆盖平台配置 | key 加密存储 | `/dashboard/settings/ai` |

---

## 15. AI 自建课程（v1.7.0 主推）

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **从任意问题建课** | 学员 | 输入问题/关键词/主题/书名 + 目标水平/时长/语言/数学代码偏好/讲解深度 | 异步任务；`AI_PERSONAL_COURSES_ENABLED` + DB 开关共同控制 | `/ai-courses/new` |
| **蓝图审校** | 学员 | AI 生成章节/课时/概念关系/时长预览 | 可改标题、排序、隐藏课时后再确认 | `/ai-courses/:projectId/plan` |
| **结构化讲义** | 学员 | 讲义稳定深链、阅读位置恢复、按需生成下一课、安全重生成 | 重生成保留旧版本 | `/ai-courses/:projectId/learn/:lessonId` |
| **三种解释动作** | 学员 | 简单一点 / 深入一点 / 换个例子 | 生成为当前内容版本对应变体并持久保存 | 讲义内操作 |
| **课程级 AI Tutor** | 学员 | 按项目保存会话，自动理解当前课时 | 可跨课时延续学习上下文 | `/ai-courses/:projectId/learn` |
| **严格私有隔离** | 学员 | 仅创建者与管理员可访问 | 不进搜索/推荐/Sitemap/学位/公开证书/积分/徽章 | — |
| **成本与可靠性保护** | 系统 | DB Outbox + 独立 Worker + 幂等重试 + Provider checkpoint + 并发信号量 + 预算预留/结算 + BYOK + 管理员 kill switch | 失败给稳定错误码（`CONTENT_RESTRICTED` / `AI_BUDGET_EXCEEDED`）并允许重试 | `/admin/ai-course-metrics` · `/api/v1/admin/ai-operations/dlq` |
| **理解测评** | 学员 | 每次固定 3 题，逐题反馈 + 误区 + 掌握度证据 + 唯一下一步建议 | **不向客户端泄露答案键** | 讲义内测评 |

### 15.1 生产上线 checklist（运维 / 平台团队）

[deploy/AI_GO_LIVE.md](../deploy/AI_GO_LIVE.md) 是完整 runbook；以下为对外讲的两道闸 + 三个 kill switch：

**两道闸（任一关闭即对用户不可见）**
1. **代码闸**：`AI_PERSONAL_COURSES_ENABLED=true`（生产硬校验：必须同时配 HTTPS 的 `AI_OPS_ALERT_WEBHOOK`）
2. **DB 闸**：`ai_runtime_controls.personal_courses_disabled = false`（默认即 false；被 admin 显式开过才需要恢复）

**三个 Kill Switch（按作用面由小到大）**
1. admin UI `/admin/ai-course-metrics` → Kill switch（留 audit log，最快）
2. SQL `UPDATE ai_runtime_controls SET personal_courses_disabled=1 WHERE id=1`（绕开审计，秒级）
3. env 撤回 `AI_PERSONAL_COURSES_ENABLED=false` + 重启（关 Worker 入队，30-90s）

**Dry-run**：生产主机上跑 `deploy/ai-preflight.sh`，7 步全 OK 才进重启。脚本**只读**，不会改任何东西；幂等 SQL 见 `deploy/ai-runtime-control.sql`。

---

## 16. 企业功能

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **企业培训咨询** | 访客 | 联系人/公司/规模/主题/时长/需求表单 | 落库 + 邮件通知（配 `RESEND_API_KEY` 才发）；限流 3 次/分钟/IP | `/enterprise` |
| **询价工单** | admin | 咨询工单列表 + 状态流转 | — | `/admin/enterprise` |

---

## 17. 管理后台

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **看板** | admin | 4 KPI 卡 + 4 图表 + 待办 + 系统状态 | — | `/admin/dashboard` |
| **课程管理** | admin | 5 tab：info / chapters / practices / pricing / publish；从 URL 导入 | 发布流程化；删除物理删除 | `/admin/courses` |
| **学位管理** | admin | 学位 CRUD + 关联课程 | — | `/admin/degrees` |
| **用户管理** | admin | 6-section Drawer：基本/学习/订单/证书/积分/活动日志；改角色/封号/授权/重置密码/删除 | 软删 | `/admin/users` |
| **徽章管理** | admin | 徽章 CRUD + 解锁规则 DSL | — | `/admin/badges` |
| **黑客松管理** | admin | 赛程/报名/团队/作品/评审/公布 | — | `/admin/hackathons` |
| **评价审核** | admin | 评价列表 + helpful 统计 | — | `/admin/reviews` |
| **审计日志** | admin | 谁在什么时间操作了什么 | 管理操作全记录 | `/admin/audit` · `/api/v1/audit` |
| **AI 配置** | admin | Provider 配置 + Verify + 指标 + DLQ 重放 | Key 加密；kill switch | `/admin/ai` |
| **后台设置** | admin | 平台设置 | — | `/admin/settings` |

---

## 18. CMS 白标

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **配置驱动白标** | admin | 16 张配置表：枚举翻译 / 站点设置 / 页面设置 / 行业 / 证言 / 导航… | **源码零硬编码**，改名/换色/换文案不改代码 | `/api/v1/cms` |
| **配置 CRUD** | admin | 后台可改文案/枚举/导航/品牌色 | — | `/admin/settings` · `/api/v1/cms` |

---

## 19. 通用设施

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **对象存储上传** | 学员 | 预签名上传到 S3/MinIO | — | `/api/v1/uploads` |
| **URL 内容导入** | admin | 解析 URL 用于课程内容导入 | — | `/admin/courses`(import) · `/api/v1/url-import` |
| **学习事件上报** | 学员 | 客户端学习行为上报（分析） | 事件体不含讲义/答案/prompt/密钥 | `/api/v1/learning-events` |
| **健康检查** | 运维 | liveness + readiness（mysql/redis/minio 三件套） | `health` 简单活着；`health/ready` 探三方件 | `/api/v1/health` · `/api/v1/health/ready` |

---

## 附录 A：各角色功能矩阵速查

| 功能域 | 访客 | 学员 | 讲师 | 管理员 |
| --- | :-: | :-: | :-: | :-: |
| 浏览课程/学位/黑客松 | ✅ | ✅ | ✅ | ✅ |
| 注册 / 登录 / 找回密码 | ✅ | ✅ | ✅ | ✅ |
| 报名 / 下单 / 支付(mock) / 退款 | | ✅ | ✅ | ✅ |
| 学习 / 进度 / 笔记 / 评价 | | ✅ | ✅ | ✅ |
| AI 助教 / AI 自建课程 | | ✅ | ✅ | ✅ |
| 积分 / 徽章 / 证书 / 通知 | | ✅ | ✅ | ✅ |
| 公开证书验证 `/verify/:serial` | ✅ | ✅ | ✅ | ✅ |
| 企业培训咨询表单 | ✅ | ✅ | ✅ | ✅ |
| 讲师墙展示 | 看 | 看 | ✅(后台回填+可编辑) | 看 |
| 后台内容/用户/审计/徽章/黑客松/AI/CMS | | | | ✅ |

*(✅ 可用；空白为不可用。讲师墙的展示与编辑权见第 2 / 17 节。)*

---

## 附录 B：功能域 ↔ 数据模型（PRISMA 70 models 分组）

| 功能域 | 核心模型 |
| --- | --- |
| 身份与账号 | `User` / `RefreshSession` / `UserAiProviderConfig` |
| 课程学习 | `Course` / `Chapter` / `Lesson` / `Resource` / `Enrollment` / `Progress` / `Order` |
| 评估与证书 | `Certificate`(含课程/学位/黑客松 subtype) |
| 互动 | `Note` / `Review` / `ReviewHelpful` |
| 学位 | `NanoDegree` / `DegreeCourse` |
| 黑客松 | `Hackathon` / `HackathonRegistration` / `Team` / `TeamMember` / `Submission` / `Judge` / `Sponsor` |
| 实践项目 | `PracticeProject` / `PracticeCompletion` |
| 积分徽章 | `PointTransaction` / `Badge` / `UserBadge` |
| 通知 | `Notification` |
| AI 助手/生成/自建课程 | `ChatSession` / `ChatMessage` / AI 任务与预算相关模型 |
| CMS 白标 | 16 张配置表（`EnumTranslation` / `SiteSetting` / `PageSetting` / `Industry` / `Testimonial`…） |
| 基础设施 | `AuditLog` / `LearningEvent` / 文件上传记录 |

> 完整定义见 [prisma/schema.prisma](../prisma/schema.prisma)（70 models / 119 索引 / 26 条迁移）。

---

**文档版本**：v1.7.0 · 2026-08-30
**来源**：[README.zh-CN](../README.zh-CN.md) / [README](../README.md) / [用户手册](USER_MANUAL.md) / [管理员手册](ADMIN_MANUAL.md)
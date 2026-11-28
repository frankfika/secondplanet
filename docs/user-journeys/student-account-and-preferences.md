# 账号与偏好 · Account & Preferences

> 角色：学员 · 入口：`/profile` · 目标：注册登录、管好身份与密钥、找到订单证书通知等个人入口

---

## 旅程概览

账号线有两条主线：一条是**身份**（注册、登录、绑定第三方、改密），一条是**个人入口与偏好**（个人资料、AI 服务配置、通知、订单、证书）。两条都挂在 `/profile` 这一个个人中心上。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 注册 | `/auth/register`（`apps/web/src/router.tsx:153`） | `POST /api/v1/auth/register` + 随后自动登录（`apps/web/src/features/auth/RegisterPage.tsx:88`） |
| 2. 登录 | `/auth/login`（`apps/web/src/router.tsx:152`） | `POST /api/v1/auth/login`（`apps/web/src/features/auth/LoginPage.tsx:83`） |
| 3. 个人中心 | `/profile`（`apps/web/src/router.tsx:117`） | `GET /api/v1/users/me` + 报名 / 徽章 / 进度聚合（`apps/web/src/features/profile/ProfilePage.tsx:147`） |
| 4. 身份绑定与改密 | `/dashboard/settings/bindings`（`apps/web/src/router.tsx:164`） | `GET /api/v1/auth/identities` · `POST /api/v1/users/me/change-password`（`apps/web/src/features/auth/BindingsPage.tsx:171`） |
| 5. AI 偏好 | `/dashboard/settings/ai`（`apps/web/src/router.tsx:165`） | `GET/POST/PUT/DELETE /api/v1/ai/config/providers`（`apps/web/src/lib/aiProviderApi.ts:17`） |
| 6. 通知 | `/dashboard/notifications`（`apps/web/src/router.tsx:168`） | `GET /api/v1/notifications`（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:78`） |
| 7. 订单 / 证书 | `/dashboard/orders` · `/dashboard/certificates` | 见[选课报名与付费](./student-enrollment-and-payment.md)与[学习与拿证](./student-learning-and-certificate.md) |

## 1. 注册

**用户目标**：拿到一个账号。

**操作步骤**：1) 进 `/auth/register`，填姓名、邮箱、密码、确认密码。2) 提交 → `POST /api/v1/auth/register`（不返回 token）→ 前端随即自动登录（`apps/web/src/features/auth/RegisterPage.tsx:91-101`）。3) 按来路与能力开关跳转：有明确 `from` 回 `from`；否则仅当 AI 自建课程开启时跳 `/ai-courses/new?onboarding=1`，关闭时直接落 `/dashboard`（`apps/web/src/features/auth/RegisterPage.tsx:105-111`）。4) 也可直接点 Google / GitHub 走 OAuth。

**用户看到什么**：副标题「注册后立即开始学习 AI 课程」（`apps/web/src/features/auth/RegisterPage.tsx:152`）；有第三方 provider 时展示绑定/登录按钮；成功 toast「注册成功, 欢迎加入!」（`apps/web/src/features/auth/RegisterPage.tsx:102`）。

**背后发生**：密码策略由 zod schema 前置校验：12–128 位，必须含小写、大写、数字、符号（`apps/web/src/features/auth/RegisterPage.tsx:31-37`）。服务端 bcrypt 12 轮哈希，邮箱按 `trim().toLowerCase()` 归一化，注册限流 5 次/分钟（`apps/api/src/modules/auth/auth.controller.ts:104,172-186`）。

**失败/降级态**：两次密码不一致 → 「两次输入的密码不一致」（`apps/web/src/features/auth/RegisterPage.tsx:42`）；提交失败 toast 兜底「注册失败,请稍后再试」（`apps/web/src/features/auth/RegisterPage.tsx:113`）。

## 2. 登录

**用户目标**：进来，并回到来路。

**操作步骤**：1) 进 `/auth/login`。2) 邮箱密码提交 → `POST /api/v1/auth/login`（`apps/web/src/features/auth/LoginPage.tsx:83`）。3) 第三方登录 → `GET /api/v1/auth/:providerId/start` 拿授权 URL → 跳 IdP → 回调 `/auth/oauth/callback`（`apps/web/src/features/auth/OAuthCallbackPage.tsx:48`）。

**用户看到什么**：成功 toast「登录成功」（`apps/web/src/features/auth/LoginPage.tsx:88`）；密码错误统一「Invalid credentials」。

**背后发生**：登录成功下发 httpOnly refresh cookie（path 限 `/api/v1/auth`，生产 sameSite=strict，`apps/api/src/modules/auth/auth.controller.ts:229`）。回调页按 `passwordResetRequired` 决定跳强制改密页还是来路（`apps/web/src/features/auth/OAuthCallbackPage.tsx:62`）。

**失败/降级态**：第三方授权被拒 → 「第三方授权未完成：{原因}」（`apps/web/src/features/auth/OAuthCallbackPage.tsx:40`）；回调参数缺失 → 「OAuth 回调参数无效或已过期，请重新登录」（`apps/web/src/features/auth/OAuthCallbackPage.tsx:43`）；`passwordResetRequired` 的账号被 `AuthGuard` 拦到改密页（`apps/web/src/lib/auth/AuthProvider.tsx:302`）。

## 3. 个人中心：所有个人入口的索引

**用户目标**：找到订单、证书、通知、AI 设置。

**操作步骤**：1) 进 `/profile`。2) 顶部编辑姓名（`apps/web/src/features/profile/ProfilePage.tsx:354`）。3) 侧栏「个人中心」列出 6 个入口：学习中心 / 通知中心 / 我的订单 / 我的证书 / 账号与安全 / AI 助手设置（`apps/web/src/features/profile/ProfilePage.tsx:73`）。4) 下方是报名课程、已报名黑客松（含 `waitlisted`「候补中」徽章）、收到的黑客松邀请、徽章、积分、进度的聚合展示（`apps/web/src/features/profile/ProfilePage.tsx:127,176-190`）。

**用户看到什么**：角色徽章准确区分「管理员 / 讲师 / 学员」（`ProfilePage.tsx:283-284`）；编辑资料按钮「编辑资料」/「取消编辑」；保存后「个人资料已更新」（`ProfilePage.tsx:306`）。

**背后发生**：`PATCH /api/v1/users/:id` 只接受 `name` / `avatarUrl`，`role` / `points` / `level` 仅 admin 可改（`apps/api/src/modules/users/users.service.ts:197-225`）。

**失败/降级态**：姓名为空 → 「姓名不能为空」（`ProfilePage.tsx:296`）；保存失败兜底「保存失败，请稍后重试」（`ProfilePage.tsx:312`）；统计/报名/黑客松/邀请任一接口失败时各自展示 `QueryErrorState` 重试（`ProfilePage.tsx:519,638,734,751,779`）。

## 4. 账号与安全：第三方绑定与改密

**用户目标**：多一个登录方式，或者换掉泄露的密码。

**操作步骤**：1) 进 `/dashboard/settings/bindings`。2) 已绑定身份列表（provider 图标 + 邮箱 + 绑定时间），点「解绑」先弹二次确认（`apps/web/src/features/auth/BindingsPage.tsx:137`）。3) 对未绑定的 OAuth provider 点绑定 → `GET /api/v1/auth/:providerId/link/start` → 回调页识别为 link 流程跳 `/dashboard/settings/bindings?linked=success`（`apps/web/src/features/auth/OAuthCallbackPage.tsx:56`）。4) 改密：填当前密码 + 新密码 + 确认新密码 → `POST /api/v1/users/me/change-password` → 成功后 `signOut` 跳 `/auth/login`（`apps/web/src/features/auth/BindingsPage.tsx:169`）。

**用户看到什么**：主身份与 `email_password` 不可解绑，点会 toast「本地账号是主登录,无法解绑」（`apps/web/src/features/auth/BindingsPage.tsx:116`）；改密成功 toast「密码已修改，请重新登录」（`apps/web/src/features/auth/BindingsPage.tsx:175`）；被强制改密的账号先看到 banner「首次登录, 请先修改默认密码」，并明确说明「完成修改后当前会话将退出，并跳转至登录页（/auth/login），请使用新密码重新登录」（`apps/web/src/features/auth/BindingsPage.tsx:90-91`）；页面安全提醒引导异常时通过 `/enterprise#inquiry` 联系支持团队，不再暴露后台内部路径（`BindingsPage.tsx:367-392`）。

**背后发生**：绑定走 OAuth link state（JWT 含 userId + providerId，10 分钟有效）；解绑是软删，`(provider, providerUserId)` 唯一键被永久占用，再登录报 `Identity is not available`（`apps/api/src/modules/auth/auth.service.ts:104`）。改密成功后吊销全部 refresh token。

**失败/降级态**：两次新密码不一致 → 「两次输入的新密码不一致」（`apps/web/src/features/auth/BindingsPage.tsx:156`）；新密码不合规 → 「新密码至少 12 位，并包含大小写字母、数字和符号」（`apps/web/src/features/auth/BindingsPage.tsx:166`）；解绑失败 toast「解绑失败」（`apps/web/src/features/auth/BindingsPage.tsx:129`）。

## 5. AI 偏好：接自己的模型服务

**用户目标**：用自己的 Key 跑 AI 助教 / AI 自建课。

**操作步骤**：1) 进 `/dashboard/settings/ai`。2) 左栏选 provider（gemini / openai / claude / minimax / openai-compatible / ollama，`apps/web/src/features/ai/AiSettingsPage.tsx:18`）。3) 填 API Key、模型、Base URL → 保存 → `PUT /api/v1/ai/config/providers`，随后自动 `POST /api/v1/ai/config/providers/:provider/verify` 验证连通性（`apps/web/src/features/ai/AiSettingsPage.tsx:105`）。4) 删除配置 → `DELETE /api/v1/ai/config/providers/:provider`（`apps/web/src/lib/aiProviderApi.ts:31`）。

**用户看到什么**：副标题「连接你自己的模型服务，Key 仅加密保存在你的账号下。」（`apps/web/src/features/ai/AiSettingsPage.tsx:156`）；保存后校验失败抛「配置已保存，但连接验证失败：{原因}」（`apps/web/src/features/ai/AiSettingsPage.tsx:107`）；加载失败渲染「无法加载 AI 配置」+「现有配置不会被更改。」（`apps/web/src/features/ai/AiSettingsPage.tsx:166`）。

**背后发生**：列表只返回掩码 Key（`apiKeyMasked`）与 `verifiedAt` / `lastVerifyError`（`apps/web/src/lib/aiProviderApi.ts:12`）；保存后 Key 输入框被清空（`apps/web/src/features/ai/AiSettingsPage.tsx:110`）。

**失败/降级态**：验证不通过时配置已写入（提示语明确说「配置已保存，但连接验证失败」），用户需要自己再改；该 provider 在真实调用时才可能再次失败。

## 6. 通知

**用户目标**：知道课程发了证书、订单变了。

**操作步骤**：1) 进 `/dashboard/notifications`。2) 4 个页签：全部 / 未读 / 系统 / 互动（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:34`）。3) 顶部「全部已读」与「清空已读」（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:143`）。4) 单条可标已读、删除，或点链接跳转。

**用户看到什么**：未读数 chip 超过 99 显示「99+」（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:129`）；「清空已读」有二次确认「确认清空已读通知?」（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:292`）。

**背后发生**：列表接口一次返回 `items` + `unreadCount`（`apps/web/src/lib/notificationsApi.ts:70`）；「清空已读」调 `POST /api/v1/notifications/clear-read`（`apps/api/src/modules/notification/notification.controller.ts:108`）；未读角标每 30 秒轮询一次（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:12`）。

**失败/降级态**：列表加载失败走 `QueryErrorState` 重试；「清空已读」toast「已清空 N 条已读通知」（`apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:108`）。

## 7. 订单与证书入口

**用户目标**：查购买记录、拿证书。

**操作步骤**：1) 从 `/profile` 侧栏点「我的订单」进 `/dashboard/orders`；点「我的证书」进 `/dashboard/certificates`。

**用户看到什么**：订单页 5 个页签（全部 / 待支付 / 已支付 / 已取消 / 已退款）；证书页显示总证书数与分类页签。

**背后发生**：分别见[选课报名与付费](./student-enrollment-and-payment.md)第 3–5 阶段与[学习与拿证](./student-learning-and-certificate.md)第 7 阶段。

**失败/降级态**：两页都在 `AuthGuard` 内，未登录被拦到 `/auth/login?from=...`。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 邮箱自助重置生产未开放 | 能力落差 | `apps/web/src/features/auth/ForgotPasswordPage.tsx:88` | 邮件通道未配置时 `/auth/forgot` 显示「请联系平台管理员」，只给临时密码路径 |
| SAML 登录未交付 | 能力落差 | `apps/api/src/modules/auth/auth.service.ts:302` | provider `sso.saml` 无 `createAuthorizationUrl`，start 恒 400，列表被过滤，登录页无 SAML 按钮 |
| 解绑不可逆 | 语义缺口 | `apps/api/src/modules/auth/auth.service.ts:104` | 解绑是软删但唯一键不复用，被解绑的第三方身份无法再登回该账号 |
| AI 配置「保存成功」不等于可用 | 反馈不精确 | `apps/web/src/features/ai/AiSettingsPage.tsx:107` | 保存后再验证，验证失败时配置已落库；列表页的 `verifiedAt` 需刷新才更新 |
| 通知没有时间维度 | 信息缺口 | `apps/web/src/features/dashboard/notifications/NotificationsPage.tsx:34` | 4 个页签里没有时间范围，用户想找上周的通知只能全量翻 |
| 个人资料改不了角色与积分 | 权限边界（符合预期） | `apps/api/src/modules/users/users.service.ts:197-225` | 自改只接受 `name` / `avatarUrl`，页面不解释为何积分不能改 |
| 订单与证书入口在 profile 侧栏，不在 header | 导航一致性 | `apps/web/src/features/profile/ProfilePage.tsx:75` | 两个高频入口在个人中心二级菜单里，header 只有 `/dashboard` 与 `/profile` |

> **近期收口**：Wave 1 已修复注册后默认落入未开放 AI 引导页（`RegisterPage.tsx:105-111` 改为按能力门禁跳 `/ai-courses/new?onboarding=1` 或 `/dashboard`）、`BindingsPage` 强制改密引导文案与内部路径泄露（`BindingsPage.tsx:91,367-392`），以及 `ProfilePage` 的讲师角色标签、`waitlisted` 徽章与分区错误态（`ProfilePage.tsx:127,283-284,519`）。

## 相关文档

- 功能域：[身份与单点登录](../features/identity-and-sso.md)
- 功能域：[订单与支付](../features/payments-and-orders.md)
- 功能域：[学习工作台](../features/learning-workspace.md)
- 旅程：[选课报名与付费](./student-enrollment-and-payment.md)
- 旅程：[学习与拿证](./student-learning-and-certificate.md)

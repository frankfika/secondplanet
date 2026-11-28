# 身份与单点登录 · Identity & SSO

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/auth/` · `apps/api/src/modules/users/` · `apps/web/src/features/auth/`
>
> 一句话定位：账号身份的唯一入口——注册登录、多身份绑定、会话轮换与账号状态治理。

---

## 1. 定位

身份域负责回答三个问题：你是谁（认证）、你有哪些可用登录方式（provider 目录）、你的账号现在处于什么状态（启用 / 停用 / 强制改密）。

登录方式由 `AUTH_PROVIDERS` 环境变量驱动，运行时按逗号分隔的 provider id 列表动态构造实例；缺关键配置直接启动失败，不静默降级（`apps/api/src/modules/auth/config/auth.config.ts:86`、`apps/api/src/modules/auth/config/auth.config.ts:102`）。当前仓库实现了邮箱密码、OAuth（Google / GitHub）、SAML 三类 provider；SAML 的发起授权与断言回调已接好，**需配置企业 IdP（`AUTH_SSO_SAML_*` 四项）才会装载**，否则登录页不会出现该入口。

多身份绑定是本域的第二条主线：一个 `User` 可以同时持有 `email_password`、`oauth.google`、`oauth.github` 等多条 `UserProviderAccount`，解绑走软删，账号本身不受影响。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 注册、登录、OAuth 授权回调、发起密码重置 | 查看任何账号数据 |
| 学员 / 讲师 | 登录、改自己的密码、绑定 / 解绑第三方身份、查看自己的身份列表 | 修改他人账号、改自己的角色与积分 |
| 管理员 | 用户列表 / 详情、建号、重置临时密码、停用与恢复、直接授予课程 / 学位访问 | — |
| 系统 | 校验 JWT_SECRET 强度（≥32 位且非占位符）后放行启动（`apps/api/src/modules/auth/auth.module.ts:17`） | 弱密钥启动 |

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 邮箱密码注册 / 登录 | bcrypt 12 轮；注册要求 12–128 位且含大小写、数字、符号；注册与登录邮箱均 `trim().toLowerCase()` 归一化（`apps/api/src/modules/auth/providers/email-password.provider.ts:60,70,111`） | 已上线 |
| OAuth 登录（Google / GitHub） | code 换 token → `/userinfo` → 标准化 identity；Google 要求 `email_verified`，GitHub 从 `/user/emails` 取已验证邮箱（`apps/api/src/modules/auth/providers/oauth.provider.ts:122`） | 已上线 |
| Refresh token 轮换 | 32 字节 CSPRNG 生成、库内只存 SHA-256；轮换用 `deleteMany` 原子消费，命中数 ≠ 1 即判失败（`apps/api/src/modules/auth/auth.service.ts:163`） | 已上线 |
| 第三方身份绑定 / 解绑 | 绑定走 OAuth link state（JWT 含 userId + providerId，10 分钟有效）；解绑软删，主身份与 `email_password` 不可解绑（`apps/api/src/modules/auth/auth.service.ts:285-296`） | 已上线 |
| 修改密码 | 校验旧密码、新旧不得相同；成功后吊销该用户全部 refresh token（`apps/api/src/modules/users/users.service.ts:233-260`） | 已上线 |
| 管理员重置密码 | 生成一次性临时密码、置 `passwordResetRequired`、吊销全部会话（`apps/api/src/modules/users/users.service.ts:263-283`） | 已上线 |
| 账号停用 / 恢复 | 软删（写 `deletedAt`）；不可停用自己与最后一个管理员；停用即吊销全部 refresh token（`apps/api/src/modules/users/users.service.ts:286-315`） | 已上线 |
| 邮箱自助重置 | 能力探测 + 申请 + 确认三段接口 | **生产未开启** —— 邮件通道未配置时 `capability` 返回 `enabled:false`，申请返回 503（`apps/api/src/modules/auth/password-reset.service.ts:31`） |
| 企业 SSO（SAML 2.0） | provider id `sso.saml`，用 `@node-saml` 校验 IdP 签名断言，并实现 `createAuthorizationUrl` 生成 AuthnRequest（`apps/api/src/modules/auth/providers/sso.provider.ts`） | **已上线，默认关闭** —— `AUTH_SSO_SAML_ENTRY_POINT` / `ISSUER` / `CERT` / `CALLBACK_URL` 四项缺任一项则 provider 根本不装载；配齐后 `GET /auth/sso.saml/start` 返回 IdP 授权地址，IdP 以 HTTP-POST binding 回调 `POST /auth/sso/saml/acs` |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| provider 目录过滤 | 只暴露 `email_password`，以及实现了 `createAuthorizationUrl` 的 oauth / sso | `apps/api/src/modules/auth/auth.service.ts` |
| 目录再受 CMS 开关约束 | 后台 `AuthProvider.isActive=false` 即不可登录（缺行默认放行） | `apps/api/src/modules/auth/auth.service.ts:255` |
| 按邮箱合并第三方身份 | 仅当该 provider 声明 `emailVerified` 时允许并入同邮箱账号，否则 401 | `apps/api/src/modules/auth/auth.service.ts:122` |
| refresh 令牌有效期 | 签发后 7 天；过期 / 账号已软删 → 401 | `apps/api/src/modules/auth/auth.service.ts:404` |
| refresh cookie 属性与清理 | httpOnly、path=/api/v1/auth、maxAge 7 天；生产 sameSite=strict，开发 lax；登出时 `clearCookie` 传入相同 cookie 属性确保精确清除 | `apps/api/src/modules/auth/auth.controller.ts:157,215-234` |
| 无 cookie 的 refresh | 返回 `{accessToken:null,user:null}` + 200（匿名探活不算错误） | `apps/api/src/modules/auth/auth.controller.ts:137-142` |
| 解绑后不可复登 | `(provider, providerUserId)` 唯一键被永久占用，再登录报 `Identity is not available` | `apps/api/src/modules/auth/auth.service.ts:104` |
| 自改账号边界 | 仅 `name` / `avatarUrl`；`role` / `points` / `level` 只有 admin 可改 | `apps/api/src/modules/users/users.service.ts:197-225` |
| 注册与认证限流 | `/auth/register` 限 5 次/分钟；`/auth/login` 限 5 次/秒 + 30 次/分钟；通用入口 `POST /auth/:providerId` 在 `email_password` 且 `mode='register'` 时同样收紧到 5 次/分钟 | `apps/api/src/modules/auth/auth.controller.ts:104,172-186` |
| 邮箱大小写归一化 | 注册、登录与重置密码均对邮箱 `trim().toLowerCase()` 后查库 | `apps/api/src/modules/auth/providers/email-password.provider.ts:60,111`、`apps/api/src/modules/auth/password-reset.service.ts:40` |

## 5. 用户旅程

1. 打开 `/auth/login` 或 `/auth/register`（`apps/web/src/features/auth/LoginPage.tsx`、`apps/web/src/features/auth/RegisterPage.tsx`）。注册成功后若有明确来路 `from` 则回跳来路；否则仅当 AI 自建课程能力开启时落地 `/ai-courses/new?onboarding=1`，关闭时直接落地 `/dashboard`（`apps/web/src/features/auth/RegisterPage.tsx:105-111`）。
2. 第三方登录：点击 Google / GitHub 按钮 → `GET /auth/:providerId/start` 拿授权 URL → 跳 IdP → 回调 `/auth/oauth/callback` → 前端把 `code` + `state` 回传后端换会话（`apps/web/src/features/auth/OAuthCallbackPage.tsx`）。
3. 进入 `/dashboard/settings/bindings` → 绑定新身份 → 回调页识别为 link 流程并跳回 `?linked=success`。页面不再暴露后台路径，联系支持统一走 `/enterprise#inquiry`（`apps/web/src/features/auth/BindingsPage.tsx:367-392`）。
4. 解绑：同一页点击解绑 → 主身份与邮箱密码身份按钮被禁用。
5. 改密：`POST /api/v1/users/me/change-password` → 全部会话失效，退出并跳回 `/auth/login`；强制改密 banner 已明示修改后退出并重登（`apps/web/src/features/auth/BindingsPage.tsx:91,175-177`）。
6. 被停用：`admin` 在 `/admin/users` 删除（软删）账号 → 该用户 refresh 立即 401 → 管理员 `POST /api/v1/users/:id/restore` 恢复。

失败/降级态：密码错误统一返回「Invalid credentials」；第三方授权被拒显示「第三方授权未完成」；provider 被后台关闭时登录页不再渲染该按钮；停用账号登录返回「Account is disabled」；未配置邮件通道时密码重置页提示联系管理员。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/auth/providers` | 公开 | 可用登录方式列表 |
| GET | `/api/v1/auth/password-reset/capability` | 公开 | 邮件重置是否开启 |
| POST | `/api/v1/auth/password-reset/request` | 公开 | 申请重置邮件（限 2/秒、5/分钟） |
| POST | `/api/v1/auth/password-reset/confirm` | 公开 | 用 token 改密码（限 3/秒、10/分钟） |
| POST | `/api/v1/auth/register` | 公开 | 邮箱密码注册，不返回 token |
| POST | `/api/v1/auth/login` | 公开 | 邮箱密码登录，下发 refresh cookie |
| POST | `/api/v1/auth/refresh` | 公开 | 轮换 refresh token |
| POST | `/api/v1/auth/logout` | 公开 | 吊销 refresh token 并清 cookie |
| POST | `/api/v1/auth/:providerId` | 公开 | 通用 provider 认证入口 |
| POST | `/api/v1/auth/:providerId/callback` | 公开 | OAuth 回调入口 |
| GET | `/api/v1/auth/:providerId/start` | 公开 | 生成授权 URL（OAuth 同步生成；SAML 异步生成 AuthnRequest，`RelayState` 承载签名 state） |
| POST | `/api/v1/auth/sso/saml/acs` | 公开 | SAML 断言消费端点（ACS）：校验断言与 `RelayState`，签发一次性票据后 302 回 `/auth/sso/saml/complete` |
| POST | `/api/v1/auth/sso/saml/complete` | 公开 | 用一次性票据在同站换回会话（票据一次性、2 分钟过期） |
| GET | `/api/v1/auth/identities` | 登录 | 我的身份列表 |
| DELETE | `/api/v1/auth/identities/:id` | 登录 | 解绑身份（软删） |
| GET | `/api/v1/auth/:providerId/link/start` | 登录 | 生成绑定授权 URL |
| POST | `/api/v1/auth/:providerId/link/callback` | 登录 | 完成绑定 |
| GET | `/api/v1/users/me` | 登录 | 我的账号信息 |
| PATCH | `/api/v1/users/:id` | 自己或 admin | 改昵称 / 头像（角色仅 admin） |
| POST | `/api/v1/users/me/change-password` | 登录 | 改密并吊销会话 |
| GET / POST | `/api/v1/users` | admin | 用户列表 / 建号 |
| GET / DELETE | `/api/v1/users/:id` | admin | 用户详情 / 停用（软删） |
| POST | `/api/v1/users/:id/restore` | admin | 恢复已停用账号 |
| POST | `/api/v1/users/:id/reset-password` | admin | 生成一次性临时密码 |
| POST | `/api/v1/users/:id/grant-course` · `/grant-degree` | admin | 直接授予访问权 |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `users` | `email` 唯一、`passwordHash`、`role`、`passwordResetRequired`、`deletedAt` | 账号主体；停用是软删 |
| `user_provider_accounts` | `provider` + `providerUserId` 唯一、`isPrimary`、`deletedAt`、`profile` | 第三方身份绑定记录 |
| `refresh_tokens` | `token` 唯一（存哈希）、`expiresAt` | 会话与轮换 |
| `password_reset_tokens` | `tokenHash`、`expiresAt`、`usedAt` | 邮件重置凭据 |
| `audit_logs` | `action` / `entity` / `entityId` | 建号、改密、停用等动作留痕 |

## 8. 边界与当前限制

- **SAML 默认关闭，需企业 IdP 配置**：provider id 为 `sso.saml`、类型 `sso`。`AUTH_SSO_SAML_ENTRY_POINT` / `ISSUER` / `CERT` / `CALLBACK_URL` 四项缺任一项，该 provider 不会被装载（`apps/api/src/modules/auth/config/auth.config.ts` 的 `sso.saml` loader），登录页也就不会出现 SAML 按钮。四项齐全时：`GET /auth/sso.saml/start` 生成 AuthnRequest（`RelayState` 承载签名 state），IdP 以 HTTP-POST binding 回调 `POST /auth/sso/saml/acs`，ACS 校验断言后签发一次性票据（Redis，2 分钟、只能用一次）并 302 回前端的 `/auth/sso/saml/complete`，由前端在**同站**兑换会话 —— 跨站跳回带不动生产 `SameSite=Strict` 的 Refresh Cookie，所以必须拆成两段。ACS 是跨站表单提交，CSRF 由 `RelayState` 的签名 state 承担（`Origin/Referer` 检查只挂在 admin 控制器上，对 ACS 不适用）。
- **一次性票据的兑换是原子的**：用 Redis `GETDEL`（6.2+，CI 与生产都跑 Redis 7）一次完成「取值 + 删除」，而不是 `GET` 再 `DEL`。后者不是原子的，两个并发请求可能都在对方删除之前读到同一张票据，票据就会被兑换两次。实现见 `apps/api/src/modules/auth/saml-ticket.service.ts`，行为由 `saml-ticket.service.spec.ts` 钉住（其中一条专门断言兑换只发 `GETDEL`、不发 `GET`+`DEL`）。
- provider 目录同时受 CMS `AuthProvider.isActive` 门控，后台关掉一个入口，登录页按钮同步消失（`apps/api/src/modules/auth/auth.service.ts:255`）。
- OAuth / SSO 创建的账号 `passwordHash` 为空串，不走自助重置（`apps/api/src/modules/auth/auth.service.ts:147`）。
- 按邮箱合并第三方身份只在 provider 声明邮箱已验证时放行（`apps/api/src/modules/auth/auth.service.ts:122`）；GitHub 私有邮箱会导致登录失败。
- 解绑是软删且唯一键不复用，被解绑的第三方身份无法再登回该账号（`apps/api/src/modules/auth/auth.service.ts:104`）。
- 邮箱自助重置默认未配置邮件通道，接口存在但返回 503（`apps/api/src/modules/auth/password-reset.service.ts:36`）。
- 账号停用不撤销 access token（JWT 15 分钟），只在 refresh 层拦截（`apps/api/src/modules/auth/auth.module.ts:59`）。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [用户手册：账号与登录](../USER_MANUAL.md)
- [后台手册：用户管理](../ADMIN_MANUAL.md)
- [术语表](../GLOSSARY.md)

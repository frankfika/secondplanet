# 订单与支付 · Payments & Orders

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/orders/` · `apps/web/src/features/dashboard/orders/` · `apps/web/src/lib/runtimeFeatures.ts`
>
> 一句话定位：把买课 / 买学位表达成订单状态机，并在生产环境提供一条真实可用的购买路径——目前是「联系顾问」，不是自助支付。

---

## 1. 定位

订单域负责三件事：把付费内容表达成 `Order` 记录、把付款结果落成课程 / 学位报名与授权账本、在退款时按授权账本精确回收访问权。金额写在订单上，访问权写在报名行上，两者由 `EnrollmentGrant` 账本连接。

**生产环境的支付通道没有开放。** `POST /api/v1/orders/:id/pay` 与 `POST /api/v1/orders/:id/refund` 在 `NODE_ENV=production` 或未设 `ENABLE_MOCK_PAYMENTS=true` 时统一返回 503「支付通道尚未开放，请联系平台管理员」（`apps/api/src/modules/orders/orders.controller.ts:83`）。前端开关要求 `import.meta.env.DEV` 且 `VITE_ENABLE_DEMO_PAYMENTS=true` 才为真（`apps/web/src/lib/runtimeFeatures.ts:6`），所以生产构建里支付按钮恒显示「支付未开放」。

付费内容的真实入口因此是企业咨询：购买弹窗主按钮变成「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:238`），订单列表与订单详情页的「付款协助 / 退款协助」把订单号与状态带进 `/enterprise?topic=...#inquiry`（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:428`、`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:147-153,223-229,252-258`）。

边界：证书签发属于学习进度域——支付只解锁访问权，不作为「已完成」的证据（`apps/api/src/modules/orders/orders.service.ts:257`）；电子发票与线下合同不在站内处理（`apps/web/src/features/legal/TermsPage.tsx:41`）。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 无 | 下单、支付、退款、看订单 |
| 学员 | 建订单、看自己的订单、取消未支付订单、申请退款 | 自助支付 / 退款（生产未开启）、看他人订单 |
| 讲师 | 同学员 | 同上 |
| 管理员 | 用 `grant-course` / `grant-degree` 人工开通访问权（`apps/api/src/modules/users/users.controller.ts:148-169`、`/admin/users` 均提供「授权新课程」与「开通学位」UI 入口 `apps/web/src/features/admin/AdminUsersPage.tsx:734-840`） | 代学员支付（通道未开启） |

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 免费 / 公益内容直接报名 | 课程与学位的 `free` / `charity` 走 `POST /orders` 即时开通，报名行与授权账本同事务写入（`apps/api/src/modules/orders/orders.service.ts:92`） | 已上线 |
| 付费内容建单 | 生成 `pending` 订单，金额取商品 `price` | 已上线 |
| 待支付订单复用与并发去重 | 同一用户同一商品只保留一条 `pending` 订单（`pendingKey` 可空唯一列） | 已上线 |
| 模拟支付 / 模拟退款 | `POST /orders/:id/pay`、`/refund` | **生产未开启** —— 生产恒 503「支付通道尚未开放」，前端显示「支付未开放」 |
| 退款资格判定与退费比例 | 未开始全退、7 天内且进度 < 20% 扣 5% 手续费、其余拒绝 | 已上线（仅在通道开放时可触达） |
| 退款精确撤权 | 只撤本订单对应的那条授权，其他来源的访问权保留 | 已上线 |
| 企业咨询购买引导 | 付费内容引导到 `/enterprise` 表单 | 已上线 |
| 站内电子发票 | —— | **代码中不存在** —— 以双方签署的合同或订单为准（`apps/web/src/features/legal/RefundPage.tsx:15`） |

## 4. 业务规则

### 订单状态机

状态取值 `pending` / `paid` / `failed` / `expired` / `refunded`（`prisma/schema.prisma:630`）。

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 待支付 → 已支付 | 条件更新只认 `pending`，并发支付只有一条成功 | `apps/api/src/modules/orders/orders.service.ts:284` |
| 待支付 → 已取消 | 取消写 `expired` 并释放 `pendingKey`；已支付订单不可取消 | `apps/api/src/modules/orders/orders.service.ts:393` |
| 已支付 → 已退款 | 原子守卫只认 `paid`，并发第二次退款命中 0 行被拒 | `apps/api/src/modules/orders/orders.service.ts:452` |
| 重复退款 | 返回「订单状态已变化, 无法再次退款」 | `apps/api/src/modules/orders/orders.service.ts:457` |
| 他人订单一律 404 | 详情 / 支付 / 取消 / 退款四个入口统一按「不存在」处理 | `apps/api/src/modules/orders/orders.service.ts:426` |
| 已报名不可重复下单 | 存在有效报名行时下单返回 409 `Already enrolled` | `apps/api/src/modules/orders/orders.service.ts:90` |
| 免费报名同事务 | 报名行 + `direct` 授权同事务写入 | `apps/api/src/modules/orders/orders.service.ts:96` |
| 免费学位报名同事务 | 学位报名 + 旗下课程报名 + 授权同一事务 | `apps/api/src/modules/orders/orders.service.ts:144` |
| 学位含非公开课程 | 拒绝下单（`Degree contains unavailable courses`） | `apps/api/src/modules/orders/orders.service.ts:664` |
| 退款分母口径 | 只算可见课时（章节 / 课时未删且未隐藏），与证书分母一致 | `apps/api/src/modules/orders/orders.service.ts:576-583` |

### 退款资格

判定逻辑集中在 `checkRefundEligibility`（`apps/api/src/modules/orders/orders.service.ts:551`），且在退款事务内执行。

| 订单类型 | 条件 | 结果 |
| --- | --- | --- |
| 课程 | 完成课时数 = 0 | 全额退（feeRate 0） |
| 课程 | 支付 < 7 天且进度 < 20% | 退 95%（手续费 5%） |
| 课程 | 已学 / 超 7 天 / 进度 ≥ 20% | 拒绝 |
| 学位 | 关联课程全部未开始 | 全额退 |
| 学位 | 任一课程已有学习记录 | 拒绝 |

### 撤权规则

退款只撤销 `source='order'`、`refId=订单ID` 那条授权（`apps/api/src/modules/orders/orders.service.ts:464`）。授权账本里还有别的有效来源则访问权保留；学位授权也失效时，才连带回收该学位带出的课程授权（`apps/api/src/modules/orders/orders.service.ts:489`）。

## 5. 用户旅程

1. 学员在课程 / 学位详情页点「报名」→ `PurchaseModal` 打开。免费内容显示「立即报名」；付费内容在生产显示「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:232`）。
2. 付费内容点「联系顾问购买」→ 跳 `/enterprise?topic=购买咨询：<标题>&description=...`（`apps/web/src/features/degrees/PurchaseModal.tsx:146`），提交后进入管理员的企业咨询待办。
3. 免费内容点「立即报名」→ `POST /api/v1/orders` → 服务端直接写报名与授权 → 前端跳学习页。
4. 已下过付费单的学员在 `/dashboard/orders` 按 5 个页签筛选（全部 / 待支付 / 已支付 / 已取消 / 已退款），点「查看」进 `/dashboard/orders/:id`；生产环境详情页显示「付款协助 / 退款协助」直达 `/enterprise?topic=...#inquiry`（`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:223-229,252-258`）。
5. 管理员在 `/admin/users` 对某用户人工开通课程（「授权新课程」）或学位（「开通学位」，`apps/web/src/features/admin/AdminUsersPage.tsx:734-840`），授权来源记为 `direct`，后续退款不会误收（`apps/api/src/modules/users/users.service.ts:366,408`）。

失败 / 降级态：生产点「支付 / 退款」→ 降级为「付款协助 / 退款协助」链接带参跳 `/enterprise#inquiry`；绕过前端直接调接口 → 503「支付通道尚未开放，请联系平台管理员」；开发联调启用 mock 支付/退款成功时，同步失效 `orders` / `enrollments` / `course` / `degree` 缓存，并在退款 toast 显示实退金额 `refundAmount`（`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:54-87`）；退款被拒 → 订单详情 toast 显示服务端原因（如「学习进度 25% ≥ 20%,无法退款」）；订单详情加载失败 → `QueryErrorState` 提供重试按钮。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/orders/me` | 登录 | 我的订单（最多 100 条） |
| GET | `/api/v1/orders/:id` | 本人 | 订单详情，他人订单返 404 |
| POST | `/api/v1/orders` | 登录 | 创建订单；免费 / 公益内容直接返回 `enrolled: true` |
| POST | `/api/v1/orders/:id/pay` | 登录 | 模拟支付 —— **生产未开启**，返回 503 |
| POST | `/api/v1/orders/:id/cancel` | 本人 | 取消未支付订单 |
| POST | `/api/v1/orders/:id/refund` | 本人 | 模拟退款 —— **生产未开启**，返回 503 |
| POST | `/api/v1/users/:id/grant-course` | admin | 人工开通课程访问权（`courseIds` 需 UUID v4 格式，`apps/api/src/modules/users/users.dto.ts:69-74`） |
| POST | `/api/v1/users/:id/grant-degree` | admin | 人工开通学位访问权（`degreeIds` 需 UUID v4 格式，`apps/api/src/modules/users/users.dto.ts:76-81`） |
| POST | `/api/v1/enterprise/inquiries` | 公开（3 次/分钟） | 企业咨询表单，购买咨询的真实落点 |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `orders` | `type` / `amount` / `currency` / `status` / `pendingKey` / `paymentMethod` / `transactionId` / `paidAt` | 订单主体；`pendingKey` 为可空唯一列，用来做并发去重 |
| `enrollments` | `userId` + `courseId` / `degreeId` 唯一、`source`、`expiresAt`、`deletedAt` | 访问权载体 |
| `enrollment_grants` | `targetType` / `targetId` / `source` / `refId` / `revokedAt`，唯一键 `[userId,targetType,targetId,source,refId]` | 授权账本：退款只撤自己那一条 |
| `certificates` | `type` / `refId` / `serialNumber` / `revokedAt` | 由学习进度触发，不由支付触发 |

## 8. 边界与当前限制

- **生产无支付通道**：支付 / 退款接口在生产恒 503；订单的 `transactionId` 形如 `mock_<hex>`，不代表真实支付流水。
- **`failed` 状态没有写入点**：`OrderStatus.failed` 定义了但 orders 模块从不写它；`OrderDetailPage` 已移除不可达的「重试支付」按钮，在 `failed` 态按开关降级为「付款协助」链接或重新下单提示（`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:271-285`）。
- **币种硬编码 `CNY`**（`apps/api/src/modules/orders/orders.service.ts:215`），未配置化。
- **电子发票未开放**：站内没有发票申请入口，税费与发票规则以合同或订单为准（`apps/web/src/features/legal/RefundPage.tsx:15`）。
- **退款不撤销已签发证书**：退款只回收访问权，已发的课程证书仍留在证书列表。
- **免费学位的发证在事务外**：`issueDegreeCertificateIfCompleted` 在事务提交后调用，避免半成品状态下算错完成度（`apps/api/src/modules/orders/orders.service.ts:174`）。
- **`myOrders` 固定 `take: 100`**，没有游标分页。
- 支付成功通知与订单审计在 mock 支付路径内产生，生产不可达（`apps/api/src/modules/orders/orders.service.ts:357`）。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [用户手册](../USER_MANUAL.md)
- [后台手册](../ADMIN_MANUAL.md)
- [学位与访问](./degrees-and-access.md)
- [学习工作台](./learning-workspace.md)

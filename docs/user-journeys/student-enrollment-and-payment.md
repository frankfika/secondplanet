# 选课报名与付费 · Enrollment & Payment

> 角色：学员（已登录）· 入口：`/courses/:id` 或 `/degrees/:id` · 目标：拿到这门课（或这条学习路径）的访问权

---

## 旅程概览

免费与公益内容是「一点即通」；付费内容在生产环境**没有自助支付通道**，成交路径是「提交购买咨询 → 顾问跟进 → 管理员人工开通」。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 判定三态 | `PurchaseModal` 打开（`apps/web/src/features/degrees/PurchaseModal.tsx:24`） | 无（读 `costType`） |
| 2A. 免费 / 公益报名 | 弹窗「立即报名」（`apps/web/src/features/degrees/PurchaseModal.tsx:256`） | `POST /api/v1/orders` → 同事务写报名行 + `direct` 授权（`apps/api/src/modules/orders/orders.service.ts:92`） |
| 2B. 付费：建单 | 弹窗显示「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:238`） | `POST /api/v1/enterprise/inquiries`（`apps/api/src/modules/enterprise/enterprise.controller.ts:25`） |
| 3. 查订单 | `/dashboard/orders`（`apps/web/src/router.tsx:172`） | `GET /api/v1/orders/me`（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:70`） |
| 4. 订单详情 | `/dashboard/orders/:id`（`apps/web/src/router.tsx:173`） | `GET /api/v1/orders/:id` |
| 5. 人工开通 | `/admin/users`（`apps/web/src/router.tsx:131`） | `POST /api/v1/users/:id/grant-course`、`grant-degree`（`apps/api/src/modules/users/users.controller.ts:148-169`） |

## 1. 三态判定：免费 / 公益 / 付费

**用户目标**：知道自己点下去会发生什么。

**操作步骤**：1) 在课程详情点「免费加入学习」/「立即购买 ¥N」打开 `PurchaseModal`（`apps/web/src/features/courses/CourseDetailPage.tsx:495`）；在学位详情点「免费加入学习」/「立即购买 ¥N」（`apps/web/src/features/degrees/DegreeDetailPage.tsx:353`）。2) 弹窗把 `costType` 折叠成两态：`free` 与 `charity` 归为免费，其余为付费（`apps/web/src/features/degrees/PurchaseModal.tsx:49`）。3) 付费且 `PAYMENT_OPERATIONS_AVAILABLE` 为假时，标题从「确认下单」改写成「提交购买咨询」，描述改为「在线支付接入前，可提交购买需求，由平台顾问协助确认付款与开通权限。」（`apps/web/src/features/degrees/PurchaseModal.tsx:56`）。

**用户看到什么**：免费态标题「确认报名」+ 描述「该内容免费,注册后即可开始学习」；付费态标题「提交购买咨询」+ 黄色提示条「在线支付尚未开放，但可以提交购买咨询，由平台顾问协助办理。」（`apps/web/src/features/degrees/PurchaseModal.tsx:217`）；价格区显示「免费」或「¥N」（`apps/web/src/features/degrees/PurchaseModal.tsx:206`）。

**背后发生**：`PAYMENT_OPERATIONS_AVAILABLE` 要求 `import.meta.env.DEV` 且 `VITE_ENABLE_DEMO_PAYMENTS === 'true'`（`apps/web/src/lib/runtimeFeatures.ts:6`），生产构建里恒为 `false`。

**失败/降级态**：未登录时弹窗显示「请先登录后再购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:213`），确认按钮同时被 `disabled={!user || !checkoutAvailable}` 禁用（`apps/web/src/features/degrees/PurchaseModal.tsx:244`）。

## 2A. 免费 / 公益：即时开通

**用户目标**：零成本拿到访问权。

**操作步骤**：1) 弹窗点「立即报名」（`apps/web/src/features/degrees/PurchaseModal.tsx:256`）。2) 前端 `POST /api/v1/orders`，`type=course` 或 `type=degree`（`apps/web/src/features/degrees/PurchaseModal.tsx:76`）。3) 服务端同事务写报名行与 `direct` 授权，返回 `{ enrolled: true }`。4) 弹窗进入成功步，显示「报名成功」+「课程已开通，立即进入学习吧」；点「开始学习」跳 `/dashboard/learning/{courseId}`（`apps/web/src/features/degrees/PurchaseModal.tsx:143`）。

**用户看到什么**：成功步有绿勾图标，标题「报名成功」，两个按钮「稍后」与「开始学习」（`apps/web/src/features/degrees/PurchaseModal.tsx:295`）。

**背后发生**：报名行与授权账本在同一事务内 upsert，避免报名行与授权不一致的半成品（`apps/api/src/modules/orders/orders.service.ts:93`）。学位免费报名是「学位报名 + 旗下课程报名 + 授权」同事务（`apps/api/src/modules/orders/orders.service.ts:144`）。首次免费报名会触发徽章检查（fire-and-forget，失败不回滚，`apps/api/src/modules/enrollments/enrollments.service.ts:83`）。**免费 / 公益课还有第二条开通路径**：学员不点「立即报名」而直接进学习工作台时，`courseAccess.assertCanLearn` 会在同一个事务里 upsert 报名行（`source: 'direct'`）并写一条 `direct` 授权（`apps/api/src/common/course-access/course-access-policy.service.ts:88-117`）—— 隐式报名同样落库，只是不经过订单接口。

**失败/降级态**：重复报名 → 409 `Already enrolled`（`apps/api/src/modules/orders/orders.service.ts:90`）；订单创建失败 → 弹窗内红色提示「操作失败，请稍后重试」（`apps/web/src/features/degrees/PurchaseModal.tsx:271`），状态退回 `confirm` 步（`apps/web/src/features/degrees/PurchaseModal.tsx:137`）。

## 2B. 付费：建单 → 支付未开放 → 联系顾问

**用户目标**：买下这门课。

**操作步骤**：1) 付费内容点「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:238`）。2) `handleConsult` 拼参数跳 `/enterprise?topic=购买咨询：{标题}&description=...#inquiry`（`apps/web/src/features/degrees/PurchaseModal.tsx:146`）。3) 企业页表单提交 → `POST /api/v1/enterprise/inquiries`（`apps/web/src/features/enterprise/EnterprisePage.tsx:223`）。4) 顾问跟进后，管理员在 `/admin/users` 给该用户「授权新课程」或「开通学位」（`apps/web/src/features/admin/AdminUsersPage.tsx:744,754`），分别提交 `POST /api/v1/users/:id/grant-course` 或 `grant-degree`（`apps/web/src/features/admin/AdminUsersPage.tsx:188,204`）。

**用户看到什么**：企业页表单必填「请填写咨询主题」「请填写工作邮箱」「请填写公司名称」（`apps/web/src/features/enterprise/EnterprisePage.tsx:218`）；提交成功 toast「已收到您的咨询,我们会尽快联系您」（`apps/web/src/features/enterprise/EnterprisePage.tsx:227`）。管理员侧 toast「已授权 N 门课程」或「已开通 N 个学位」（`apps/web/src/features/admin/AdminUsersPage.tsx:192,207`）。

**背后发生**：咨询接口公开但限流 `short: 1/10s`、`medium: 3/分钟`（`apps/api/src/modules/enterprise/enterprise.controller.ts:24`）。管理员直授记为 `source='direct'` 的授权，后续订单退款只撤订单那条，不会把管理员给的访问权收走（`apps/api/src/modules/users/users.service.ts:371,408`）。

**失败/降级态**：咨询提交失败 toast 显示服务端 message，兜底「提交失败,请稍后再试」（`apps/web/src/features/enterprise/EnterprisePage.tsx:231`）；超限流返回 429。管理员在「授权新课程」/「开通学位」里填的 ID **必须是 UUID v4 格式的课程 / 学位 ID** —— `grant-course` 的 `courseIds` 与 `grant-degree` 的 `degreeIds` 都走 `@IsUUID('4', { each: true })` 校验（`apps/api/src/modules/users/users.dto.ts:69-81`），格式不对返回 400。

> **访问前提（桌面端）**：管理员在 `/admin/users` 开通时，视口宽度 < 768px（`< md`）会被 `AdminLayout` 的 `MobileBlocked` 拦截页挡住（标题「请用桌面访问」），后台内容被 `hidden md:block` 隐藏（`apps/web/src/features/admin/AdminLayout.tsx:48-49`、`apps/web/src/components/MobileBlocked.tsx:48-72`）—— 手机上找不到「授权新课程 / 开通学位」入口是设计如此。

## 3. 订单列表：待支付 / 已支付 / 已取消 / 已退款

**用户目标**：知道自己的购买处于什么状态。

**操作步骤**：1) 进 `/dashboard/orders`（`apps/web/src/router.tsx:172`）。2) 按 5 个页签筛：全部 / 待支付 / 已支付 / 已取消 / 已退款（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:53`）。3) 点「查看」进 `/dashboard/orders/:id`（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:438`）。

**用户看到什么**：页签带计数（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:79`）；「已取消」页签把 `expired` 与 `failed` 归在一起（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:56`）。

**背后发生**：`GET /api/v1/orders/me` 一次性返回最多 100 条，前端再按状态过滤（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:68`）。

**失败/降级态**：列表接口失败走 `QueryErrorState` 重试；加载失败不区分「无订单」与「拉不到」。

## 4. 订单详情：支付与退款按钮的真实状态

**用户目标**：付款或申请退款。

**操作步骤**：1) 进 `/dashboard/orders/:id`。2) 待支付订单显示「立即支付」与「取消订单」（`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:220`）。3) 已支付订单显示「申请退款」（`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:249`）。

**用户看到什么**：生产环境（`PAYMENT_OPERATIONS_AVAILABLE` 为假）下，「立即支付」降级为「付款协助」链接、「申请退款」降级为「退款协助」链接，两者都带参跳 `/enterprise?topic=...#inquiry`（`apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:147-153,223-229,252-258`）；`failed` 态不再展示不可达的重试按钮，降级为「付款协助」链接或重新下单提示（`OrderDetailPage.tsx:271-285`）；订单卡片里「支付方式」与「交易号」显示「—」（`OrderDetailPage.tsx:199-204`）。

**背后发生**：绕过前端直接调 `POST /api/v1/orders/:id/pay` → `assertDevelopmentPaymentOperation` 判 `NODE_ENV=production` 或未设 `ENABLE_MOCK_PAYMENTS=true` 时抛 503「支付通道尚未开放，请联系平台管理员」（`apps/api/src/modules/orders/orders.controller.ts:83-90`）。开发模式 mock 支付/退款成功时，前端同步失效 `orders` / `enrollments` / `course` / `degree` 缓存，并在退款 toast 中展示实退金额 `refundAmount`（`OrderDetailPage.tsx:54-87`）；后端写 `transactionId = mock_<hex>`（`orders.service.ts:279`）并在同事务写 `source='order'` 授权（`orders.service.ts:319-325,344-350`）。

**失败/降级态**：取消已支付订单 → 400 `Paid order cannot be cancelled`（`apps/api/src/modules/orders/orders.service.ts:391`）；重复退款 → 「订单状态已变化, 无法再次退款」（`apps/api/src/modules/orders/orders.service.ts:457`）；退款被拒时 toast 显示服务端原因，如「已超过 7 天退款窗口,无法退款」或「学习进度 25% ≥ 20%,无法退款」（`apps/api/src/modules/orders/orders.service.ts:596`）。

## 5. 订单列表上的「付款协助 / 退款协助」

**用户目标**：在支付通道缺席时找到人工路径。

**操作步骤**：1) 在 `/dashboard/orders` 的待支付订单行点「付款协助」（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:471`）。2) 已支付订单行点「退款协助」（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:511`）。3) 两条都跳 `/enterprise?topic=订单付款协助|订单退款申请&description=订单 ID + 当前状态#inquiry`（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:430`）。

**用户看到什么**：按钮图标是信用卡 / 撤销箭头，文案在窄屏隐藏只留图标。

**背后发生**：`supportPath` 把订单 ID 与状态写进咨询描述（`apps/web/src/features/dashboard/orders/OrdersPage.tsx:428`），管理员在企业咨询待办里看到的是可定位的订单信息。

**失败/降级态**：无。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 付费课按钮写「立即购买」，但生产没有支付通道 | 能力落差 | `apps/web/src/lib/runtimeFeatures.ts:6` | 弹窗标题改「提交购买咨询」，主按钮「联系顾问购买」 |
| 订单详情页在生产没有自助支付入口 | 能力落差 | `apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:223-229,252-258` | 「立即支付 / 申请退款」降级为「付款协助 / 退款协助」链接，带参跳企业咨询表单；自助支付按钮只存在于 `PAYMENT_OPERATIONS_AVAILABLE` 为真的环境 |
| 绕过前端调支付接口返 503 | 后端与前端双重拦截 | `apps/api/src/modules/orders/orders.controller.ts:83-90` | 「支付通道尚未开放，请联系平台管理员」 |
| 订单详情页的协助入口与列表页重复实现 | 重复信息 | `apps/web/src/features/dashboard/orders/OrderDetailPage.tsx:147-153` | `supportPath` 在两页各写一份，同一 URL 拼两遍 |
| 退款资格依赖学习进度，但后端不校验进度 | 规则可信度 | `apps/api/src/modules/orders/orders.service.ts:566` | 进度来自 `progressRecord`，而完成标记接口对任何登录用户接受，进度可被直接调用接口写满，退款随即被拒 |
| 币种硬编码 CNY | 未配置化 | `apps/api/src/modules/orders/orders.service.ts:215` | 订单写入固定 `currency: 'CNY'`，无多币种 |
| 订单列表无游标分页 | 规模瓶颈 | `apps/api/src/modules/orders/orders.service.ts:46` | `myOrders` 固定 `take: 100`，超出 100 条的订单不可见 |

> **近期收口**：`/admin/users` 已补齐「开通学位」UI 入口（`AdminUsersPage.tsx:747-840` → `grant-degree`）；`OrderDetailPage` 已移除不可达的 `failed` 重试分支，并补齐支付/退款成功后的缓存失效与 `refundAmount` 金额提示（`OrderDetailPage.tsx:54-87,271-285`）。

## 相关文档

- 功能域：[订单与支付](../features/payments-and-orders.md)
- 功能域：[学位与访问](../features/degrees-and-access.md)
- 功能域：[学习工作台](../features/learning-workspace.md)
- 旅程：[游客浏览与转化](./visitor-browsing.md)
- 旅程：[学习与拿证](./student-learning-and-certificate.md)

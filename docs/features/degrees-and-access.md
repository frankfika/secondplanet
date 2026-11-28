# 学位与访问授权 · Degrees & Access

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/degrees/` · `apps/api/src/modules/enrollments/` · `apps/api/src/common/course-access/` · `apps/web/src/features/degrees/`
>
> 一句话定位：把若干门课编排成一条学习路径，并精确回答「谁凭什么能看到哪门课」。

---

## 1. 定位

学位（`NanoDegree`）是课程之上的编排层：一门学位通过 `degree_courses` 挂载若干课程并给出学习顺序（`orderIndex`）。它本身不是课程内容，只解决「学什么、按什么顺序、算不算完成」。

访问授权是本域的另一半。平台有四条互不相同的课程访问路径：公开课、付费订单、学位报名、管理员直授。2026-11-27 之前它们被压在一张 `enrollments` 表的 `source` 列上，后写覆盖先写；现在「凭什么能访问」单独记在 `enrollment_grants` 授权账本里，报名行只是派生结果。

与「订单与支付」域的边界：付费/退款流程只负责写授权与撤授权，判定入口在本域的 `CourseAccessPolicyService`。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 浏览已发布学位及其挂载课程 | 报名、看私有课程 |
| 学员 | 报名免费学位 / 课程、查看自己名下的学位与课程 | 把未发布或私有课程挂进学位 |
| 管理员 | 创建 / 编辑 / 删除学位、编排课程挂载顺序、直接授予访问权 | — |
| 系统 | 学位只允许包含 `published + public` 的课程，违规请求 400 | — |

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 学位列表 / 详情 | 非 admin 只返回 `published` 学位与公开课程（`apps/api/src/modules/degrees/degrees.controller.ts:37`） | 已上线 |
| 学位编排 | 创建时同事务写入课程挂载，避免「建好学位没挂上课」（`apps/api/src/modules/degrees/degrees.service.ts:136`） | 已上线 |
| 学位塑形 | 输出 `stats`（课程数 / 总课时 / 学员数）与每门课的 `stepNumber`、`moduleCount`、`lessonCount`（`apps/api/src/modules/degrees/degrees.service.ts:87`） | 已上线 |
| 可见课时口径 | `degreeInclude` 过滤已删章节与已删/隐藏课时（`apps/api/src/modules/degrees/degrees.service.ts:24-31`） | 已上线 |
| 报名与授权账本 | 报名行与 `EnrollmentGrant` 同事务写入（`apps/api/src/modules/enrollments/enrollments.service.ts:47`） | 已上线 |
| 免费课自动报名 | 学习权限校验（`assertCanLearn`）时发现课是 free / charity 即自动建报名 + direct 授权 —— 学员不点「立即报名」而直接进学习工作台也会被隐式开通（`apps/api/src/common/course-access/course-access-policy.service.ts:88-117`） | 已上线 |
| 学位证书 | 全部可见课时 100% 完成时签发（`apps/api/src/modules/progress/progress.service.ts:350`） | 已上线 |
| 学位购买 | 走订单接口，支付为 mock | **生产未开启** —— 前端显示「联系顾问购买」，在线支付未开放（`apps/web/src/features/degrees/PurchaseModal.tsx:219`） |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 学位只收公开课 | 挂载课程必须命中 `status=published AND visibility=public`，否则 400 | `apps/api/src/modules/degrees/degrees.service.ts:146,244` |
| 学位删除守卫 | 存在未删除的报名或订单记录时拒绝删除，提示改为 `archived` | `apps/api/src/modules/degrees/degrees.service.ts:211-219` |
| `linkCourses` 幂等去重与审计 | 校验学位存在（不存在返 404）、按 `courseId` 去重后再挂载，并在完成后写 `DEGREE_LINK_COURSES` 审计日志 | `apps/api/src/modules/degrees/degrees.service.ts:233-241,300-305` |
| 列表按角色过滤 | 非 admin 强制 `published` 状态并剔除私有课程 | `apps/api/src/modules/degrees/degrees.controller.ts:37` |
| 访问可见性 | 私有课仅 owner / admin 可见，其余一律 404（不 403） | `apps/api/src/common/course-access/course-access-policy.service.ts:42` |
| 学习权限 | 私有课 / admin 直通；free / charity 自动报名；其余必须有有效报名行 | `apps/api/src/common/course-access/course-access-policy.service.ts:79` |
| 有效报名判定 | `deletedAt IS NULL` 且 `expiresAt IS NULL OR expiresAt > now` | `apps/api/src/common/course-access/course-access-policy.service.ts:141` |
| 授权来源优先级 | order(5) > degree(4) > hackathon(3) > promotion(2) > direct(1) | `apps/api/src/common/enrollment-grants/enrollment-grants.service.ts:32` |
| 访问权判定 | 至少一条未撤销授权（`revokedAt IS NULL`） | `apps/api/src/common/enrollment-grants/enrollment-grants.service.ts:99` |
| 撤权后的报名行 | 授权全部撤销才软删报名行；来源未知的老数据不动 | `apps/api/src/common/enrollment-grants/enrollment-grants.service.ts:116` |
| 管理员直授 | 记为 `direct` 授权，订单退款不会收回 | `apps/api/src/modules/users/users.service.ts:366` |
| 学位证书分母 | 只算章节未删 + 课时未删 + 未隐藏的课时 | `apps/api/src/modules/progress/progress.service.ts:325` |
| 学位证书签发 | 全部可见课时完成数 == 总数；且学位内所有课程都是公开课，否则不发 | `apps/api/src/modules/progress/progress.service.ts:298` |
| 证书幂等键 | `(userId, type, refId)` 唯一；已撤销的证书同样占位，不补发 | `apps/api/src/modules/progress/progress.service.ts:354` |

### 从学位移除课程的撤权影响范围

`linkCourses` 先算出被移除的课程集合，再**只**撤销「来源 = degree 且 refId = 本学位」的那些授权（`apps/api/src/modules/degrees/degrees.service.ts:274`），随后对每个受影响用户按授权账本重算该门课的报名行（`apps/api/src/modules/degrees/degrees.service.ts:291`）。因此：

- 通过本学位获得该课程的用户：失去访问权；
- 通过付费订单、免费直授或**其它学位**获得同一课程的用户：访问权保留。

## 5. 用户旅程

1. 打开 `/degrees` → 列表页拉 `GET /api/v1/degrees`，并用 `GET /api/v1/enrollments/me` 标注「已报名」（`apps/web/src/features/degrees/DegreeListPage.tsx:38`）。
2. 进入 `/degrees/:id` → 详情页展示课程序列与每门课的报名状态（`apps/web/src/features/degrees/DegreeDetailPage.tsx:104`）。
3. 点击「加入学位」→ 弹出购买面板 → 提交订单（`apps/web/src/features/degrees/PurchaseModal.tsx:72`）。
4. 支付未开放时提交购买咨询，平台顾问线下确认后开通权限。
5. 开通后学位内课程出现在 `/dashboard/learning`，学完最后一门课时触发学位证书签发（`apps/api/src/modules/progress/progress.service.ts:235`）。
6. 管理员侧：`/admin/degrees` 编辑学位 → 编排课程挂载顺序 → 保存。

失败/降级态：学位含非公开课时保存被拒；报名接口幂等，重复点击返回既有记录；免费课重复报名不报错；订单支付失败在弹窗内提示可重试。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/degrees` | 公开（可选登录） | 学位列表，非 admin 仅 published |
| GET | `/api/v1/degrees/:id` | 公开（可选登录） | 学位详情，admin 可见草稿 |
| POST | `/api/v1/degrees` | admin | 创建学位（可带课程挂载） |
| PATCH | `/api/v1/degrees/:id` | admin | 更新学位元信息 |
| DELETE | `/api/v1/degrees/:id` | admin | 删除学位 |
| POST | `/api/v1/degrees/:id/courses` | admin | 绑定课程（全量替换） |
| GET | `/api/v1/enrollments/me` | 登录 | 我的报名记录（课程 + 学位，上限 100） |
| POST | `/api/v1/enrollments/courses/:id/free` | 登录 | 报名免费 / 公益课程 |
| POST | `/api/v1/users/:id/grant-course` | admin | 直接授予课程访问权（`courseIds` 必须是 UUID v4 格式，`apps/api/src/modules/users/users.dto.ts:69-74`） |
| POST | `/api/v1/users/:id/grant-degree` | admin | 直接授予学位访问权（`degreeIds` 必须是 UUID v4 格式，`apps/api/src/modules/users/users.dto.ts:76-81`） |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `nano_degrees` | `title`、`price`、`costType`、`status` | 学位主体 |
| `degree_courses` | `(degreeId, courseId)` 复合主键、`orderIndex` | 课程挂载与顺序 |
| `enrollments` | `(userId, courseId)` / `(userId, degreeId)` 唯一、`source`、`deletedAt`、`expiresAt` | 访问权派生行 |
| `enrollment_grants` | `targetType`、`targetId`、`source`、`refId`、`revokedAt`，五元唯一键 | 授权来源账本 |
| `certificates` | `(userId, type, refId)` 唯一、`serialNumber`、`revokedAt` | 课程 / 学位证书 |

## 8. 边界与当前限制

- 学位购买与支付是 mock：前端文案为「在线支付尚未开放」「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:219`），真实支付未接入。
- 学位删除是物理删除（`apps/api/src/modules/degrees/degrees.service.ts:204-221`），但存在任何未删除的 `enrollment` 或 `order` 时会先被守卫拒绝（400，提示改为 `archived`）；仅当无有效报名/订单时才允许物理删除（若残留已软删记录，`enrollments.degreeId` 外键规则 `SetNull` 仍会置空）。
- `linkCourses` 是全量替换语义：按 `courseId` 去重后先删光再重建（`apps/api/src/modules/degrees/degrees.service.ts:239,260`），调用方必须重传完整列表与顺序，否则顺序会被重置。
- 学位里挂了任何非公开课程，学位证书一律不发（`apps/api/src/modules/certificates/certificates.service.ts:159`）。
- 证书被管理员撤销后不会自动补发：撤销的那张仍占着 `(userId, type, refId)` 唯一位（`apps/api/src/modules/progress/progress.service.ts:354`）。
- `enrollments.source` 现在只是「最强有效授权来源」的派生值，供展示与旧查询兼容；撤权语义一律以 `enrollment_grants` 为准（`prisma/schema.prisma:527`）。
- 访问判定对未授权访客统一返回 404 而非 403，不区分「不存在」与「无权」。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [用户手册：学位路径](../USER_MANUAL.md)
- [后台手册：学位管理](../ADMIN_MANUAL.md)
- [术语表](../GLOSSARY.md)

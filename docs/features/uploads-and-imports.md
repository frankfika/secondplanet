# 上传与课程导入 · Uploads & Imports

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/uploads/` · `apps/api/src/modules/url-import/` · `apps/web/src/lib/uploadsApi.ts` · `apps/web/src/features/admin/AdminCoursesPage.tsx`
>
> 一句话定位：把二进制文件安全地放进对象存储，以及把外部视频链接变成课程草稿。

---

## 1. 定位

上传域解决两件事：一是让浏览器把大文件直传对象存储（预签名 PUT），服务端只在两端各做一次校验；二是提供「课程素材从哪来」的入口——目前唯一的自动入口是 URL 导入。

上传按 `scope` 驱动：每个 scope 声明自己的角色白名单、体积上限、MIME 白名单、签名 TTL 与是否公开可读。新增一类素材只要在 `UPLOAD_SCOPES` 加一行，不用改 controller（`apps/api/src/modules/uploads/uploads.config.ts:71`）。

私有与公开是这条链路上最重要的分叉：`publicRead=false` 的 scope 把对象放在 `<prefix>/<refId>/<userId>/` 路径下，下载必须由服务端签发临时 URL，不存在可直接猜的公开地址。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 无 | 上传、导入课程 |
| 学员 | 传自己的报名附件、作品附件、作品视频、头像 | 传课程视频、课程封面、评委头像 |
| 讲师 | 同学员 | 同上 |
| 管理员 | 全部 12 个 scope | — |
| 系统 | 私有 scope 必须带 `refId`；下载私有附件时校验归属 | — |

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 预签名上传 | `sign` → 浏览器 PUT → `complete`，服务端写回业务字段（`apps/api/src/modules/uploads/uploads.controller.ts:33`） | 已上线 |
| 12 个上传 scope | 课程内容 3 个、学位 1 个、黑客松 5 个、用户 1 个、私有附件 2 个（`apps/api/src/modules/uploads/uploads.config.ts:71`） | 已上线 |
| 上传后校验 | 以对象存储返回的 size / contentType 为准，不合规对象立即删除（`apps/api/src/modules/uploads/uploads.service.ts:292`） | 已上线 |
| 私有附件下载 | 报名附件与作品附件按归属签发临时 URL（`apps/api/src/modules/uploads/uploads.service.ts:459`） | 已上线 |
| URL 导入课程 | 解析 YouTube / Bilibili 链接 → 抓元数据 → AI 生成草稿 → 建课（`apps/api/src/modules/url-import/url-import.controller.ts:24`） | 已上线 |
| 批量 URL 导入 | 顺序执行、单条失败不影响其余（`apps/api/src/modules/url-import/url-import.controller.ts:68`） | 已上线 |
| 课程包（zip / base64）导入 | —— | **代码中不存在** —— 导入入口只接受单条视频链接 |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| scope 角色校验 | `user.role` 必须在 `allowedRoles` 内，否则 403 | `apps/api/src/modules/uploads/uploads.service.ts:64` |
| MIME 白名单 | 必须在 scope 的 `allowedMime` 内，否则 400 | `apps/api/src/modules/uploads/uploads.service.ts:70` |
| 体积上限 | sign 时按 `size` 校验；complete 时按对象存储实际 size 再校验一次 | `apps/api/src/modules/uploads/uploads.service.ts:76` |
| 私有 scope 必须带 refId | `publicRead=false` 且未传 `refId` → 400 | `apps/api/src/modules/uploads/uploads.service.ts:90-92` |
| 报名附件窗口校验 | `hackathon-application-file` 签发与完成时校验内部报名模式、未取消/评审/结束且未过 `registerDeadline` | `apps/api/src/modules/uploads/uploads.service.ts:167-177` |
| 作品附件窗口与审核校验 | `submission-attachment` 签发与完成时校验提交窗口 `[startDate, submissionDeadline ?? endDate]`，且非 admin 须有 `approved` 报名 | `apps/api/src/modules/uploads/uploads.service.ts:179-201` |
| key 归属校验 | 私有 scope 的 key 必须以 `<prefix>/<refId>/<userId>/` 开头，否则 403 | `apps/api/src/modules/uploads/uploads.service.ts:240-243` |
| 写回 404 兜底 | `routeWriteback` 捕获 Prisma `P2025` 记录不存在异常并统一转为 404 `NotFoundException` | `apps/api/src/modules/uploads/uploads.service.ts:343-352,451-456` |
| sign 限流 | 3 次/10 秒、60 次/分钟；complete 10 次/秒、120 次/分钟 | `apps/api/src/modules/uploads/uploads.controller.ts:34` |
| 不合规对象即删 | size / MIME 不符即删除对象并报错 | `apps/api/src/modules/uploads/uploads.service.ts:309` |
| 私有附件一致性 | key 前缀、size、MIME 三项都要与对象存储一致，并盖 `uploadedBy` | `apps/api/src/modules/uploads/uploads.service.ts:521-543` |
| 报名附件下载权限 | 本人或 admin | `apps/api/src/modules/uploads/uploads.service.ts:464` |
| 作品附件下载权限 | 作品负责人 / 上传者 / 队员 / admin | `apps/api/src/modules/uploads/uploads.service.ts:506` |
| 导入链接协议 | 只接受 http / https | `apps/api/src/modules/url-import/url-parser.ts:34` |
| 导入平台白名单 | 仅 youtube.com、youtu.be、bilibili.com、b23.tv | `apps/api/src/modules/url-import/url-parser.ts:12` |
| 出站 SSRF 防护 | 只允许访问 `www.youtube.com` / `i.ytimg.com` / `api.bilibili.com`，8 秒超时、重试 1 次 | `apps/api/src/modules/url-import/url-import.service.ts:148` |
| 导入去重 | 按 `sourceVideoUrl` 命中已有课程则返回 `duplicate`，不重复建课 | `apps/api/src/modules/url-import/url-import.controller.ts:27` |
| 导入限流 | 单条 `2 次/秒` + `10 次/分钟`；批量 `2 次/秒` + `5 次/分钟`（`@Throttle({ short, medium })`） | `apps/api/src/modules/url-import/url-import.controller.ts:23,67` |

### Scope 矩阵与配额

| scope | 允许角色 | 上限 | 可读性 |
| --- | --- | --- | --- |
| `lesson-video` | admin | 500 MB | 公开 |
| `resource` | admin | 100 MB | 公开 |
| `course-thumbnail` / `degree-thumbnail` | admin | 5 MB | 公开 |
| `hackathon-banner` / `hackathon-portrait-banner` | admin | 8 MB | 公开 |
| `hackathon-judge-avatar` / `hackathon-sponsor-logo` | admin | 3 MB | 公开 |
| `submission-video` | 学员 / 讲师 / admin | 200 MB | 公开 |
| `user-avatar` | 学员 / 讲师 / admin | 2 MB | 公开 |
| `hackathon-application-file` | 学员 / 讲师 / admin | 20 MB | **私有** |
| `submission-attachment` | 学员 / 讲师 / admin | 50 MB | **私有** |

> 配额只到「单文件体积 + 签名频次」这一层，代码里**没有**按用户累计的存储配额或文件数配额。

## 5. 用户旅程

1. 管理员在 `/admin/courses` 编辑课时 → 选择视频 → 前端调 `POST /api/v1/uploads/sign` 拿 `uploadUrl`（`apps/web/src/lib/uploadsApi.ts:67`）。
2. 浏览器用 XHR 直传对象存储，进度条实时更新（`apps/web/src/lib/uploadsApi.ts:118`）。
3. 上传完成后调 `POST /api/v1/uploads/complete` → 服务端核对对象并把 `publicUrl` 写回 `lesson.videoUrl`（`apps/api/src/modules/uploads/uploads.service.ts:368-375`）。
4. 学员在黑客松报名页遇到 file 题 → 先走同样的预签名流程（scope = `hackathon-application-file`，refId = 活动 ID），再把返回的 `key` 作为答案提交。
5. 管理员导入课程：`/admin/courses` 粘贴 YouTube / Bilibili 链接 → 单条导入或批量导入（`apps/web/src/features/admin/AdminCoursesPage.tsx:152`）。

失败/降级态：sign 被限流时提示稍后重试；complete 发现对象不存在时提示「前端可能未完成 PUT」；文件超限或类型不符时对象被删除并重新选择；批量导入中单条失败只在结果里标记 `failed`，其余继续。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/uploads/sign` | 登录 | 申请预签名 PUT URL（返回 uploadUrl / key / expiresIn / scope） |
| POST | `/api/v1/uploads/complete` | 登录 | 确认上传并写回目标字段 |
| POST | `/api/v1/courses/import-from-url` | admin | 单条 URL 导入课程 |
| POST | `/api/v1/courses/import-batch-from-urls` | admin | 批量 URL 导入课程 |

## 7. 数据模型

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `courses.sourceVideoUrl` / `sourcePlatform` | 规范化后的链接、`youtube` / `bilibili` | 导入去重与来源标记 |
| `hackathon_registrations.answers` | JSON，含 file 题的 `key` / `name` / `size` / `mimeType` / `uploadedBy` | 报名附件引用 |
| `submissions.attachments` | JSON 数组，同上结构 | 作品附件引用 |
| `lessons.videoUrl` / `resources.url` / `courses.thumbnail` | 公开可读的对象 URL | 上传写回目标列 |

## 8. 边界与当前限制

- **URL 导入没有 zip / base64 课程包入口**：代码里不存在压缩包或 base64 课程文件解析路径，`base64` 只用于游标编码与令牌生成，`zip` 只出现在上传 MIME 白名单里。导入只支持 YouTube / Bilibili 的单条视频链接（`apps/api/src/modules/url-import/url-parser.ts:26`）。
- **`importMany` 是死代码**：`apps/api/src/modules/url-import/url-import.service.ts:78` 的 `importMany` 没有任何调用方；批量接口走的是 controller 里的内联顺序循环（`apps/api/src/modules/url-import/url-import.controller.ts:78`）。两者语义也不同——`importMany` 只验证「抓取成功」并返回 `created`，**不建课**；真正建课的是 controller 的内联循环。
- 导入是串行的：批量接口逐条 await，受上游 API 配额与 8 秒超时影响，长列表会明显变慢（`apps/api/src/modules/url-import/url-import.service.ts:24`）。
- 抓到的描述直接喂给 AI 生成课程草稿，描述被截到 500 字、标题被截到 200 字（`apps/api/src/modules/url-import/url-import.service.ts:67`）。
- YouTube 只走 oEmbed 接口，**拿不到简介**，`description` 恒为空串（`apps/api/src/modules/url-import/url-import.service.ts:105`）。
- 没有按用户累计的存储配额、文件数配额与对象清理策略；不合规对象只在 complete 阶段被删。
- `resource` scope 的 complete 不写库，URL 由前端在建资源时随表单提交（`apps/api/src/modules/uploads/uploads.service.ts:376-381`）。
- 私有 scope 的对象路径含 `refId`，意味着黑客松活动 ID 会出现在对象 key 里。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [后台手册：课程管理](../ADMIN_MANUAL.md)
- [术语表](../GLOSSARY.md)

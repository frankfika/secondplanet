# 学习与拿证 · Learning & Certificate

> 角色：学员（已报名）· 入口：`/dashboard` · 目标：学完一门课并拿到可对外出示的证书

---

## 旅程概览

从「我的学习」进三栏工作台，边看边记边问，标记完成后由后端判定课程完成并签发证书，最后从证书页下载并对外验证。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 学习首页 | `/dashboard`（`apps/web/src/router.tsx:180,187`） | `GET /api/v1/learning-home`（`apps/api/src/modules/learning-home/learning-home.controller.ts:13`） |
| 2. 三栏工作台 | `/dashboard/learning/:courseId/lessons/:lessonId`（`apps/web/src/router.tsx:189`） | `GET /api/v1/courses/:id` + `GET /api/v1/progress/me` |
| 3. 续播 | 同上，切换课时自动触发 | `GET /api/v1/learning-events/me/lessons/:lessonId/position`（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:613`） |
| 4. 标记完成 | 中栏底部「标记完成」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:919`） | `POST /api/v1/progress/lessons/:id/complete`（`apps/api/src/modules/progress/progress.service.ts:86`） |
| 5. AI 助教 | 右栏输入框（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1236`） | 会话 + 流式回答，RAG 引用 `[[src:TYPE:ID:TITLE:URL]]`（`apps/api/src/modules/chat/chat.service.ts:24`） |
| 6. 发证 | 完成响应里带 `certificate`（`apps/api/src/modules/progress/progress.service.ts:216`） | `issueCertificate`（`apps/api/src/modules/certificates/certificates.service.ts:149`） |
| 7. 证书与验证 | `/dashboard/certificates`（`apps/web/src/router.tsx:174`） | `GET /api/v1/certificates`（**没有 `/certificates/me` 子路由** —— 我的证书列表就是根路由 `GET /api/v1/certificates`，带 `JwtAuthGuard`，`apps/api/src/modules/certificates/certificates.controller.ts:36-45`；前端调用见 `apps/web/src/lib/certificatesApi.ts:17`）；公开页 `/verify/:serial`（`apps/web/src/router.tsx:177`） |

## 1. 学习首页：从哪儿接着学

**用户目标**：找到上次学到哪儿。

**操作步骤**：1) 进 `/dashboard`，标题「我的学习」、副标题「继续上次的思考。」（`apps/web/src/features/dashboard/MyLearningHomePage.tsx:32`）。2) 卡片按 `continueHref` 混排平台课程与 AI 自建课程（`apps/web/src/features/dashboard/MyLearningHomePage.tsx:83`）。3) 点卡片进续播地址：平台课程进 `/dashboard/learning/{courseId}/{nextLessonId}`（`apps/api/src/modules/learning-home/learning-home.service.ts:114`）。

**用户看到什么**：卡片有「平台课程」/「AI 自建课程」标签、进度条与百分比（`apps/web/src/features/dashboard/MyLearningHomePage.tsx:107`）。

**背后发生**：`GET /api/v1/learning-home` 按最近访问排序合并两类课程，游标分页每页 20 条（`apps/api/src/modules/learning-home/learning-home.service.ts:122`）。

**失败/降级态**：加载失败渲染「学习记录暂时无法加载」+「重新加载」（`apps/web/src/features/dashboard/MyLearningHomePage.tsx:56`）；空态「还没有进行中的学习」+「浏览课程」入口（`apps/web/src/features/dashboard/MyLearningHomePage.tsx:64`）。

## 2. 三栏工作台

**用户目标**：一边看视频，一边看大纲，一边问问题。

**操作步骤**：1) 进 `/dashboard/learning/:courseId/lessons/:lessonId`。2) 布局 `grid-cols-[300px_minmax(0,1fr)_360px]`，左大纲、中内容、右 AI 助教（`apps/web/src/features/dashboard/components/LearningWorkspace.tsx:24`）。3) 中栏底部有「上一节」「标记完成」「下一节」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:902`）。4) 窄屏折叠为三个 tab（`apps/web/src/features/dashboard/components/LearningWorkspace.tsx:23`）。

**用户看到什么**：大纲顶部「共 N 个模块 · X / Y 课时已完成」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:211`）；已完成课时带绿勾「已完成」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:802`）。

**背后发生**：进度来自 `GET /api/v1/progress/me`（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1320`）；播放事件每 5 秒 push、30 秒批量 flush 到 `/api/v1/learning-events/batch`（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:586`）。**免费 / 公益课还有一条隐式开通路径**：进入学习时 `courseAccess.assertCanLearn` 发现课是 free / charity，就在一个事务里 upsert 报名行（`source: 'direct'`）并写一条 `direct` 授权 —— 学员即使没点过「立即报名」也能直接进工作台（`apps/api/src/common/course-access/course-access-policy.service.ts:88-117`）。

**失败/降级态**：课时被隐藏或章节已删 → 完成接口 404 `Lesson not found`（`apps/api/src/modules/progress/progress.service.ts:115`）；无访问权 → 详情接口 404。

## 3. 续播

**用户目标**：接着上次的位置看。

**操作步骤**：1) 切到某课时，组件先拉该课时最近一次 `positionSec`（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:613`）。2) 位置 > 5 秒时 toast「已从 M:SS 继续」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:619`）。3) 直链 `<video>`（mp4/webm）用 `seek` 定位；YouTube iframe 在 URL 加 `start=`（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:138`）。

**用户看到什么**：绿色 toast「已从 3:24 继续」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:619`）。

**背后发生**：`GET /api/v1/learning-events/me/lessons/:lessonId/position` 取最近一条带 `positionSec` 的事件，无记录返回 `null`（`apps/api/src/modules/learning-events/learning-events.service.ts:71`）。

**失败/降级态**：续播探测失败被静默吞掉，不影响主流程（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:623`）；位置 ≤ 5 秒或接近结尾（≥ duration×0.95）不当作续播（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:139`）。

## 4. 标记完成

**用户目标**：把这一节点掉。

**操作步骤**：1) 点「标记完成」，或视频播到 90% 自动触发（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:693`）。2) 前端 `POST /api/v1/progress/lessons/:id/complete`。3) 响应带 `pointsAwarded`、`newlyUnlockedBadges`、`certificate`、`courseJustCompleted`。

**用户看到什么**：按钮三态「标记完成」/「提交中…」/「已完成」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:919`）；课程刚完成弹祝贺卡片（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1404`）；成功后推通知「课程完成，证书已签发」（`apps/api/src/modules/progress/progress.service.ts:227`）。

**背后发生**：服务端在事务内 upsert `progressRecord` 并发积分（首次完成 +10 分）（`apps/api/src/modules/progress/progress.service.ts:153`）。自动完成阈值 `AUTO_COMPLETE_RATIO = 0.9` 是前端纯函数（`apps/web/src/lib/videoProgress.ts:10`）。课程完成时触发学位证书重算（`apps/api/src/modules/progress/progress.service.ts:237`）。

**失败/降级态**：完成请求失败 toast 显示服务端 message，兜底「标记课时完成失败,请重试」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1439`）。

## 5. AI 助教与引用

**用户目标**：就当前课时提问，并知道答案来自哪里。

**操作步骤**：1) 右栏输入框占位「基于当前课程提问…」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1238`）。2) 发送后流式接收，期间显示「正在检索当前课程资料…」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:965`）。3) 回答下方渲染 RAG 来源徽标，每个指向课程/课时 URL（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:972`）。

**用户看到什么**：来源徽标带书图标 + 标题 + 外链箭头；底部固定提示「AI 回答可能有误，请以课程资料与官方文档为准」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1245`）。

**背后发生**：服务端用正则 `[[src:TYPE:ID:TITLE:URL]]` 解析模型自报引用（`apps/api/src/modules/chat/chat.service.ts:24`），只信任 RAG 命中的条目，最多 3 条，输出文本里残留的标记会被剥除（`apps/api/src/modules/chat/chat.service.ts:590`、`apps/api/src/modules/chat/chat.service.ts:602`）。保留字段只有 `{type, id, title, url}`（`apps/api/src/modules/chat/rag.service.ts:9`）。

**失败/降级态**：AI 闸门关闭时输入框禁用，占位改「AI 助教暂未启用（平台 AI 已临时关闭）」或「AI 助教暂未启用」（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1239`）；发送前再判一次 `chatEnabled`，不发请求（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1051`）；切课时中止进行中的流，partial 落库不烧 token（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1030`）。

## 6. 发证

**用户目标**：拿到证书。

**操作步骤**：1) 课程进度 100% 时服务端自动签发课程证书（`apps/api/src/modules/progress/progress.service.ts:216`），标题为课程名加「课程完成证书」（同文件 `:220`）。2) 学位证书在学位内全部课程完成时签发（`apps/api/src/modules/progress/progress.service.ts:293`）。

**用户看到什么**：通知标题「课程完成，证书已签发」，链接指向 `/dashboard/certificates/{id}`（`apps/api/src/modules/progress/progress.service.ts:232`）。

**背后发生**：签发幂等键是 `(userId, type, refId)`，已撤销的证书同样占位不补发（`apps/api/src/modules/certificates/certificates.service.ts:163`）。私有课与非公开课不发正式证书（`apps/api/src/modules/certificates/certificates.service.ts:156`）。

**失败/降级态**：证书签发失败不影响标完成主流程——前端捕获后仍展示完成卡片，证书数按 0 渲染（`apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1433`）。

## 7. 证书页：下载与公开验证

**用户目标**：拿走证书，给别人核验。

**操作步骤**：1) 进 `/dashboard/certificates`，看总证书数与分类页签（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:117`）。2) 卡片点「下载」得到 `.svg` 文件（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:285`）。3) 点「验证」进 `/verify/{serial}`（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:291`）。4) 详情页另有「下载 PDF」「复制验证链接」「公开验证」（`apps/web/src/features/dashboard/certificates/CertificateDetailPage.tsx:216`）。

**用户看到什么**：列表页下载完成 toast「证书已下载」（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:103`）；详情页的「下载 PDF」实际调 `window.print()`，提示「正在准备打印对话框,选择"另存为 PDF"即可保存」（`apps/web/src/features/dashboard/certificates/CertificateDetailPage.tsx:47`）；被撤销的证书显示「⚠️ 此证书已被撤销 (时间)」（`apps/web/src/features/dashboard/certificates/CertificateDetailPage.tsx:211`）。

**背后发生**：列表页下载的是前端拼的 SVG 字符串，文件名 `{serial}.svg`（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:98`），SVG 内嵌验证地址（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:93`）。公开验证页匿名可访问（`apps/web/src/router.tsx:177`）。

**失败/降级态**：列表页空态「还没有证书」，描述「完成课程或学位后, 证书会自动签发到这里」（`apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:160`）；复制链接失败 toast「复制失败,请手动选择链接」（`apps/web/src/features/dashboard/certificates/CertificateDetailPage.tsx:61`）；公开验证页见[游客浏览与转化](./visitor-browsing.md)第 5 阶段。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 后端不校验播放进度 | 规则可信度 | `apps/web/src/lib/videoProgress.ts:10` | 90% 阈值只在 web 侧；`POST /progress/lessons/:id/complete` 对任何有访问权的登录用户接受，无法区分「看完」与「直接调接口」 |
| AI 助教引用没有时间戳锚点 | 信息缺口 | `apps/api/src/modules/chat/chat.service.ts:24` | `[[src:TYPE:ID:TITLE:URL]]` 只有四段，服务端只留 `{type,id,title,url}`；能定位到秒的只有学员自己的笔记 `notes.positionSec` |
| 证书列表页下载的是 `.svg` 不是 PDF | 交付物格式 | `apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:98` | 列表页「下载」得到 `{serial}.svg`；只有详情页有「下载 PDF」，且它走浏览器打印对话框，不是真正的 PDF 生成 |
| 完成卡在证书接口失败时静默按 0 渲染 | 降级 | `apps/web/src/features/dashboard/PlatformLearningContainer.tsx:1433` | 证书接口失败时静默按 0 张渲染，用户看不到「证书没签出来」的提示 |
| 自动完成只对直链视频生效 | 功能覆盖 | `apps/web/src/features/dashboard/PlatformLearningContainer.tsx:689` | iframe / YouTube 路径不发 time 事件，90% 自动完成不触发，只能手点「标记完成」 |
| 续播位置对 iframe 只加 `start=` 参数 | 精度 | `apps/web/src/features/dashboard/PlatformLearningContainer.tsx:138` | 位置 ≤5 秒或 ≥95% 时不加 `start=`，接近结尾的续播会被推回原位 |
| 积分与徽章发放路径不一致 | 一致性 | `apps/api/src/modules/progress/progress.service.ts:174-176` | 课时完成路径 await 徽章，失败会让整个完成请求 500；实践与报名路径是 fire-and-forget（失败记 error 日志不回滚：`practices.service.ts:239-246`、`enrollments.service.ts:83-89`） |
| 实践项目的 `projectUrl` 在出口被清空 | 交付缺口 | `apps/api/src/modules/practices/practices.service.ts:28` | 前端拿不到外部任务链接；实践只有「提交链接 + 备注」，没有评分环节 |
| 证书被撤销后不补发 | 幂等副作用 | `apps/api/src/modules/certificates/certificates.service.ts:163` | 已撤销证书仍占着 `(userId,type,refId)` 唯一位，管理员撤销后学员重学完拿不回证书 |

## 相关文档

- 功能域：[学习工作台](../features/learning-workspace.md)
- 功能域：[学位与访问](../features/degrees-and-access.md)
- 旅程：[选课报名与付费](./student-enrollment-and-payment.md)
- 旅程：[游客浏览与转化](./visitor-browsing.md)

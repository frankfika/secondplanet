# 游客浏览与转化 · Visitor Browsing & Conversion

> 角色：游客（未登录）· 入口：`/` · 目标：找到值得学的课，并落到「登录」或「联系顾问购买」

---

## 旅程概览

游客可以完整浏览公开内容，但任何「转化」动作都被挡在两道门前：学习类 CTA 一律先要求登录，付费课的成交路径是「联系顾问购买」而非自助支付。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 落地首页 | `/`（`apps/web/src/router.tsx:101`） | `GET /api/v1/courses?sort=popular`（`apps/web/src/features/home/HomePage.tsx:422`） |
| 2. 浏览课程列表 | `/courses`（`apps/web/src/router.tsx:102`） | `GET /api/v1/courses?search=&sort=`（`apps/web/src/features/courses/CourseListPage.tsx:178`） |
| 3. 打开课程详情 | `/courses/:id`（`apps/web/src/router.tsx:103`，`apps/web/src/features/courses/CourseDetailPage.tsx:472`） | `GET /api/v1/courses/:id`（`apps/api/src/modules/courses/courses.controller.ts:51`） |
| 4. 全站搜索 | `/search?q=`（`apps/web/src/router.tsx:113`，`apps/web/src/routes/SearchPage.tsx:85`） | 4 个端点并行 `Promise.allSettled`（`apps/web/src/lib/searchApi.ts:165`） |
| 5. 付费课 CTA | `PurchaseModal`（`apps/web/src/features/degrees/PurchaseModal.tsx:146`） | `POST /api/v1/enterprise/inquiries`（`apps/api/src/modules/enterprise/enterprise.controller.ts:25`） |
| 6. 登录后回跳 | `/auth/login?from=`（`apps/web/src/features/auth/LoginPage.tsx:44`） | `POST /api/v1/auth/login`（`apps/api/src/modules/auth/auth.controller.ts:112`） |

## 1. 首页落地

**用户目标**：知道这个平台卖什么，点一下能看到什么。

**操作步骤**：1) 打开 `/`，公共 header / footer 由 `Layout` 提供（`apps/web/src/router.tsx:98`）。2) 「课程」区块点「全部」跳 `/courses`（`apps/web/src/features/home/HomePage.tsx:443`），「黑客松」区块点「全部」跳 `/hackathons`（`apps/web/src/features/home/HomePage.tsx:381`）。3) 课程卡片点封面进 `/courses/:id`（`apps/web/src/features/home/HomePage.tsx:473`）。

**用户看到什么**：Hero 主标题「黑客松 · 限时共创 · 拿票开干」（`apps/web/src/features/home/HomePage.tsx:378`）、「课程 · 体系化 AI 工程实战课」（`apps/web/src/features/home/HomePage.tsx:440`）；卡片显示讲师名、时长、价格标签（免费 / 公益 / ¥金额，`apps/web/src/features/courses/CourseListPage.tsx:583`）。

**背后发生**：`GET /api/v1/courses?sort=popular` 拉 6 条课程，接口公开，游客不需要 token。

**失败/降级态**：列表接口挂掉时走 `isError` 分支（`apps/web/src/features/home/HomePage.tsx:419`）；footer 的「AI 定制课」入口由 `aiCoursesEnabled` 开关控制，关闭时不渲染（`apps/web/src/components/Layout.tsx:86`）。

## 2. 课程列表与筛选

**用户目标**：按价格、难度、时长、标签缩小范围。

**操作步骤**：1) 进 `/courses`，顶栏输入关键词，300ms 防抖后同步到 URL `?search=`（`apps/web/src/features/courses/CourseListPage.tsx:160`）。2) 多选筛选（收费类型 / 难度 / 时长 / 标签 / 讲师 / 评分）在浏览器端对已拉结果二次过滤（`apps/web/src/features/courses/CourseListPage.tsx:184`）。3) 排序交给后端（`apps/web/src/features/courses/CourseListPage.tsx:176`）。4) 每页 24 条客户端分页（`apps/web/src/features/courses/CourseListPage.tsx:209`）。

**用户看到什么**：空态「没找到「{query}」相关课程」/「没有匹配的课程」，副文案「试试调整筛选条件,或清空后重新搜索」+「清除筛选」（`apps/web/src/features/courses/CourseListPage.tsx:531`）。

**背后发生**：一次 `GET /api/v1/courses` 返回全部匹配项，筛选不再发请求。后端公开列表强制叠加 `PUBLIC_COURSE_WHERE`（published + public），草稿与归档课程不会被漏出（`apps/api/src/modules/courses/courses.service.ts:134`）。搜索命中标题、描述、讲师（`apps/api/src/modules/courses/courses.service.ts:137`）。

**失败/降级态**：接口异常走 `QueryErrorState` + 重试按钮（`apps/web/src/features/courses/CourseListPage.tsx:517`）；筛选摘要区显示「课程服务暂时不可用，请稍后重试」（`apps/web/src/features/courses/CourseListPage.tsx:260`）。

## 3. 课程详情：只读边界

**用户目标**：判断这门课值不值得学，能免费试看多少。

**操作步骤**：1) 进 `/courses/:id`。2) 首屏主按钮按登录态分三种（`apps/web/src/features/courses/CourseDetailPage.tsx:500`）：已报名 → 「已报名，立即学习」；`courseType=third_party` 且有 `externalUrl` → 「前往学习」开新标签（`apps/web/src/features/courses/CourseDetailPage.tsx:509`）；已登录未报名 → 「免费加入学习」/「立即购买 ¥N」打开 `PurchaseModal`（`apps/web/src/features/courses/CourseDetailPage.tsx:518`）；**未登录 → 「登录后加入课程」**（`apps/web/src/features/courses/CourseDetailPage.tsx:526`）。3) 视频区非预览课时对未解锁用户显示锁屏「报名后解锁完整课程」（`apps/web/src/features/courses/CourseDetailPage.tsx:650-654`），按钮为「登录后解锁」（`apps/web/src/features/courses/CourseDetailPage.tsx:669`）。4) 资源列表与实践项目区同样锁住（`apps/web/src/features/courses/CourseDetailPage.tsx:915`、`apps/web/src/features/courses/CourseDetailPage.tsx:963-967`）。

**用户看到什么**：锁屏文案「加入课程后即可观看全部视频与配套资源」；未登录 CTA 是「登录后加入课程」「登录后解锁」，不是价格按钮。

**背后发生**：详情接口对无访问权用户把非预览课时的 `videoUrl` 置空、锁定资源的 `url` 置空（`apps/api/src/modules/courses/courses.service.ts:359`）；`isUnlocked` 由 `costType` 与报名记录合成（`apps/web/src/features/courses/CourseDetailPage.tsx:185`）。评价与相似课程走公开接口（`apps/web/src/features/courses/CourseDetailPage.tsx:255`、`apps/web/src/features/courses/CourseDetailPage.tsx:264`）。

**失败/降级态**：课程不存在或未发布 → 404 `Course not found`（`apps/api/src/modules/courses/courses.service.ts:347`）。

## 4. 全站搜索

**用户目标**：一次搜到课、学位、黑客松、讲师。

**操作步骤**：1) 按 `⌘K` / `Ctrl+K` 调出 `CommandPalette`（`apps/web/src/components/Layout.tsx:135`），或访问 `/search?q=`（`apps/web/src/router.tsx:113`）。2) 结果按 `type` 分 tab，`all` 时合并（`apps/web/src/routes/SearchPage.tsx:93`）。3) 空态点「浏览全部课程」（`apps/web/src/routes/SearchPage.tsx:211`）。

**用户看到什么**：标题「搜索「{q}」」或「全站搜索」，结果数「共找到 N 条结果」；任一端点失败追加「(部分服务暂不可用)」（`apps/web/src/routes/SearchPage.tsx:127`）；零结果时「没找到相关内容」+ 建议关键词「LangChain」「RAG」「Agent」（`apps/web/src/routes/SearchPage.tsx:201`）。

**背后发生**：`searchAll` 用 `Promise.allSettled` 并行打 `/api/v1/courses`、`/api/v1/degrees`、`/api/v1/hackathons`、`/api/v1/instructors`，单端点失败降级为空数组且**不回退到 mock**（`apps/web/src/lib/searchApi.ts:165`）。

**失败/降级态**：失败端点静默变空数组，只有顶部一行提示（`apps/web/src/lib/searchApi.ts:187`）；空查询不发请求（`apps/web/src/routes/SearchPage.tsx:85`）。

## 5. 公开证书验证

**用户目标**：第三方核验一张证书的真伪。

**操作步骤**：1) 访问 `/verify/:serial`——这条路由在 `Layout` 之外、不套 `AuthGuard`，匿名可进（`apps/web/src/router.tsx:177`）。2) 页面用证书上的编号直接查询。

**用户看到什么**：标题「证书有效」或「证书无效」；无效原因分三种「该证书已被撤销, 不再有效」/「未找到该证书编号对应的记录」/「验证失败, 请检查证书编号」（`apps/web/src/features/dashboard/certificates/VerifyCertificatePage.tsx:89`）；有效时列出证书标题、持证人、类型、编号、颁发日期、完成日期。

**背后发生**：`GET /api/v1/certificates/verify/:serial`，该路由在 controller 里必须排在 `:id` 之前否则会被动态段先匹配（`apps/api/src/modules/certificates/certificates.controller.ts:47`）。

**失败/降级态**：`retry: 0`，不自动重试（`apps/web/src/features/dashboard/certificates/VerifyCertificatePage.tsx:29`）。

## 6. 付费课的转化落点

**用户目标**：买这堂课。

**操作步骤**：1) 游客点「登录后加入课程」→ 跳 `/auth/login?from=%2Fcourses%2F{id}`（`apps/web/src/features/courses/CourseDetailPage.tsx:499`），登录后回到原课程页。2) 已登录用户点「立即购买 ¥N」打开 `PurchaseModal`。3) 付费内容在生产显示提示条「在线支付尚未开放，但可以提交购买咨询，由平台顾问协助办理。」（`apps/web/src/features/degrees/PurchaseModal.tsx:217`），主按钮是「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:238`）。4) 点「联系顾问购买」→ 跳 `/enterprise?topic=购买咨询：{标题}&description=...#inquiry`（`apps/web/src/features/degrees/PurchaseModal.tsx:146`）。5) 在企业页 `#inquiry` 提交（`apps/web/src/features/enterprise/EnterprisePage.tsx:412`）。

**用户看到什么**：弹窗内「请先登录后再购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:213`）；企业页必填校验「请填写咨询主题」「请填写工作邮箱」「请填写公司名称」（`apps/web/src/features/enterprise/EnterprisePage.tsx:218`）；成功 toast「已收到您的咨询,我们会尽快联系您」（`apps/web/src/features/enterprise/EnterprisePage.tsx:227`）。

**背后发生**：`POST /api/v1/enterprise/inquiries`，公开但限流 3 次/分钟（`apps/api/src/modules/enterprise/enterprise.controller.ts:24`），咨询进入管理员的企业咨询待办（`apps/api/src/modules/enterprise/enterprise.controller.ts:31`）。

**失败/降级态**：提交失败 toast 显示服务端 message，兜底「提交失败，请稍后再试」（`apps/web/src/features/enterprise/EnterprisePage.tsx:231`）；超限流时返回 429。

## 7. 登录后回跳

**用户目标**：登录完回到刚才那堂课，而不是从头找。

**操作步骤**：1) 受保护路由被 `AuthGuard` 拦下时跳 `/auth/login?from={pathname+search+hash}`（`apps/web/src/lib/auth/AuthProvider.tsx:299`）。2) 登录页读 `location.state.from` 优先、URL `?from=` 回退，只接受以 `/` 开头且不以 `//` 开头的同源路径，否则回落 `/`（`apps/web/src/features/auth/LoginPage.tsx:44`）。3) 登录后按 `from` 跳回；`from` 为 `/` 且是 admin 时改跳 `/admin`（`apps/web/src/features/auth/LoginPage.tsx:93`）。

**用户看到什么**：登录成功 toast「登录成功」（`apps/web/src/features/auth/LoginPage.tsx:88`）。

**背后发生**：`POST /api/v1/auth/login` 下发 httpOnly refresh cookie，access token 在内存（`apps/api/src/modules/auth/auth.controller.ts:237`）。

**失败/降级态**：密码错误统一「Invalid credentials」；`passwordResetRequired` 的账号登录后被导到改密页（`apps/web/src/lib/auth/AuthProvider.tsx:302`）。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 付费课 CTA 名为「购买」，但生产没有支付通道 | 能力落差 | `apps/web/src/lib/runtimeFeatures.ts:6` | 弹窗顶部提示「在线支付尚未开放」，主按钮是「联系顾问购买」，成交靠企业咨询表单 |
| 游客在详情页看不到价格按钮 | 入口断层 | `apps/web/src/features/courses/CourseDetailPage.tsx:499` | 游客无法在详情页直接触发购买咨询，必须先注册登录 |
| 搜索结果「部分服务暂不可用」只给一行提示 | 降级不透明 | `apps/web/src/lib/searchApi.ts:187` | 失败端点静默返回空数组，用户无法区分「没有结果」与「服务挂了」 |
| 课程列表筛选在浏览器端做 | 数据一致性 | `apps/web/src/features/courses/CourseListPage.tsx:184` | 筛选只是已拉数据的子集 |
| 未报名游客的「课程解锁」文案与实际不一致 | 文案漂移 | `apps/web/src/features/courses/CourseDetailPage.tsx:631` | 锁屏写「报名后解锁完整课程」，但免费课无需付费 |
| 证书下载物是 `.svg` 而非 PDF | 交付物格式 | `apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:98` | 文件名是 `{serial}.svg`，对外发证常被要求 PDF |
| 公开课程列表无服务端分页 | 规模瓶颈 | `apps/api/src/modules/courses/courses.service.ts:120` | 接口一次性返回全部，前端再分页 |

## 相关文档

- 功能域：[课程与内容](../features/README.md)
- 功能域：[学位与访问](../features/degrees-and-access.md)
- 功能域：[订单与支付](../features/payments-and-orders.md)
- 功能域：[身份与单点登录](../features/identity-and-sso.md)
- 旅程：[选课报名与付费](./student-enrollment-and-payment.md)

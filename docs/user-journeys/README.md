# 用户旅程文档索引

> 按角色拆分的端到端路径文档。每篇讲清「用户在哪、点了什么、背后发生了什么、断了在哪」。
> 功能规格在 [`docs/features/`](../features/README.md)，这里是路径。

## 为什么要单独写旅程

功能文档回答「这个功能是什么」，旅程文档回答「一个人从头到尾会经历什么」。
后者更容易暴露断点：按钮点了没反应、跳到空白页、缺空态与错误态、权限被静默吞掉。

**读法**：每篇旅程末尾有「断点与缺口」表，标注了当前实现里真实存在的断链。
跨旅程反复出现的同一根因，说明那是系统性问题而不是单点 bug。

## 文档清单

| 角色 | 旅程 | 文档 | 关键断点 |
| --- | --- | --- | --- |
| 游客 | 浏览与转化 | [`visitor-browsing.md`](./visitor-browsing.md) | 付费课需先登录才可咨询、列表在浏览器端筛选分页 |
| 学生 | 选课报名与付费 | [`student-enrollment-and-payment.md`](./student-enrollment-and-payment.md) | 支付通道生产未开放 |
| 学生 | 学习与拿证 | [`student-learning-and-certificate.md`](./student-learning-and-certificate.md) | 后端不校验播放进度 |
| 学生 | 账号与偏好 | [`student-account-and-preferences.md`](./student-account-and-preferences.md) | 邮箱重置生产未开、SAML 未交付 |
| 学生 | AI 自建课程 | [`student-ai-self-course.md`](./student-ai-self-course.md) | 生产默认关闭 |
| 参赛者 | 黑客松参赛 | [`hackathon-participant.md`](./hackathon-participant.md) | 提交未自动绑定 `teamId`、无公开获奖榜单 |
| 讲师 | 内容发布 | [`instructor-publishing.md`](./instructor-publishing.md) | 讲师角色没有自助台面 |
| 管理员 | 黑客松运营 | [`admin-hackathon-operations.md`](./admin-hackathon-operations.md) | 非 admin 评委无独立工作台、无结果公布与公告/队伍面板 |
| 管理员 | 内容与白标 | [`admin-content-and-cms.md`](./admin-content-and-cms.md) | 白标只到文案层、生效有 5 分钟缓存延迟 |
| 企业 | 采购咨询 | [`enterprise-procurement.md`](./enterprise-procurement.md) | 没有企业角色模型 |

## 三条贯穿所有旅程的边界

1. **支付通道未在生产开放**。订单可以创建、可以查询，但支付与退款在生产环境返回
   「支付未开放」；付费课程的实际成交路径是「联系顾问购买 → 企业咨询表单 → 人工开通」。
2. **SAML 登录未完整交付**。`sso.saml` provider 已注册但没有 `createAuthorizationUrl`，
   start 恒 400，provider 列表里被过滤掉。当前可用的是邮箱密码与 Google/GitHub OAuth。
3. **AI 自建课程生产默认关闭**。能力完整存在，但需环境开关与真实 provider 通过激活门禁后才开放。

## 维护规则

- 功能变更时，先改功能域文档，再回来更新对应旅程的步骤与断点表。
- 断点被修掉时，从表里移除该行并在 CHANGELOG 记一笔，不要留着过期断点。
- 旅程步骤引用真实路由与 `file:line`，改完跑一次链接体检：
  `node scripts/check-doc-links.mjs`。

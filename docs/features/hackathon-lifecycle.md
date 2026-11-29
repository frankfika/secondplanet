# 黑客松全流程 · Hackathon Lifecycle

> 适用范围：v1.12.0 开发版。目标环境需要部署对应前端、API 和数据库迁移。

## 入口与职责

| 角色 | 入口 | 可完成的任务 |
| --- | --- | --- |
| 游客 | `/hackathons`、`/hackathons/:id` | 查找活动、阅读规则，进入登录或外部报名 |
| 参赛者 | `/hackathons/:id`、`/dashboard` | 报名、查状态、取消报名、分享推荐码、管理个人作品 |
| 管理员 | `/admin/hackathons/:id` | 编辑活动信息、报名表、作品要求、邀请设置 |
| 管理员 | `/admin/hackathons/:id/people` | 查报名与邀请、导出数据、评审作品 |

## 报名与归因

- 站内报名提交成功即生效。参赛资格检查报名是否有效，不读取历史报名审核字段。旧报名审核接口已移除。
- 报名截止默认使用活动结束时间。已结束、评审中或取消的活动关闭报名。外部报名活动将参赛者引导至外部页面，站内不统计外部报名结果或邀请积分。
- 开启邀请的站内活动显示可选推荐码。分享链接参数 `invite` 与手填推荐码使用同一个码。登录返回原活动后可继续报名。首次成功报名验证活动归属、有效性和自邀限制，记录唯一邀请归属。
- 取消及重报保留首次归因。已报名和已签到计入有效报名，已取消单列。已发积分、余额和奖励流水按实际交易记录核对。

## 作品与评审

- 参赛者在详情页创建作品，保存草稿或正式提交。活动可关闭提交、设置截止，并配置演示、仓库、视频和网盘材料的展示及必填。正式提交校验材料，草稿可暂缺这些材料。
- 新材料使用网盘 HTTP(S) 共享链接与可选提取码。报名题中的私有附件与历史作品附件保留权限校验及下载能力。
- 作品进入评审或已有评审结果后锁定编辑。后台可评审已正式提交的作品。获奖结果签发个人黑客松证书，当前没有公开排名或领奖页面。

## 常用 API

下列路径以 `/api/v1/hackathons` 为前缀。接口字段以应用实际契约为准。

| 方法与路径 | 用途 |
| --- | --- |
| GET `/`、`/:id` | 活动列表和详情 |
| POST `/:id/register`、`/:id/cancel` | 报名和取消报名。报名可携带 `inviteToken` |
| GET `/:id/registrations`、`/:id/registrations/export` | 管理员查看、导出报名名单 |
| GET `/:id/invitations/statistics` | 管理员按邀请人核对统计和明细 |
| POST `/:id/invitations` | 登录后生成分享链接 |
| GET / POST `/:id/submissions` | 读取本人作品、创建作品 |
| PATCH `/:id/submissions/:submissionId` | 修改现有作品 |
| GET `/:id/submissions/all` | 管理员查看全部作品 |
| POST `/:id/submissions/:submissionId/judge` | 有权限的管理员或活动评委记录评审结果 |

## 相关文档

- [用户手册](../USER_MANUAL.md)
- [管理员手册](../ADMIN_MANUAL.md)
- [参赛者旅程](../user-journeys/hackathon-participant.md)
- [主办方旅程](../user-journeys/admin-hackathon-operations.md)

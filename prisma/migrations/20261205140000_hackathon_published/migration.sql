-- 活动发布态：false = 已下架。
-- 后台仍可见可管理；公开列表 / 详情 / 分享页 / 邀请链接不可见，报名接口拒绝。
-- 默认 true，保持现有活动行为不变；测试活动由管理员在后台手动下架。
ALTER TABLE `hackathons` ADD COLUMN `published` BOOLEAN NOT NULL DEFAULT true;

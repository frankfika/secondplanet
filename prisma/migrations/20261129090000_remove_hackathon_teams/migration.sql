-- v1.12.0: 移除黑客松组队功能
-- teams / team_members 表整体下线，作品改回个人制（submissions.team_id 删除），
-- hackathons 的团队规模上下限字段一并移除。
--
-- 顺序约束（生产库 2026-11-29 实测，原迁移因此失败）：
--   1. submissions.team_id 上仍有外键 submissions_team_id_fkey；MySQL 不允许删除
--      被外键占用的索引/列，必须先删外键；
--   2. team_members 通过 team_members_team_id_fkey 引用 teams，必须先删子表再删父表。

-- DropForeignKey
ALTER TABLE `submissions` DROP FOREIGN KEY `submissions_team_id_fkey`;

-- DropIndex
DROP INDEX `submissions_team_id_idx` ON `submissions`;

-- AlterTable
ALTER TABLE `submissions` DROP COLUMN `team_id`;

-- AlterTable
ALTER TABLE `hackathons` DROP COLUMN `max_team_size`;
ALTER TABLE `hackathons` DROP COLUMN `min_team_size`;

-- DropTable
DROP TABLE `team_members`;

-- DropTable
DROP TABLE `teams`;

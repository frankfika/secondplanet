-- v1.12.0: 移除黑客松组队功能
-- teams / team_members 表整体下线，作品改回个人制（submissions.team_id 删除），
-- hackathons 的团队规模上下限字段一并移除。

-- DropIndex
DROP INDEX `submissions_team_id_idx` ON `submissions`;

-- DropForeignKey 已由 reconcile 迁移转为普通索引，无残留外键

-- AlterTable
ALTER TABLE `submissions` DROP COLUMN `team_id`;

-- AlterTable
ALTER TABLE `hackathons` DROP COLUMN `max_team_size`;
ALTER TABLE `hackathons` DROP COLUMN `min_team_size`;

-- DropTable
DROP TABLE `team_members`;

-- DropTable
DROP TABLE `teams`;

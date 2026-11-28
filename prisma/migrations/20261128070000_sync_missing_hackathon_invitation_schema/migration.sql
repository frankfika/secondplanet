-- 补齐 schema.prisma 与迁移历史之间的漂移（此前只改了 schema，没有写迁移）。
--
-- 背景：commit 9d559d0（2026-11-27 黑客松 3:4 海报体系）给 hackathons 加了
-- 邀请与海报相关的列，并在 schema.prisma 里新增了 HackathonInvitation 模型，
-- 但没有生成对应的迁移文件。结果是：
--   - 生产库没有这些列，也没有 hackathon_invitations 表
--   - 应用代码一旦读写邀请 / 海报字段就会 500（Unknown column / table doesn't exist）
--   - `prisma migrate diff --from-migrations --to-schema-datamodel` 会持续报漂移
--
-- 本迁移把 schema.prisma 的这部分变更补进数据库，使两者一致。
-- 全部为加法/扩容变更，不删除任何数据：
--   - hackathons 新增 7 列，均带默认值
--   - point_transactions.ref_type 枚举新增 'hackathon_invite'（旧值全部保留）
--   - quick_prompts.emoji 默认值 '?' → '💡'
--   - 新建 hackathon_invitations 表 + 3 个外键
--
-- 校验方式：prisma migrate diff --from-migrations prisma/migrations \
--            --to-schema-datamodel prisma/schema.prisma --exit-code
-- 应用本迁移后该命令应返回 0。
--
-- 已知假阳性：应用后 `prisma migrate diff` 仍会报
--   quick_prompts.emoji (default changed from "?" to "💡")
-- 这是 MySQL 8 的 information_schema 用 utf8mb3 存 COLUMN_DEFAULT 造成的读取假象
-- （4 字节 emoji 无法用 utf8mb3 表示，读回来变成 '?'），不是真实的 schema 漂移。
-- 实测：SHOW CREATE TABLE quick_prompts 显示 DEFAULT 0xF09F92A1；
--       插入一行后 emoji 的十六进制为 F09F92A1，与 schema.prisma 一致。
--       只有这一条是假阳性，其余差异均已由本迁移消除。

-- AlterTable
ALTER TABLE `hackathons` ADD COLUMN `allow_invitations` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `invite_reward_enabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `invite_reward_max_count` INTEGER NULL,
    ADD COLUMN `invite_reward_points` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `invite_reward_text` TEXT NULL,
    ADD COLUMN `portrait_banner_url` TEXT NULL,
    ADD COLUMN `tagline` VARCHAR(200) NULL;

-- AlterTable
ALTER TABLE `point_transactions` MODIFY `ref_type` ENUM('lesson', 'practice', 'badge', 'enrollment', 'hackathon_invite') NULL;

-- AlterTable
ALTER TABLE `quick_prompts` MODIFY `emoji` VARCHAR(191) NOT NULL DEFAULT '💡';

-- CreateTable
CREATE TABLE `hackathon_invitations` (
    `id` VARCHAR(191) NOT NULL,
    `hackathon_id` VARCHAR(191) NOT NULL,
    `inviter_id` VARCHAR(191) NOT NULL,
    `invitee_email` VARCHAR(191) NULL,
    `invitee_name` VARCHAR(191) NULL,
    `invitee_user_id` VARCHAR(191) NULL,
    `token` VARCHAR(191) NOT NULL,
    `message` TEXT NULL,
    `status` ENUM('pending', 'accepted', 'revoked') NOT NULL DEFAULT 'pending',
    `reward_points_awarded` INTEGER NOT NULL DEFAULT 0,
    `rewarded_at` DATETIME(3) NULL,
    `accepted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `hackathon_invitations_token_key`(`token`),
    INDEX `hackathon_invitations_hackathon_id_inviter_id_idx`(`hackathon_id`, `inviter_id`),
    INDEX `hackathon_invitations_invitee_email_status_idx`(`invitee_email`, `status`),
    INDEX `hackathon_invitations_invitee_user_id_status_idx`(`invitee_user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `hackathon_invitations` ADD CONSTRAINT `hackathon_invitations_hackathon_id_fkey` FOREIGN KEY (`hackathon_id`) REFERENCES `hackathons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hackathon_invitations` ADD CONSTRAINT `hackathon_invitations_inviter_id_fkey` FOREIGN KEY (`inviter_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hackathon_invitations` ADD CONSTRAINT `hackathon_invitations_invitee_user_id_fkey` FOREIGN KEY (`invitee_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

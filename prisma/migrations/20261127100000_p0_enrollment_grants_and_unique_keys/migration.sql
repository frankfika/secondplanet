-- ============================================================================
-- P0-1 报名授权来源表(enrollment_grants)
--   报名行(Enrollment)只表达"能不能访问", 授权来源单独记账:
--     order  授权: ref_id = 订单 id   → 退款只撤销这一条
--     degree 授权: ref_id = 学位 id   → 学位移除课程 / 学位退款撤销这一条
--     direct 授权: ref_id = ''        → 免费课 / 管理员直授, 不受订单退款影响
--   访问权 = 至少一条未撤销授权(revoked_at IS NULL)。
-- P0-2 certificates 加 (user_id, type, ref_id) 唯一约束(先去重再加约束)
-- P1-1 orders 加 pending_key 可空唯一列(模拟"同一内容只允许一条未终结订单")
-- ============================================================================

-- CreateTable
CREATE TABLE `enrollment_grants` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `target_type` ENUM('course', 'degree') NOT NULL,
    `target_id` VARCHAR(191) NOT NULL,
    `source` ENUM('direct', 'degree', 'hackathon', 'promotion', 'order') NOT NULL,
    `ref_id` VARCHAR(191) NOT NULL DEFAULT '',
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `eg_user_target_source_ref_key`(`user_id`, `target_type`, `target_id`, `source`, `ref_id`),
    INDEX `enrollment_grants_user_id_target_type_target_id_revoked_at_idx`(`user_id`, `target_type`, `target_id`, `revoked_at`),
    INDEX `enrollment_grants_source_ref_id_idx`(`source`, `ref_id`),
    INDEX `enrollment_grants_user_id_revoked_at_idx`(`user_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `enrollment_grants` ADD CONSTRAINT `enrollment_grants_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Backfill 0: 收集"已有订单来源"的目标, 避免后面给它们再补一条 direct 兜底
-- (direct 兜底一旦存在, 后续退款就再也撤不掉这条报名)
-- ---------------------------------------------------------------------------
CREATE TEMPORARY TABLE `tmp_grant_targets` (
    `user_id` VARCHAR(191) NOT NULL,
    `target_type` VARCHAR(191) NOT NULL,
    `target_id` VARCHAR(191) NOT NULL,
    PRIMARY KEY (`user_id`, `target_type`, `target_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT IGNORE INTO `tmp_grant_targets` (`user_id`, `target_type`, `target_id`)
SELECT DISTINCT
    o.`user_id`,
    IF(o.`type` = 'course', 'course', 'degree'),
    IF(o.`type` = 'course', o.`course_id`, o.`degree_id`)
FROM `orders` o
WHERE o.`status` IN ('paid', 'refunded')
  AND IF(o.`type` = 'course', o.`course_id`, o.`degree_id`) IS NOT NULL;

INSERT IGNORE INTO `tmp_grant_targets` (`user_id`, `target_type`, `target_id`)
SELECT DISTINCT e.`user_id`, 'course', dc.`course_id`
FROM `enrollments` e
JOIN `degree_courses` dc ON dc.`degree_id` = e.`degree_id`
WHERE e.`degree_id` IS NOT NULL
  AND e.`course_id` IS NULL
  AND e.`deleted_at` IS NULL;

-- ---------------------------------------------------------------------------
-- Backfill 1: 已支付课程订单 → order 授权(有效)
-- ---------------------------------------------------------------------------
INSERT INTO `enrollment_grants` (`id`, `user_id`, `target_type`, `target_id`, `source`, `ref_id`, `revoked_at`, `created_at`, `updated_at`)
SELECT UUID(), o.`user_id`, 'course', o.`course_id`, 'order', o.`id`,
       CASE WHEN e.`id` IS NULL THEN CURRENT_TIMESTAMP(3) ELSE e.`deleted_at` END,
       COALESCE(o.`paid_at`, o.`created_at`), CURRENT_TIMESTAMP(3)
FROM `orders` o
LEFT JOIN `enrollments` e
       ON e.`user_id` = o.`user_id` AND e.`course_id` = o.`course_id` AND e.`degree_id` IS NULL
WHERE o.`type` = 'course'
  AND o.`status` = 'paid'
  AND o.`course_id` IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM `enrollments` e2
      WHERE e2.`user_id` = o.`user_id` AND e2.`course_id` = o.`course_id` AND e2.`degree_id` IS NULL
  );

-- ---------------------------------------------------------------------------
-- Backfill 2: 已退款课程订单 → order 授权(已撤销, 留痕)
-- ---------------------------------------------------------------------------
INSERT INTO `enrollment_grants` (`id`, `user_id`, `target_type`, `target_id`, `source`, `ref_id`, `revoked_at`, `created_at`, `updated_at`)
SELECT UUID(), o.`user_id`, 'course', o.`course_id`, 'order', o.`id`,
       COALESCE(e.`deleted_at`, CURRENT_TIMESTAMP(3)),
       COALESCE(o.`paid_at`, o.`created_at`), CURRENT_TIMESTAMP(3)
FROM `orders` o
LEFT JOIN `enrollments` e
       ON e.`user_id` = o.`user_id` AND e.`course_id` = o.`course_id` AND e.`degree_id` IS NULL
WHERE o.`type` = 'course'
  AND o.`status` = 'refunded'
  AND o.`course_id` IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM `enrollments` e2
      WHERE e2.`user_id` = o.`user_id` AND e2.`course_id` = o.`course_id` AND e2.`degree_id` IS NULL
  );

-- ---------------------------------------------------------------------------
-- Backfill 3: 已支付学位订单 → 学位授权(有效)
-- ---------------------------------------------------------------------------
INSERT INTO `enrollment_grants` (`id`, `user_id`, `target_type`, `target_id`, `source`, `ref_id`, `revoked_at`, `created_at`, `updated_at`)
SELECT UUID(), o.`user_id`, 'degree', o.`degree_id`, 'order', o.`id`,
       CASE WHEN e.`id` IS NULL THEN CURRENT_TIMESTAMP(3) ELSE e.`deleted_at` END,
       COALESCE(o.`paid_at`, o.`created_at`), CURRENT_TIMESTAMP(3)
FROM `orders` o
LEFT JOIN `enrollments` e
       ON e.`user_id` = o.`user_id` AND e.`degree_id` = o.`degree_id` AND e.`course_id` IS NULL
WHERE o.`type` = 'degree'
  AND o.`status` = 'paid'
  AND o.`degree_id` IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM `enrollments` e2
      WHERE e2.`user_id` = o.`user_id` AND e2.`degree_id` = o.`degree_id` AND e2.`course_id` IS NULL
  );

-- ---------------------------------------------------------------------------
-- Backfill 4: 已退款学位订单 → 学位授权(已撤销, 留痕)
-- ---------------------------------------------------------------------------
INSERT INTO `enrollment_grants` (`id`, `user_id`, `target_type`, `target_id`, `source`, `ref_id`, `revoked_at`, `created_at`, `updated_at`)
SELECT UUID(), o.`user_id`, 'degree', o.`degree_id`, 'order', o.`id`,
       COALESCE(e.`deleted_at`, CURRENT_TIMESTAMP(3)),
       COALESCE(o.`paid_at`, o.`created_at`), CURRENT_TIMESTAMP(3)
FROM `orders` o
LEFT JOIN `enrollments` e
       ON e.`user_id` = o.`user_id` AND e.`degree_id` = o.`degree_id` AND e.`course_id` IS NULL
WHERE o.`type` = 'degree'
  AND o.`status` = 'refunded'
  AND o.`degree_id` IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM `enrollments` e2
      WHERE e2.`user_id` = o.`user_id` AND e2.`degree_id` = o.`degree_id` AND e2.`course_id` IS NULL
  );

-- ---------------------------------------------------------------------------
-- Backfill 5: 学位报名带出的课程 → degree 授权
-- ---------------------------------------------------------------------------
INSERT INTO `enrollment_grants` (`id`, `user_id`, `target_type`, `target_id`, `source`, `ref_id`, `revoked_at`, `created_at`, `updated_at`)
SELECT UUID(), e.`user_id`, 'course', dc.`course_id`, 'degree', e.`degree_id`,
       CASE WHEN c.`id` IS NULL THEN CURRENT_TIMESTAMP(3) ELSE c.`deleted_at` END,
       e.`enrolled_at`, CURRENT_TIMESTAMP(3)
FROM `enrollments` e
JOIN `degree_courses` dc ON dc.`degree_id` = e.`degree_id`
LEFT JOIN `enrollments` c
       ON c.`user_id` = e.`user_id` AND c.`course_id` = dc.`course_id` AND c.`degree_id` IS NULL
WHERE e.`degree_id` IS NOT NULL
  AND e.`course_id` IS NULL
  AND e.`deleted_at` IS NULL;

-- ---------------------------------------------------------------------------
-- Backfill 6: 其余报名(免费课 / 管理员直授 / 无订单来源) → direct 授权
-- ---------------------------------------------------------------------------
INSERT INTO `enrollment_grants` (`id`, `user_id`, `target_type`, `target_id`, `source`, `ref_id`, `revoked_at`, `created_at`, `updated_at`)
SELECT UUID(), e.`user_id`,
       IF(e.`course_id` IS NULL, 'degree', 'course'),
       IF(e.`course_id` IS NULL, e.`degree_id`, e.`course_id`),
       'direct', '', e.`deleted_at`, e.`enrolled_at`, CURRENT_TIMESTAMP(3)
FROM `enrollments` e
LEFT JOIN `tmp_grant_targets` t
       ON t.`user_id` = e.`user_id`
      AND t.`target_type` = IF(e.`course_id` IS NULL, 'degree', 'course')
      AND t.`target_id` = IF(e.`course_id` IS NULL, e.`degree_id`, e.`course_id`)
WHERE (e.`course_id` IS NOT NULL OR e.`degree_id` IS NOT NULL)
  AND t.`user_id` IS NULL;

DROP TEMPORARY TABLE `tmp_grant_targets`;

-- ---------------------------------------------------------------------------
-- 修复历史 P0-1 后果 A: 订单已退款但报名行仍然有效(付费权益没被撤销)
--   只处理"有已撤销的 order 授权 且 没有任何有效授权"的报名行,
--   其它来源(学位 / 免费直授)的访问权不受影响。
-- ---------------------------------------------------------------------------
UPDATE `enrollments` e
SET e.`deleted_at` = CURRENT_TIMESTAMP(3)
WHERE e.`deleted_at` IS NULL
  AND EXISTS (
      SELECT 1 FROM `enrollment_grants` g
      WHERE g.`user_id` = e.`user_id`
        AND g.`target_type` = IF(e.`course_id` IS NULL, 'degree', 'course')
        AND g.`target_id` = IF(e.`course_id` IS NULL, e.`degree_id`, e.`course_id`)
        AND g.`source` = 'order'
        AND g.`revoked_at` IS NOT NULL
  )
  AND NOT EXISTS (
      SELECT 1 FROM `enrollment_grants` g
      WHERE g.`user_id` = e.`user_id`
        AND g.`target_type` = IF(e.`course_id` IS NULL, 'degree', 'course')
        AND g.`target_id` = IF(e.`course_id` IS NULL, e.`degree_id`, e.`course_id`)
        AND g.`revoked_at` IS NULL
  );

-- ============================================================================
-- P0-2: certificates 去重 + (user_id, type, ref_id) 唯一约束
--   去重规则: 同一组内优先保留"未撤销"的那张, 其次保留签发最早的那张;
--   其余重复行直接删除(证书没有外键引用, 删除不会破坏其它数据)。
-- ============================================================================
DELETE c1 FROM `certificates` c1
JOIN `certificates` c2
  ON c1.`user_id` = c2.`user_id`
 AND c1.`type` = c2.`type`
 AND c1.`ref_id` = c2.`ref_id`
 AND (
      (c2.`revoked_at` IS NULL AND c1.`revoked_at` IS NOT NULL)
   OR (
        (c2.`revoked_at` IS NULL) = (c1.`revoked_at` IS NULL)
    AND (
         c2.`issued_at` < c1.`issued_at`
      OR (c2.`issued_at` = c1.`issued_at` AND c2.`id` < c1.`id`)
    )
   )
 );

-- AlterTable
ALTER TABLE `certificates` ADD UNIQUE INDEX `certificates_user_id_type_ref_id_key`(`user_id`, `type`, `ref_id`);

-- ============================================================================
-- P1-1: orders 加 pending_key(可空唯一列 = MySQL 版的"部分唯一索引")
--   只有 pending 订单写 pending_key, 订单离开 pending 状态即置 NULL
--   (MySQL 唯一索引允许多个 NULL) → 同一用户同一内容只允许一条未终结订单,
--   但可以下过任意多条已支付订单。
-- ============================================================================

-- AlterTable
ALTER TABLE `orders` ADD COLUMN `pending_key` VARCHAR(191) NULL;

-- Backfill: 先给所有 pending 订单写 key
UPDATE `orders`
SET `pending_key` = CONCAT(`user_id`, '|', `type`, '|', COALESCE(`course_id`, ''), '|', COALESCE(`degree_id`, ''))
WHERE `status` = 'pending';

-- Backfill: 同一用户同一内容存在多条 pending 时, 只保留最新一条的 key
-- (历史重复订单本身保留, 只是不再占用唯一键)
UPDATE `orders` o1
JOIN `orders` o2
  ON o1.`user_id` = o2.`user_id`
 AND o1.`type` = o2.`type`
 AND COALESCE(o1.`course_id`, '') = COALESCE(o2.`course_id`, '')
 AND COALESCE(o1.`degree_id`, '') = COALESCE(o2.`degree_id`, '')
 AND (o2.`created_at` > o1.`created_at` OR (o2.`created_at` = o1.`created_at` AND o2.`id` > o1.`id`))
SET o1.`pending_key` = NULL
WHERE o1.`status` = 'pending' AND o2.`status` = 'pending';

-- AlterTable
ALTER TABLE `orders` ADD UNIQUE INDEX `orders_pending_key_key`(`pending_key`);

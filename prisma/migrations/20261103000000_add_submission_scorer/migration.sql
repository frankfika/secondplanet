-- Record who scored a hackathon submission so scorer names can be shown.
ALTER TABLE `submissions`
  ADD COLUMN `scored_by_id` VARCHAR(191) NULL,
  ADD COLUMN `scored_at` DATETIME(3) NULL,
  ADD INDEX `submissions_scored_by_id_idx` (`scored_by_id`),
  ADD CONSTRAINT `submissions_scored_by_id_fkey`
    FOREIGN KEY (`scored_by_id`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- Add integrated registration review without changing existing participation or external URLs.
ALTER TABLE `hackathons`
  ADD COLUMN `registration_mode` ENUM('internal', 'external') NOT NULL DEFAULT 'internal',
  ADD COLUMN `registration_fields` JSON NULL;

UPDATE `hackathons`
SET `registration_mode` = 'external'
WHERE `registration_url` IS NOT NULL AND `registration_url` <> '';

ALTER TABLE `hackathon_registrations`
  ADD COLUMN `answers` JSON NULL,
  ADD COLUMN `form_snapshot` JSON NULL,
  ADD COLUMN `review_status` ENUM('pending', 'approved', 'waitlisted', 'rejected') NOT NULL DEFAULT 'pending',
  ADD COLUMN `review_note` TEXT NULL,
  ADD COLUMN `reviewed_at` DATETIME(3) NULL,
  ADD COLUMN `reviewed_by_id` VARCHAR(191) NULL,
  ADD INDEX `hackathon_registrations_review_status_idx` (`review_status`),
  ADD CONSTRAINT `hackathon_registrations_reviewed_by_id_fkey`
    FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE `hackathon_registrations`
SET `review_status` = 'approved'
WHERE `status` IN ('registered', 'checked_in');

ALTER TABLE `submissions` ADD COLUMN `attachments` JSON NULL;

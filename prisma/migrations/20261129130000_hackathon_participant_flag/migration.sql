-- 黑客松报名用户标记：users 表加布尔标记列并按历史报名记录回填
ALTER TABLE `users` ADD COLUMN `is_hackathon_participant` TINYINT(1) NOT NULL DEFAULT 0;

UPDATE `users` u
JOIN (
  SELECT DISTINCT user_id
  FROM `hackathon_registrations`
  WHERE user_id IS NOT NULL
) r ON r.user_id = u.id
SET u.`is_hackathon_participant` = 1;

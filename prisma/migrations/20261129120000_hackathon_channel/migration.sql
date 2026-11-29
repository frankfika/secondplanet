-- 黑客松渠道: open=自由报名, partner=合作黑客松
ALTER TABLE `hackathons`
  ADD COLUMN `channel` ENUM('open', 'partner') NOT NULL DEFAULT 'open';

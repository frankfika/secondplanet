/*
  Warnings:

  - The column `thumbnail` on the `courses` table will be altered from `VarChar(191)` to `Text`. The data in that column could be truncated if it exceeds 65535 bytes.
  - The column `banner_url` on the `hackathons` table will be altered from `VarChar(191)` to `Text`. The data in that column could be truncated if it exceeds 65535 bytes.

*/
-- AlterTable
ALTER TABLE `courses` MODIFY `thumbnail` TEXT NOT NULL;

-- AlterTable
ALTER TABLE `hackathons` MODIFY `banner_url` TEXT NULL;

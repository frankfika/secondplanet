-- AlterTable
ALTER TABLE `ai_usage` ADD COLUMN `job_id` VARCHAR(191) NULL,
    ADD COLUMN `latency_ms` INTEGER NULL,
    ADD COLUMN `model` VARCHAR(191) NULL,
    ADD COLUMN `project_id` VARCHAR(191) NULL,
    ADD COLUMN `provider` VARCHAR(191) NULL,
    ADD COLUMN `request_id` VARCHAR(191) NULL,
    ADD COLUMN `status` VARCHAR(191) NULL,
    ADD COLUMN `usage_estimated` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `chat_sessions` ADD COLUMN `course_id` VARCHAR(191) NULL,
    ADD COLUMN `project_id` VARCHAR(191) NULL,
    ADD COLUMN `scope` ENUM('general', 'course', 'lesson', 'project') NOT NULL DEFAULT 'general';

-- AlterTable
ALTER TABLE `courses` ADD COLUMN `origin` ENUM('platform', 'ai_personal') NOT NULL DEFAULT 'platform',
    ADD COLUMN `owner_user_id` VARCHAR(191) NULL,
    ADD COLUMN `visibility` ENUM('public', 'private', 'unlisted') NOT NULL DEFAULT 'public';

-- AlterTable
ALTER TABLE `learning_events` MODIFY `event_type` ENUM('play', 'pause', 'seek', 'complete', 'replay', 'skip', 'note', 'personal_course_created', 'personal_course_plan_ready', 'personal_course_plan_approved', 'personal_lesson_generation_started', 'personal_lesson_generation_completed', 'personal_lesson_opened', 'personal_lesson_completed', 'personal_assessment_started', 'personal_assessment_completed', 'personal_tutor_action_clicked', 'personal_next_step_clicked') NOT NULL;

-- AlterTable
ALTER TABLE `lessons` ADD COLUMN `estimated_minutes` INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN `is_hidden` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `user_ai_provider_configs` ADD COLUMN `last_verify_error` TEXT NULL,
    ADD COLUMN `verified_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `learning_projects` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NOT NULL,
    `create_request_key` VARCHAR(191) NOT NULL,
    `seed_type` ENUM('question', 'book', 'document', 'course') NOT NULL DEFAULT 'question',
    `seed_text` TEXT NOT NULL,
    `learning_goal` TEXT NULL,
    `target_level` ENUM('Beginner', 'Intermediate', 'Advanced', 'Expert') NULL,
    `available_minutes` INTEGER NULL,
    `preferences` JSON NULL,
    `plan_snapshot` JSON NULL,
    `status` ENUM('planning', 'plan_ready', 'generating_first_lesson', 'ready', 'learning', 'completed', 'failed', 'archived') NOT NULL DEFAULT 'planning',
    `current_step` VARCHAR(191) NULL,
    `progress_percent` INTEGER NOT NULL DEFAULT 0,
    `active_lesson_id` VARCHAR(191) NULL,
    `active_block_id` VARCHAR(191) NULL,
    `active_block_offset` INTEGER NULL,
    `last_accessed_at` DATETIME(3) NULL,
    `plan_version` INTEGER NOT NULL DEFAULT 0,
    `plan_approved_at` DATETIME(3) NULL,
    `last_error_code` VARCHAR(191) NULL,
    `last_error_message` TEXT NULL,
    `archived_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `learning_projects_course_id_key`(`course_id`),
    INDEX `learning_projects_user_id_status_updated_at_idx`(`user_id`, `status`, `updated_at`),
    INDEX `learning_projects_hub_cursor_idx`(`user_id`, `status`, `last_accessed_at`, `id`),
    UNIQUE INDEX `learning_projects_user_id_create_request_key_key`(`user_id`, `create_request_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_contents` (
    `id` VARCHAR(191) NOT NULL,
    `lesson_id` VARCHAR(191) NOT NULL,
    `status` ENUM('empty', 'queued', 'generating', 'ready', 'failed') NOT NULL DEFAULT 'empty',
    `schema_version` INTEGER NOT NULL DEFAULT 1,
    `version` INTEGER NOT NULL DEFAULT 1,
    `blocks` JSON NULL,
    `summary` TEXT NULL,
    `glossary` JSON NULL,
    `source_mode` VARCHAR(191) NOT NULL DEFAULT 'model_knowledge',
    `generation_note` TEXT NULL,
    `generated_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `lesson_contents_lesson_id_key`(`lesson_id`),
    INDEX `lesson_contents_status_updated_at_idx`(`status`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_variants` (
    `id` VARCHAR(191) NOT NULL,
    `project_id` VARCHAR(191) NOT NULL,
    `lesson_id` VARCHAR(191) NOT NULL,
    `lesson_content_version` INTEGER NOT NULL,
    `block_id` VARCHAR(191) NULL,
    `action` VARCHAR(191) NOT NULL,
    `content` JSON NULL,
    `job_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `lesson_variants_job_id_key`(`job_id`),
    INDEX `lesson_variants_project_id_lesson_id_lesson_content_version__idx`(`project_id`, `lesson_id`, `lesson_content_version`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_concepts` (
    `id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `order_index` INTEGER NOT NULL DEFAULT 0,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `course_concepts_course_id_order_index_idx`(`course_id`, `order_index`),
    UNIQUE INDEX `course_concepts_course_id_key_key`(`course_id`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_concepts` (
    `lesson_id` VARCHAR(191) NOT NULL,
    `concept_id` VARCHAR(191) NOT NULL,
    `order_index` INTEGER NOT NULL DEFAULT 0,

    INDEX `lesson_concepts_concept_id_idx`(`concept_id`),
    PRIMARY KEY (`lesson_id`, `concept_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learner_concept_states` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `concept_id` VARCHAR(191) NOT NULL,
    `stage` ENUM('unseen', 'learning', 'practicing', 'mastered', 'review') NOT NULL DEFAULT 'unseen',
    `score` INTEGER NOT NULL DEFAULT 0,
    `evidence_count` INTEGER NOT NULL DEFAULT 0,
    `last_evidence` JSON NULL,
    `next_review_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `learner_concept_states_user_id_stage_updated_at_idx`(`user_id`, `stage`, `updated_at`),
    UNIQUE INDEX `learner_concept_states_user_id_concept_id_key`(`user_id`, `concept_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assessments` (
    `id` VARCHAR(191) NOT NULL,
    `project_id` VARCHAR(191) NOT NULL,
    `lesson_id` VARCHAR(191) NOT NULL,
    `kind` ENUM('diagnostic', 'lesson_check', 'remediation') NOT NULL,
    `status` ENUM('generating', 'ready', 'failed') NOT NULL DEFAULT 'generating',
    `lesson_content_version` INTEGER NOT NULL,
    `schema_version` INTEGER NOT NULL DEFAULT 1,
    `questions` JSON NULL,
    `error_code` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `assessments_project_id_status_created_at_idx`(`project_id`, `status`, `created_at`),
    UNIQUE INDEX `assessments_project_id_lesson_id_kind_lesson_content_version_key`(`project_id`, `lesson_id`, `kind`, `lesson_content_version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assessment_attempts` (
    `id` VARCHAR(191) NOT NULL,
    `assessment_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `status` ENUM('pending', 'grading', 'completed', 'failed') NOT NULL DEFAULT 'pending',
    `client_submission_key` VARCHAR(191) NOT NULL,
    `answers` JSON NOT NULL,
    `grading` JSON NULL,
    `score` INTEGER NULL,
    `recommendation` JSON NULL,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `graded_at` DATETIME(3) NULL,
    `error_code` VARCHAR(191) NULL,

    INDEX `assessment_attempts_user_id_submitted_at_idx`(`user_id`, `submitted_at`),
    INDEX `assessment_attempts_assessment_id_status_submitted_at_idx`(`assessment_id`, `status`, `submitted_at`),
    UNIQUE INDEX `assessment_attempts_assessment_id_user_id_client_submission__key`(`assessment_id`, `user_id`, `client_submission_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_generation_jobs` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `project_id` VARCHAR(191) NOT NULL,
    `lesson_id` VARCHAR(191) NULL,
    `attempt_id` VARCHAR(191) NULL,
    `parent_job_id` VARCHAR(191) NULL,
    `type` ENUM('course_plan', 'lesson_content', 'lesson_variant', 'assessment_generate', 'assessment_grade') NOT NULL,
    `status` ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled') NOT NULL DEFAULT 'queued',
    `enqueue_status` ENUM('pending', 'enqueued', 'cancelled') NOT NULL DEFAULT 'pending',
    `request_key` VARCHAR(191) NOT NULL,
    `execution_no` INTEGER NOT NULL DEFAULT 1,
    `input_hash` VARCHAR(191) NOT NULL,
    `target_version` INTEGER NULL,
    `progress` INTEGER NOT NULL DEFAULT 0,
    `current_step` VARCHAR(191) NULL,
    `queue_attempts` INTEGER NOT NULL DEFAULT 0,
    `manual_retries` INTEGER NOT NULL DEFAULT 0,
    `next_enqueue_at` DATETIME(3) NULL,
    `enqueue_lease_owner` VARCHAR(191) NULL,
    `enqueue_lease_expires_at` DATETIME(3) NULL,
    `execution_lease_owner` VARCHAR(191) NULL,
    `execution_lease_expires_at` DATETIME(3) NULL,
    `heartbeat_at` DATETIME(3) NULL,
    `cancel_requested_at` DATETIME(3) NULL,
    `provider_request_started_at` DATETIME(3) NULL,
    `provider_request_deadline_at` DATETIME(3) NULL,
    `provider_request_finished_at` DATETIME(3) NULL,
    `error_code` VARCHAR(191) NULL,
    `error_message` TEXT NULL,
    `result_ref` JSON NULL,
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `ai_generation_jobs_project_id_status_created_at_idx`(`project_id`, `status`, `created_at`),
    INDEX `ai_generation_jobs_enqueue_status_next_enqueue_at_idx`(`enqueue_status`, `next_enqueue_at`),
    INDEX `ai_jobs_enqueue_lease_idx`(`enqueue_status`, `enqueue_lease_expires_at`),
    INDEX `ai_jobs_execution_lease_idx`(`status`, `execution_lease_expires_at`),
    INDEX `ai_jobs_provider_deadline_idx`(`status`, `provider_request_deadline_at`),
    INDEX `ai_generation_jobs_status_created_at_idx`(`status`, `created_at`),
    UNIQUE INDEX `ai_generation_jobs_request_key_execution_no_key`(`request_key`, `execution_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_budget_reservations` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `project_id` VARCHAR(191) NULL,
    `job_id` VARCHAR(191) NULL,
    `request_key` VARCHAR(191) NOT NULL,
    `execution_no` INTEGER NOT NULL,
    `feature` VARCHAR(191) NOT NULL,
    `provider_source` VARCHAR(191) NOT NULL,
    `period_key` VARCHAR(191) NOT NULL,
    `reserved_tokens` INTEGER NOT NULL,
    `reserved_cost` DECIMAL(12, 6) NOT NULL,
    `actual_tokens` INTEGER NULL,
    `actual_cost` DECIMAL(12, 6) NULL,
    `status` ENUM('reserved', 'settled', 'released') NOT NULL DEFAULT 'reserved',
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `settled_at` DATETIME(3) NULL,

    UNIQUE INDEX `ai_budget_reservations_job_id_key`(`job_id`),
    INDEX `ai_budget_reservations_user_id_period_key_status_idx`(`user_id`, `period_key`, `status`),
    INDEX `ai_budget_reservations_status_expires_at_idx`(`status`, `expires_at`),
    INDEX `ai_budget_provider_period_idx`(`provider_source`, `period_key`, `status`),
    INDEX `ai_budget_feature_period_idx`(`feature`, `provider_source`, `period_key`, `status`),
    UNIQUE INDEX `ai_budget_reservations_request_key_execution_no_key`(`request_key`, `execution_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_runtime_controls` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `personal_courses_disabled` BOOLEAN NOT NULL DEFAULT false,
    `disabled_reason` VARCHAR(191) NULL,
    `disabled_at` DATETIME(3) NULL,
    `platform_provider_budget_disabled` BOOLEAN NOT NULL DEFAULT false,
    `platform_budget_disabled_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `ai_runtime_controls` (`id`, `updated_at`)
VALUES (1, CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `id` = VALUES(`id`);

-- CreateIndex
CREATE INDEX `ai_usage_project_id_created_at_idx` ON `ai_usage`(`project_id`, `created_at`);

-- CreateIndex
CREATE INDEX `ai_usage_job_id_created_at_idx` ON `ai_usage`(`job_id`, `created_at`);

-- CreateIndex
CREATE INDEX `ai_usage_provider_model_created_at_idx` ON `ai_usage`(`provider`, `model`, `created_at`);

-- CreateIndex
CREATE INDEX `chat_sessions_project_id_updated_at_idx` ON `chat_sessions`(`project_id`, `updated_at`);

-- CreateIndex
CREATE INDEX `chat_sessions_course_id_updated_at_idx` ON `chat_sessions`(`course_id`, `updated_at`);

-- CreateIndex
CREATE INDEX `courses_owner_user_id_origin_created_at_idx` ON `courses`(`owner_user_id`, `origin`, `created_at`);

-- CreateIndex
CREATE INDEX `courses_visibility_status_created_at_idx` ON `courses`(`visibility`, `status`, `created_at`);

-- AddForeignKey
ALTER TABLE `courses` ADD CONSTRAINT `courses_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_projects` ADD CONSTRAINT `learning_projects_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_projects` ADD CONSTRAINT `learning_projects_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_projects` ADD CONSTRAINT `learning_projects_active_lesson_id_fkey` FOREIGN KEY (`active_lesson_id`) REFERENCES `lessons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_contents` ADD CONSTRAINT `lesson_contents_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_variants` ADD CONSTRAINT `lesson_variants_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `learning_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_variants` ADD CONSTRAINT `lesson_variants_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_variants` ADD CONSTRAINT `lesson_variants_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `ai_generation_jobs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_concepts` ADD CONSTRAINT `course_concepts_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_concepts` ADD CONSTRAINT `lesson_concepts_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lesson_concepts` ADD CONSTRAINT `lesson_concepts_concept_id_fkey` FOREIGN KEY (`concept_id`) REFERENCES `course_concepts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learner_concept_states` ADD CONSTRAINT `learner_concept_states_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learner_concept_states` ADD CONSTRAINT `learner_concept_states_concept_id_fkey` FOREIGN KEY (`concept_id`) REFERENCES `course_concepts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assessments` ADD CONSTRAINT `assessments_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `learning_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assessments` ADD CONSTRAINT `assessments_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assessment_attempts` ADD CONSTRAINT `assessment_attempts_assessment_id_fkey` FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assessment_attempts` ADD CONSTRAINT `assessment_attempts_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_generation_jobs` ADD CONSTRAINT `ai_generation_jobs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_generation_jobs` ADD CONSTRAINT `ai_generation_jobs_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `learning_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_generation_jobs` ADD CONSTRAINT `ai_generation_jobs_lesson_id_fkey` FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_generation_jobs` ADD CONSTRAINT `ai_generation_jobs_attempt_id_fkey` FOREIGN KEY (`attempt_id`) REFERENCES `assessment_attempts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_generation_jobs` ADD CONSTRAINT `ai_generation_jobs_parent_job_id_fkey` FOREIGN KEY (`parent_job_id`) REFERENCES `ai_generation_jobs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_budget_reservations` ADD CONSTRAINT `ai_budget_reservations_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_budget_reservations` ADD CONSTRAINT `ai_budget_reservations_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `learning_projects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_budget_reservations` ADD CONSTRAINT `ai_budget_reservations_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `ai_generation_jobs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chat_sessions` ADD CONSTRAINT `chat_sessions_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chat_sessions` ADD CONSTRAINT `chat_sessions_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `learning_projects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_usage` ADD CONSTRAINT `ai_usage_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `learning_projects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_usage` ADD CONSTRAINT `ai_usage_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `ai_generation_jobs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

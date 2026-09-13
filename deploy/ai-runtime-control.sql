-- AI 自建课程运行时控制（kill switch）幂等 SQL
-- 数据库：mysql --database 与 DATABASE_URL 中的库名一致
-- 表名：ai_runtime_controls（见 prisma/schema.prisma:1540 model AiRuntimeControl）
-- 行：id=1 单例（应用代码 findUniqueOrThrow({ where: { id: 1 } })）
--
-- 用法（主机上执行，**仅写一行**）：
--   mysql --defaults-file=/root/.my-ai.cnf ai_academy < deploy/ai-runtime-control.sql
--
-- 安全语义：
--   1. INSERT ... ON DUPLICATE KEY UPDATE 首次自动 seed，重复执行幂等
--   2. expectedUpdatedAt 由应用层 AiRuntimeControlService 用 updateMany + where:{updatedAt}
--      做乐观锁；本脚本绕开它——只在**没有任何人在 UI 改过**时使用
--   3. 任何手动改完都应该在 admin UI /admin/ai-course-metrics 里再点一次确认，保证审计链

-- 启用（默认）：personal_courses_disabled=0
INSERT INTO ai_runtime_controls (id, personal_courses_disabled, platform_provider_budget_disabled)
VALUES (1, 0, 0)
ON DUPLICATE KEY UPDATE
  personal_courses_disabled        = 0,
  disabled_reason                  = NULL,
  disabled_at                      = NULL,
  platform_provider_budget_disabled = 0,
  platform_budget_disabled_at      = NULL;

-- 验真
SELECT
  id,
  personal_courses_disabled        AS courses_off,
  IFNULL(disabled_reason, '')      AS reason,
  platform_provider_budget_disabled AS budget_off,
  updated_at
FROM ai_runtime_controls
WHERE id = 1;

-- 紧急停机（**谨慎**：绕开审计；推荐走 admin UI → /admin/ai-course-metrics → kill switch）：
-- UPDATE ai_runtime_controls
-- SET personal_courses_disabled = 1,
--     disabled_reason           = 'manual-incident-<YYYY-MM-DD>',
--     disabled_at               = NOW(),
--     updated_at                = NOW()
-- WHERE id = 1;

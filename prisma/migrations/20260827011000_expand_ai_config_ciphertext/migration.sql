-- Encrypted provider keys can exceed MySQL's default VARCHAR(191), especially
-- for long MiniMax credentials after AES-GCM metadata and base64 expansion.
ALTER TABLE `ai_configs`
  MODIFY `api_key_enc` TEXT NOT NULL;

-- Keep Prisma's declared type aligned with the existing user-provider table.
ALTER TABLE `user_ai_provider_configs`
  MODIFY `api_key_enc` TEXT NOT NULL;

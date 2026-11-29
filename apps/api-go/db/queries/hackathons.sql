-- name: ListHackathons :many
-- Public list. The hackathons table has NO deleted_at column; soft-delete
-- is encoded as status='cancelled' (see SoftDeleteHackathon below).
-- statusFilter: when non-empty, applied at SQL level. When empty, all rows
-- are returned and the service layer applies date-based effectiveStatus
-- inference (mirrors NestJS findAll).
SELECT * FROM hackathons
WHERE (? = '' OR status = ?)
  AND (
    ? = ''
    OR title LIKE ?
    OR description LIKE ?
    OR location LIKE ?
  )
ORDER BY start_date DESC
LIMIT ?;

-- name: ListHackathonResponseRows :many
-- API list projection in one round-trip: organizer, all aggregate counts and
-- the optional caller registration. The service still computes effectiveStatus.
SELECT
  h.id, h.title, h.description, h.banner_url, h.status, h.start_date, h.end_date,
  h.register_deadline, h.submission_deadline,
  h.location, h.rules, h.submission_requirements, h.prizes, h.registration_url,
  h.registration_label, h.organizer_id, h.created_at, h.updated_at,
  ou.id AS organizer_user_id, ou.name AS organizer_name, ou.avatar_url AS organizer_avatar_url,
  (SELECT COUNT(*) FROM hackathon_registrations hr
    WHERE hr.hackathon_id = h.id AND hr.status = 'registered' AND hr.deleted_at IS NULL) AS registration_count,
  (SELECT COUNT(*) FROM submissions s WHERE s.hackathon_id = h.id AND s.deleted_at IS NULL) AS submission_count,
  mr.id AS my_registration_id, mr.user_id AS my_registration_user_id,
  mr.status AS my_registration_status, mr.registered_at AS my_registration_registered_at,
  mr.checked_in_at AS my_registration_checked_in_at
FROM hackathons h
LEFT JOIN users ou ON ou.id = h.organizer_id
LEFT JOIN hackathon_registrations mr ON mr.hackathon_id = h.id AND mr.user_id = sqlc.arg(user_id)
WHERE (
    sqlc.arg(search) = ''
    OR h.title LIKE CONCAT('%', sqlc.arg(search), '%')
    OR h.description LIKE CONCAT('%', sqlc.arg(search), '%')
    OR h.location LIKE CONCAT('%', sqlc.arg(search), '%')
  )
ORDER BY h.start_date DESC
LIMIT ?;

-- name: GetHackathonByID :one
-- The hackathons table has NO deleted_at column. The cancelled status
-- is a real state, not a tombstone — see effectiveStatus in service.
SELECT * FROM hackathons WHERE id = ?;

-- name: GetHackathonResponseRow :one
SELECT
  h.id, h.title, h.description, h.banner_url, h.status, h.start_date, h.end_date,
  h.register_deadline, h.submission_deadline,
  h.location, h.rules, h.submission_requirements, h.prizes, h.registration_url,
  h.registration_label, h.organizer_id, h.created_at, h.updated_at,
  ou.id AS organizer_user_id, ou.name AS organizer_name, ou.avatar_url AS organizer_avatar_url,
  (SELECT COUNT(*) FROM hackathon_registrations hr
    WHERE hr.hackathon_id = h.id AND hr.status = 'registered' AND hr.deleted_at IS NULL) AS registration_count,
  (SELECT COUNT(*) FROM submissions s WHERE s.hackathon_id = h.id AND s.deleted_at IS NULL) AS submission_count,
  mr.id AS my_registration_id, mr.user_id AS my_registration_user_id,
  mr.status AS my_registration_status, mr.registered_at AS my_registration_registered_at,
  mr.checked_in_at AS my_registration_checked_in_at
FROM hackathons h
LEFT JOIN users ou ON ou.id = h.organizer_id
LEFT JOIN hackathon_registrations mr ON mr.hackathon_id = h.id AND mr.user_id = sqlc.arg(user_id)
WHERE h.id = sqlc.arg(id);

-- name: CreateHackathon :execresult
INSERT INTO hackathons
  (id, title, description, banner_url, status, start_date, end_date, register_deadline, submission_deadline, location, rules, submission_requirements, prizes, registration_url, registration_label, organizer_id, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: UpdateHackathon :execrows
-- The hackathons table has NO deleted_at column.
UPDATE hackathons
SET title = ?, description = ?, status = ?, start_date = ?, end_date = ?,
    register_deadline = ?, submission_deadline = ?,
    banner_url = ?, location = ?, rules = ?, submission_requirements = ?, prizes = ?,
    registration_url = ?, registration_label = ?, organizer_id = ?, updated_at = ?
WHERE id = ?;

-- name: DeleteHackathon :execrows
-- Hard delete. The schema has no deleted_at column, so soft-delete is
-- encoded as status='cancelled' via SoftDeleteHackathon.
DELETE FROM hackathons WHERE id = ?;

-- name: SoftDeleteHackathon :execrows
-- Mark as cancelled (the hackathons table's notion of "soft delete"
-- since there is no deleted_at column). Idempotent.
UPDATE hackathons SET status = 'cancelled', updated_at = ? WHERE id = ?;

-- name: GetRegistration :one
-- hackathon_registrations HAS a deleted_at column, so this filter is valid.
SELECT id, hackathon_id, user_id, status, registered_at, checked_in_at
FROM hackathon_registrations
WHERE hackathon_id = ? AND user_id = ? AND deleted_at IS NULL;

-- name: GetRegistrationIncludingCancelled :one
-- For my-registration endpoint: return the row even if status='cancelled'
-- so the client can render the "you cancelled" state.
SELECT id, hackathon_id, user_id, status, registered_at, checked_in_at
FROM hackathon_registrations
WHERE hackathon_id = ? AND user_id = ?;

-- name: UpsertRegistration :execresult
-- Idempotent: re-registration of a previously-cancelled user re-activates
-- (status='registered', deleted_at=NULL).
INSERT INTO hackathon_registrations
  (id, hackathon_id, user_id, status, registered_at)
VALUES (?, ?, ?, 'registered', ?)
ON DUPLICATE KEY UPDATE status = 'registered', deleted_at = NULL;

-- name: CancelRegistration :execrows
UPDATE hackathon_registrations
SET status = 'cancelled', deleted_at = ?
WHERE hackathon_id = ? AND user_id = ? AND deleted_at IS NULL;

-- name: CountRegistrationsByHackathon :one
SELECT COUNT(*) FROM hackathon_registrations
WHERE hackathon_id = ? AND status = 'registered' AND deleted_at IS NULL;

-- name: ListAnnouncements :many
-- announcements has no updated_at column (see schema).
SELECT id, hackathon_id, title, content, is_pinned, created_at
FROM announcements
WHERE hackathon_id = ?
ORDER BY is_pinned DESC, created_at DESC
LIMIT ?;

-- name: CreateAnnouncement :execresult
INSERT INTO announcements (id, hackathon_id, title, content, is_pinned, created_at)
VALUES (?, ?, ?, ?, ?, ?);

-- ============================================================================
-- T19.1 — Submissions / Judges / Sponsors (teams removed: submissions are
-- personal, owned by user_id only)
-- Schema caveats (verified against db/migrations/0001_init.sql):
--   - submissions: HAS deleted_at (soft delete). columns: ..., demo_url,
--     repo_url, video_url, status, score, feedback, submitted_at, ...
--   - judges: NO created_at, NO updated_at, NO deleted_at. columns: id,
--     hackathon_id, user_id, name, title, avatar_url, bio, order_index, role.
--   - sponsors: NO deleted_at. columns: id, hackathon_id, name, logo_url,
--     website_url, tier, order_index, created_at, updated_at.
-- ============================================================================

-- ==================== Submissions ====================

-- name: GetSubmissionByID :one
-- submissions has deleted_at; we filter it here so a soft-deleted row
-- can't be referenced by id (matches NestJS findFirst behavior).
SELECT * FROM submissions WHERE id = ? AND deleted_at IS NULL;

-- name: GetSubmissionIncludingDeleted :one
-- Admin / audit path: returns the row even if soft-deleted.
SELECT * FROM submissions WHERE id = ?;

-- name: ListSubmissionsByHackathon :many
-- Admin's "all submissions" view. No user/team filter.
SELECT * FROM submissions
WHERE hackathon_id = ? AND deleted_at IS NULL
ORDER BY status ASC, created_at DESC
LIMIT ?;

-- name: ListMySubmissions :many
-- "My submissions" — owned by the caller (user_id match). Submissions are
-- personal (no team ownership).
SELECT s.* FROM submissions s
WHERE s.hackathon_id = ?
  AND s.deleted_at IS NULL
  AND s.user_id = ?
ORDER BY s.created_at DESC
LIMIT ?;

-- name: CreateSubmission :execresult
-- submissions HAS updated_at. We set it on insert for consistency with
-- the UPDATE path (NestJS also sets both on create).
INSERT INTO submissions
  (id, hackathon_id, user_id, title, description, demo_url, repo_url,
   video_url, status, score, feedback, submitted_at, created_at, updated_at, deleted_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);

-- name: UpdateSubmission :exec
-- Partial update. Service reads the row first and passes the merged
-- patch + the resolved submittedAt timestamp.
UPDATE submissions
SET title = ?, description = ?, demo_url = ?, repo_url = ?, video_url = ?,
    status = ?, score = ?, feedback = ?, submitted_at = ?, updated_at = ?
WHERE id = ? AND deleted_at IS NULL;

-- name: SoftDeleteSubmission :execrows
-- Sets deleted_at to soft-delete. (Not in NestJS for submissions, but
-- the column is in the schema, so we support it for the API surface
-- parity. NestJS uses prisma.submission.delete() — we follow the
-- schema instead and soft-delete by default; tests assert this.)
UPDATE submissions SET deleted_at = ?, updated_at = ? WHERE id = ?;

-- ==================== Judges ====================

-- name: GetJudgeByID :one
-- judges has NO deleted_at. Direct lookup.
SELECT * FROM judges WHERE id = ?;

-- name: ListJudgesByHackathon :many
-- Public list, ordered by orderIndex ASC (NestJS parity).
SELECT * FROM judges
WHERE hackathon_id = ?
ORDER BY order_index ASC, name ASC
LIMIT ?;

-- name: CreateJudge :execresult
-- judges has NO created_at/updated_at. Just the static columns.
INSERT INTO judges (id, hackathon_id, user_id, name, title, avatar_url, bio, order_index, role)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: UpdateJudge :exec
UPDATE judges
SET user_id = ?, name = ?, title = ?, avatar_url = ?, bio = ?, order_index = ?, role = ?
WHERE id = ?;

-- name: DeleteJudge :execrows
-- Hard delete. NestJS uses prisma.judge.delete.
DELETE FROM judges WHERE id = ?;

-- ==================== Sponsors ====================

-- name: GetSponsorByID :one
SELECT * FROM sponsors WHERE id = ?;

-- name: ListSponsorsByHackathon :many
-- Public list, ordered by tier ASC, orderIndex ASC (NestJS parity).
SELECT * FROM sponsors
WHERE hackathon_id = ?
ORDER BY tier ASC, order_index ASC, name ASC
LIMIT ?;

-- name: CreateSponsor :execresult
-- sponsors has created_at + updated_at. Both are set on insert.
INSERT INTO sponsors (id, hackathon_id, name, logo_url, website_url, tier, order_index, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: UpdateSponsor :exec
UPDATE sponsors
SET name = ?, logo_url = ?, website_url = ?, tier = ?, order_index = ?, updated_at = ?
WHERE id = ?;

-- name: DeleteSponsor :execrows
-- Hard delete. NestJS uses prisma.sponsor.delete.
DELETE FROM sponsors WHERE id = ?;

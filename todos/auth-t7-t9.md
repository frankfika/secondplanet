# Auth T7+T9 Plan

## T7 — Email-password provider real implementation
- [ ] Add bcrypt dependency + sqlc query for password lookup
- [ ] Rewrite email_password.go: Verify with mode='register'|'login' branches
- [ ] Wire TokenIssuer into provider for register/login
- [ ] Wire AuthService dispatcher to use real impl (not stub)
- [ ] Add AUTH_DEFAULT_PROVIDER support to config
- [ ] Test: register success / dup / login success / wrong pwd / user not found

## T9 — Real JWT signing
- [ ] Add golang-jwt/jwt/v5 dependency
- [ ] Replace base64 stub with real HS256 sign/verify
- [ ] Hash refresh tokens before storage (SHA-256, matches NestJS)
- [ ] Implement RotateRefreshToken with DB lookup + atomic consume
- [ ] Clock skew leeway 5s
- [ ] Tests: round-trip, expired, wrong secret, tampered, rotate, reuse

## Handler wiring
- [ ] internal/handler/auth.go with all 5 endpoints
- [ ] Refresh token cookie helper (matches NestJS env-based sameSite/secure)
- [ ] Register, Login, Refresh, Logout, Me endpoints
- [ ] Rate limit middleware per endpoint

## E2E test
- [ ] test/e2e/auth_test.go with full register→me→refresh→reuse→logout flow
- [ ] test/integration/auth_test.go for unit-level DB integration

## Wire into main.go
- [ ] Add auth handler to v1 group
- [ ] Apply rate limit middleware

## Final verify
- [ ] go build ./...
- [ ] go test -race -count=1 ./internal/auth/... ./test/...
- [ ] make lint
- [ ] Write docs/t7-t9-report.md

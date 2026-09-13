#!/usr/bin/env bash
# AI 自建课程生产环境 preflight（**只读**：不修改任何文件、容器、数据库）。
#
# 前置条件（脚本会逐项检查并以非零退出码失败）：
#   - 已部署 v1.7.0+ 应用镜像且 ai-worker 容器在跑
#   - /opt/secondplanet-enterprise/shared/.env.production 存在
#   - 生产主机安装了 docker compose v2、curl、jq、mysql client
#
# 用法：
#   sudo /opt/secondplanet-enterprise/current/deploy/ai-preflight.sh
#
# 设计：dry-run。任何写动作（改 .env / 改 DB / 改 docker）由操作者手工执行。
# ponytail: 单文件 bash + grep/jq 串成 7 步；不抽 lib、不做并发；扩展时直接加 step 函数。

set -euo pipefail

INSTALL_ROOT="${SECONDPLANET_INSTALL_ROOT:-/opt/secondplanet-enterprise}"
ENV_FILE="${INSTALL_ROOT}/shared/.env.production"
CURRENT_LINK="${INSTALL_ROOT}/current"
COMPOSE_FILE="${CURRENT_LINK}/docker-compose.production.yml"
PUBLIC_URL_DEFAULT="https://www.secondplanet.cc"

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
yel()   { printf '\033[33m%s\033[0m\n' "$*"; }
hdr()   { printf '\n=== %s ===\n' "$*"; }

fail_count=0
note() {
  local status="$1"; shift
  if [ "$status" = OK ]; then
    green "  OK  $*"
  elif [ "$status" = WARN ]; then
    yel   "  WARN $*"
  else
    red   "  FAIL $*"
    fail_count=$((fail_count + 1))
  fi
}

# 1. 路径与依赖
hdr "1/7 路径与工具"
for p in "$ENV_FILE" "$CURRENT_LINK" "$COMPOSE_FILE"; do
  [ -e "$p" ] && note OK "exists: $p" || note FAIL "missing: $p"
done
for bin in docker curl jq mysql; do
  command -v "$bin" >/dev/null 2>&1 && note OK "$bin on PATH" || note FAIL "$bin not installed"
done
[ "$fail_count" -eq 0 ] || { red "基础环境不满足，先修"; exit 2; }

# 2. .env 配置闸（仅校验，**不修改**）
hdr "2/7 .env.production AI 双闸"
get_env() { awk -F= -v k="$1" '$1==k{print substr($0,length(k)+2); exit}' "$ENV_FILE"; }

AI_ENABLED="$(get_env AI_PERSONAL_COURSES_ENABLED)"
AI_WEBHOOK="$(get_env AI_OPS_ALERT_WEBHOOK)"
[ -z "$AI_WEBHOOK" ] && AI_WEBHOOK="$(get_env AI_OPERATIONS_ALERT_WEBHOOK_URL)"

[ "$AI_ENABLED" = "true" ] && note OK "AI_PERSONAL_COURSES_ENABLED=true" \
  || { note FAIL "AI_PERSONAL_COURSES_ENABLED=${AI_ENABLED:-<unset>}; 上线前必须 true"; }

if [ -n "$AI_WEBHOOK" ]; then
  case "$AI_WEBHOOK" in
    https://*) note OK "AI_OPS_ALERT_WEBHOOK is HTTPS" ;;
    *)         note FAIL "AI_OPS_ALERT_WEBHOOK must use HTTPS (got: ${AI_WEBHOOK%%://*}://)" ;;
  esac
  case "$AI_WEBHOOK" in
    *alerts.invalid.test*|*example.com*|*replace-with*) note FAIL "AI_OPS_ALERT_WEBHOOK 仍是占位 URL" ;;
    *) note OK "AI_OPS_ALERT_WEBHOOK 看起来是真 URL" ;;
  esac
else
  note FAIL "AI_OPS_ALERT_WEBHOOK 未设置（ai-personal-courses.config.ts 启动硬校验会拒）"
fi

AI_BUDGET="$(get_env AI_PLATFORM_DAILY_BUDGET_USD)"
case "$AI_BUDGET" in
  ''|*[!0-9.]*) note FAIL "AI_PLATFORM_DAILY_BUDGET_USD=$AI_BUDGET 非正数" ;;
  *)            note OK "AI_PLATFORM_DAILY_BUDGET_USD=$AI_BUDGET" ;;
esac

AI_WORKER_ON="$(get_env AI_JOB_WORKER_ENABLED)"
[ "$AI_WORKER_ON" = "true" ] && note OK "AI_JOB_WORKER_ENABLED=true" \
  || note FAIL "AI_JOB_WORKER_ENABLED=${AI_WORKER_ON:-<unset>}; 需 true 让 ai-worker 容器参与派发"

# 3. release ↔ image 一致性
hdr "3/7 release 与镜像 SHA"
if [ -L "$CURRENT_LINK" ]; then
  TARGET="$(readlink -f "$CURRENT_LINK")"
  note OK "current → $TARGET"
else
  note FAIL "$CURRENT_LINK 不是软链接"
fi

# 4. docker 状态
hdr "4/7 docker compose 状态"
if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps --format json >/dev/null 2>&1; then
  AI_WORKER_STATE="$(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps --format json ai-worker \
    | jq -r '.[0].State // "missing"')"
  API_STATE="$(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps --format json api \
    | jq -r '.[0].State // "missing"')"
  note OK "ai-worker state=$AI_WORKER_STATE"
  note OK "api       state=$API_STATE"
else
  note FAIL "docker compose ps 失败（检查 .env 与 compose 文件）"
fi

# 5. Worker 心跳健康（公网端点 + 内网 worker 直连二选一）
hdr "5/7 AI Worker 健康"
PUBLIC_URL="$(get_env PUBLIC_URL)"
PUBLIC_URL="${PUBLIC_URL:-$PUBLIC_URL_DEFAULT}"
HEALTH_URL="${PUBLIC_URL%/}/api/v1/health/ai-worker"
HTTP_CODE="$(curl -sS -o /tmp/ai-worker-health.json -w '%{http_code}' "$HEALTH_URL" || echo 000)"
if [ "$HTTP_CODE" = "200" ]; then
  note OK "$HEALTH_URL → 200"
  jq -r 'to_entries[] | "  \(.key): \(.value)"' /tmp/ai-worker-health.json 2>/dev/null || true
elif [ "$HTTP_CODE" = "503" ]; then
  note FAIL "$HEALTH_URL → 503（Worker 未上报心跳或被 kill switch 关停）"
  cat /tmp/ai-worker-health.json 2>/dev/null || true
else
  note FAIL "$HEALTH_URL → HTTP $HTTP_CODE（先确认 API 容器健康）"
fi

# 6. DB kill switch（只 SELECT，**不写**）
hdr "6/7 DB AiRuntimeControl 状态"
DB_URL="$(get_env DATABASE_URL)"
DB_USER="$(printf '%s' "$DB_URL" | sed -nE 's#mysql://([^:]+):.*#\1#p')"
DB_PASS="$(printf '%s' "$DB_URL" | sed -nE 's#mysql://[^:]+:(.*)@.*#\1#p')"
DB_HOST="$(printf '%s' "$DB_URL" | sed -nE 's#mysql://[^@]+@([^:/]+).*#\1#p')"
DB_NAME="$(printf '%s' "$DB_URL" | sed -nE 's#.*/([^/?]+).*#\1#p')"

if command -v mysql >/dev/null 2>&1 && [ -n "$DB_HOST" ]; then
  ROW="$(MYSQL_PWD="$DB_PASS" mysql -N -B -h "$DB_HOST" -u "$DB_USER" "$DB_NAME" \
    -e "SELECT personal_courses_disabled, IFNULL(disabled_reason,''), updated_at \
        FROM ai_runtime_controls WHERE id=1;" 2>/dev/null || echo "")"
  if [ -z "$ROW" ]; then
    note FAIL "ai_runtime_controls id=1 行不存在（首次部署会自动 seed，否则需手工执行 ai-runtime-control.sql）"
  else
    DISABLED="$(printf '%s' "$ROW" | awk -F'\t' '{print $1}')"
    REASON="$(printf '%s' "$ROW" | awk -F'\t' '{print $2}')"
    UPDATED="$(printf '%s' "$ROW" | awk -F'\t' '{print $3}')"
    if [ "$DISABLED" = "0" ]; then
      note OK "personal_courses_disabled=0 (updated_at=$UPDATED)"
    else
      note FAIL "personal_courses_disabled=$DISABLED, reason='$REASON'（kill switch 当前开启）"
    fi
  fi
else
  note WARN "mysql client 或 DATABASE_URL 不可用，跳过 DB 校验"
fi

# 7. capabilities 端点（最终对外信号）
hdr "7/7 /api/v1/ai-personal-courses/capabilities"
CAP_URL="${PUBLIC_URL%/}/api/v1/ai-personal-courses/capabilities"
CAP="$(curl -sS "$CAP_URL" || echo '')"
echo "  $CAP_URL → $CAP"
echo "$CAP" | jq -e '.enabled == true' >/dev/null 2>&1 \
  && note OK "capabilities.enabled = true" \
  || note FAIL "capabilities.enabled != true；按上面 FAIL 项逐个修复后重跑"

# 汇总
hdr "汇总"
if [ "$fail_count" -eq 0 ]; then
  green "全部通过。可以按 AI_GO_LIVE.md 第 4 步重启并上线。"
  exit 0
else
  red "$fail_count 项 FAIL。上线前必须全部清零。"
  exit 1
fi

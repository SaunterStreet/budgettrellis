#!/usr/bin/env bash
# BudgetTrellis deploy: pull, build, migrate, roll out, verify.
# Run on the host from the repo checkout (the one docker-compose.yml uses).
#
#   scripts/deploy.sh            # normal deploy
#   SKIP_PULL=1 scripts/deploy.sh  # deploy local checkout as-is
set -euo pipefail

HEALTH_URL="${HEALTH_URL:-}"
STACK_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$STACK_DIR"

step() { printf '\n==> %s\n' "$1"; }

if [ "${SKIP_PULL:-}" != "1" ]; then
  step "git pull"
  git pull --ff-only
fi

step "docker compose build"
docker compose build

step "run migrations (one-shot service)"
docker compose up -d --wait postgres
docker compose run --rm migrate

step "roll out services"
docker compose up -d --wait --wait-timeout 180

step "wait for health"
ok=0
for i in $(seq 1 30); do
  if [ -n "$HEALTH_URL" ]; then
    curl --max-time 5 -fsS "$HEALTH_URL" >/dev/null 2>&1 && ok=1 && break
  else
    docker compose exec -T web node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && ok=1 && break
  fi
  sleep 2
done
if [ "$ok" != "1" ]; then
  echo "HEALTH CHECK FAILED after deploy — investigate:"
  echo "  docker compose ps"
  echo "  docker compose logs --tail=100 web"
  exit 1
fi
echo "healthy."

# Smoke: the admin shell must render (not redirect to login AND not return the
# Next.js error shell). Catches SSR errors like event-handlers-in-server-
# components that /api/health cannot see. Uses a throwaway session.
# NOTE: psql prints the command tag after the returning row — keep only line 1.
smoke_session=$(docker compose exec -T postgres psql -U budgettrellis -d budgettrellis -tAq -c \
  "insert into \"Session\" (id, token, \"userId\", \"expiresAt\", \"createdAt\") select 'deploy-smoke', 'deploy-smoke-' || md5(random()::text), u.id, now() + interval '10 minutes', now() from \"User\" u where u.role = 'ADMIN' order by u.\"createdAt\" limit 1 returning token" 2>/dev/null | head -n1 | tr -d '[:space:]')
smoke_ok=0
if [ -n "$smoke_session" ]; then
  body=$(docker compose exec -T web node -e "fetch('http://127.0.0.1:3000/admin',{headers:{cookie:'bt_admin_session=' + process.argv[1]},redirect:'manual'}).then(async r=>{const t=await r.text();if(r.status!==200){console.log('STATUS_'+r.status)}else{console.log(t.includes('__next_error__')?'ERROR_SHELL':(t.includes('Sign out')?'OK':'NO_DASHBOARD'))}}).catch(()=>console.log('FETCH_FAILED'))" "$smoke_session" 2>/dev/null)
  if [ "$body" = "OK" ]; then smoke_ok=1; fi
fi
docker compose exec -T postgres psql -U budgettrellis -d budgettrellis -q -tAc "delete from \"Session\" where id = 'deploy-smoke'" >/dev/null 2>&1 || true
if [ "$smoke_ok" != "1" ]; then
  echo "ADMIN SMOKE CHECK FAILED (result: ${body:-no-session}) — admin may render an error shell:"
  echo "  docker compose logs --tail=100 web"
  exit 1
fi
echo "admin smoke ok."
git rev-parse HEAD > .deployment-revision

step "summary"
docker compose ps
printf '\nDeploy complete. If creatives/pins misbehave: docker compose logs --tail=100 worker\n'

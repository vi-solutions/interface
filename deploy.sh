#!/usr/bin/env bash
set -euo pipefail

SSH_HOST="deploy@inter"
REMOTE_DIR="/home/deploy/interface"

echo "==> Deploying to $SSH_HOST..."

ssh -i ~/.ssh/interface_deploy_key "$SSH_HOST" bash << EOF
  set -euo pipefail
  cd "$REMOTE_DIR"

  echo "==> Pulling latest code..."
  GIT_SSH_COMMAND="ssh -i /home/deploy/.ssh/interface_deploy_key" git pull origin main

  echo "==> Renewing TLS certificates if needed..."
  certbot renew --quiet --deploy-hook "docker compose -f /home/deploy/interface/docker-compose.prod.yml exec -T nginx nginx -s reload" || true

  echo "==> Building images..."
  docker compose -f docker-compose.prod.yml build

  echo "==> Running database migrations..."
  docker compose -f docker-compose.prod.yml run --rm api node apps/api/dist/db/migrate.js < /dev/null

  echo "==> Restarting services..."
  docker compose -f docker-compose.prod.yml up -d --force-recreate

  echo "==> Removing dangling images..."
  docker image prune -f

  echo "==> Done."
  docker compose -f docker-compose.prod.yml ps
EOF

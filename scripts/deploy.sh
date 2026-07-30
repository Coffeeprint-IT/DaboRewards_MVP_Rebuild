#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# DaboRewards — deploy script
#
# Usage:
#   ./scripts/deploy.sh admin      # deploy admin-dashboard only
#   ./scripts/deploy.sh consumer   # deploy consumer-web only
#   ./scripts/deploy.sh all        # deploy both (default)
#
# Why three-step (pull → build → deploy)?
#   1. vercel pull  — download production env vars (VITE_* baked at build time)
#   2. vercel build --prod  — build locally (pnpm workspace symlinks work here)
#   3. vercel deploy --prebuilt --prod  — upload pre-built output, skip remote build
#
# Project layout:
#   consumer-web    → .vercel/ at REPO ROOT (rootDirectory: apps/consumer-web)
#   admin-dashboard → .vercel/ at apps/admin-dashboard/
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${1:-all}"

deploy_admin() {
  echo ""
  echo "▲  admin-dashboard: pulling env vars…"
  cd "$REPO_ROOT/apps/admin-dashboard"
  vercel pull --environment production --yes
  echo "▲  admin-dashboard: building…"
  vercel build --prod
  echo "▲  admin-dashboard: deploying…"
  vercel deploy --prebuilt --prod
  echo "✓  admin-dashboard → https://daborewards-admin.vercel.app"
}

deploy_consumer() {
  echo ""
  echo "▲  consumer-web: pulling env vars…"
  cd "$REPO_ROOT"
  vercel pull --environment production --yes
  echo "▲  consumer-web: building…"
  vercel build --prod
  echo "▲  consumer-web: deploying…"
  vercel deploy --prebuilt --prod
  echo "✓  consumer-web → https://daborewards-consumer.vercel.app"
}

case "$TARGET" in
  admin)
    deploy_admin
    ;;
  consumer)
    deploy_consumer
    ;;
  all)
    deploy_admin
    deploy_consumer
    ;;
  *)
    echo "Usage: $0 [admin|consumer|all]"
    exit 1
    ;;
esac

echo ""
echo "Done. Vercel dashboard:"
echo "  Admin:    https://vercel.com/farraatiqa97-5905s-projects/daborewards-admin"
echo "  Consumer: https://vercel.com/farraatiqa97-5905s-projects/daborewards-consumer"

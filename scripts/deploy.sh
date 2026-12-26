#!/usr/bin/env bash
set -euo pipefail

# Atomic SFTP deployment script for game.divis.vip
# Usage:
#   bash scripts/deploy.sh                # full deploy (web + backend)
#   bash scripts/deploy.sh --web-only     # static frontend only (no restart)
#   bash scripts/deploy.sh --backend-only # backend only (+ /deploy/restart)

HOST="${DEPLOY_HOST:-game.divis.vip}"
HEALTH_URL="${DEPLOY_HEALTH_URL:-https://game.divis.vip/api/health}"
MODE="all"

for arg in "$@"; do
  case "$arg" in
    --web-only) MODE="web" ;;
    --backend-only) MODE="backend" ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
SERVER_DIR="$ROOT_DIR/server"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

BATCH_FILE="$TMP_DIR/deploy.sftp"
RESTART_FILE="$TMP_DIR/restart"
printf 'reload\n' > "$RESTART_FILE"

if [ "$MODE" = "all" ] || [ "$MODE" = "web" ]; then
  if [ ! -f "$DIST_DIR/index.html" ] || [ ! -f "$DIST_DIR/admin.html" ]; then
    echo "dist/ is missing index.html or admin.html — run 'npm run build' first." >&2
    exit 1
  fi
fi

{
  if [ "$MODE" = "all" ] || [ "$MODE" = "web" ]; then
    echo "-mkdir /public/assets"
    echo "chmod 755 /public/assets"
    echo "-mkdir /public/covers"
    echo "chmod 755 /public/covers"

    for f in "$DIST_DIR"/assets/*; do
      [ -f "$f" ] || continue
      base="$(basename "$f")"
      case "$base" in ._*|.*) continue ;; esac
      echo "put \"$f\" \"/public/assets/$base.new\""
      echo "chmod 644 \"/public/assets/$base.new\""
      echo "rename \"/public/assets/$base.new\" \"/public/assets/$base\""
    done

    # Only upload static seed covers; never delete dynamic covers already on server
    for f in "$DIST_DIR"/covers/*; do
      [ -f "$f" ] || continue
      base="$(basename "$f")"
      case "$base" in ._*|.*) continue ;; esac
      echo "put \"$f\" \"/public/covers/$base.new\""
      echo "chmod 644 \"/public/covers/$base.new\""
      echo "rename \"/public/covers/$base.new\" \"/public/covers/$base\""
    done

    for entry in debug.html version.json admin.html index.html; do
      if [ -f "$DIST_DIR/$entry" ]; then
        echo "put \"$DIST_DIR/$entry\" \"/public/$entry.new\""
        echo "chmod 644 \"/public/$entry.new\""
        echo "rename \"/public/$entry.new\" \"/public/$entry\""
      fi
    done
  fi

  if [ "$MODE" = "all" ] || [ "$MODE" = "backend" ]; then
    for f in server.cjs db.cjs auth.cjs metadataFetcher.cjs mailer.cjs seed.json start.sh; do
      if [ ! -f "$SERVER_DIR/$f" ]; then
        echo "Missing required backend file: $SERVER_DIR/$f" >&2
        exit 1
      fi
      mode="600"
      if [ "$f" = "start.sh" ]; then
        mode="700"
      fi
      echo "put \"$SERVER_DIR/$f\" \"/app/$f.new\""
      echo "chmod $mode \"/app/$f.new\""
      echo "rename \"/app/$f.new\" \"/app/$f\""
    done
    echo "put \"$RESTART_FILE\" \"/deploy/restart\""
  fi
} > "$BATCH_FILE"

echo "Deploying ($MODE) to $HOST via SFTP..."
sftp -o BatchMode=yes -b "$BATCH_FILE" "$HOST"

if [ "$MODE" = "all" ] || [ "$MODE" = "backend" ]; then
  echo "Waiting for backend restart and verifying $HEALTH_URL..."
  sleep 2
  curl --fail --retry 3 --retry-delay 2 -sS "$HEALTH_URL"
  echo ""
fi

echo "Deploy ($MODE) completed cleanly."

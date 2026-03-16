#!/bin/bash
# run-truth-engine.sh
# macOS shell wrapper for the Verification Mesh Truth Engine.
# Loaded by LaunchAgent at 06:00 daily.

set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG_FILE="/tmp/truth-engine.log"

echo "=== Truth Engine Start: $(date) ===" >> "$LOG_FILE"

# Load nvm
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh"
nvm use 20 --silent 2>/dev/null || true

# Run the script
cd "$PROJECT_DIR"
npx tsx scripts/truth-engine.ts >> "$LOG_FILE" 2>&1

echo "=== Truth Engine Done: $(date) ===" >> "$LOG_FILE"

#!/usr/bin/env bash
# Build the admin app locally and push it to the Raspberry Pi.
# Usage: npm run deploy            (uses PI_HOST, default pi@raspberrypi.local)
#        PI_HOST=dhay@192.168.86.30 npm run deploy
set -euo pipefail

PI_HOST="${PI_HOST:-dhay@raspberrypi.local}"
PI_DIR="${PI_DIR:-/opt/stepper-admin}"

cd "$(dirname "$0")/.."

npm run build

# Password auth: open one shared SSH connection so you're only asked once.
SOCK="/tmp/stepper-deploy-$$.sock"
SSH_OPTS=(-o ControlMaster=auto -o ControlPath="$SOCK" -o ControlPersist=60)
trap 'ssh "${SSH_OPTS[@]}" -O exit "$PI_HOST" 2>/dev/null || true' EXIT

# .output is self-contained (Nitro bundles its deps), so no npm install on the Pi.
rsync -az --delete -e "ssh ${SSH_OPTS[*]}" .output/ "$PI_HOST:$PI_DIR/.output/"
# -t lets sudo ask for your password if passwordless sudo isn't set up.
ssh -t "${SSH_OPTS[@]}" "$PI_HOST" "sudo systemctl restart stepper-admin && systemctl is-active stepper-admin"
echo "Deployed to $PI_HOST"

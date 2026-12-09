#!/usr/bin/env bash
# Build the admin app locally and push it to the Raspberry Pi.
# Usage: npm run deploy            (uses PI_HOST, default pi@raspberrypi.local)
#        PI_HOST=pi@192.168.86.50 npm run deploy
set -euo pipefail

PI_HOST="${PI_HOST:-pi@raspberrypi.local}"
PI_DIR="${PI_DIR:-/opt/stepper-admin}"

cd "$(dirname "$0")/.."

npm run build

# .output is self-contained (Nitro bundles its deps), so no npm install on the Pi.
rsync -az --delete .output/ "$PI_HOST:$PI_DIR/.output/"
ssh "$PI_HOST" "sudo systemctl restart stepper-admin && systemctl is-active stepper-admin"
echo "Deployed to $PI_HOST"

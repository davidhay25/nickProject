#!/usr/bin/env bash
# Start the local Mosquitto MQTT broker in Docker (anonymous access, port 1883).
# Safe to run repeatedly: creates the container the first time, restarts it afterwards.
set -euo pipefail

NAME=mosquitto
DIR="$(cd "$(dirname "$0")" && pwd)/mosquitto"

if ! docker info >/dev/null 2>&1; then
    echo "Docker isn't running - start Docker Desktop first." >&2
    exit 1
fi

if [ -n "$(docker ps -q -f name="^${NAME}$")" ]; then
    echo "$NAME is already running."
elif [ -n "$(docker ps -aq -f name="^${NAME}$")" ]; then
    docker start "$NAME" >/dev/null
    echo "Started existing $NAME container."
else
    docker run -d --name "$NAME" \
        --restart unless-stopped \
        -p 1883:1883 \
        -v "$DIR/config:/mosquitto/config" \
        -v "$DIR/data:/mosquitto/data" \
        eclipse-mosquitto:2 >/dev/null
    echo "Created and started $NAME container."
fi

IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo '<your-mac-ip>')"
echo "Broker: mqtt://$IP:1883 (anonymous)"

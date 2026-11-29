# Iteration summary: Nuxt 4 fleet admin

Full plan: `.junie/plans/nuxt4-fleet-admin.md`. This file is the short version for later iterations.

## What exists
- `admin/`: a Nuxt 4 app (`ssr: false`, Pinia, vitest) for managing stepper devices over MQTT.
  - Server: the Nitro plugin `server/plugins/mqtt.ts` keeps a single MQTT client and subscribes to `node/+/{status,angle,online}`.
    - `server/utils/fleetState.ts` holds the devices and 100-entry RX/TX feeds.
    - `GET /api/events` is an SSE stream: a snapshot first, then incremental events.
    - `POST /api/devices/:id/command` validates the command and publishes it with qos 1 and no retain. It returns 400 for an invalid command and 503 when the broker is down.
  - Shared code: `shared/types/fleet.ts`, `shared/mqttTopics.ts` (parsing; an empty status removes the device), `shared/commands.ts` (validation and topic mapping), `shared/dialModel.ts` (a port of `simulate()` from `index.html`).
  - Client:
    - Stores in `app/stores/`: `fleet`, `feeds`, `settings`.
    - Composables in `app/composables/`: `useFleetStream`, `useDeviceCommands`, `useDialModel`, `useFeedDownload`.
    - Components in `app/components/`: `fleet/`, `device/`, `device/controls/`, `feed/`.
    - `DeviceDetail` and `FleetSidebar` are the only components that use stores. All the others take props and emit events.
    - `app.vue` and the pages are kept thin.
  - Config: `NUXT_MQTT_URL`, `NUXT_MQTT_TOPIC_PREFIX`, `NUXT_PUBLIC_MAX_RPM`, `NUXT_PUBLIC_START_RPM`, `NUXT_PUBLIC_ACCEL_RPM_S`, `NUXT_PUBLIC_GOTO_RPM`, `NUXT_PUBLIC_FEED_MAX`.
- Firmware (`firmWare/mqtt_bridge.py`):
  - New MQTT commands: `start`, `stop` and `reverse`.
  - The status message now includes `actual_rpm` and `board`. The change key is the same, so no extra traffic is sent.
  - The device keeps a retained `<base>/online` message: `1` while connected, and `0` sent by the broker if the connection drops.
  - Renaming the device also clears `online`.
  - The topic docs are updated in `config.py`, `CLAUDE.md` and `README.md`.

## Commands
```sh
cd admin && npm install && npm run dev          # http://localhost:3000
npm test && npm run typecheck && npm run build  # 22 tests pass
node .output/server/index.mjs                   # production
docker exec mosquitto mosquitto_sub -v -t 'node/#'
firmWare/.venv/bin/mpremote connect /dev/cu.usbmodem1101 fs cp firmWare/mqtt_bridge.py :mqtt_bridge.py
firmWare/.venv/bin/mpremote connect /dev/cu.usbmodem1101 reset
```

## Status (2026-11-30)
- All steps in the plan are done.
- Local broker check passed. A simulated device appeared in the SSE stream, and the published command was checked: qos 1, no retain, empty payload.
- Deployed to the attached Pico W `Bench-1` (`rp2`, `BOARD=pico`), using `/dev/cu.usbmodem1101`.
  - Only `mqtt_bridge.py` was replaced. Its read-back matched the local file, and the board's own `config.py` and `credentials.py` were left alone.
  - After the reset, the board published `online` = `1` and its status included `board: "pico"` and `actual_rpm`.
- The old bridge is saved as `firmWare/.mqtt_bridge-backup.py`. To roll back, copy it to `:mqtt_bridge.py` and reset the board.

## Notes / follow-ups
- Not tested by hand in a browser: the dial animation, the controls and downloading the feeds.
- The repo's `firmWare/config.py` still has `BOARD = "esp32"`. Don't copy it to the Pico.
- `firmWare/mosquitto/data/mosquitto.db` was already modified before this work started. It is the broker's data file.

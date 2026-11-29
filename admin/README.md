# Stepper Fleet Admin

Nuxt 4 admin dashboard for monitoring and controlling the stepper fleet through
the server-side MQTT bridge. The Nitro server connects to Mosquitto; browsers
receive fleet events over Server-Sent Events, so the broker needs no WebSocket
listener.

## Run locally

```sh
npm install
npm run dev
```

The app expects an MQTT broker at `mqtt://127.0.0.1:1883` by default. Configure
the server with `NUXT_MQTT_URL`, `NUXT_MQTT_USERNAME`, `NUXT_MQTT_PASSWORD` and
`NUXT_MQTT_TOPIC_PREFIX`. Motion settings can be overridden with
`NUXT_PUBLIC_MAX_RPM`, `NUXT_PUBLIC_START_RPM`, `NUXT_PUBLIC_ACCEL_RPM_S`,
`NUXT_PUBLIC_GOTO_RPM` and `NUXT_PUBLIC_FEED_MAX`.

## Checks and production

```sh
npm test
npm run typecheck
npm run build
```

Run the Node production server with `node .output/server/index.mjs` after the
build. Firmware MQTT topics and local Mosquitto setup are documented in
`../firmWare/CLAUDE.md`.
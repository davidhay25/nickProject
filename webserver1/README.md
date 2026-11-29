# Stepper device monitor

A Nuxt and TypeScript dashboard that subscribes to the firmware's MQTT telemetry and streams updates to connected browsers. The MQTT client runs only on the Nuxt server; the browser receives read-only snapshots over Server-Sent Events.

## Run locally

Start the Mosquitto broker used by the firmware, then from this directory:

```sh
npm install
npm run dev
```

Open the URL printed by Nuxt (normally `http://localhost:3000`). By default, the server connects to `mqtt://127.0.0.1:1883` and subscribes using the `stepper` topic prefix. Override settings with Nuxt runtime environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `NUXT_MQTT_URL` | `mqtt://127.0.0.1:1883` | MQTT broker URL |
| `NUXT_MQTT_USERNAME` | empty | Optional broker username |
| `NUXT_MQTT_PASSWORD` | empty | Optional broker password |
| `NUXT_MQTT_TOPIC_PREFIX` | `stepper` | Firmware MQTT topic prefix |

The monitor reads retained `angle` and `status` messages at `<prefix>/angle` and `<prefix>/status`. It also accepts `<prefix>/<device-id>/angle` and `<prefix>/<device-id>/status` for a future firmware identity scheme. The current firmware publishes to shared topics without a device ID, so multiple devices configured with the same prefix cannot be distinguished until firmware topic identity is added.

## Checks

```sh
npm test
npm run build
```
# MQTT Messages Summary

Summary of all MQTT messages currently supported by the device firmware (`firmWare/mqtt_bridge.py`). The admin app (`admin/shared/commands.ts`) sends the subscribed (command) messages. More detail is in `firmWare/MQTT.md`.

- Base topic `<base>` = `node/<device name>` (`config.MQTT_TOPIC_PREFIX` + `/` + `DEVICE_NAME`).
- Direction is from the device's point of view: **Send** = published by the device, **Subscribe** = received by the device.
- Command subscriptions use QoS 1 and are re-subscribed after every (re)connect.
- Retained copies of commands are ignored for `rename`, `features`, `interval` and `setnote`, so the device doesn't re-apply them on boot.

## 1. Messages sent by the device (published)

| Topic | Retain / QoS | Payload structure | Trigger |
|---|---|---|---|
| `<base>/online` | retained, QoS 0 | `"1"` or `"0"` | `1` on every connect/reconnect, and re-asserted every 30 s by the status loop. `0` is the broker-sent last will when the connection is lost. Also cleared (empty payload) before a rename or features reset. |
| `<base>/status` | retained, QoS 0 | JSON (see below) | The status loop checks every 1 s and publishes when running, speed, direction, goto, IP or env interval changes. It also republishes every 30 s. Settings can change from serial, web or MQTT. |
| `<base>/angle` | retained, QoS 0 | Text, e.g. `"123.4"` (degrees, 1 decimal) | The stepper's `watch_angle` reports a new angle. Only sent when the motor exists and the link is up. |
| `<base>/environment` | retained, QoS 0 | JSON of the sensor reading plus `"name"` (device name), e.g. `{"temperature":..,"humidity":..,"pressure":..,"name":"Node-xxxxxx"}` (fields depend on the sensor) | A new reading from the sensor task (`sensors.seq` changed). Sent once per reading, at the sampling interval (`env_interval`, default 5 s). Only when `ENV_ENABLED`. |
| `<base>/event` | not retained, QoS 0 | `{"name":"<pin name>","state":"high"\|"low","trigger":"rising"\|"falling","stopRotation":bool,"device":"<device name>"}` | A debounced GPIO input pin hits its trigger edge. It re-arms only after returning to idle. Dropped if offline. If the pin has `stopRotation`, the motor is also stopped. Only when `GPIO_PINS` is configured. |
| `<base>/note` | not retained, QoS 0 | Text, the stored note | Reply to `getnote`, or after a successful `setnote`. |
| `<base>/stepperCommandResponse` | not retained, QoS 1 | The `stepperCommand` JSON plus `"outcome"`: `"completed"` or `"interrupted"`, and `"position"`: the updated current position in degrees (0..360, compass style) | A `stepperCommand` finished, or was interrupted by any tripped GPIO switch, a `stop`, or a newer command. |

Before a rename or feature change resets the device, empty retained payloads are published to `status`, `angle`, `environment` and `online` to clear the old retained data.

### `<base>/status` JSON

```json
{
  "name": "Node-xxxxxx", "ip": "192.168.x.x", "board": "...",
  "mem_free_raw": 0, "mem_free": 0, "mem_total": 0,
  "flash_free": 0, "flash_total": 0,
  "supported": ["feature", "..."],
  "features": {"feature": true},
  "events": ["pinName"],
  "env_interval": 5,
  "running": true, "speed": 60, "direction": "cw", "goto": null,
  "angle": 0.0, "actual_rpm": 0
}
```

- `flash_*` are present only if the filesystem stats are available.
- `events` is present only if GPIO pins are configured.
- `env_interval` is present only if the environment sensor is enabled.
- `running`, `speed`, `direction`, `goto`, `angle` and `actual_rpm` are present only if the stepper exists.

## 2. Messages subscribed by the device (commands)

| Topic | Payload | Available when | Action |
|---|---|---|---|
| `<base>/speed` | Number, RPM (admin: 0..max RPM) | Stepper enabled | Runs console `speed <n>`: sets the speed and starts the motor. |
| `<base>/direction` | `cw` or `ccw` | Stepper enabled | Runs `dir <v>`: sets the rotation direction. |
| `<base>/goto` | Angle in degrees (admin: 0..359.9) | Stepper enabled | Runs `goto <angle>`: rotates to the angle. |
| `<base>/start` | Empty | Stepper enabled | Starts the motor. |
| `<base>/stop` | Empty | Stepper enabled | Stops the motor. |
| `<base>/reverse` | Empty | Stepper enabled | Reverses the rotation direction. |
| `<base>/rename` | New name (no empty, `/`, `+`, `#` or whitespace) | Always | Validates and saves the name, clears the old retained topics, then resets the device. It comes back under the new base topic. Retained copies are ignored. |
| `<base>/features` | JSON object of flags, e.g. `{"stepper":false}` | Always | Applies and persists the feature flags (`features.apply_change`). It clears retained topics and resets the device if needed. Invalid JSON or unknown flags are logged and ignored. Retained copies are ignored. |
| `<base>/interval` | Whole seconds, 1..86400 | `ENV_ENABLED` only | Sets and persists the sensor sampling interval (`env_interval.txt`). Invalid values are logged and ignored. Retained copies are ignored. |
| `<base>/setZero` | Empty | Stepper enabled | Sets the current position to 0 degrees (compass: 360 degrees per full circle). Cancels any movement. Retained copies are ignored. |
| `<base>/stepperCommand` | JSON, see below | Stepper enabled | Executes one movement, then publishes `stepperCommandResponse`. Any tripped switch from the GPIO config halts it. Retained copies are ignored. |
| `<base>/getnote` | Empty | Always | Publishes the stored note on `<base>/note`. |
| `<base>/setnote` | Text, max 1024 bytes | Always | Saves the note (`notes.save`), then publishes it on `<base>/note`. Retained copies are ignored. |

### `<base>/stepperCommand` JSON

```json
{"device": "<device name>", "id": "abc123", "identifier": 2, "direction": "cw", "speed": 30, "degrees": 90, "position": 0}
```

- `device`: required, the target device name. A device whose name differs ignores the message.
- `id`: unique id, echoed in the response. `identifier`: for the workflow, e.g. the step index, echoed too.
- `direction`: `cw` or `ccw`. `speed`: RPM (0 or absent = the default goto speed).
- `degrees`: if present and non-zero, move that many degrees in `direction`.
- `position`: used only when `degrees` is absent or 0. Moves in `direction` to that position (0..360), measured from the zero set by `setZero` (0 at boot if never set).

Motor commands are ignored if the device has no motor. Stepper commands from the console, `speed`, `dir`, `goto`, `start`, `stop` and `reverse`, are handled in `firmWare/commands.py`.

# MQTT Messages Summary

Summary of all MQTT messages currently supported by the device firmware (`firmWare/mqtt_bridge.py`). The admin app (`admin/shared/commands.ts`) sends the subscribed (command) messages. More detail is in `firmWare/MQTT.md`.

- Base topic `<base>` = `node/<device name>` (`config.MQTT_TOPIC_PREFIX` + `/` + `DEVICE_NAME`).
- Direction is from the device's point of view: **Send** = published by the device, **Subscribe** = received by the device.
- Command subscriptions use QoS 1 and are re-subscribed after every (re)connect.
- Retained copies of commands are ignored for `rename`, `features`, `interval`, `setnote` and the motor `command`, so the device doesn't re-apply them on boot.
- `<motor>` is the name of a stepper in `config.STEPPERS` (e.g. `m1`, `m2`; up to 4 on a Pico, 1 on an ESP32). Every motor action is one JSON message to `<base>/<motor>/command`.

## 1. Messages sent by the device (published)

| Topic | Retain / QoS | Payload structure | Trigger |
|---|---|---|---|
| `<base>/online` | retained, QoS 0 | `"1"` or `"0"` | `1` on every connect/reconnect, and re-asserted every 30 s by the status loop. `0` is the broker-sent last will when the connection is lost. Also cleared (empty payload) before a rename or features reset. |
| `<base>/status` | retained, QoS 0 | JSON (see below) | The status loop checks every 1 s and publishes when any motor's running, speed, direction or goto, the IP or the env interval changes. It also republishes every 30 s. Settings can change from serial, web or MQTT. |
| `<base>/<motor>/angle` | retained, QoS 0 | Text, e.g. `"123.4"` (degrees, 1 decimal) | That motor's `watch_angle` reports a new angle. Only sent when the motor exists and the link is up. |
| `<base>/environment` | not retained, QoS 0 | JSON of the sensor reading plus `"name"` (device name), e.g. `{"temperature":..,"humidity":..,"pressure":..,"name":"Node-xxxxxx"}` (fields depend on the sensor) | A new reading from the sensor task (`sensors.seq` changed). Sent once per reading, at the sampling interval (`env_interval`, default 5 s). Only when `ENV_ENABLED`. |
| `<base>/event` | not retained, QoS 0 | `{"name":"<pin name>","state":"high"\|"low","trigger":"rising"\|"falling","device":"<device name>"}`, plus `"motor":"<motor>","limit":"min"\|"max"` for a limit switch | A debounced GPIO input pin hits its trigger edge. It re-arms only after returning to idle. Dropped if offline. A limit switch also halts its motor at once. Only when `GPIO_PINS` is configured. |
| `<base>/note` | not retained, QoS 0 | Text, the stored note | Reply to `getnote`, or after a successful `setnote`. |
| `<base>/<motor>/response` | not retained, QoS 1 | The command JSON plus `"outcome"` (`"completed"`, `"interrupted"`, `"rejected"` with `"error"`, or `"limit"` with `"switch"` and `"limit"`: `"min"`\|`"max"`) and `"position"`: the current angle in degrees (0..360, compass style) | A command with an `id` finished (immediately for `run`/`set`/`stop`/`reverse`/`setZero`; on reaching the target for `move`/`goto`, or `interrupted` by `stop` or a newer command), or was rejected. A limit switch halting the motor always publishes a `limit` response, echoing the active command and its `id` if there is one. |

Before a rename or feature change resets the device, empty retained payloads are published to `status`, each `<motor>/angle`, `environment` and `online` to clear the old retained data.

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
  "stepper_count": 2,
  "steppers": {
    "m1": {"running": true, "speed": 8, "direction": "cw", "goto": null, "angle": 0.0, "actual_rpm": 7.9},
    "m2": {"running": false, "speed": 0, "direction": "cw", "goto": null, "angle": 200.0, "actual_rpm": 0}
  }
}
```

- `flash_*` are present only if the filesystem stats are available.
- `events` is present only if GPIO pins are configured.
- `env_interval` is present only if the environment sensor is enabled.
- `stepper_count` and `steppers` (per motor: `running`, `speed`, `direction`, `goto`, `angle`, `actual_rpm`) are present only if the stepper feature is on.

## 2. Messages subscribed by the device (commands)

| Topic | Payload | Available when | Action |
|---|---|---|---|
| `<base>/<motor>/command` | JSON, see below | Stepper enabled | Executes one motor command (`commands.execute`). Retained copies are ignored. |
| `<base>/rename` | New name (no empty, `/`, `+`, `#` or whitespace) | Always | Validates and saves the name, clears the old retained topics, then resets the device. It comes back under the new base topic. Retained copies are ignored. |
| `<base>/features` | JSON object of flags, e.g. `{"stepper":false}` | Always | Applies and persists the feature flags (`features.apply_change`). It clears retained topics and resets the device if needed. Invalid JSON or unknown flags are logged and ignored. Retained copies are ignored. |
| `<base>/interval` | Whole seconds, 1..86400 | `ENV_ENABLED` only | Sets and persists the sensor sampling interval (`env_interval.txt`). Invalid values are logged and ignored. Retained copies are ignored. |
| `<base>/getnote` | Empty | Always | Publishes the stored note on `<base>/note`. |
| `<base>/setnote` | Text, max 1024 bytes | Always | Saves the note (`notes.save`), then publishes it on `<base>/note`. Retained copies are ignored. |

### `<base>/<motor>/command` JSON

```json
{"cmd": "move", "id": "abc123", "identifier": 2, "direction": "cw", "speed": 30, "degrees": 90}
```

- `cmd`: one of `run`, `set`, `stop`, `reverse`, `move`, `goto`, `setZero`.
  - `run`: optional `speed` (RPM) and `direction` (`cw`/`ccw`), then start. Cancels a move in progress. Used for live speed changes.
  - `set`: optional `speed` and `direction`, without starting.
  - `stop`: ramps down; cancels any goto/move. `reverse`: flips the direction. `setZero`: the current position becomes 0 degrees.
  - `goto`: `position` (degrees), shortest way.
  - `move`: `direction`, `speed` (0 or absent = the default goto speed), and `degrees` (non-zero: move that far in `direction`) or, when `degrees` is absent or 0, `position` (0..360 in `direction`, measured from the zero set by `setZero`).
- `id`: optional. A command with an `id` gets a `<motor>/response`; without it there is no reply. `identifier`: for the workflow, e.g. the step index. Both are echoed in the response.

Motor commands are ignored if the device has no motor. Text commands from the console and web page (`speed`, `dir`, `goto`, `start`, `stop`, `reverse`, with an optional motor name or `all` prefix) are handled in `firmWare/commands.py`.

### Limit switches

Each motor has two limit switches (`min`, `max`), named in the board's `gpio` list and referenced by the motor's `limits` in `config.STEPPERS`. When either goes high (debounced) the motor halts at once, a `limit` response is published for that motor, and an `event` is sent. Other motors are unaffected.

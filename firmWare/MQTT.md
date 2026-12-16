# MQTT interface

This describes everything a node's firmware publishes and accepts over MQTT, for an external system that wants to consume events from, and send commands to, a specific node.

> **Keep this file up to date.** Any change to `mqtt_bridge.py` (topics, payloads, retain/QoS, availability) or to the commands in `commands.py` must update this document in the same change.

## Connection

| Item | Value |
|---|---|
| Broker | `config.MQTT_SERVER` : `config.MQTT_PORT` (1883) |
| Auth | `credentials.MQTT_USER` / `MQTT_PASSWORD` |
| Client ID | the device name (must be unique on the broker) |
| Protocol | MQTT 3.1.1 via `mqtt_as`, plain TCP (no TLS) |
| Base topic `<base>` | `<prefix>/<device name>`, i.e. `node/<device name>` (prefix `config.MQTT_TOPIC_PREFIX`) |

Device name: default `Node-xxxxxx` (last 3 bytes of the chip id), stored in `device_name.txt`. It never contains `/`, `+`, `#` or whitespace. Discover nodes by subscribing to `node/+/status` or `node/+/online`.

Inbound messages are polled every `config.MQTT_POLL_MS` (100 ms), so a command can take up to that long to be seen. All command subscriptions use QoS 1 and are re-established after every reconnect.

Motors: a node drives one or more steppers (up to 4 on a Pico, exactly 1 on an ESP32), each named in `config.STEPPERS` (default `m1`, `m2`...). The name is the `<motor>` topic segment below and a key of `status.steppers`. Each motor has two limit switches.

## Availability

| Topic | Dir | Retained | Payload |
|---|---|---|---|
| `<base>/online` | node → you | yes | `1` while connected, `0` (last will, QoS 0) when the connection is lost |

`1` is re-published every 30 s, so a stale `0` heals itself. Treat the node as available only when this is `1`.

## Published by the node (events and state)

All are QoS 0. "Retained" means a new subscriber gets the last value immediately.

| Topic | Retained | When | Payload |
|---|---|---|---|
| `<base>/status` | yes | on connect, when any motor state / IP / env interval changes, and about every 30 s | JSON, see below |
| `<base>/<motor>/angle` | yes | every 1 s while that motor moves, plus once when it comes to rest | shaft angle in degrees, e.g. `123.4` (0 ≤ angle < 360, relative to power-on position). Only when stepper feature is on |
| `<base>/<motor>/response` | **no** (QoS 1) | when a command with an `id` finishes, and whenever a limit switch halts the motor | JSON, see below |
| `<base>/environment` | yes | once per new sensor reading (every `env_interval` seconds). Only when the `environment` feature is on | JSON, see below |
| `<base>/event` | **no** | on each GPIO input trigger. Only on boards with `gpio` pins configured | JSON, see below |
| `<base>/note` | no | in reply to `getnote` or after `setnote` | the note text (may be empty) |

Messages are dropped, not queued, while the node is offline.

### `<base>/status`

```json
{"name": "Node-a1b2c3", "ip": "192.168.1.50", "board": "esp32",
 "mem_free_raw": 91000, "mem_free": 100000, "mem_total": 120000,
 "flash_free": 1000000, "flash_total": 2000000,
 "supported": ["stepper", "environment"],
 "features": {"stepper": true, "environment": true},
 "events": ["door"],
 "env_interval": 5,
 "stepper_count": 2,
 "steppers": {
   "m1": {"running": true, "speed": 8.0, "direction": "cw", "goto": null, "angle": 123.4, "actual_rpm": 7.9},
   "m2": {"running": false, "speed": 0.0, "direction": "cw", "goto": null, "angle": 200.0, "actual_rpm": 0}}}
```

- Always present: `name`, `ip`, `board` (`esp32` or `pico`), `mem_*`, `supported` (features this board can do), `features` (which are switched on).
- `flash_free` / `flash_total`: bytes; may be absent.
- `events`: names of the configured GPIO inputs; present only if there are any.
- `env_interval`: seconds between sensor samples; present only with `environment` on.
- `stepper_count` and `steppers` (a map keyed by motor name): present only with `stepper` on. Per motor: `running`, `speed` (RPM, requested), `direction` (`cw`/`ccw`), `goto` (target degrees or `null`), `angle` (degrees), `actual_rpm` (current ramped speed).
- Re-published only when any motor's `running`, `speed`, `direction` or `goto`, or `ip` or `env_interval`, change (so `angle`/`actual_rpm` in it can be stale; use `<base>/<motor>/angle`).

### `<base>/environment`

```json
{"sensor": "bme280", "temperature": 21.4, "humidity": 45.2, "pressure": 1013.2, "name": "Node-a1b2c3"}
```

Units: °C, %RH, hPa. Sensor failures simply stop new messages (nothing stale is re-sent), but the last retained one remains on the broker; check `online` and message arrival time.

### `<base>/event`

Not retained, so you only see events that happen while subscribed.

```json
{"name": "m1_max", "state": "high", "trigger": "rising", "motor": "m1", "limit": "max", "device": "Node-a1b2c3"}
```

- `name`: configured input name (also listed in `status.events`).
- `state`: `high` or `low`, the pin level at the trigger.
- `trigger`: `rising` or `falling`, the configured trigger edge.
- `motor`, `limit` (`min` or `max`): present only when the input is a stepper's limit switch. The node halted that motor at once (no ramp-down); see the `limit` response below.
- Inputs are debounced (`GPIO_DEBOUNCE_MS`) and fire once per trigger; the pin must return to idle before it fires again. At most 10 events are buffered between publishes.

## Commands (you → node)

Publish to `<base>/<leaf>`. **Do not set the retain flag** on commands (retained `rename`, `features`, `setnote`, `interval` and motor `command` messages are ignored by the node). Recommended QoS 1.

### Motor (only when the `stepper` feature is on)

Every motor action is one JSON message to `<base>/<motor>/command`. There are no other motor topics.

```json
{"cmd": "run", "speed": 8, "direction": "cw", "id": "abc"}
```

| `cmd` | Fields | Effect |
|---|---|---|
| `run` | optional `speed` (RPM `0..max`), `direction` (`cw`/`ccw`) | Sets any given values, then **starts** the motor. Cancels a goto/move in progress. Use it for live speed changes. Speed above `config.MAX_RPM` (15) is capped; negative is rejected |
| `set` | optional `speed`, `direction` | Sets them without starting |
| `stop` | none | Ramps to a stop; also cancels any goto/move in progress |
| `reverse` | none | Flips the direction |
| `move` | `direction`, `speed`, and `degrees` (relative, non-zero) **or** `position` (0..360, travelling in that direction) | Moves, then carries on with the previous run/speed/direction settings |
| `goto` | `position` (degrees, modulo 360) | Moves the shortest way to that angle, then carries on |
| `setZero` | none | Makes the current shaft position angle 0 (cancels a move in progress) |

`id` and `identifier` are optional pass-through fields echoed in the reply. Speed changes ramp at `ACCEL_RPM_S` (20 RPM/s) from a `START_RPM` (2 RPM) jump. There is no homing, so angles are relative to where the shaft was at power-on. Unknown motors (no subscription) are not answered.

#### `<base>/<motor>/response`

Published (QoS 1, not retained) only for commands that carry an `id`, plus limit trips (below). It is the command's own JSON plus `outcome` and `position` (the shaft angle in degrees when it was sent):

```json
{"cmd": "move", "direction": "cw", "speed": 8, "degrees": 90, "id": "abc", "outcome": "completed", "position": 90.0}
```

| `outcome` | Meaning |
|---|---|
| `completed` | `run`, `set`, `stop`, `reverse`, `setZero`: sent immediately after applying. `move`, `goto`: sent when the target is reached |
| `interrupted` | a `move`/`goto` was cancelled by `stop` or a newer command on the same motor |
| `rejected` | the command was invalid; `error` says why (e.g. `move needs degrees or position`) |
| `limit` | a limit switch halted the motor, see below |

Commands without an `id` get no reply, so the live speed slider causes no response traffic.

#### Limit switches

Each motor has two limit switches (`min`, `max`), defined by name in the board's `gpio` list and referenced by the motor's `limits`. A switch is active high. When either goes high (debounced, about 35 ms) that motor halts at once with no ramp-down, and the node publishes on `<base>/<motor>/response`, always, even when no command is active:

```json
{"cmd": "move", "id": "abc", "outcome": "limit", "switch": "m1_max", "limit": "max", "position": 187.5}
```

`cmd` (and `id`/`identifier`) echo the motor's active command (a `run`, `move` or `goto` that has not yet been answered) and are absent otherwise. A `move`/`goto` stopped by a limit gets this single `limit` response, not `interrupted`. Other motors are unaffected. A `<base>/event` is also published. A switch fires once per rising edge, so it must go low before it can fire again; a command that drives a motor further into a switch that is still high is not stopped.

### Device management (always available)

| Topic leaf | Payload | Effect |
|---|---|---|
| `rename` | new name (plain text, no `/ + #` or whitespace) | Saves the name, clears this node's retained topics (`status`, each `<motor>/angle`, `environment`, `online`) and **reboots**. The node then reappears under `node/<new name>/...`. Invalid names are ignored |
| `features` | JSON object of booleans, e.g. `{"stepper": false}`. Names must be in `status.supported` | Saves the flags and **reboots** (also clears retained topics). No-op if nothing changes. Invalid input ignored |
| `getnote` | any/empty | Node publishes the stored note to `<base>/note` |
| `setnote` | text, up to 1024 bytes | Saves the note and publishes it to `<base>/note` as confirmation. Too long: ignored |
| `interval` | seconds, integer 1–86400 (only with `environment` on) | Sets and persists the sensor sampling interval. Reflected in `status.env_interval` |

After a reboot the node reconnects, re-subscribes, and republishes `online` and `status`.

## Quick examples

```sh
# watch everything from one node
mosquitto_sub -h <broker> -t 'node/Node-a1b2c3/#' -v

# motor m1: spin at 8 RPM counter-clockwise, then go to 90 degrees, then stop
mosquitto_pub -h <broker> -t node/Node-a1b2c3/m1/command -m '{"cmd":"run","speed":8,"direction":"ccw"}'
mosquitto_pub -h <broker> -t node/Node-a1b2c3/m1/command -m '{"cmd":"goto","position":90,"id":"g1"}'
mosquitto_pub -h <broker> -t node/Node-a1b2c3/m1/command -m '{"cmd":"stop"}'

# motor m2: turn 180 degrees clockwise and wait for the reply
mosquitto_pub -h <broker> -t node/Node-a1b2c3/m2/command -m '{"cmd":"move","direction":"cw","speed":8,"degrees":180,"id":"mv1"}'
mosquitto_sub -h <broker> -t node/Node-a1b2c3/m2/response -v

# sample the environment sensor every minute
mosquitto_pub -h <broker> -t node/Node-a1b2c3/interval -m 60

# disable the stepper (node reboots)
mosquitto_pub -h <broker> -t node/Node-a1b2c3/features -m '{"stepper": false}'
```

## Behaviour notes

- The serial console and web page accept text commands (e.g. `m2 speed 8`, `all stop`; no prefix means the first motor), so state changed from any of them shows up in `status`.
- Only features that are on are subscribed/published: the motor topics require `stepper`, `interval`/`environment` require `environment`.
- The firmware keeps one connection per node; the broker is not secured beyond username/password.

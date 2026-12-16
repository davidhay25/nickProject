# Stepper

MicroPython firmware that runs 28BYJ-48 stepper motors (via ULN2003 driver boards) on several boards: currently an ESP32 (one motor) or a Raspberry Pi Pico W (up to four, independently powered). It's controlled over a serial console, a web page (WebSocket) and MQTT. There is no build step: the `.py` files and `index.html` are copied to the board and run there.

## Hardware

- Motor: 28BYJ-48 (4096 half-steps or 2048 full steps per output-shaft revolution, about 15 RPM max on 5 V). Driver: ULN2003, with IN1..IN4 wired to four GPIOs.
- MCU: any MicroPython board with Wi-Fi defined in `config.BOARDS` (see below).

## Multi-board support

The same code runs on every supported board. All board differences live in one place, `config.BOARDS`, and `config.BOARD` picks the active one. **The board is autodetected** from `sys.platform` (`"rp2"` gives `"pico"`, anything else `"esp32"`), so the same files can be copied to any board. Pins are still per board: edit the entry in `BOARDS` if your wiring differs.

| Board | `BOARD` | Pins (IN1..IN4) | Stepping | Notes |
|---|---|---|---|---|
| ESP32 | `"esp32"` | `m1`: 25, 26, 27, 17 | `"timer"` (`timer_id` 0) | One motor only. `wifi_txpower` 8 dBm to avoid watchdog resets on USB power. |
| Raspberry Pi Pico W | `"pico"` | `m1`: GP10..GP13, `m2`: GP14..GP17 | `"pio"` (`pio_sm` 0, 2) | Up to 4 motors. Pins are a default, not a verified wiring. `wifi_txpower` None (default). |

- Each `BOARDS` entry has `steppers`, `stepping` (`"timer"` or `"pio"`), `timer_id`, `wifi_txpower`, `i2c`, `gpio` and `features`. `steppers` is a list of motors, each `{"name", "pins", "pio_sm", "limits"}`. `config.py` validates it (unique topic-safe names, no overlapping pins or state machines, `pio_sm % 4 != 3`, at most 4 motors on the Pico and 1 on the timer/ESP32 path, no reserved or I2C pins) and exposes `STEPPERS`, `LIMIT_SWITCHES`, `STEPPING`, `TIMER_ID` and `WIFI_TXPOWER`, which the rest of the code reads.
- **Limit switches:** every motor has exactly two, named in `limits` as (`min`, `max`). The switches themselves are ordinary named inputs in the board's `gpio` list (active high with a pull-down); a stepper only references them by name, and a switch belongs to one stepper. A `gpio` pin that no stepper references is an event-only input.
- `main.py` builds one driver and one `Stepper` per `STEPPERS` entry (`build_motors()` returns `{name: Stepper}`) and starts one `run()` task each. `"timer"` uses `stepper.ULN2003` (`machine.Timer`); `"pio"` imports `pio_driver.PioULN2003` (RP2 only, so it is imported only when selected).
- **Different boards have different pin connections.** Each stepper's `pins` (a 4-tuple in IN1..IN4 order) and the `gpio` list are the only wiring-specific settings. Nothing else in the code hardcodes pins.
- To add a board, add an entry to `BOARDS`. Keep every board-specific value there, and never hardcode pins, timer IDs or state machine IDs in `stepper.py`, `web.py` or `main.py`. For a new MCU, also check that `machine.Pin`, `machine.Timer` and `network.WLAN` (including `txpower`) behave the same, and check its pin restrictions.
- ESP32 pin rules (also in `config.py`): avoid strapping pins (0, 2, 5, 12, 15), flash pins (6-11) and input-only pins (34-39).
- Pico rules: use a Pico W for Wi-Fi, and avoid GP23, GP24, GP25 and GP29 (Wi-Fi chip). PIO stepping uses two state machines (`pio_sm` and `pio_sm + 1`, same PIO block, so not 3 or 7) that time and output the steps in hardware, so network and other Python work can't disturb them. PIO needs IN1..IN4 on consecutive GPIOs. The Pico always uses PIO stepping; there is no timer option.
- Other per-board settings outside the code: the serial port (the PyCharm MicroPython Tools plugin stores it in `.idea/micropython-tools-settings.xml`).

## Layout

| File | Role |
|---|---|
| `main.py` | Entry point. Builds a driver (`ULN2003` or `PioULN2003`, per `config.STEPPING`) + `Stepper` for each `config.STEPPERS` entry, starts the asyncio tasks, runs the serial console. |
| `config.py` | All hardware and motion settings: pins, steps/rev, RPM limits, defaults, Wi-Fi txpower, MQTT and web settings. |
| `credentials.py` | Wi-Fi SSID/password and MQTT user/password. Holds secrets, so keep it out of version control and never copy its values into docs, logs or commits. |
| `stepper.py` | `ULN2003` (coil sequences stepped from a `machine.Timer`), `Stepper` (speed ramp, direction, goto, status) and `watch_angle()`. |
| `pio_driver.py` | `PioULN2003`: RP2-only driver that times and outputs steps with PIO. Imported only when `STEPPING == "pio"`. |
| `commands.py` | `execute(motor, body)`: runs one JSON command dict (the MQTT `<motor>/command` payload). `handle_line(motors, line)`: text commands with an optional motor name or `all` prefix (no prefix = first motor), built on `handle(motor, line)`. Also `HELP` and `format_status()`. |
| `gpio_inputs.py` | Polls `config.GPIO_PINS` (5 ms, 30 ms debounce). A limit switch edge calls `Stepper.halt()` on its motor, bumps that motor's trip counter and queues a `limit_trips` entry for `mqtt_bridge`. |
| `serial_console.py` | stdin command loop and a 1 s angle reporter per motor. |
| `web.py` | Hand-rolled HTTP + WebSocket server. `GET /` serves `index.html`; `/ws` carries text commands (motor name prefix, e.g. `m2 speed 8`) and status. Status is a per-motor map `{"status": {m1: {...}, m2: {...}}}`; a limit switch trip is pushed as `{"limit": {"motor", "switch", "limit"}, "status": {...}}`. |
| `index.html` | Control page: one card per motor (own dial, speed slider, direction, start/stop, goto), built from a `<template>` when the first status arrives, with a "Limit hit" note on the card that tripped. `%MAX_RPM%`, `%ACCEL_RPM_S%`, `%START_RPM%` and `%GOTO_RPM%` are filled in from `config` by `web._load_page()`. |
| `wifi.py` | `keep_wifi()`: connect and reconnect. |
| `mqtt_bridge.py` | MQTT subscribe/publish. |
| `sensors.py` | Environment sensor (feature `environment`): `DRIVERS` registry, hardware I2C setup, async `sample()` and `environment_task()`, which logs readings (`ENV_LOG_TO_CONSOLE`) every `ENV_SAMPLE_INTERVAL_S` and keeps the latest one for `mqtt_bridge`. Add a device with a driver class in `lib/` plus a registry entry. `lib/bme280.py` is the BME280 driver (forced mode, integer maths). Wiring: SDA/SCL per `BOARDS[...]["i2c"]` (ESP32 Qwiic: GPIO23 SDA/GPIO22 SCL; Pico GP4/GP5 unverified), address `ENV_I2C_ADDR` 0x77 (0x76 if jumpered). Sensor failures are logged and retried with backoff. Set `ENV_SAMPLE_INTERVAL_S` to 60 for normal use. |
| `features.py` | Per-device feature flags. Defaults per board in `config.BOARDS[...]["features"]`; overrides in `features.json` on the device (don't overwrite it on deploy). Change with MQTT `<base>/features` `{"stepper": false}` (saves and reboots). Status lists `supported` and `features`. |
| `lib/mqtt_as/` | Vendored MQTT client for MicroPython. |
| `.venv/` | Host-side tools only (`mpremote`, `pyserial`). Not deployed. |

## Architecture notes

- Serial and web send text commands through `commands.handle_line()`; MQTT sends one JSON command per motor through `commands.execute()`. Both end up on the same `Stepper` methods, so behaviour stays identical. Add new commands in `commands.py`. The text commands are `speed`, `dir`, `reverse`, `start`, `stop`, `goto`, `zero`, `status` and `help`, optionally prefixed by a motor name or `all`.
- `Stepper` is the interface the rest of the app uses (`set_speed`, `set_direction`, `start`, `stop`, `goto`, `status`). `Stepper` drives a driver through a small interface: `position`, `set_rate(hz, direction)`, `set_limit(pos)` (never step past a goto target), `release()` and `close()`. `ULN2003` (timer) and `PioULN2003` (PIO) implement it; a STEP/DIR driver could too.
- The driver times the steps; the `Stepper.run()` asyncio task only ramps speed and retunes the step rate every `RAMP_MS` (20 ms). asyncio sleeps (e.g. on the ESP32) are too coarse (about 10 ms) to time steps.
  - `ULN2003` uses a `Timer`, one step per tick. Its callbacks are soft (scheduled), so Python work delays them.
  - `PioULN2003` uses a pacer state machine (step interval, fed through its TX FIFO) and a coils state machine (outputs patterns, with a step budget in Y so a goto stops exactly). Python reads the position by exec'ing `mov(isr, y)` + `push` on the coils machine.
- With the timer driver, network I/O can delay timer callbacks and cost steps. That is why:
  - the web server uses a plain non-blocking `accept` polled every 100 ms, and one task polls all WebSockets every 50 ms instead of using `asyncio.start_server`;
  - the page uses WebSockets instead of HTTP polling;
  - MQTT's client polls its socket every `config.MQTT_POLL_MS` (100 ms; the vendored `mqtt_as` was patched to make its fixed 5 ms configurable), since frequent polling disturbs timer-based step timing. `mqtt_bridge()` manages Wi-Fi through `mqtt_as`; don't also start `keep_wifi()` when MQTT is enabled.
  - `_on_tick` drops ticks that arrive under half an interval after the previous step.

  Treat any new network or periodic work as a risk to step timing, and avoid adding polling loops.
- `position` is in steps since boot, and `angle` is relative to the power-on position. There is no homing. A limit switch calls `Stepper.halt()` (stop with no ramp-down), which also cancels a pending goto/move. Switches are edge-triggered like every other `gpio` input: a switch that is still high does not block a new command, and it must go low before it fires again.
- `goto` takes the shortest path, then the motor resumes its previous speed and direction settings. `stop` cancels a goto.

## Running and deploying

There are no tests or build tooling. Deploy with `mpremote` from `.venv`, or the PyCharm MicroPython Tools plugin:

```
# the board is autodetected; pio_driver.py is only needed on the Pico, but is harmless elsewhere
.venv/bin/mpremote connect <port> fs cp main.py config.py credentials.py stepper.py pio_driver.py commands.py gpio_inputs.py serial_console.py web.py mqtt_bridge.py sensors.py index.html :
.venv/bin/mpremote connect <port> fs cp -r lib/mqtt_as :/lib/
.venv/bin/mpremote connect <port> fs cp lib/bme280.py :/lib/
.venv/bin/mpremote connect <port> reset
.venv/bin/mpremote connect <port> repl     # serial console / logs
```

- `mqtt_bridge.py`, `gpio_inputs.py` and `lib/mqtt_as/` are required for MQTT operation (`gpio_inputs.py` only when `gpio` pins are configured).
- `main.py` runs automatically on boot. The web UI is at `http://<board-ip>:80/`, and the IP is printed on boot (`web: http://...`).
- MQTT subscribes to `<prefix>/<motor>/command` for each motor (one JSON command: `run`, `set`, `stop`, `reverse`, `move`, `goto`, `setZero`) and `<prefix>/rename`. Publish commands without retain so they do not run again on reboot. A command with an `id` gets a reply on `<prefix>/<motor>/response` (`completed`, `interrupted`, `rejected` or `limit`); a limit switch always produces a `limit` response. It publishes retained `<prefix>/<motor>/angle` updates while moving and a retained `<prefix>/status` JSON (including `name`, `ip`, `board`, `stepper_count` and a `steppers` map of per-motor `running`, `speed`, `direction`, `goto`, `angle` and `actual_rpm`) when settings or the IP change. With the `environment` feature on it also publishes retained `<prefix>/environment` JSON, e.g. `{"sensor":"bme280","temperature":21.4,"humidity":45.2,"pressure":1013.2}` (C, %RH, hPa), once per new reading and only while connected. `<prefix>/online` is retained as `1` while connected and has a retained `0` last will on disconnect.

## Conventions

- `MQTT.md` documents every MQTT topic and payload for external consumers. Update it in the same change whenever MQTT behaviour changes (`mqtt_bridge.py`, `commands.py`, status/event/environment payloads).

- The code is MicroPython. Use only modules available on the board (`machine`, `network`, `asyncio`, `time.ticks_*`, ...) and keep it small and allocation-light.
- Host-side files (`.venv`, `.idea`) must not be copied to the board.
- Keep config values in `config.py` and secrets in `credentials.py`.

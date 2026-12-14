# Stepper

MicroPython firmware that runs a 28BYJ-48 stepper motor (via a ULN2003 driver board) on several boards: currently an ESP32 or a Raspberry Pi Pico W. It's controlled over a serial console, a web page (WebSocket) and MQTT. There is no build step: the `.py` files and `index.html` are copied to the board and run there.

## Hardware

- Motor: 28BYJ-48 (4096 half-steps or 2048 full steps per output-shaft revolution, about 15 RPM max on 5 V). Driver: ULN2003, with IN1..IN4 wired to four GPIOs.
- MCU: any MicroPython board with Wi-Fi defined in `config.BOARDS` (see below).

## Multi-board support

The same code runs on every supported board. All board differences live in one place, `config.BOARDS`, and `config.BOARD` picks the active one. **The board is autodetected** from `sys.platform` (`"rp2"` gives `"pico"`, anything else `"esp32"`), so the same files can be copied to any board. Pins are still per board: edit the entry in `BOARDS` if your wiring differs.

| Board | `BOARD` | Pins (IN1..IN4) | Stepping | Notes |
|---|---|---|---|---|
| ESP32 | `"esp32"` | 25, 26, 27, 17 | `"timer"` (`timer_id` 0) | `wifi_txpower` 8 dBm to avoid watchdog resets on USB power. |
| Raspberry Pi Pico W | `"pico"` | GP10..GP13 | `"pio"` (`pio_sm` 0) | Pins are a default, not a verified wiring. `wifi_txpower` None (default). |

- Each `BOARDS` entry has `pins`, `stepping` (`"timer"` or `"pio"`), `timer_id` and/or `pio_sm`, and `wifi_txpower`. `config.py` validates the choice and exposes it as `PINS`, `STEPPING`, `TIMER_ID`, `PIO_SM` and `WIFI_TXPOWER`, which the rest of the code reads.
- `main.py` builds the driver from `STEPPING`: `"timer"` uses `stepper.ULN2003` (`machine.Timer`); `"pio"` imports `pio_driver.PioULN2003` (RP2 only, so it is imported only when selected).
- **Different boards have different pin connections.** `PINS` (a 4-tuple in IN1..IN4 order) is the only wiring-specific setting. Nothing else in the code hardcodes pins.
- To add a board, add an entry to `BOARDS`. Keep every board-specific value there, and never hardcode pins, timer IDs or state machine IDs in `stepper.py`, `web.py` or `main.py`. For a new MCU, also check that `machine.Pin`, `machine.Timer` and `network.WLAN` (including `txpower`) behave the same, and check its pin restrictions.
- ESP32 pin rules (also in `config.py`): avoid strapping pins (0, 2, 5, 12, 15), flash pins (6-11) and input-only pins (34-39).
- Pico rules: use a Pico W for Wi-Fi, and avoid GP23, GP24, GP25 and GP29 (Wi-Fi chip). PIO stepping uses two state machines (`pio_sm` and `pio_sm + 1`, same PIO block, so not 3 or 7) that time and output the steps in hardware, so network and other Python work can't disturb them. PIO needs IN1..IN4 on consecutive GPIOs. The Pico always uses PIO stepping; there is no timer option.
- Other per-board settings outside the code: the serial port (the PyCharm MicroPython Tools plugin stores it in `.idea/micropython-tools-settings.xml`).

## Layout

| File | Role |
|---|---|
| `main.py` | Entry point. Builds the driver (`ULN2003` or `PioULN2003`, per `config.STEPPING`) + `Stepper` from `config`, starts the asyncio tasks, runs the serial console. |
| `config.py` | All hardware and motion settings: pins, steps/rev, RPM limits, defaults, Wi-Fi txpower, MQTT and web settings. |
| `credentials.py` | Wi-Fi SSID/password and MQTT user/password. Holds secrets, so keep it out of version control and never copy its values into docs, logs or commits. |
| `stepper.py` | `ULN2003` (coil sequences stepped from a `machine.Timer`), `Stepper` (speed ramp, direction, goto, status) and `watch_angle()`. |
| `pio_driver.py` | `PioULN2003`: RP2-only driver that times and outputs steps with PIO. Imported only when `STEPPING == "pio"`. |
| `commands.py` | `handle(motor, line)`: the text command parser shared by every transport, plus `HELP` and `format_status()`. |
| `serial_console.py` | stdin command loop and a 1 s angle reporter. |
| `web.py` | Hand-rolled HTTP + WebSocket server. `GET /` serves `index.html`; `/ws` carries commands and status. |
| `index.html` | Control page. `%MAX_RPM%`, `%ACCEL_RPM_S%`, `%START_RPM%` and `%GOTO_RPM%` are filled in from `config` by `web._load_page()`. |
| `wifi.py` | `keep_wifi()`: connect and reconnect. |
| `mqtt_bridge.py` | MQTT subscribe/publish. |
| `sensors.py` | Environment sensor (feature `environment`): `DRIVERS` registry, hardware I2C setup, async `sample()` and `environment_task()`, which logs readings (`ENV_LOG_TO_CONSOLE`) every `ENV_SAMPLE_INTERVAL_S` and keeps the latest one for `mqtt_bridge`. Add a device with a driver class in `lib/` plus a registry entry. `lib/bme280.py` is the BME280 driver (forced mode, integer maths). Wiring: SDA/SCL per `BOARDS[...]["i2c"]` (ESP32 Qwiic: GPIO23 SDA/GPIO22 SCL; Pico GP4/GP5 unverified), address `ENV_I2C_ADDR` 0x77 (0x76 if jumpered). Sensor failures are logged and retried with backoff. Set `ENV_SAMPLE_INTERVAL_S` to 60 for normal use. |
| `features.py` | Per-device feature flags. Defaults per board in `config.BOARDS[...]["features"]`; overrides in `features.json` on the device (don't overwrite it on deploy). Change with MQTT `<base>/features` `{"stepper": false}` (saves and reboots). Status lists `supported` and `features`. |
| `lib/mqtt_as/` | Vendored MQTT client for MicroPython. |
| `mosquitto/`, `start-mosquitto.sh` | Local Mosquitto broker in Docker on the Mac (anonymous, port 1883). Only needed for MQTT. |
| `.venv/` | Host-side tools only (`mpremote`, `pyserial`). Not deployed. |

## Architecture notes

- Every transport (serial, web, MQTT) sends text commands through `commands.handle()`, so behaviour stays identical. Add new commands there. The commands are `speed`, `dir`, `reverse`, `start`, `stop`, `goto`, `status` and `help`.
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
- `position` is in steps since boot, and `angle` is relative to the power-on position. There is no homing or limit switch.
- `goto` takes the shortest path, then the motor resumes its previous speed and direction settings. `stop` cancels a goto.

## Running and deploying

There are no tests or build tooling. Deploy with `mpremote` from `.venv`, or the PyCharm MicroPython Tools plugin:

```
# the board is autodetected; pio_driver.py is only needed on the Pico, but is harmless elsewhere
.venv/bin/mpremote connect <port> fs cp main.py config.py credentials.py stepper.py pio_driver.py commands.py serial_console.py web.py mqtt_bridge.py sensors.py index.html :
.venv/bin/mpremote connect <port> fs cp -r lib/mqtt_as :/lib/
.venv/bin/mpremote connect <port> fs cp lib/bme280.py :/lib/
.venv/bin/mpremote connect <port> reset
.venv/bin/mpremote connect <port> repl     # serial console / logs
```

- `mqtt_bridge.py` and `lib/mqtt_as/` are required for MQTT operation.
- `main.py` runs automatically on boot. The web UI is at `http://<board-ip>:80/`, and the IP is printed on boot (`web: http://...`).
- MQTT subscribes to `<prefix>/speed`, `<prefix>/direction`, `<prefix>/goto`, `<prefix>/start`, `<prefix>/stop`, `<prefix>/reverse` and `<prefix>/rename`. Publish commands without retain so they do not run again on reboot. It publishes retained `<prefix>/angle` updates while moving and a retained `<prefix>/status` JSON (including `name`, `ip`, `board`, `running`, `speed`, `direction`, `goto`, `angle` and `actual_rpm`) when settings or the IP change. With the `environment` feature on it also publishes retained `<prefix>/environment` JSON, e.g. `{"sensor":"bme280","temperature":21.4,"humidity":45.2,"pressure":1013.2}` (C, %RH, hPa), once per new reading and only while connected. `<prefix>/online` is retained as `1` while connected and has a retained `0` last will on disconnect. Start the broker with `./start-mosquitto.sh`.

## Conventions

- `MQTT.md` documents every MQTT topic and payload for external consumers. Update it in the same change whenever MQTT behaviour changes (`mqtt_bridge.py`, `commands.py`, status/event/environment payloads).

- The code is MicroPython. Use only modules available on the board (`machine`, `network`, `asyncio`, `time.ticks_*`, ...) and keep it small and allocation-light.
- Host-side files (`.venv`, `mosquitto/`, `start-mosquitto.sh`, `.idea`) must not be copied to the board.
- Keep config values in `config.py` and secrets in `credentials.py`.

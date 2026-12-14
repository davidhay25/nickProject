# Hardware and motion settings. Adjust for your board and motor.

# The board is autodetected: RP2 chips (Pico) use "pico", anything else uses "esp32".
import sys
BOARD = "pico" if sys.platform == "rp2" else "esp32"

# Per-board wiring and hardware differences. Everything else below is shared.
# All boards of the same type must have the same values for these settings.
#   pins:        GPIO numbers wired to ULN2003 IN1..IN4, in order.
#   stepping:    "timer" (machine.Timer callback) or "pio" (RP2 only: steps timed in
#                hardware, unaffected by network or other work; needs consecutive pins).
#   timer_id:    machine.Timer id for "timer" stepping.
#   pio_sm:      first of the two PIO state machines used by "pio" stepping (not 3 or 7).
#   wifi_txpower: Wi-Fi transmit power in dBm (see WIFI_TXPOWER below), or None for default.
#   i2c:         hardware I2C bus for the environment sensor (id, sda, scl, freq).
#   gpio:        input pins that emit events: name, gpio (number), trigger ("rising" =
#                low->high, "falling" = high->low), stopRotation (stop the stepper).
BOARDS = {
    # Avoid strapping pins (0, 2, 5, 12, 15), flash pins (6-11) and input-only pins (34-39).
    "esp32": {"pins": (25, 26, 27, 17), "stepping": "timer", "timer_id": 0, "wifi_txpower": 8,
              # SparkFun ESP32 Thing Plus Qwiic connector: SDA=GPIO23, SCL=GPIO22.
              "i2c": {"id": 0, "sda": 23, "scl": 22, "freq": 400000},

              # Rising trigger = active high; the internal pull-down is enabled to match.

              "gpio": [
                  {"name": "input1", "gpio": 18, "trigger": "rising", "stopRotation": True},
                  {"name": "input2", "gpio": 19, "trigger": "rising", "stopRotation": True},
              ],
              "features": {"stepper": True, "environment": True}},
    # Raspberry Pi Pico W. Avoid GP23, GP24, GP25 and GP29 (used by the Wi-Fi chip).
    # GP10..GP13 are ordinary GPIOs; change to match your wiring.
    # The Pico always uses PIO stepping.
    "pico": {"pins": (10, 11, 12, 13), "stepping": "pio", "pio_sm": 0, "wifi_txpower": None,
             "i2c": {"id": 0, "sda": 4, "scl": 5, "freq": 400000},  # GP4/GP5: check wiring
             "gpio": [],
             "features": {"stepper": True, "environment": False}},
}
if BOARD not in BOARDS:
    raise ValueError("unknown BOARD %r (choose from %s)" % (BOARD, ", ".join(BOARDS)))
_board = BOARDS[BOARD]

PINS = _board["pins"]
STEPPING = _board["stepping"]
if STEPPING not in ("timer", "pio"):
    raise ValueError("unknown stepping %r (choose timer or pio)" % STEPPING)
TIMER_ID = _board.get("timer_id")
PIO_SM = _board.get("pio_sm")

# 28BYJ-48 geared motor: 4096 half-steps (2048 full steps) per output-shaft revolution.
HALF_STEP = True
STEPS_PER_REV = 4096 if HALF_STEP else 2048

# Motion limits (output-shaft RPM). The 28BYJ-48 on 5 V tops out around 15 RPM.
MAX_RPM = 15.0
START_RPM = 2.0      # speed the motor can jump to/from instantly without stalling
ACCEL_RPM_S = 20.0   # ramp rate in RPM per second
GOTO_RPM = MAX_RPM   # top speed used when moving to a requested angle

# Behaviour at power-up / reboot.
DEFAULT_SPEED = 10.0     # RPM
DEFAULT_DIRECTION = "cw"
AUTOSTART = True         # start turning immediately at DEFAULT_SPEED

# De-energise the coils when stopped (the ULN2003 and motor get hot otherwise).
RELEASE_WHEN_STOPPED = True

# Wi-Fi transmit power in dBm, set per board in BOARDS (ESP32 default is ~20). Lower values cut the current
# spikes that were causing watchdog resets on USB power, at the cost of range.
# Set to None to use the default.
WIFI_TXPOWER = _board["wifi_txpower"]

# Optional features and their defaults per board (BOARDS[...]["features"]). Set a
# feature to False for a board that lacks the hardware. Per-device overrides are kept in
# features.json and changed by publishing {"stepper": false} to <base>/features (reboots).
# Add a new sensor by adding one entry here and one module that main.py starts.
import features
FEATURE_DEFAULTS = _board.get("features", {})
FEATURES = features.load(FEATURE_DEFAULTS)
STEPPER_ENABLED = FEATURES.get("stepper", False)
ENV_ENABLED = FEATURES.get("environment", False)

# Environment sensor (feature "environment"): I2C pins come from BOARDS[...]["i2c"].
# Sensors are listed in sensors.DRIVERS. ENV_I2C_ADDR is 0x77 on the SparkFun BME280
# (0x76 if the address jumper is cut). Readings go to <base>/environment (retained JSON
# that also includes the device "name").
I2C = _board.get("i2c")
ENV_SENSOR = "bme280"
ENV_I2C_ADDR = 0x77
ENV_SAMPLE_INTERVAL_S = 5     # seconds; default, overridden by env_interval.txt / <base>/interval
if ENV_ENABLED:
    import sensors
    ENV_SAMPLE_INTERVAL_S = sensors.load_interval(ENV_SAMPLE_INTERVAL_S)
ENV_LOG_TO_CONSOLE = True

# GPIO input events: published (not retained) as JSON {name, state, trigger, stopRotation}
# to <base>/event. A signal must stay stable for GPIO_DEBOUNCE_MS to count, and must return
# to its non-trigger state before it can emit again.
GPIO_PINS = _board.get("gpio", [])
for _p in GPIO_PINS:
    if _p["trigger"] not in ("rising", "falling"):
        raise ValueError("gpio %r: trigger must be rising or falling" % _p["name"])
GPIO_DEBOUNCE_MS = 30

# Serve the device web page (needs the stepper). Off on the ESP32 to leave heap free for
# Wi-Fi/MQTT ("WiFi Out of Memory"); set True to re-enable it there.
WEB_ENABLED = (BOARD != "esp32") and STEPPER_ENABLED

# Unique name of this device, used in every MQTT topic. Generated on first boot
# (stepper-<chip id>) and kept in device_name.txt; change it by publishing to
# <base>/rename or from the device web page (the board then reboots).
import device_name
DEVICE_NAME = device_name.load()

# MQTT broker. Credentials live in credentials.py.
# <base> is <prefix>/<device name>, e.g. node/stepper-a1b2c3.
# Subscribes to <base>/speed (RPM, e.g. "8"), <base>/direction ("cw" / "ccw"),
# <base>/goto (degrees), <base>/start, <base>/stop, <base>/reverse and <base>/rename
# (new device name; the board reboots). Publish commands without retain so they do
# not run again on reboot.
# Publishes <base>/angle (degrees, retained) every second while moving and once on stopping,
# and <base>/status (retained JSON including name, ip, board, running, speed, direction,
# goto, angle and actual_rpm) when a setting or the IP changes. <base>/online is retained
# as "1" while connected, with a retained "0" last will when the connection is lost.
# MQTT_SERVER = "192.168.86.236"  # Mac running ./start-mosquitto.sh

MQTT_SERVER = "192.168.86.30"  # rpi
MQTT_PORT = 1883
MQTT_TOPIC_PREFIX = "node"
MQTT_BASE_TOPIC = MQTT_TOPIC_PREFIX + "/" + DEVICE_NAME
# How often (ms) mqtt_as checks the socket for incoming messages (library default 5).
# Fewer checks disturb timer-based step timing less; inbound commands wait up to this long.
MQTT_POLL_MS = 100

# Web interface: http://<esp32-ip>:<port>/ (live updates over a WebSocket at /ws)
WEB_PORT = 80
WEB_MAX_CLIENTS = 4      # simultaneous pages; each one adds a little network load

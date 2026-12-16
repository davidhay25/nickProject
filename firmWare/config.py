# Hardware and motion settings. Adjust for your board and motor.

# The board is autodetected: RP2 chips (Pico) use "pico", anything else uses "esp32".
import sys
BOARD = "pico" if sys.platform == "rp2" else "esp32"

# Per-board wiring and hardware differences. Everything else below is shared.
# All boards of the same type must have the same values for these settings.
#   steppers:    one entry per motor: name (the MQTT topic segment, e.g. node/<dev>/m1/command),
#                pins (GPIO numbers wired to ULN2003 IN1..IN4, in order), pio_sm (first of the
#                two PIO state machines used by "pio" stepping, not 3 or 7; the pairs are
#                (0,1) (2,3) (4,5) (6,7), so at most 4 motors) and limits (the names of its
#                two limit switches, "min" then "max", defined in gpio below). The "timer"
#                board (ESP32) supports exactly one stepper.
#   stepping:    "timer" (machine.Timer callback) or "pio" (RP2 only: steps timed in
#                hardware, unaffected by network or other work; needs consecutive pins).
#   timer_id:    machine.Timer id for "timer" stepping.
#   wifi_txpower: Wi-Fi transmit power in dBm (see WIFI_TXPOWER below), or None for default.
#   i2c:         hardware I2C bus for the environment sensor (id, sda, scl, freq).
#   gpio:        input pins that emit events: name, gpio (number), trigger ("rising" =
#                low->high, "falling" = high->low). A pin named in a stepper's limits is a limit
#                switch: when it triggers that motor halts at once. Each stepper needs two,
#                and a switch belongs to one stepper. Other pins only emit events.
BOARDS = {
    # Avoid strapping pins (0, 2, 5, 12, 15), flash pins (6-11) and input-only pins (34-39).
    "esp32": {"steppers": [{"name": "m1", "pins": (25, 26, 27, 17), "limits": ("m1_min", "m1_max")}],
              "stepping": "timer", "timer_id": 0, "wifi_txpower": 8,
              # SparkFun ESP32 Thing Plus Qwiic connector: SDA=GPIO23, SCL=GPIO22.
              "i2c": {"id": 0, "sda": 23, "scl": 22, "freq": 400000},

              # Rising trigger = active high; the internal pull-down is enabled to match.

              "gpio": [
                  {"name": "m1_min", "gpio": 18, "trigger": "rising"},
                  {"name": "m1_max", "gpio": 19, "trigger": "rising"},
              ],
              "features": {"stepper": True, "environment": True}},
    # Raspberry Pi Pico W. Avoid GP23, GP24, GP25 and GP29 (used by the Wi-Fi chip).
    # GP10..GP17 are ordinary GPIOs; change to match your wiring. A limit switch pin
    # with nothing wired reads low through its pull-down, so it never trips.
    # The Pico always uses PIO stepping.
    "pico": {"steppers": [
                 {"name": "m1", "pins": (10, 11, 12, 13), "pio_sm": 0, "limits": ("m1_min", "m1_max")},
                 {"name": "m2", "pins": (14, 15, 16, 17), "pio_sm": 2, "limits": ("m2_min", "m2_max")},
             ],
             "stepping": "pio", "wifi_txpower": None,
             "i2c": {"id": 0, "sda": 4, "scl": 5, "freq": 400000},  # GP4/GP5: check wiring
             "gpio": [
                 {"name": "m1_min", "gpio": 2, "trigger": "rising"},
                 {"name": "m1_max", "gpio": 3, "trigger": "rising"},
                 {"name": "m2_min", "gpio": 6, "trigger": "rising"},
                 {"name": "m2_max", "gpio": 7, "trigger": "rising"},
             ],
             "features": {"stepper": True, "environment": False}},
}
if BOARD not in BOARDS:
    raise ValueError("unknown BOARD %r (choose from %s)" % (BOARD, ", ".join(BOARDS)))
_board = BOARDS[BOARD]

STEPPERS = _board["steppers"]
STEPPING = _board["stepping"]
if STEPPING not in ("timer", "pio"):
    raise ValueError("unknown stepping %r (choose timer or pio)" % STEPPING)
TIMER_ID = _board.get("timer_id")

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
# (0x76 if the address jumper is cut). Readings go to <base>/environment (JSON, not
# retained, that also includes the device "name").
I2C = _board.get("i2c")
ENV_SENSOR = "bme280"
ENV_I2C_ADDR = 0x77
ENV_SAMPLE_INTERVAL_S = 5     # seconds; default, overridden by env_interval.txt / <base>/interval
if ENV_ENABLED:
    import sensors
    ENV_SAMPLE_INTERVAL_S = sensors.load_interval(ENV_SAMPLE_INTERVAL_S)
ENV_LOG_TO_CONSOLE = True

# GPIO input events: published (not retained) as JSON {name, state, trigger} to
# <base>/event, plus motor and limit ("min"/"max") for a stepper's limit switch.
# A signal must stay stable for GPIO_DEBOUNCE_MS to count, and must return
# to its non-trigger state before it can emit again.
GPIO_PINS = _board.get("gpio", [])
for _p in GPIO_PINS:
    if _p["trigger"] not in ("rising", "falling"):
        raise ValueError("gpio %r: trigger must be rising or falling" % _p["name"])
GPIO_DEBOUNCE_MS = 30

# Validate the motor and limit switch wiring. LIMIT_SWITCHES maps each limit switch name to
# (motor name, "min" or "max").
MAX_STEPPERS = 4 if STEPPING == "pio" else 1
RESERVED_PINS = (23, 24, 25, 29) if BOARD == "pico" else ()  # used by the Wi-Fi chip


def _validate_steppers():
    if not STEPPERS:
        raise ValueError("steppers: define at least one")
    if len(STEPPERS) > MAX_STEPPERS:
        raise ValueError("steppers: at most %d on %s" % (MAX_STEPPERS, BOARD))
    used = {}  # gpio -> what uses it

    def claim(gpio, what):
        if gpio in RESERVED_PINS:
            raise ValueError("%s: GPIO%d is reserved" % (what, gpio))
        if gpio in used:
            raise ValueError("%s: GPIO%d is already used by %s" % (what, gpio, used[gpio]))
        used[gpio] = what

    if ENV_ENABLED and I2C:
        claim(I2C["sda"], "i2c sda")
        claim(I2C["scl"], "i2c scl")
    gpio_names = {}
    for p in GPIO_PINS:
        if p["name"] in gpio_names:
            raise ValueError("gpio: duplicate name %r" % p["name"])
        gpio_names[p["name"]] = p
    names = []
    sms = []
    switches = {}
    for s in STEPPERS:
        name = s["name"]
        if not name or name in names:
            raise ValueError("stepper name %r missing or duplicated" % name)
        for ch in "/+# ":
            if ch in name:
                raise ValueError("stepper name %r must not contain %r" % (name, ch))
        names.append(name)
        pins = tuple(s["pins"])
        if len(pins) != 4:
            raise ValueError("stepper %s: pins needs four GPIOs (IN1..IN4)" % name)
        for g in pins:
            claim(g, "stepper %s" % name)
        if STEPPING == "pio":
            sm = s.get("pio_sm")
            if sm is None or not 0 <= sm <= 7:
                raise ValueError("stepper %s: pio_sm must be 0..7" % name)
            if sm % 4 == 3:
                raise ValueError("stepper %s: pio_sm %d needs the next state machine in the same PIO block (not 3 or 7)" % (name, sm))
            for x in (sm, sm + 1):
                if x in sms:
                    raise ValueError("stepper %s: PIO state machine %d is already used" % (name, x))
                sms.append(x)
        limits = tuple(s.get("limits", ()))
        if len(limits) != 2 or limits[0] == limits[1]:
            raise ValueError("stepper %s: limits needs two different switch names" % name)
        for sw, which in zip(limits, ("min", "max")):
            if sw not in gpio_names:
                raise ValueError("stepper %s: limit switch %r is not in gpio" % (name, sw))
            if sw in switches:
                raise ValueError("limit switch %r is used by more than one stepper" % sw)
            switches[sw] = (name, which)
    for sw in switches:
        claim(gpio_names[sw]["gpio"], "limit switch %s" % sw)
    return switches


LIMIT_SWITCHES = _validate_steppers()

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
# Subscribes to <base>/<motor>/command for each stepper (one JSON command: run, set, stop,
# reverse, move, goto, setZero; a command with an "id" is answered on <base>/<motor>/response)
# and <base>/rename (new device name; the board reboots). Publish commands without retain so
# they do not run again on reboot.
# Publishes <base>/<motor>/angle (degrees, retained) every second while moving and once on
# stopping, and <base>/status (retained JSON including name, ip, board, stepper_count and a
# steppers map of running, speed, direction, goto, angle and actual_rpm per motor) when a
# setting or the IP changes. <base>/online is retained
# as "1" while connected, with a retained "0" last will when the connection is lost.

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

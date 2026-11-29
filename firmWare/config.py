# Hardware and motion settings. Adjust for your board and motor.

# Select the board in use; must be a key of BOARDS.
BOARD = "esp32"

# Per-board wiring and hardware differences. Everything else below is shared.
#   pins:        GPIO numbers wired to ULN2003 IN1..IN4, in order.
#   stepping:    "timer" (machine.Timer callback) or "pio" (RP2 only: steps timed in
#                hardware, unaffected by network or other work; needs consecutive pins).
#   timer_id:    machine.Timer id for "timer" stepping (-1 = virtual timer, the only kind on RP2).
#   pio_sm:      first of the two PIO state machines used by "pio" stepping (not 3 or 7).
#   wifi_txpower: Wi-Fi transmit power in dBm (see WIFI_TXPOWER below), or None for default.
BOARDS = {
    # Avoid strapping pins (0, 2, 5, 12, 15), flash pins (6-11) and input-only pins (34-39).
    "esp32": {"pins": (25, 26, 27, 17), "stepping": "timer", "timer_id": 0, "wifi_txpower": 8},
    # Raspberry Pi Pico W. Avoid GP23, GP24, GP25 and GP29 (used by the Wi-Fi chip).
    # GP10..GP13 are ordinary GPIOs; change to match your wiring.
    # Set "stepping" to "timer" to compare against the virtual-timer driver.
    "pico": {"pins": (10, 11, 12, 13), "stepping": "pio", "pio_sm": 0, "timer_id": -1,
             "wifi_txpower": None},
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
MQTT_SERVER = "192.168.86.23"  # Mac running ./start-mosquitto.sh
MQTT_PORT = 1883
MQTT_TOPIC_PREFIX = "node"
MQTT_BASE_TOPIC = MQTT_TOPIC_PREFIX + "/" + DEVICE_NAME
# How often (ms) mqtt_as checks the socket for incoming messages (library default 5).
# Fewer checks disturb timer-based step timing less; inbound commands wait up to this long.
MQTT_POLL_MS = 100

# Web interface: http://<esp32-ip>:<port>/ (live updates over a WebSocket at /ws)
WEB_PORT = 80
WEB_MAX_CLIENTS = 4      # simultaneous pages; each one adds a little network load

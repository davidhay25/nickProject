import asyncio
import time

# Events waiting to be published by the MQTT bridge: dicts with name, state, trigger and,
# for a limit switch, motor and limit.
pending = []
MAX_PENDING = 10
# Limit switch trips waiting to be published as <motor>/response: dicts with motor, switch,
# limit ("min"/"max") and state.
limit_trips = []
MAX_LIMIT_TRIPS = 10
# The same trips for the web page (web.py drains it); kept apart so the page and the MQTT
# bridge each see every trip.
web_limit_trips = []
trips = {}  # motor name -> count of limit trips; used to interrupt that motor's moves


def _log(msg):
    print("gpio: " + msg)


async def gpio_task(motors):
    """Watch the configured input pins; debounce; emit one event per trigger edge.

    A pin only fires again after it has returned to its non-trigger (idle) state.
    The pin definitions are config.GPIO_PINS: name, gpio, trigger ("rising"/"falling").
    A pin that is one of a stepper's two limit switches (config.LIMIT_SWITCHES) also halts
    that motor at once and queues a limit_trips entry. Independent of the environment
    sensor and the stepper timer.
    """
    from machine import Pin
    import config
    pins = []
    for d in config.GPIO_PINS:
        rising = d["trigger"] == "rising"
        pull = Pin.PULL_DOWN if rising else Pin.PULL_UP
        try:
            pin = Pin(d["gpio"], Pin.IN, pull)
        except (ValueError, OSError) as e:
            _log("cannot use GPIO%s for %s: %s" % (d["gpio"], d["name"], e))
            continue
        trig_level = 1 if rising else 0
        # armed: seen idle since the last event. Start disarmed if already triggered.
        pins.append({"d": d, "pin": pin, "trig": trig_level, "stable": pin.value(),
                     "raw": pin.value(), "since": time.ticks_ms(),
                     "armed": pin.value() != trig_level,
                     "limit": config.LIMIT_SWITCHES.get(d["name"])})
        lim = config.LIMIT_SWITCHES.get(d["name"])
        _log("%s on GPIO%s, trigger %s%s" % (
            d["name"], d["gpio"], d["trigger"],
            ", %s limit of %s" % (lim[1], lim[0]) if lim else ""))
    debounce = config.GPIO_DEBOUNCE_MS
    while True:
        now = time.ticks_ms()
        for p in pins:
            v = p["pin"].value()
            if v != p["raw"]:
                p["raw"] = v
                p["since"] = now
                continue
            if v == p["stable"] or time.ticks_diff(now, p["since"]) < debounce:
                continue
            p["stable"] = v
            if v != p["trig"]:
                p["armed"] = True
                continue
            if not p["armed"]:
                continue
            p["armed"] = False
            d = p["d"]
            state = "high" if v else "low"
            ev = {"name": d["name"], "state": state, "trigger": d["trigger"]}
            lim = p["limit"]
            if lim:
                name, which = lim
                _log("%s triggered (%s): %s hit its %s limit" % (d["name"], d["trigger"], name, which))
                trips[name] = trips.get(name, 0) + 1
                m = motors.get(name) if motors else None
                if m:
                    m.halt()  # unconditional: also cancels a pending move/goto
                trip = {"motor": name, "switch": d["name"], "limit": which, "state": state}
                if len(limit_trips) < MAX_LIMIT_TRIPS:
                    limit_trips.append(trip)
                if config.WEB_ENABLED and len(web_limit_trips) < MAX_LIMIT_TRIPS:
                    web_limit_trips.append(trip)
                ev["motor"] = name
                ev["limit"] = which
            else:
                _log("%s triggered (%s)" % (d["name"], d["trigger"]))
            if len(pending) < MAX_PENDING:
                pending.append(ev)
        await asyncio.sleep_ms(5)

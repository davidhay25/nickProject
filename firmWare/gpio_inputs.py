import asyncio
import time

# Events waiting to be published by the MQTT bridge: dicts with name, state, trigger.
pending = []
MAX_PENDING = 10
trips = 0  # count of trigger edges on any configured pin; used to interrupt moves


def _log(msg):
    print("gpio: " + msg)


async def gpio_task(motor):
    """Watch the configured input pins; debounce; emit one event per trigger edge.

    A pin only fires again after it has returned to its non-trigger (idle) state.
    The pin definitions are config.GPIO_PINS: name, gpio, trigger ("rising"/"falling"),
    stopRotation. Independent of the environment sensor and the stepper timer.
    """
    global trips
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
                     "armed": pin.value() != trig_level})
        _log("%s on GPIO%s, trigger %s, stopRotation %s" % (
            d["name"], d["gpio"], d["trigger"], d.get("stopRotation", False)))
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
            trips += 1
            d = p["d"]
            _log("%s triggered (%s)" % (d["name"], d["trigger"]))
            if d.get("stopRotation") and motor and motor.status()["running"]:
                motor.stop()
            if len(pending) < MAX_PENDING:
                pending.append({"name": d["name"], "state": "high" if v else "low",
                                "trigger": d["trigger"], "stopRotation": bool(d.get("stopRotation"))})
        await asyncio.sleep_ms(5)

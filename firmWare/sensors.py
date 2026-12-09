import asyncio

# Environment sensor drivers: name -> (module, class). Imported only when selected, to
# save heap. A driver provides name, CONVERSION_MS, trigger() and read() -> dict | None
# (keys "temperature" in C, optionally "humidity" in %RH and "pressure" in hPa).
# Add a new device by adding a class and one entry here.
DRIVERS = {"bme280": ("bme280", "BME280")}


def make_i2c(cfg):
    # Hardware I2C: bit-banged SoftI2C would block the loop and jitter the stepper timer.
    from machine import I2C, Pin
    return I2C(cfg["id"], sda=Pin(cfg["sda"]), scl=Pin(cfg["scl"]), freq=cfg.get("freq", 400000))


def make_sensor(name, i2c, addr):
    module, cls = DRIVERS[name]
    return getattr(__import__(module), cls)(i2c, addr)


async def sample(sensor):
    # Start a one-shot measurement, let the chip convert while other tasks run, then read.
    sensor.trigger()
    await asyncio.sleep_ms(sensor.CONVERSION_MS)
    return sensor.read()


# Latest good reading, shared with the MQTT bridge. seq increases on every new reading,
# so a consumer publishes each reading once and nothing stale after a failure.
latest = None
seq = 0

INTERVAL_FILE = "env_interval.txt"
MIN_INTERVAL_S = 1
MAX_INTERVAL_S = 86400


def load_interval(default):
    try:
        with open(INTERVAL_FILE) as f:
            v = int(f.read().strip())
        if MIN_INTERVAL_S <= v <= MAX_INTERVAL_S:
            return v
    except (OSError, ValueError):
        pass
    return default


def set_interval(config, text):
    """Apply and persist a new interval in seconds. Returns an error string or None."""
    try:
        v = int(float(text.strip()))
    except ValueError:
        return "not a number"
    if v < MIN_INTERVAL_S or v > MAX_INTERVAL_S:
        return "interval must be %d-%d seconds" % (MIN_INTERVAL_S, MAX_INTERVAL_S)
    config.ENV_SAMPLE_INTERVAL_S = v
    try:
        with open(INTERVAL_FILE, "w") as f:
            f.write(str(v))
    except OSError as e:
        return "could not save interval: %s" % e
    return None


def _log(msg):
    print("env: " + msg)


async def environment_task():
    global latest, seq
    import gc
    import config
    sensor = None
    fails = 0
    while True:
        try:
            if sensor is None:
                i2c = make_i2c(config.I2C)
                found = i2c.scan()
                if not found:
                    raise OSError("no I2C devices on SDA=%s SCL=%s: check wiring/power" % (
                        config.I2C["sda"], config.I2C["scl"]))
                addr = config.ENV_I2C_ADDR
                if addr not in found:
                    # BME280 is 0x76 or 0x77 depending on the address jumper.
                    alt = [a for a in found if a in (0x76, 0x77)]
                    _log("nothing at 0x%02x; found %s" % (addr, [hex(a) for a in found]))
                    if not alt:
                        raise OSError("no BME280 address found")
                    addr = alt[0]
                sensor = make_sensor(config.ENV_SENSOR, i2c, addr)
                _log("%s ready at 0x%02x (mem_free %d)" % (config.ENV_SENSOR, addr, gc.mem_free()))
            reading = await sample(sensor)
            if reading is None:
                raise OSError("no data")
            fails = 0
            latest = reading
            seq += 1
            if config.ENV_LOG_TO_CONSOLE:
                _log("%s" % reading)
        except Exception as e:  # never let a sensor problem reach the event loop
            fails += 1
            latest = None
            _log("%s failed (%s: %s), attempt %d" % (config.ENV_SENSOR, type(e).__name__, e, fails))
            if fails >= 3:
                sensor = None  # re-initialise (re-read calibration) on the next try
        gc.collect()  # outside the read, so GC pauses do not land mid-step
        # Back off while failing, but never wait less than the sample interval.
        delay = config.ENV_SAMPLE_INTERVAL_S
        if fails:
            delay = min(max(delay, 1) * (1 << min(fails, 4)), 300)
        await asyncio.sleep(delay)

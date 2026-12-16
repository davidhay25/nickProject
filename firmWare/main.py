import asyncio
import gc
gc.collect()
import config
from serial_console import serial_console, angle_reporter
from mqtt_bridge import mqtt_bridge


def _report_memory():
    import os
    print("heap: %d free / %d total bytes" % (gc.mem_free(), gc.mem_free() + gc.mem_alloc()))
    try:
        import esp  # ESP32 only
        print("flash: %d bytes (chip)" % esp.flash_size())
    except (ImportError, AttributeError):
        pass
    try:
        s = os.statvfs("/")
        print("flash fs: %d free / %d total bytes" % (s[0] * s[3], s[0] * s[2]))
    except Exception as e:
        print("flash fs: unavailable (%s)" % e)


_report_memory()
if config.WEB_ENABLED:
    from web import web_server
else:
    print("web: disabled on %s" % config.BOARD)


async def main(motors):
    # motors is {name: Stepper}, empty when the stepper feature is disabled on this device.
    for name, motor in motors.items():
        asyncio.create_task(motor.run())
        asyncio.create_task(angle_reporter(name, motor))
    if config.ENV_ENABLED:
        from sensors import environment_task
        asyncio.create_task(environment_task())
    if config.GPIO_PINS:
        from gpio_inputs import gpio_task
        asyncio.create_task(gpio_task(motors))
    # mqtt_as manages Wi-Fi and reconnects the broker connection.
    asyncio.create_task(mqtt_bridge(motors))
    if config.WEB_ENABLED and motors:
        asyncio.create_task(web_server(motors))
    await serial_console(motors)


def build_motors():
    # One Stepper per config.STEPPERS entry, in order: {name: Stepper}.
    return {s["name"]: build_motor(s) for s in config.STEPPERS}


def build_motor(spec):
    from stepper import ULN2003, Stepper
    if config.STEPPING == "pio":
        from pio_driver import PioULN2003  # imports rp2, so only on RP2 boards
        driver = PioULN2003(spec["pins"], half_step=config.HALF_STEP, sm_id=spec["pio_sm"])
    else:
        driver = ULN2003(spec["pins"], half_step=config.HALF_STEP, timer_id=config.TIMER_ID)
    motor = Stepper(
        driver,
        steps_per_rev=config.STEPS_PER_REV,
        max_rpm=config.MAX_RPM,
        start_rpm=config.START_RPM,
        accel_rpm_s=config.ACCEL_RPM_S,
        goto_rpm=config.GOTO_RPM,
        release_when_stopped=config.RELEASE_WHEN_STOPPED,
    )
    motor.set_speed(config.DEFAULT_SPEED)
    motor.set_direction(config.DEFAULT_DIRECTION)
    if config.AUTOSTART:
        motor.start()
    return motor


print("features:", config.FEATURES)
motors = build_motors() if config.STEPPER_ENABLED else {}

try:
    asyncio.run(main(motors))
finally:
    for _m in motors.values():
        _m.close()
    asyncio.new_event_loop()

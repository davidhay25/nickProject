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


async def main(motor):
    # motor is None when the stepper feature is disabled on this device.
    if motor:
        asyncio.create_task(motor.run())
        asyncio.create_task(angle_reporter(motor))
    if config.ENV_ENABLED:
        from sensors import environment_task
        asyncio.create_task(environment_task())
    if config.GPIO_PINS:
        from gpio_inputs import gpio_task
        asyncio.create_task(gpio_task(motor))
    # mqtt_as manages Wi-Fi and reconnects the broker connection.
    asyncio.create_task(mqtt_bridge(motor))
    if config.WEB_ENABLED and motor:
        asyncio.create_task(web_server(motor))
    await serial_console(motor)


def build_motor():
    from stepper import ULN2003, Stepper
    if config.STEPPING == "pio":
        from pio_driver import PioULN2003  # imports rp2, so only on RP2 boards
        driver = PioULN2003(config.PINS, half_step=config.HALF_STEP, sm_id=config.PIO_SM)
    else:
        driver = ULN2003(config.PINS, half_step=config.HALF_STEP, timer_id=config.TIMER_ID)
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
motor = build_motor() if config.STEPPER_ENABLED else None

try:
    asyncio.run(main(motor))
finally:
    if motor:
        motor.close()
    asyncio.new_event_loop()

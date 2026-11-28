import asyncio
import config
from stepper import ULN2003, Stepper
from serial_console import serial_console, angle_reporter
from mqtt_bridge import mqtt_bridge
from web import web_server


async def main(motor):
    asyncio.create_task(motor.run())
    asyncio.create_task(angle_reporter(motor))
    # mqtt_as manages Wi-Fi and reconnects the broker connection.
    asyncio.create_task(mqtt_bridge(motor))
    asyncio.create_task(web_server(motor))
    await serial_console(motor)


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

try:
    asyncio.run(main(motor))
finally:
    motor.close()
    asyncio.new_event_loop()

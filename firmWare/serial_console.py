import asyncio
import sys
from commands import handle_line, HELP
from stepper import watch_angle


async def serial_console(motors):
    # motors is an empty dict when the stepper feature is disabled on this device.
    reader = asyncio.StreamReader(sys.stdin)
    print(HELP)
    while True:
        line = await reader.readline()
        if isinstance(line, bytes):
            line = line.decode()
        reply = handle_line(motors, line) if motors else "stepper disabled on this device"
        if reply:
            print(reply)


async def angle_reporter(name, motor, interval_s=1):
    async def send(angle):  #angle is a function in stepper.py
        print("angle %s: %.1f" % (name, angle))
    await watch_angle(motor, send, interval_s)

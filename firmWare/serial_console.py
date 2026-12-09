import asyncio
import sys
from commands import handle, HELP
from stepper import watch_angle


async def serial_console(motor):
    reader = asyncio.StreamReader(sys.stdin)
    print(HELP)
    while True:
        line = await reader.readline()
        if isinstance(line, bytes):
            line = line.decode()
        reply = handle(motor, line) if motor else "stepper disabled on this device"
        if reply:
            print(reply)


async def angle_reporter(motor, interval_s=1):
    async def send(angle):  #angle is a function in stepper.py
        print("angle: %.1f" % angle)
    await watch_angle(motor, send, interval_s)

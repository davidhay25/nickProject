import asyncio
from machine import Pin, Timer
from time import ticks_ms, ticks_us, ticks_add, ticks_diff

RAMP_MS = 20  # how often the speed ramp retunes the step rate

# Coil patterns for IN1..IN4.
HALF_STEP_SEQ = (
    (1, 0, 0, 0), (1, 1, 0, 0), (0, 1, 0, 0), (0, 1, 1, 0),
    (0, 0, 1, 0), (0, 0, 1, 1), (0, 0, 0, 1), (1, 0, 0, 1),
)
FULL_STEP_SEQ = ((1, 1, 0, 0), (0, 1, 1, 0), (0, 0, 1, 1), (1, 0, 0, 1))


async def watch_angle(motor, send, interval_s=1):
    """Call `await send(angle)` every interval while moving, plus once on coming to rest."""
    was_moving = False
    while True:
        moving = motor.moving
        if moving or was_moving:
            await send(motor.angle)
        was_moving = moving
        await asyncio.sleep(interval_s)


class ULN2003:
    """ULN2003 driver stepped from a machine.Timer callback, one step per tick.

    Driver interface used by Stepper: position, set_rate(), set_limit(),
    release() and close(). pio_driver.PioULN2003 provides the same on RP2.
    """

    def __init__(self, pins, half_step=True, timer_id=0):
        self._pins = [Pin(p, Pin.OUT, value=0) for p in pins]
        self._seq = HALF_STEP_SEQ if half_step else FULL_STEP_SEQ
        self._idx = 0
        self.position = 0      # steps since boot
        self._limit = None     # absolute position never to step past (goto target)
        self._timer = Timer(timer_id)
        self._hz = 0           # current step rate
        self._dir = 1          # direction the timer is stepping in
        self._min_gap_us = 0   # ticks closer than this to the last step are dropped
        self._last_step_us = 0

    def set_limit(self, pos):
        """Never step past absolute position `pos` (None = no limit)."""
        self._limit = pos

    def set_rate(self, hz, direction):
        """Step continuously at `hz` steps/s in `direction` (+1/-1); hz=0 stops."""
        if hz == self._hz and (not hz or direction == self._dir):
            return
        self._timer.deinit()
        self._dir = direction
        self._hz = hz
        if hz:
            self._min_gap_us = 500_000 // hz
            # Treat the last step as long ago so the first tick always steps.
            self._last_step_us = ticks_add(ticks_us(), -1_000_000)
            self._timer.init(mode=Timer.PERIODIC, freq=hz, callback=self._on_tick)

    def _on_tick(self, _timer):
        # Timer callback: exactly one step per tick. Never step past the limit,
        # or after the timer was stopped (a tick may still be queued).
        if not self._hz or self.position == self._limit:
            return
        # Ticks are soft callbacks: if the interpreter was busy (e.g. network I/O),
        # several queue up and then run back to back. Drop any that arrive under
        # half an interval after the last step: a brief hesitation the motor can
        # follow, rather than a burst it can't (which loses steps and the angle).
        now = ticks_us()
        if ticks_diff(now, self._last_step_us) < self._min_gap_us:
            return
        self._last_step_us = now
        self._idx = (self._idx + self._dir) % len(self._seq)
        for pin, v in zip(self._pins, self._seq[self._idx]):
            pin.value(v)
        self.position += self._dir

    def release(self):
        """De-energise the coils."""
        for pin in self._pins:
            pin.value(0)

    def close(self):
        """Stop stepping immediately and de-energise the coils."""
        self._timer.deinit()
        self._hz = 0
        self.release()


class Stepper:
    """Continuous-rotation speed controller with acceleration.

    This is the interface the rest of the app (serial, MQTT, web) talks to:
    set_speed(), set_direction(), start(), stop(), goto(), status(). The driver
    generates the steps (ULN2003 on a timer, or PioULN2003 on RP2); a STEP/DIR
    driver could be swapped in behind the same driver interface.
    """

    def __init__(self, driver, steps_per_rev, max_rpm, start_rpm, accel_rpm_s,
                 release_when_stopped=True, goto_rpm=None):
        self.driver = driver
        self.steps_per_rev = steps_per_rev
        self.max_rpm = max_rpm
        self.start_rpm = start_rpm
        self.accel = accel_rpm_s
        self.release_when_stopped = release_when_stopped
        self.goto_rpm = goto_rpm or max_rpm

        self.speed = 0.0       # requested RPM (magnitude)
        self.direction = 1     # +1 = cw, -1 = ccw
        self.running = False
        self._rpm = 0.0        # actual signed RPM right now
        self._wake = asyncio.Event()
        self._goto = None      # absolute step position of a pending goto
        self._goto_angle = None
        self._goto_rpm = None  # speed override for the current goto/move
        self._zero = 0         # driver position that counts as angle 0

    @property
    def position(self):
        """Steps since boot."""
        return self.driver.position

    def set_zero(self):
        """Make the current shaft position angle 0. Cancels any move in progress."""
        self.stop()
        self._zero = self.position

    def move(self, rpm, direction, degrees=None, position=None):
        """Move `degrees` in `direction` (+1/-1), or to angle `position` going that way.

        Returns the absolute step target. Interrupt with stop().
        """
        spr = self.steps_per_rev
        pos = self.position
        if degrees:
            delta = direction * round(float(degrees) * spr / 360)
        else:
            want = round((float(position) % 360) * spr / 360)
            delta = direction * ((direction * (want - (pos - self._zero))) % spr)
        self._goto_angle = ((pos + delta - self._zero) % spr) * 360.0 / spr
        self._goto = pos + delta
        self._goto_rpm = min(float(rpm), self.max_rpm) if rpm else None
        self.driver.set_limit(self._goto)
        self._wake.set()
        return self._goto

    # --- control API -------------------------------------------------------

    def goto(self, angle):
        """Move the shortest way to `angle` degrees, then resume the current settings."""
        angle = float(angle) % 360
        spr = self.steps_per_rev
        pos = self.position  # read once: the driver can change it mid-calculation
        delta = (round(angle * spr / 360) - (pos - self._zero)) % spr
        if delta > spr // 2:
            delta -= spr
        self._goto_angle = angle
        self._goto_rpm = None
        self._goto = pos + delta
        self.driver.set_limit(self._goto)
        self._wake.set()

    def set_speed(self, rpm):
        rpm = float(rpm)
        if rpm < 0:
            raise ValueError("speed must be >= 0 (use direction to reverse)")
        self.speed = min(rpm, self.max_rpm)
        self._wake.set()

    def set_direction(self, direction):
        if direction in (1, "1", "cw", "+", "fwd", "forward"):
            self.direction = 1
        elif direction in (-1, "-1", "ccw", "-", "rev", "reverse", "back", "backward"):
            self.direction = -1
        else:
            raise ValueError("direction must be cw/forward or ccw/backward")
        self._wake.set()

    def reverse(self):
        self.set_direction(-self.direction)

    def start(self):
        self.running = True
        self._wake.set()

    def stop(self):
        self.running = False
        self._goto = None      # stop also cancels a goto in progress
        self._goto_angle = None
        self._goto_rpm = None
        self.driver.set_limit(None)
        self._wake.set()

    def halt(self):
        """Stop at once, with no ramp-down (used by a limit switch)."""
        self.stop()
        self._rpm = 0.0
        self.driver.set_rate(0, 0)

    @property
    def moving(self):
        return self._rpm != 0

    @property
    def angle(self):
        """Shaft angle in degrees, 0 <= angle < 360, relative to power-on position."""
        return ((self.position - self._zero) % self.steps_per_rev) * 360.0 / self.steps_per_rev

    def status(self):
        return {
            "running": self.running,
            "speed": self.speed,
            "direction": "cw" if self.direction > 0 else "ccw",
            "actual_rpm": round(self._rpm, 2),
            "position": self.position,
            "angle": round(self.angle, 1),
            "goto": None if self._goto is None else round(self._goto_angle, 1),
        }

    # --- motion task -------------------------------------------------------

    def _target(self):
        """Signed RPM the ramp should head for."""
        if self._goto is not None:
            # Fastest speed from which we can still decelerate to a stop at the
            # target: v^2 = 2*a*d, which in RPM and revolutions is v = sqrt(120*a*d).
            remaining = self._goto - self.position
            v = min(self._goto_rpm or self.goto_rpm, (120 * self.accel * abs(remaining) / self.steps_per_rev) ** 0.5)
            return v if remaining > 0 else -v
        return self.speed * self.direction if self.running else 0.0

    def close(self):
        """Stop stepping immediately and de-energise the coils."""
        self.driver.close()

    async def run(self):
        # The driver times the steps (a hardware timer or PIO): asyncio sleeps
        # on the ESP32 have 10 ms granularity, far too coarse to time steps
        # directly. This task only ramps the speed and retunes the step rate
        # every RAMP_MS.
        last = ticks_ms()
        while True:
            if self._goto is not None and self.position == self._goto:
                self.driver.set_rate(0, 0)
                self.driver.set_limit(None)
                self._rpm = 0.0
                self._goto = None
                self._goto_rpm = None
                print("goto: reached %.1f" % self.angle)

            target = self._target()

            if self._rpm == 0 and target == 0:
                self.driver.set_rate(0, 0)
                if self.release_when_stopped:
                    self.driver.release()
                self._wake.clear()
                await self._wake.wait()
                last = ticks_ms()
                continue

            now = ticks_ms()
            dv = self.accel * ticks_diff(now, last) / 1000
            last = now

            # Ramp the magnitude; a direction change ramps down to zero first.
            sign = 1 if (self._rpm or target) > 0 else -1
            s = abs(self._rpm)
            goal = abs(target) if target * sign > 0 else 0.0
            if s == 0:
                s = min(self.start_rpm, goal)
            elif s < goal:
                s = min(s + dv, goal)
            elif s > goal:
                s = max(s - dv, goal)
                if goal == 0 and s <= self.start_rpm:
                    s = 0.0
            self._rpm = s * sign if s else 0.0

            self.driver.set_rate(round(s * self.steps_per_rev / 60), sign)
            await asyncio.sleep_ms(RAMP_MS)

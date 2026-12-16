# ULN2003 driver for RP2 (Raspberry Pi Pico) that steps the motor from PIO.
#
# Two state machines in the same PIO block do the stepping, so step timing
# doesn't depend on Python: network I/O, sensor reads and GC can't delay it.
#   - The pacer counts out the interval between steps and raises an IRQ flag.
#   - The coils machine waits for that flag and outputs the next coil pattern,
#     as long as its step budget (Y) isn't used up. A goto sets the budget to
#     the exact distance, so it stops on the target without Python's help.
# Python only sends a new step interval to the pacer's FIFO, and reloads the
# coils machine when the direction or the goto limit changes.
import time
from machine import Pin
from rp2 import PIO, StateMachine, asm_pio, asm_pio_encode
from stepper import HALF_STEP_SEQ, FULL_STEP_SEQ

_PACER_HZ = 1_000_000   # pacer clock: one cycle per microsecond
_PACER_OVERHEAD = 4     # pacer cycles per step on top of the delay count
_BUDGET = 0x3FFFFFFF    # step budget with no limit (~12 days at full speed; topped up)


@asm_pio()
def _pacer():
    # Raise our IRQ flag every (delay + 4) cycles. A new delay is taken from
    # the TX FIFO when Python sends one, otherwise the last one (in X) repeats.
    wrap_target()
    pull(noblock)
    mov(x, osr)
    mov(y, osr)
    label("delay")
    jmp(y_dec, "delay")
    irq(rel(0))
    wrap()


@asm_pio(out_init=(PIO.OUT_LOW,) * 4, out_shiftdir=PIO.SHIFT_RIGHT)
def _coils():
    # On each pacer IRQ, if budget (Y) is left, spend one and output the next
    # 4-bit coil pattern from OSR. OSR refills from X, which holds a whole
    # number of pattern cycles, so the sequence repeats seamlessly.
    wrap_target()
    label("next")
    wait(1, irq, rel(3))     # the pacer's flag: it's the state machine below this one
    jmp(not_y, "next")       # budget used up (goto target reached): ignore the tick
    jmp(y_dec, "step")       # Y -= 1
    label("step")
    out(pins, 4)
    jmp(not_osre, "next")
    mov(osr, x)
    wrap()


# Instructions Python runs on the state machines directly, encoded once.
_PULL = asm_pio_encode("pull()", 0)
_PULL_NOBLOCK = asm_pio_encode("pull(noblock)", 0)
_MOV_X_OSR = asm_pio_encode("mov(x, osr)", 0)
_MOV_Y_OSR = asm_pio_encode("mov(y, osr)", 0)
_MOV_ISR_Y = asm_pio_encode("mov(isr, y)", 0)
_PUSH = asm_pio_encode("push(noblock)", 0)
_PINS_OFF = asm_pio_encode("mov(pins, null)", 0)


class PioULN2003:
    """ULN2003 driver stepped by PIO, with the same interface as stepper.ULN2003.

    Uses state machines sm_id (pacer) and sm_id + 1 (coils), which must be in
    the same PIO block. IN1..IN4 must be four consecutive GPIOs.
    """

    def __init__(self, pins, half_step=True, sm_id=0):
        if tuple(pins) != tuple(range(pins[0], pins[0] + 4)):
            raise ValueError("PIO needs IN1..IN4 on consecutive GPIOs, e.g. (10, 11, 12, 13)")
        if not 0 <= sm_id <= 7:
            raise ValueError("pio_sm must be 0..7")
        if sm_id % 4 == 3:
            raise ValueError("pio_sm needs the next state machine in the same PIO block (not 3 or 7)")
        seq = HALF_STEP_SEQ if half_step else FULL_STEP_SEQ
        # Coil patterns as 4-bit values, IN1 in bit 0 (the first pin).
        self._seq = [sum(v << i for i, v in enumerate(p)) for p in seq]
        self._idx = 0          # index in _seq of the pattern at _seg_pos
        self._seg_pos = 0      # position when the coils machine was last loaded
        self._seg_dir = 1      # direction it was loaded with
        self._seg_budget = 0   # step budget it was loaded with
        self._limit = None     # absolute position never to step past (goto target)
        self._hz = 0           # current step rate
        self._pacer = StateMachine(sm_id, _pacer, freq=_PACER_HZ)
        self._coils = StateMachine(sm_id + 1, _coils, out_base=Pin(pins[0]))
        self._load(1)

    @property
    def position(self):
        """Steps since boot."""
        return self._seg_pos + self._seg_dir * (self._seg_budget - self._budget_left())

    def set_limit(self, pos):
        """Never step past absolute position `pos` (None = no limit)."""
        self._limit = pos
        self._reload(self._seg_dir)

    def set_rate(self, hz, direction):
        """Step continuously at `hz` steps/s in `direction` (+1/-1); hz=0 stops."""
        if not hz:
            if self._hz:
                self._pause()
                self._hz = 0
            return
        if direction != self._seg_dir:
            self._reload(direction)
        elif self._limit is None and self._budget_left() < _BUDGET // 2:
            self._reload(direction)  # top up the budget after days of running
        if hz == self._hz:
            return
        delay = max(0, _PACER_HZ // hz - _PACER_OVERHEAD)
        p = self._pacer
        if self._hz:
            # Already stepping: the pacer takes the new delay at its next step,
            # so the rate changes without a glitch. If the FIFO is full (only at
            # very slow rates), leave _hz alone so the next call retries.
            if p.tx_fifo() < 4:
                p.put(delay)
                self._hz = hz
        else:
            # Starting from rest: drop stale delays and start a fresh interval.
            while p.tx_fifo():
                p.exec(_PULL_NOBLOCK)
            p.restart()
            p.put(delay)
            p.active(1)
            self._hz = hz

    def release(self):
        """De-energise the coils (only called while stopped)."""
        self._coils.exec(_PINS_OFF)

    def close(self):
        """Stop stepping immediately and de-energise the coils."""
        self._pause()
        self._hz = 0
        self.release()
        self._coils.active(0)

    # --- internals -------------------------------------------------------------

    def _budget_left(self):
        sm = self._coils
        sm.exec(_MOV_ISR_Y)
        sm.exec(_PUSH)
        return sm.get()

    def _pause(self):
        # Stop the pacer, then give the coils machine time to act on a last
        # IRQ, so it's idle at its `wait` before anything touches it.
        self._pacer.active(0)
        time.sleep_us(10)

    def _reload(self, direction):
        if self._hz:
            self._pause()
        self._load(direction)
        if self._hz:
            self._pacer.active(1)  # carries on mid-interval

    def _load(self, direction):
        # Load the coils machine with a step budget and the coil patterns that
        # follow the current one in `direction`. The pacer must be paused.
        pos = self.position
        n = len(self._seq)
        idx = (self._idx + pos - self._seg_pos) % n
        word = 0
        for k in range(8):  # 8 patterns: one cycle (half-step) or two (full-step)
            word |= self._seq[(idx + direction * (k + 1)) % n] << (4 * k)
        limit = self._limit
        if limit is not None and (limit - pos) * direction >= 0:
            budget = abs(limit - pos)
        else:
            budget = _BUDGET
        sm = self._coils
        sm.active(0)
        sm.put(budget)
        sm.exec(_PULL)
        sm.exec(_MOV_Y_OSR)
        sm.put(word)
        sm.exec(_PULL)       # also leaves OSR full of patterns, ready to step
        sm.exec(_MOV_X_OSR)
        sm.active(1)
        self._idx, self._seg_pos, self._seg_dir, self._seg_budget = idx, pos, direction, budget

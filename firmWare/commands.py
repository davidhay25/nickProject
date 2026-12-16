# Transport-independent command handling. Serial, MQTT and web handlers all
# funnel commands through here so behaviour stays identical.
#   execute(motor, body)      JSON-style command dict (the MQTT <motor>/command payload).
#   handle_line(motors, line) text command with an optional motor name or "all" prefix.

HELP = """commands (prefix with a motor name, or 'all', e.g. 'm2 speed 8'; no prefix = first motor):
  speed <rpm>      set speed (0..max)
  dir <cw|ccw>     set direction (also forward|backward)
  reverse          flip direction
  start / stop     start or stop (stop ramps down)
  goto <degrees>   move to an angle (shortest way), then carry on (alias: force)
  zero             make the current angle 0
  status           show current state (all motors when no prefix)
  help             this text"""

DIRECTIONS = {"cw": 1, "ccw": -1}
MOTION_CMDS = ("run", "move", "goto")  # commands that take over the motor until stopped


def _direction(value):
    try:
        return DIRECTIONS[str(value).lower()]
    except KeyError:
        raise ValueError("direction must be cw or ccw")


def execute(motor, body):
    """Run one command dict on a motor. Raises ValueError if it is invalid.

    Returns True when the command is a move/goto whose completion should be waited for,
    otherwise False. Fields: cmd (run, set, stop, reverse, move, goto, setZero), speed,
    direction, degrees, position.
    """
    if not isinstance(body, dict):
        raise ValueError("command must be a JSON object")
    cmd = body.get("cmd")
    if cmd in ("run", "set"):
        speed = body.get("speed")
        direction = body.get("direction")
        if speed is not None:
            float(speed)  # validate both before applying either
        if direction is not None:
            _direction(direction)
        if cmd == "run" and motor.status()["goto"] is not None:
            motor.stop()  # run takes over from a goto/move in progress
        if speed is not None:
            motor.set_speed(speed)
        if direction is not None:
            motor.set_direction(direction)
        if cmd == "run":
            motor.start()
        return False
    if cmd == "stop":
        motor.stop()
        return False
    if cmd == "reverse":
        motor.reverse()
        return False
    if cmd == "setZero":
        motor.set_zero()
        return False
    if cmd == "goto":
        if body.get("position") is None:
            raise ValueError("goto needs position")
        motor.goto(body["position"])
        return True
    if cmd == "move":
        direction = _direction(body.get("direction"))
        speed = float(body.get("speed") or 0)
        degrees = float(body.get("degrees") or 0)
        position = body.get("position")
        if speed < 0:
            raise ValueError("speed must be >= 0")
        if not degrees and position is None:
            raise ValueError("move needs degrees or position")
        if position is not None:
            float(position)
        # Non-zero degrees wins; otherwise position.
        motor.move(speed, direction, degrees or None, None if degrees else position)
        return True
    raise ValueError("unknown cmd %r" % (cmd,))


def handle(motor, line):
    parts = line.strip().lower().split()
    if not parts:
        return None
    cmd, args = parts[0], parts[1:]
    try:
        if cmd in ("speed", "s"):
            motor.set_speed(args[0])
            motor.start()
        elif cmd in ("dir", "d"):
            motor.set_direction(args[0])
        elif cmd in ("reverse", "r"):
            motor.reverse()
        elif cmd == "start":
            motor.start()
        elif cmd in ("stop", "x"):
            motor.stop()
        elif cmd in ("goto", "force", "g"):
            motor.goto(args[0])
        elif cmd in ("zero", "setzero"):
            motor.set_zero()
        elif cmd in ("status", "?"):
            pass
        elif cmd in ("help", "h"):
            return HELP
        else:
            return "unknown command: %s (try 'help')" % cmd
    except IndexError:
        return "error: %s needs an argument" % cmd
    except ValueError as e:
        return "error: %s" % e
    return format_status(motor.status())


def handle_line(motors, line):
    """Run a text command on a motor dict {name: Stepper}. Returns the reply text, or None."""
    parts = line.strip().split(None, 1)
    if not parts:
        return None
    first = parts[0].lower()
    rest = parts[1] if len(parts) > 1 else ""
    if first in ("help", "h"):
        return HELP
    by_lower = {name.lower(): name for name in motors}  # motor names match any case
    if first == "all" or first in by_lower:
        targets = list(motors) if first == "all" else [by_lower[first]]
        if not rest.strip():
            return "error: %s needs a command (try 'help')" % first
        line = rest
    else:
        if first in ("status", "?"):
            targets = list(motors)  # no prefix: report every motor
        else:
            targets = list(motors)[:1]  # no prefix: the first motor
    replies = []
    for name in targets:
        reply = handle(motors[name], line)
        if reply:
            replies.append("%s: %s" % (name, reply) if len(motors) > 1 else reply)
    return "\n".join(replies) if replies else None


def format_status(st):
    s = "running=%s speed=%s dir=%s actual=%s pos=%s angle=%s" % (
        st["running"], st["speed"], st["direction"], st["actual_rpm"], st["position"],
        st["angle"])
    if st["goto"] is not None:
        s += " goto=%s" % st["goto"]
    return s

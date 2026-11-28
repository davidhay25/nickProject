# Transport-independent command handling. Serial, MQTT and web handlers all
# funnel text commands through handle() so behaviour stays identical.

HELP = """commands:
  speed <rpm>      set speed (0..max)
  dir <cw|ccw>     set direction (also forward|backward)
  reverse          flip direction
  start / stop     start or stop (stop ramps down)
  goto <degrees>   move to an angle (shortest way), then carry on (alias: force)
  status           show current state
  help             this text"""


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


def format_status(st):
    s = "running=%s speed=%s dir=%s actual=%s pos=%s angle=%s" % (
        st["running"], st["speed"], st["direction"], st["actual_rpm"], st["position"],
        st["angle"])
    if st["goto"] is not None:
        s += " goto=%s" % st["goto"]
    return s

import asyncio
import machine
import os

# The device name lives in its own one-line file rather than config.py, so a
# power cut while renaming can never leave a half-written Python source file.
NAME_FILE = "device_name.txt"

# Async callables (no arguments) awaited after the new name is saved and before
# the board resets, e.g. to clear retained MQTT topics for the old name.
before_reset = []


def valid(name):
    if not name:
        return False
    for ch in name:
        if ch in "/+#" or ch <= " " or ch == "\x7f":
            return False
    return True


def default():
    uid = machine.unique_id()
    return "stepper-" + "".join("%02x" % b for b in uid[-3:])


def save(name):
    # Write a temp file then rename over the real one (atomic on the filesystem).
    tmp = NAME_FILE + ".tmp"
    with open(tmp, "w") as f:
        f.write(name)
    try:
        os.remove(NAME_FILE)
    except OSError:
        pass
    os.rename(tmp, NAME_FILE)


def load():
    try:
        with open(NAME_FILE) as f:
            name = f.read().strip()
        if valid(name):
            return name
        print("device_name: ignoring invalid saved name %r" % name)
    except OSError:
        pass
    name = default()
    try:
        save(name)
    except OSError as e:
        print("device_name: could not save default name (%s)" % e)
    return name


async def apply_rename(new, delay_s=0.5):
    """Validate, save, run the before_reset hooks, then reset. Returns an error string if invalid."""
    new = new.strip()
    if not valid(new):
        return "invalid name (no empty, '/', '+', '#' or whitespace)"
    try:
        save(new)
    except OSError as e:
        return "could not save name: %s" % e
    for hook in before_reset:
        try:
            await hook()
        except Exception as e:
            print("device_name: hook failed:", e)
    await asyncio.sleep(delay_s)
    machine.reset()
    return None

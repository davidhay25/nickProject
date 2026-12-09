import asyncio
import json
import machine
import os

# Per-device feature switches. Defaults come from config.py; overrides live in
# features.json (like device_name.txt, so deploys must not overwrite it). Changes
# are applied by rebooting, so hardware is never half-initialised.
FEATURES_FILE = "features.json"

# Async callables awaited after the new flags are saved and before the reset.
before_reset = []


def load(defaults):
    """Return defaults merged with the saved overrides (unknown names are ignored)."""
    flags = dict(defaults)
    try:
        with open(FEATURES_FILE) as f:
            saved = json.load(f)
        for k, v in saved.items():
            if k in flags and isinstance(v, bool):
                flags[k] = v
    except (OSError, ValueError) as e:
        if not isinstance(e, OSError):
            print("features: ignoring invalid %s (%s)" % (FEATURES_FILE, e))
    return flags


def save(flags):
    tmp = FEATURES_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(flags, f)
    try:
        os.remove(FEATURES_FILE)
    except OSError:
        pass
    os.rename(tmp, FEATURES_FILE)


async def apply_change(current, supported, change, delay_s=0.5):
    """Validate {name: bool}, save, run hooks, reset. Returns an error string if invalid."""
    if not isinstance(change, dict) or not change:
        return 'expected a JSON object like {"stepper": false}'
    new = dict(current)
    for k, v in change.items():
        if k not in supported:
            return "unknown or unsupported feature %r" % k
        if not isinstance(v, bool):
            return "feature %r must be true or false" % k
        new[k] = v
    if new == current:
        return None
    try:
        save(new)
    except OSError as e:
        return "could not save features: %s" % e
    for hook in before_reset:
        try:
            await hook()
        except Exception as e:
            print("features: hook failed:", e)
    await asyncio.sleep(delay_s)
    machine.reset()
    return None

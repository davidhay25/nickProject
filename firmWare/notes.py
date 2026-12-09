# Free-text note for this device, kept in its own file (same approach as device_name.py).
NOTE_FILE = "note.txt"
MAX_LEN = 1024  # bytes


def load():
    try:
        with open(NOTE_FILE) as f:
            return f.read()
    except OSError:
        return ""


def save(text):
    """Save the note atomically. Returns an error string, or None on success."""
    if len(text) > MAX_LEN:
        return "note too long (max %d)" % MAX_LEN
    import os
    tmp = NOTE_FILE + ".tmp"
    try:
        with open(tmp, "w") as f:
            f.write(text)
        try:
            os.remove(NOTE_FILE)
        except OSError:
            pass
        os.rename(tmp, NOTE_FILE)
    except OSError as e:
        return "could not save note: %s" % e
    return None

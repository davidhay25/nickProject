import asyncio
import binascii
import errno
import hashlib
import json
import network
import socket
import struct
from time import ticks_ms, ticks_diff
import config
import device_name
import gpio_inputs
from commands import handle_line

# Routes (all on config.WEB_PORT):
#   GET /     control page (served once per page load)
#   GET /ws   WebSocket: on connect the board sends {"status": {<motor>: {...}, ...}};
#             while any motor moves it pushes one every PUSH_INTERVAL_S, then a single
#             {"status": {...}, "event": "stopped"} when all have come to rest, and
#             nothing while stopped. The page sends console commands as text with a
#             motor name prefix, e.g. "m2 speed 8" ("all stop"; no prefix = first
#             motor), and gets {"reply": "...", "status": {...}} back.
#             A limit switch stopping a motor is pushed as {"limit": {"motor", "switch",
#             "limit"}, "status": {...}}.
#             "rename <name>" renames the device and reboots the board.
#
# Why WebSocket rather than HTTP polling: every HTTP request opens and closes a
# TCP connection, and those lwIP calls stall the interpreter long enough to
# disrupt the step timer (measured: up to 85 ms per request). A WebSocket opens
# one connection per page and then only sends small frames.

ACCEPT_POLL_MS = 100   # how often to check for new connections
WS_POLL_MS = 50        # how often to service open WebSockets
PUSH_INTERVAL_S = 1
MAX_FRAME = 256        # longest command accepted from a page
GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

PAGE_FILE = "index.html"
_page = b""


def _load_page():
    # Read once at start-up; %NAME% placeholders in the file are filled in from
    # config so the page's slider and motion model match the firmware.
    with open(PAGE_FILE) as f:
        page = f.read()
    for name in ("BOARD", "MAX_RPM", "ACCEL_RPM_S", "START_RPM", "GOTO_RPM"):
        page = page.replace("%" + name + "%", str(getattr(config, name)))
    # The name is user-chosen, so escape it for HTML.
    safe = config.DEVICE_NAME.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    page = page.replace("%DEVICE_NAME%", safe.replace('"', "&quot;"))
    return page.encode()

ws_clients = []  # open WebSocket connections


class _Client:
    def __init__(self, sock):
        self.sock = sock
        self.rx = b""
        self.tx = b""


def _frame(payload, opcode=1):
    if isinstance(payload, str):
        payload = payload.encode()
    n = len(payload)
    if n < 126:
        return bytes((0x80 | opcode, n)) + payload
    return bytes((0x80 | opcode, 126)) + struct.pack("!H", n) + payload


async def _rename_later(new):
    # Give the reply time to reach the page before the board resets.
    await asyncio.sleep(1)
    await device_name.apply_rename(new)


def _status(motors):
    return {name: m.status() for name, m in motors.items()}


def _parse(c, motors):
    """Handle every complete frame in c.rx. Returns False if the client should be dropped."""
    while True:
        buf = c.rx
        if len(buf) < 2:
            return True
        opcode, n, off = buf[0] & 0x0F, buf[1] & 0x7F, 2
        if n == 126:
            if len(buf) < 4:
                return True
            n, off = struct.unpack("!H", buf[2:4])[0], 4
        if n > MAX_FRAME:
            return False
        masked = buf[1] & 0x80
        if masked:
            off += 4
        if len(buf) < off + n:
            return True
        data = bytearray(buf[off:off + n])
        if masked:
            mask = buf[off - 4:off]
            for i in range(n):
                data[i] ^= mask[i & 3]
        c.rx = buf[off + n:]
        if opcode == 8:  # close
            return False
        if opcode == 9:  # ping
            c.tx += _frame(data, 10)
        elif opcode == 1:  # text: a console command
            text = bytes(data).decode()
            if text.startswith("rename "):
                # Handled here, not in commands.handle: the name is case-sensitive
                # and applying it needs the async save-and-reset.
                new = text[7:].strip()
                if device_name.valid(new):
                    reply = "renamed to %s, rebooting" % new
                    asyncio.create_task(_rename_later(new))
                else:
                    reply = "error: invalid name (no empty, '/', '+', '#' or whitespace)"
            else:
                reply = handle_line(motors, text)
            c.tx += _frame(json.dumps({"reply": reply, "status": _status(motors)}))


def _service(c, motors):
    """One non-blocking read/write pass. Returns False if the client should be dropped."""
    try:
        data = c.sock.recv(512)
        if not data:  # closed by the page
            return False
        c.rx += data
    except OSError as e:
        if e.errno != errno.EAGAIN:
            return False
    if not _parse(c, motors):
        return False
    if c.tx:
        try:
            sent = c.sock.send(c.tx)
            c.tx = c.tx[sent:]
        except OSError as e:
            if e.errno != errno.EAGAIN:
                return False
    return len(c.tx) < 4096  # drop a page that has stopped reading


async def _ws_service(motors):
    # One task services every WebSocket with non-blocking calls a few times a
    # second. Leaving the sockets with asyncio instead means its poller checks
    # them continuously (~0.6 ms of lwIP per socket per check), which delays the
    # step-timer callbacks enough to drop steps.
    # DH - may not be an issue with pico PIO - but it works as is..
    last_push = ticks_ms()
    was_moving = False
    while True:
        await asyncio.sleep_ms(WS_POLL_MS)
        push = b""
        # A limit switch halted a motor: tell every page which one and which switch.
        while gpio_inputs.web_limit_trips:
            t = gpio_inputs.web_limit_trips.pop(0)
            if ws_clients:
                push += _frame(json.dumps({"limit": {"motor": t["motor"], "switch": t["switch"],
                                                     "limit": t["limit"]},
                                           "status": _status(motors)}))
        if ticks_diff(ticks_ms(), last_push) >= PUSH_INTERVAL_S * 1000:
            last_push = ticks_ms()
            # Push while any motor moves, plus one final "stopped" message on all
            # coming to rest; nothing while stopped (commands still get replies).
            moving = any(m.moving for m in motors.values())
            if ws_clients and (moving or was_moving):
                msg = {"status": _status(motors)}
                if not moving:
                    msg["event"] = "stopped"
                push += _frame(json.dumps(msg))
            was_moving = moving
        for c in list(ws_clients):
            if push:
                c.tx += push
            if not _service(c, motors):
                ws_clients.remove(c)
                c.sock.close()


async def _websocket(stream, conn, key, motors):
    """Complete the handshake, then hand the raw socket to _ws_service."""
    if len(ws_clients) >= config.WEB_MAX_CLIENTS:
        stream.write(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n")
        await stream.drain()
        return False
    accept = binascii.b2a_base64(hashlib.sha1(key.encode() + GUID).digest()).strip()
    stream.write(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                 b"Connection: Upgrade\r\nSec-WebSocket-Accept: " + accept + b"\r\n\r\n")
    await stream.drain()
    c = _Client(conn)
    # Current state straight away, so a page opened while stopped isn't blank.
    c.tx = _frame(json.dumps({"status": _status(motors)}))
    ws_clients.append(c)
    return True


async def _handle(conn, motors):
    stream = asyncio.StreamReader(conn)
    keep_open = False
    try:
        request = await stream.readline()
        if not request:
            return
        method, path = request.decode().split(" ")[:2]
        path = path.split("?")[0]
        key = None
        while True:
            header = await stream.readline()
            if header in (b"\r\n", b"\n", b""):
                break
            name, _, value = header.decode().partition(":")
            if name.strip().lower() == "sec-websocket-key":
                key = value.strip()

        if path == "/ws" and key:
            keep_open = await _websocket(stream, conn, key, motors)
        elif method == "GET" and path == "/":
            body = _page
            stream.write(("HTTP/1.0 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n"
                          "Content-Length: %d\r\nConnection: close\r\n\r\n" % len(body)).encode())
            stream.write(body)
            await stream.drain()
        else:
            stream.write(b"HTTP/1.0 404 Not Found\r\nContent-Length: 0\r\n\r\n")
            await stream.drain()
    except (OSError, EOFError, ValueError) as e:
        if not isinstance(e, EOFError):
            print("web: connection error:", e)
    finally:
        if not keep_open:
            stream.close()
            await stream.wait_closed()


async def web_server(motors):
    global _page
    _page = _load_page()
    sta = network.WLAN(network.STA_IF)
    while not sta.isconnected():
        await asyncio.sleep(1)

    # Not asyncio.start_server: a plain non-blocking accept checked a few times a
    # second keeps lwIP calls to a minimum while nobody is connecting.
    srv = socket.socket()
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(socket.getaddrinfo("0.0.0.0", config.WEB_PORT)[0][-1])
    srv.listen(4)
    srv.setblocking(False)
    print("web: http://%s:%d/" % (sta.ifconfig()[0], config.WEB_PORT))
    asyncio.create_task(_ws_service(motors))

    while True:
        try:
            conn, _ = srv.accept()
        except OSError:  # nothing waiting
            await asyncio.sleep_ms(ACCEPT_POLL_MS)
            continue
        conn.setblocking(False)
        asyncio.create_task(_handle(conn, motors))

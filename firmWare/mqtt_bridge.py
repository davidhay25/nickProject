import asyncio
import gc
import json
import network
import os
from mqtt_as import MQTTClient, config as mqtt_config
import config
import credentials
import device_name
import features
import notes
from commands import execute
from stepper import watch_angle

# Per motor name: a token that a newer command bumps (so a waiting move/goto knows it was
# superseded) and the last accepted motion command (run, move, goto), which a limit trip
# answers for. The active command is dropped once a response has been sent for it.
_tokens = {}
_active = {}
# Commands that take over the motor and so interrupt a waiting move/goto.
_SUPERSEDING = ("run", "move", "goto", "stop", "setZero")


def _ip():
    return network.WLAN(network.STA_IF).ifconfig()[0]


def _make_client():
    mqtt_config["ssid"] = credentials.WIFI_SSID
    mqtt_config["wifi_pw"] = credentials.WIFI_PASSWORD
    mqtt_config["server"] = config.MQTT_SERVER
    mqtt_config["port"] = config.MQTT_PORT
    mqtt_config["user"] = credentials.MQTT_USER
    mqtt_config["password"] = credentials.MQTT_PASSWORD
    mqtt_config["client_id"] = config.DEVICE_NAME  # unique per device on the broker
    mqtt_config["queue_len"] = 1  # use the async-iterator message interface
    mqtt_config["poll_ms"] = config.MQTT_POLL_MS
    mqtt_config["will"] = (config.MQTT_BASE_TOPIC + "/online", "0", True, 0)
    client = MQTTClient(mqtt_config)
    if config.WIFI_TXPOWER is not None:
        # Must be set after the interface is active, which MQTTClient() does.
        network.WLAN(network.STA_IF).config(txpower=config.WIFI_TXPOWER)
    return client


async def _subscribe_on_up(client, motors):
    # Runs on the first connect and after every reconnect.
    while True:
        await client.up.wait()
        client.up.clear()
        leaves = ["%s/command" % name for name in motors] + ["rename", "features", "getnote", "setnote"]
        if config.ENV_ENABLED:
            leaves.append("interval")
        for leaf in leaves:
            await client.subscribe("%s/%s" % (config.MQTT_BASE_TOPIC, leaf), 1)
        await client.publish(config.MQTT_BASE_TOPIC + "/online", "1", retain=True, qos=0)
        print("mqtt: %s (%s) connected, subscribed to %s/{%s}" % (
            config.DEVICE_NAME, _ip(), config.MQTT_BASE_TOPIC, ",".join(leaves)))


async def _handle_messages(client, motors):
    prefix = config.MQTT_BASE_TOPIC + "/"
    async for topic, msg, retained in client.queue:
        topic = topic.decode()
        if not topic.startswith(prefix):
            continue
        leaf = topic[len(prefix):]
        if leaf == "rename":
            # Ignore retained copies, or the board would rename itself on every boot.
            if retained:
                continue
            new = msg.decode().strip()
            err = await device_name.apply_rename(new)
            if err:
                print("mqtt rename %r ignored: %s" % (new, err))
            continue
        if leaf == "features":
            if retained:
                continue
            try:
                change = json.loads(msg)
            except ValueError:
                change = None
            err = await features.apply_change(
                config.FEATURES, config.FEATURE_DEFAULTS, change)
            if err:
                print("mqtt features %r ignored: %s" % (msg, err))
            continue
        if leaf == "interval":
            if retained or not config.ENV_ENABLED:
                continue
            import sensors
            err = sensors.set_interval(config, msg.decode())
            if err:
                print("mqtt interval %r ignored: %s" % (msg, err))
            continue
        if leaf in ("getnote", "setnote"):
            if leaf == "setnote":
                if retained:
                    continue
                err = notes.save(msg.decode())
                if err:
                    print("mqtt setnote ignored: %s" % err)
                    continue
            if client.isconnected():
                await client.publish(config.MQTT_BASE_TOPIC + "/note", notes.load(), retain=False, qos=0)
            continue
        name, _, sub = leaf.partition("/")
        if sub == "command" and name in motors:
            if not retained:  # a retained copy would run again on every boot
                _handle_command(client, name, motors[name], msg)


def _trips(name):
    if not config.GPIO_PINS:
        return 0
    import gpio_inputs
    return gpio_inputs.trips.get(name, 0)


async def _respond(client, name, motor, body, outcome, **extra):
    # Publish <base>/<motor>/response: the command's own fields plus outcome and position.
    if not client.isconnected():
        return
    doc = dict(body)
    doc["outcome"] = outcome
    if motor:
        doc["position"] = round(motor.angle, 1)
    doc.update(extra)
    await client.publish("%s/%s/response" % (config.MQTT_BASE_TOPIC, name), json.dumps(doc), retain=False, qos=1)


def _handle_command(client, name, motor, msg):
    # One JSON command for one motor. Replies on <motor>/response only if it carries an id,
    # so the live speed slider stays silent. A move/goto replies when it finishes.
    try:
        body = json.loads(msg)
        if not isinstance(body, dict):
            raise ValueError("command must be a JSON object")
    except ValueError as e:
        print("mqtt %s/command %r ignored: %s" % (name, msg, e))
        return
    cmd = body.get("cmd")
    has_id = body.get("id") is not None
    trips = _trips(name)
    try:
        waits = execute(motor, body)
    except (ValueError, TypeError) as e:
        print("mqtt %s/command %r rejected: %s" % (name, msg, e))
        if has_id:
            asyncio.create_task(_respond(client, name, motor, body, "rejected", error=str(e)))
        return
    if cmd in _SUPERSEDING:
        _tokens[name] = _tokens.get(name, 0) + 1
    token = _tokens.get(name, 0)
    if cmd in ("run", "move", "goto"):
        _active[name] = body
    elif cmd in ("stop", "setZero"):
        _active.pop(name, None)
    if waits:
        asyncio.create_task(_wait_move(client, name, motor, body, token, trips, motor._goto))
    elif has_id:
        if _active.get(name) is body:
            del _active[name]
        asyncio.create_task(_respond(client, name, motor, body, "completed"))


async def _wait_move(client, name, motor, body, token, trips, target):
    # Waits for a move/goto to finish. Silent if a limit switch tripped (the limit publisher
    # answers, so there is exactly one response). Replies only if the command had an id.
    while motor._goto is not None and token == _tokens.get(name, 0) and _trips(name) == trips:
        await asyncio.sleep_ms(20)
    if _trips(name) != trips:
        return
    if _active.get(name) is body:
        del _active[name]
    if body.get("id") is None:
        return
    done = token == _tokens.get(name, 0) and motor.position == target
    await _respond(client, name, motor, body, "completed" if done else "interrupted")


async def _publish_limits(client, motors):
    # A limit switch halted a motor (see gpio_inputs): answer for the active command if
    # there is one, otherwise with a bare limit message. Always published.
    import gpio_inputs
    while True:
        while gpio_inputs.limit_trips:
            t = gpio_inputs.limit_trips.pop(0)
            name = t["motor"]
            body = _active.pop(name, None) or {}
            await _respond(client, name, motors.get(name), body, "limit",
                           switch=t["switch"], limit=t["limit"])
        await asyncio.sleep_ms(50)


async def _publish_angle(client, name, motor):
    topic = "%s/%s/angle" % (config.MQTT_BASE_TOPIC, name)

    async def send(angle):
        # Skip while the link is down rather than queue up stale readings.
        if client.isconnected():
            await client.publish(topic, "%.1f" % angle, retain=True, qos=0)

    await watch_angle(motor, send)


async def _publish_environment(client, interval_s=1):
    # Publish each new sensor reading once. The sampling task owns the sensor; this only
    # forwards its latest reading, so nothing stale is sent after a sensor failure.
    import sensors
    topic = config.MQTT_BASE_TOPIC + "/environment"
    last_seq = 0
    while True:
        reading = sensors.latest
        if reading is not None and sensors.seq != last_seq and client.isconnected():
            last_seq = sensors.seq
            data = dict(reading)
            data["name"] = config.DEVICE_NAME
            await client.publish(topic, json.dumps(data), retain=False, qos=0)
        await asyncio.sleep(interval_s)


async def _publish_events(client):
    import gpio_inputs
    topic = config.MQTT_BASE_TOPIC + "/event"
    while True:
        while gpio_inputs.pending:
            ev = gpio_inputs.pending.pop(0)
            ev["device"] = config.DEVICE_NAME
            # Dropped while offline rather than delivered late.
            if client.isconnected():
                await client.publish(topic, json.dumps(ev), retain=False, qos=0)
        await asyncio.sleep_ms(50)


async def _publish_status(client, motors, interval_s=1):
    # Publish the settings (from any transport: serial, web or MQTT) when they change.
    # Only compares a few fields locally each second; the network is used only on a change.
    topic = config.MQTT_BASE_TOPIC + "/status"
    last = None
    # supported = what this board can do; features = what is currently switched on.
    extra = {"supported": list(config.FEATURE_DEFAULTS), "features": config.FEATURES}
    ticks = 0
    while True:
        # Re-assert "online" every 30 s so a stale retained last-will "0" heals itself.
        if ticks % 30 == 0 and client.isconnected():
            await client.publish(config.MQTT_BASE_TOPIC + "/online", "1", retain=True, qos=0)
            last = None  # also re-publish status, so retained data deleted on the broker comes back
        ticks += 1
        sts = {name: m.status() for name, m in motors.items()}
        ip = _ip()
        key = (ip, config.ENV_SAMPLE_INTERVAL_S)
        for st in sts.values():
            key += (st["running"], st["speed"], st["direction"], st["goto"])
        if key != last and client.isconnected():
            raw_free = gc.mem_free()  # before collecting: includes garbage
            gc.collect()
            doc = {"name": config.DEVICE_NAME, "ip": ip, "board": config.BOARD,
                   "mem_free_raw": raw_free,
                   "mem_free": gc.mem_free(),
                   "mem_total": gc.mem_free() + gc.mem_alloc()}
            try:
                fs = os.statvfs("/")
                doc["flash_free"] = fs[0] * fs[3]
                doc["flash_total"] = fs[0] * fs[2]
            except OSError:
                pass
            doc.update(extra)
            if config.GPIO_PINS:
                doc["events"] = [p["name"] for p in config.GPIO_PINS]
            if config.ENV_ENABLED:
                doc["env_interval"] = config.ENV_SAMPLE_INTERVAL_S
            if sts:
                doc["stepper_count"] = len(sts)
                doc["steppers"] = {name: {
                    "running": st["running"], "speed": st["speed"],
                    "direction": st["direction"], "goto": st["goto"],
                    "angle": st["angle"], "actual_rpm": st["actual_rpm"]}
                    for name, st in sts.items()}
            await client.publish(topic, json.dumps(doc), retain=True, qos=0)
            last = key
        await asyncio.sleep(interval_s)


def _clear_retained_hook(client, motors):
    async def clear():
        # Empty retained payloads remove the old name's messages from the broker,
        # including each motor's angle.
        if client.isconnected():
            leaves = ["status", "environment", "online"] + ["%s/angle" % name for name in motors]
            for leaf in leaves:
                await client.publish("%s/%s" % (config.MQTT_BASE_TOPIC, leaf), "", retain=True, qos=0)

    return clear


async def mqtt_bridge(motors):
    client = _make_client()
    device_name.before_reset.append(_clear_retained_hook(client, motors))
    features.before_reset.append(_clear_retained_hook(client, motors))
    asyncio.create_task(_subscribe_on_up(client, motors))
    asyncio.create_task(_handle_messages(client, motors))
    # mqtt_as reconnects by itself once connected; only the first connect needs retrying.
    while True:
        try:
            await client.connect()
            break
        except OSError as e:
            print("mqtt: connect failed (%s), retrying in 10s (mem_free %d)" % (e, gc.mem_free()))
            # Release half-open sockets/buffers; repeated WiFi attempts on a fragmented
            # heap are what produce "WiFi Out of Memory".
            try:
                client.close()
            except Exception:
                pass
            gc.collect()
            await asyncio.sleep(10)
    for name, motor in motors.items():
        asyncio.create_task(_publish_angle(client, name, motor))
    if config.ENV_ENABLED:
        asyncio.create_task(_publish_environment(client))
    if config.GPIO_PINS:
        asyncio.create_task(_publish_events(client))
        if motors:
            asyncio.create_task(_publish_limits(client, motors))
    asyncio.create_task(_publish_status(client, motors))

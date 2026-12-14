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
from commands import handle
from stepper import watch_angle

# MQTT topic leaf -> console command it maps to.
TOPIC_COMMANDS = {
    "speed": "speed", "direction": "dir", "goto": "goto",
    "start": "start", "stop": "stop", "reverse": "reverse",
}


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


async def _subscribe_on_up(client):
    # Runs on the first connect and after every reconnect.
    while True:
        await client.up.wait()
        client.up.clear()
        leaves = (list(TOPIC_COMMANDS) + ["setZero", "stepperCommand"] if config.STEPPER_ENABLED else []) + ["rename", "features", "getnote", "setnote"]
        if config.ENV_ENABLED:
            leaves.append("interval")
        for leaf in leaves:
            await client.subscribe("%s/%s" % (config.MQTT_BASE_TOPIC, leaf), 1)
        await client.publish(config.MQTT_BASE_TOPIC + "/online", "1", retain=True, qos=0)
        print("mqtt: %s (%s) connected, subscribed to %s/{%s}" % (
            config.DEVICE_NAME, _ip(), config.MQTT_BASE_TOPIC, ",".join(leaves)))


async def _handle_messages(client, motor):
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
        if leaf == "setZero":
            if motor and not retained:
                motor.set_zero()
                print("mqtt setZero -> angle %.1f" % motor.angle)
            continue
        if leaf == "stepperCommand":
            if motor and not retained:
                asyncio.create_task(_run_stepper_command(client, motor, msg))
            continue
        cmd = TOPIC_COMMANDS.get(leaf) if motor else None
        if cmd is None:
            continue
        payload = msg.decode().strip()
        reply = handle(motor, "%s %s" % (cmd, payload))
        print("mqtt %s=%s -> %s" % (leaf, payload, reply))


_cmd_token = [0]


def _trips():
    if not config.GPIO_PINS:
        return 0
    import gpio_inputs
    return gpio_inputs.trips


async def _run_stepper_command(client, motor, msg):
    # Runs one stepperCommand, then publishes stepperCommandResponse when it completes or is
    # interrupted (any gpio switch trips, or a stop/newer command supersedes it).
    try:
        cmd = json.loads(msg)
        if cmd.get("device") != config.DEVICE_NAME:
            print("mqtt stepperCommand for %r ignored (this is %r)" % (cmd.get("device"), config.DEVICE_NAME))
            return
        direction = {"cw": 1, "ccw": -1}[str(cmd["direction"]).lower()]
        speed = float(cmd.get("speed") or 0)
        degrees = float(cmd.get("degrees") or 0)
        position = cmd.get("position")
        if speed < 0 or (not degrees and not position and position != 0):
            raise ValueError("need degrees or position")
    except (ValueError, KeyError, TypeError) as e:
        print("mqtt stepperCommand %r ignored: %s" % (msg, e))
        return
    # Non-zero degrees wins; otherwise position (absent/0 means 0, the unset default).
    _cmd_token[0] += 1
    token = _cmd_token[0]
    trips = _trips()
    target = motor.move(speed, direction, degrees or None, None if degrees else (position or 0))
    interrupted = False
    while motor._goto is not None:
        if _trips() != trips or token != _cmd_token[0]:
            interrupted = True
            break
        await asyncio.sleep_ms(20)
    if interrupted and token == _cmd_token[0]:
        motor.stop()
    elif not interrupted and motor.position != target:
        interrupted = True  # cancelled by stop()
    cmd["outcome"] = "interrupted" if interrupted else "completed"
    cmd["position"] = round(motor.angle, 1)
    if client.isconnected():
        await client.publish(config.MQTT_BASE_TOPIC + "/stepperCommandResponse", json.dumps(cmd), retain=False, qos=1)


async def _publish_angle(client, motor):
    topic = config.MQTT_BASE_TOPIC + "/angle"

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
            await client.publish(topic, json.dumps(data), retain=True, qos=0)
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


async def _publish_status(client, motor, interval_s=1):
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
        st = motor.status() if motor else None
        ip = _ip()
        key = (st["running"], st["speed"], st["direction"], st["goto"], ip) if st else (ip,)
        key += (config.ENV_SAMPLE_INTERVAL_S,)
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
            if st:
                doc.update({
                    "running": st["running"], "speed": st["speed"],
                    "direction": st["direction"], "goto": st["goto"],
                    "angle": st["angle"], "actual_rpm": st["actual_rpm"]})
            await client.publish(topic, json.dumps(doc), retain=True, qos=0)
            last = key
        await asyncio.sleep(interval_s)


def _clear_retained_hook(client):
    async def clear():
        # Empty retained payloads remove the old name's messages from the broker.
        if client.isconnected():
            for leaf in ("status", "angle", "environment", "online"):
                await client.publish("%s/%s" % (config.MQTT_BASE_TOPIC, leaf), "", retain=True, qos=0)

    return clear


async def mqtt_bridge(motor):
    client = _make_client()
    device_name.before_reset.append(_clear_retained_hook(client))
    features.before_reset.append(_clear_retained_hook(client))
    asyncio.create_task(_subscribe_on_up(client))
    asyncio.create_task(_handle_messages(client, motor))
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
    if motor:
        asyncio.create_task(_publish_angle(client, motor))
    if config.ENV_ENABLED:
        asyncio.create_task(_publish_environment(client))
    if config.GPIO_PINS:
        asyncio.create_task(_publish_events(client))
    asyncio.create_task(_publish_status(client, motor))

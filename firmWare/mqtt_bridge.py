import asyncio
import json
import network
from mqtt_as import MQTTClient, config as mqtt_config
import config
import credentials
import device_name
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
        for leaf in list(TOPIC_COMMANDS) + ["rename"]:
            await client.subscribe("%s/%s" % (config.MQTT_BASE_TOPIC, leaf), 1)
        await client.publish(config.MQTT_BASE_TOPIC + "/online", "1", retain=True, qos=0)
        print("mqtt: %s (%s) connected, subscribed to %s/{%s,rename}" % (
            config.DEVICE_NAME, _ip(), config.MQTT_BASE_TOPIC, ",".join(TOPIC_COMMANDS)))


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
        cmd = TOPIC_COMMANDS.get(leaf)
        if cmd is None:
            continue
        payload = msg.decode().strip()
        reply = handle(motor, "%s %s" % (cmd, payload))
        print("mqtt %s=%s -> %s" % (leaf, payload, reply))


async def _publish_angle(client, motor):
    topic = config.MQTT_BASE_TOPIC + "/angle"

    async def send(angle):
        # Skip while the link is down rather than queue up stale readings.
        if client.isconnected():
            await client.publish(topic, "%.1f" % angle, retain=True, qos=0)

    await watch_angle(motor, send)


async def _publish_status(client, motor, interval_s=1):
    # Publish the settings (from any transport: serial, web or MQTT) when they change.
    # Only compares a few fields locally each second; the network is used only on a change.
    topic = config.MQTT_BASE_TOPIC + "/status"
    last = None
    while True:
        st = motor.status()
        ip = _ip()
        key = (st["running"], st["speed"], st["direction"], st["goto"], ip)
        if key != last and client.isconnected():
            await client.publish(topic, json.dumps({
                "name": config.DEVICE_NAME, "ip": ip,
                "running": st["running"], "speed": st["speed"],
                "direction": st["direction"], "goto": st["goto"],
                "angle": st["angle"], "actual_rpm": st["actual_rpm"],
                "board": config.BOARD}), retain=True, qos=0)
            last = key
        await asyncio.sleep(interval_s)


def _clear_retained_hook(client):
    async def clear():
        # Empty retained payloads remove the old name's messages from the broker.
        if client.isconnected():
            for leaf in ("status", "angle", "online"):
                await client.publish("%s/%s" % (config.MQTT_BASE_TOPIC, leaf), "", retain=True, qos=0)

    return clear


async def mqtt_bridge(motor):
    client = _make_client()
    device_name.before_reset.append(_clear_retained_hook(client))
    asyncio.create_task(_subscribe_on_up(client))
    asyncio.create_task(_handle_messages(client, motor))
    # mqtt_as reconnects by itself once connected; only the first connect needs retrying.
    while True:
        try:
            await client.connect()
            break
        except OSError as e:
            print("mqtt: connect failed (%s), retrying in 10s" % e)
            await asyncio.sleep(10)
    asyncio.create_task(_publish_angle(client, motor))
    asyncio.create_task(_publish_status(client, motor))

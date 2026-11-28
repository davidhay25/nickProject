import asyncio
import json
import network
from mqtt_as import MQTTClient, config as mqtt_config
import config
import credentials
from commands import handle
from stepper import watch_angle

# MQTT topic leaf -> console command it maps to.
TOPIC_COMMANDS = {"speed": "speed", "direction": "dir", "goto": "goto"}


def _make_client():
    mqtt_config["ssid"] = credentials.WIFI_SSID
    mqtt_config["wifi_pw"] = credentials.WIFI_PASSWORD
    mqtt_config["server"] = config.MQTT_SERVER
    mqtt_config["port"] = config.MQTT_PORT
    mqtt_config["user"] = credentials.MQTT_USER
    mqtt_config["password"] = credentials.MQTT_PASSWORD
    mqtt_config["queue_len"] = 1  # use the async-iterator message interface
    mqtt_config["poll_ms"] = config.MQTT_POLL_MS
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
        for leaf in TOPIC_COMMANDS:
            await client.subscribe("%s/%s" % (config.MQTT_TOPIC_PREFIX, leaf), 1)
        print("mqtt: connected, subscribed to %s/{%s}" % (
            config.MQTT_TOPIC_PREFIX, ",".join(TOPIC_COMMANDS)))


async def _handle_messages(client, motor):
    prefix = config.MQTT_TOPIC_PREFIX + "/"
    async for topic, msg, retained in client.queue:
        topic = topic.decode()
        if not topic.startswith(prefix):
            continue
        leaf = topic[len(prefix):]
        cmd = TOPIC_COMMANDS.get(leaf)
        if cmd is None:
            continue
        payload = msg.decode().strip()
        reply = handle(motor, "%s %s" % (cmd, payload))
        print("mqtt %s=%s -> %s" % (leaf, payload, reply))


async def _publish_angle(client, motor):
    topic = config.MQTT_TOPIC_PREFIX + "/angle"

    async def send(angle):
        # Skip while the link is down rather than queue up stale readings.
        if client.isconnected():
            await client.publish(topic, "%.1f" % angle, retain=True, qos=0)

    await watch_angle(motor, send)


async def _publish_status(client, motor, interval_s=1):
    # Publish the settings (from any transport: serial, web or MQTT) when they change.
    # Only compares a few fields locally each second; the network is used only on a change.
    topic = config.MQTT_TOPIC_PREFIX + "/status"
    last = None
    while True:
        st = motor.status()
        key = (st["running"], st["speed"], st["direction"], st["goto"])
        if key != last and client.isconnected():
            await client.publish(topic, json.dumps({
                "running": st["running"], "speed": st["speed"],
                "direction": st["direction"], "goto": st["goto"],
                "angle": st["angle"]}), retain=True, qos=0)
            last = key
        await asyncio.sleep(interval_s)


async def mqtt_bridge(motor):
    client = _make_client()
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

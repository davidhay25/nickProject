import asyncio
import network
import config
import credentials


async def keep_wifi():
    """Connect to Wi-Fi and reconnect whenever the link drops."""
    sta = network.WLAN(network.STA_IF)
    sta.active(True)
    if config.WIFI_TXPOWER is not None:
        # Must be set after the interface is active.
        sta.config(txpower=config.WIFI_TXPOWER)
    while True:
        if not sta.isconnected():
            print("wifi: connecting to %s" % credentials.WIFI_SSID)
            try:
                sta.connect(credentials.WIFI_SSID, credentials.WIFI_PASSWORD)
            except OSError as e:
                print("wifi: connect failed (%s)" % e)
            for _ in range(20):
                await asyncio.sleep(1)
                if sta.isconnected():
                    print("wifi: connected, ip %s" % sta.ifconfig()[0])
                    break
            else:
                sta.disconnect()  # give up on this attempt and start afresh
        await asyncio.sleep(5)

# nickProject

Code to deploy to a microprocessor ESP32/RPI Pico to move a stepper motor in a continuous motion. Has various commands to change the speed, direction or go to a specific angle. Commands can be sent through console, WebSocket and MQTT

An optional BME280 temperature/humidity/pressure sensor (I2C, feature `environment`, ESP32 SDA=GPIO23 SCL=GPIO22 (Qwiic on the SparkFun Thing Plus), address 0x77) is logged to the console and published to the retained `<base>/environment` MQTT topic; toggle it with `{"environment": false}` on `<base>/features`. See `firmWare/CLAUDE.md`.

MQTT publishes the retained current angle while moving and change-driven status
updates (including the board and actual RPM). It also reports a retained online
state with a last will for unexpected disconnects. Commands are accepted on the
device's MQTT topics, including speed, direction, goto, start, stop, reverse and rename.


The firmware autodetects the board at boot (Pico via PIO stepping, otherwise ESP32 with timer stepping), so the same files deploy to either. Stepper pins are set per board in `firmWare/config.py`.

There's a dashboard web page exposed on port 80 on the Pico. It is disabled on the ESP32 by default (`WEB_ENABLED` in `firmWare/config.py`) to keep heap free for Wi-Fi/MQTT and avoid `WiFi Out of Memory`; use MQTT or the serial console there. Set `WEB_ENABLED = True` to re-enable it. If memory is still tight, compile modules to `.mpy` with `mpy-cross`, freeze them into a custom firmware, or use an ESP32 build with PSRAM. The boot and connect-retry logs print `mem_free` to help diagnose.

Command to show messages published:

>docker exec mosquitto mosquitto_sub -v -t 'node/#'
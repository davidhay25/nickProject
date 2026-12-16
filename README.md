# nickProject

Code to deploy to a microprocessor ESP32/RPI Pico to move stepper motors in a continuous motion. The ESP32 drives one motor; the Pico drives up to four independently powered motors (one PIO state-machine pair each), named `m1`..`m4` in `firmWare/config.py`. Each motor has two limit switches that halt it. Has various commands to change the speed, direction, move a distance or go to a specific angle. Commands can be sent through console, WebSocket and MQTT

An optional BME280 temperature/humidity/pressure sensor (I2C, feature `environment`, ESP32 SDA=GPIO23 SCL=GPIO22 (Qwiic on the SparkFun Thing Plus), address 0x77) is logged to the console and published to the (non-retained) `<base>/environment` MQTT topic; toggle it with `{"environment": false}` on `<base>/features`. See `firmWare/CLAUDE.md`.

MQTT publishes each motor's retained current angle while moving and change-driven status
updates (including the board and actual RPM). It also reports a retained online
state with a last will for unexpected disconnects. Commands are accepted on the
device's MQTT topics: one JSON command per motor on `<base>/<motor>/command` (run, set, stop, reverse, move, goto, setZero, answered on `<base>/<motor>/response`), plus rename.


The firmware autodetects the board at boot (Pico via PIO stepping, otherwise ESP32 with timer stepping), so the same files deploy to either. The motors, their pins and their limit switches are set per board in `firmWare/config.py`.

There's a dashboard web page exposed on port 80 on the Pico. It is disabled on the ESP32 by default (`WEB_ENABLED` in `firmWare/config.py`) to keep heap free for Wi-Fi/MQTT and avoid `WiFi Out of Memory`; use MQTT or the serial console there. Set `WEB_ENABLED = True` to re-enable it. If memory is still tight, compile modules to `.mpy` with `mpy-cross`, freeze them into a custom firmware, or use an ESP32 build with PSRAM. The boot and connect-retry logs print `mem_free` to help diagnose.

Command to show messages published:

>docker exec mosquitto mosquitto_sub -v -t 'node/#'
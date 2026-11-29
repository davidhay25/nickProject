# nickProject

Code to deploy to a microprocessor ESP32/RPI Pico to move a stepper motor in a continuous motion. Has various commands to change the speed, direction or go to a specific angle. Commands can be sent through console, WebSocket and MQTT

MQTT publishes the retained current angle while moving and change-driven status
updates (including the board and actual RPM). It also reports a retained online
state with a last will for unexpected disconnects. Commands are accepted on the
device's MQTT topics, including speed, direction, goto, start, stop, reverse and rename.


There's a dashboard web page exposed on port 80

Command to show messages published:

>docker exec mosquitto mosquitto_sub -v -t 'node/#'
# nickProject

Code to deploy to a microprocessor ESP32/RPI Pico to move a stepper motor in a continuous motion. Has various commands to change the speed, direction or go to a specific angle. Commands can be sent through console, WebSocket and MQTT

Publishes current position each second through MQTT


There's a dashboard web page exposed on port 80

Command to show messages published:

>docker exec mosquitto mosquitto_sub -v -t 'node/#'
# AIRTECH GSE — VS Code Project

This folder combines the AIRTECH GSE React dashboard and the current ESP32/Arduino
firmware integration scaffold.

## 1. Run the dashboard in VS Code

1. Install **Node.js LTS** on your computer.
2. Extract this project folder.
3. Open VS Code.
4. Select **File → Open Folder** and choose `AIRTECH_GSE_VSCode`.
5. Open the integrated terminal (**Terminal → New Terminal**).
6. Run:

   ```bash
   npm install
   npm run dev
   ```

7. Open the local URL printed in the terminal (normally `http://localhost:5173`).

**Windows shortcut:** double-click `START_AIRTECH.bat`. It checks for Node.js,
installs the web dependencies the first time, and starts the dashboard.

Click **Start demo** to see simulated values and check the dashboard without
connecting the prototype. These are sample values, not real sensor readings.

## 2. Connect the physical prototype

The dashboard currently supports:
- BLE telemetry and command writing to the ESP32 gateway.
- A WebSocket connection field for a Wi-Fi gateway (the WebSocket server is
  not implemented in this firmware package yet).
- GPS, engine temperature, ambient temperature, humidity, battery, cooling,
  FOD and camera status display fields.

For BLE, use a compatible Chromium browser such as Chrome or Edge. Web Bluetooth
normally requires `localhost` during development or HTTPS when deployed.

## 3. Hardware firmware

Firmware is in:
- `firmware/arduino_uno/arduino_uno.ino`
- `firmware/esp32_gateway/esp32_gateway.ino`

Upload each sketch separately using Arduino IDE or the VS Code Arduino extension.
The dashboard does **not** automatically flash firmware to the boards.

### Arduino UNO libraries
Install these through Arduino IDE Library Manager:
- TinyGPSPlus
- DHT sensor library (Adafruit)
- Adafruit Unified Sensor
- MAX6675 library
- ArduinoJson

Select **Arduino Uno** as the board. The UNO hardware Serial pins D0/D1 are used
for the ESP32 link. Disconnect those two link wires while uploading the UNO sketch.

### ESP32 libraries
Install:
- NimBLE-Arduino 2.x
- ArduinoJson

Select **ESP32 Dev Module** as the board. Upload `esp32_gateway.ino`.

## 4. Current wiring reference

| Signal | Arduino UNO | ESP32 DevKit V1 |
|---|---|---|
| UART UNO TX → ESP32 RX | D1/TX | GPIO16/RX2 via 5V-to-3.3V level shifter |
| UART ESP32 TX → UNO RX | D0/RX | GPIO17/TX2 |
| Ground | GND | GND |

Other UNO sensor connections:
- NEO-6M GPS TX → UNO D3 (GPS RX)
- NEO-6M GPS RX ← UNO D2 (optional; verify module input voltage tolerance)
- DHT11 DATA → UNO D4
- MAX6675 SO → UNO D12
- MAX6675 CS → UNO D10
- MAX6675 SCK → UNO D13

**Voltage warning:** UNO TX is 5 V logic and ESP32 inputs are not 5 V tolerant.
Use a suitable level shifter or divider on UNO TX → ESP32 RX. Share ground.
Do not connect UNO 5 V to ESP32 3V3.

## 5. What is and is not implemented

Implemented in this package:
- React/Vite dashboard.
- Local demo/simulator mode.
- ESP32 BLE service matching the dashboard UUIDs.
- UNO sensor acquisition scaffold and newline-delimited JSON UART link.
- ESP32 UART ingestion and BLE telemetry notifications.

Not yet implemented or enabled:
- Real fan/engine actuation. Cooling commands are intentionally not activated.
- Local autonomous cooling safety controller and fan feedback input.
- Wi-Fi WebSocket server.
- Raspberry Pi FOD processing integration.
- ESP32-CAM and Raspberry Pi live video integration.
- Live map tiles/provider integration.
- Confirmed integration of the separate UNO BLE module (exact model still needs identification).

**Important:** Demo mode is simulated. A running web dashboard does not mean the
physical GSE is connected or safe to operate. Keep actuators disconnected during
initial software tests. Have the power electronics, fusing, interlocks, emergency
stop and fail-safe cooling logic reviewed and bench-tested before connecting loads.
Do not rely on the PWA, BLE or Wi-Fi for engine over-temperature protection.

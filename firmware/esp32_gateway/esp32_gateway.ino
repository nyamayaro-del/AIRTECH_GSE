/*
 AIRTECH GSE - ESP32 DevKit V1 gateway
 Board: ESP32 Dev Module / ESP32 DevKit V1
 Libraries:
   - NimBLE-Arduino (2.x recommended)
   - ArduinoJson (6.x or 7.x)

 UART2:
   ESP32 GPIO16 RX2 <- Arduino UNO D1/TX through a 5V-to-3.3V level shifter
   ESP32 GPIO17 TX2 -> Arduino UNO D0/RX
   Common GND
   Disconnect UNO D0/D1 from the ESP32 while uploading the UNO sketch.

 BLE UUIDs must match the PWA in the starter project.
 This stage implements UART ingestion + BLE telemetry/commands.
 Wi-Fi WebSocket transport is the next integration step.
*/

#include <Arduino.h>
#include <NimBLEDevice.h>
#include <ArduinoJson.h>

static const int UNO_RX_PIN = 16;
static const int UNO_TX_PIN = 17;
static const uint32_t UNO_LINK_BAUD = 9600;

static const char* BLE_NAME = "AIRTECH-GSE";
static const char* SERVICE_UUID = "7a1e0001-6d5a-4b3c-9a10-1234567890ab";
static const char* TELEMETRY_UUID = "7a1e0002-6d5a-4b3c-9a10-1234567890ab";
static const char* COMMAND_UUID = "7a1e0003-6d5a-4b3c-9a10-1234567890ab";

HardwareSerial UnoLink(2);
NimBLECharacteristic* telemetryCharacteristic = nullptr;

String uartLine;
String latestTelemetry = "{\"system\":\"STARTING\"}";
uint32_t lastNotify = 0;

void forwardCommandToUno(const String& command, JsonVariantConst value) {
  StaticJsonDocument<192> doc;
  doc["type"] = "command";
  doc["command"] = command;
  if (!value.isNull()) doc["value"] = value;

  serializeJson(doc, UnoLink);
  UnoLink.println();
}

class CommandCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* characteristic, NimBLEConnInfo& connInfo) override {
    std::string raw = characteristic->getValue();
    StaticJsonDocument<192> doc;
    DeserializationError err = deserializeJson(doc, raw);
    if (err) return;

    const char* command = doc["command"] | "";
    if (strlen(command) == 0) return;

    // Whitelist only known commands. Add actuator commands after hardware
    // drivers, interlocks, authentication and local safety behaviour are tested.
    if (strcmp(command, "REQUEST_DIAGNOSTICS") == 0) {
      forwardCommandToUno(command, doc["value"]);
    } else if (strcmp(command, "FAN_AUTO") == 0 ||
               strcmp(command, "FAN_MANUAL_ON") == 0 ||
               strcmp(command, "FAN_MANUAL_OFF") == 0 ||
               strcmp(command, "SET_TEMP_THRESHOLD") == 0) {
      // Do not actuate anything in this integration stage.
      // Route to the designated cooling controller only after its fail-safe
      // logic and electrical interface have been validated.
      Serial.printf("Cooling command received but not enabled in v0.2: %s\n", command);
    }
  }
};

void processUnoTelemetry(const String& line) {
  StaticJsonDocument<512> doc;
  DeserializationError err = deserializeJson(doc, line);
  if (err) {
    Serial.printf("Invalid UNO JSON: %s\n", err.c_str());
    return;
  }

  // Keep the UNO-provided sensor fields, then add gateway status.
  doc["system"] = "ONLINE";
  doc["gateway"] = "ESP32_DEVKIT_V1";
  doc["source"] = "ARDUINO_UNO";

  // Compact payload. If it exceeds the negotiated BLE MTU, implement
  // chunk framing/reassembly before increasing telemetry complexity.
  latestTelemetry = "";
  serializeJson(doc, latestTelemetry);
  Serial.println(latestTelemetry);
}

void readUnoUart() {
  while (UnoLink.available()) {
    char c = (char)UnoLink.read();
    if (c == '\n') {
      if (uartLine.length() > 0) processUnoTelemetry(uartLine);
      uartLine = "";
    } else if (c != '\r') {
      if (uartLine.length() < 450) uartLine += c;
      else uartLine = ""; // discard oversized/corrupt line
    }
  }
}

void setupBle() {
  NimBLEDevice::init(BLE_NAME);
  NimBLEDevice::setMTU(185);

  NimBLEServer* server = NimBLEDevice::createServer();
  NimBLEService* service = server->createService(SERVICE_UUID);

  telemetryCharacteristic = service->createCharacteristic(
    TELEMETRY_UUID,
    NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY
  );

  NimBLECharacteristic* commandCharacteristic = service->createCharacteristic(
    COMMAND_UUID,
    NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR
  );
  commandCharacteristic->setCallbacks(new CommandCallbacks());

  service->start();

  NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->start();
}

void setup() {
  Serial.begin(115200);
  UnoLink.begin(UNO_LINK_BAUD, SERIAL_8N1, UNO_RX_PIN, UNO_TX_PIN);
  setupBle();
  Serial.println("AIRTECH GSE ESP32 gateway ready");
}

void loop() {
  readUnoUart();

  // Notify at 1 Hz in this initial test. Check actual negotiated MTU and
  // payload length; add chunking if the full JSON does not fit.
  if (telemetryCharacteristic && millis() - lastNotify >= 1000) {
    lastNotify = millis();
    telemetryCharacteristic->setValue(latestTelemetry.c_str());
    telemetryCharacteristic->notify();
  }
}

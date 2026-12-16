/*
 AIRTECH GSE - Arduino UNO sensor controller
 Board: Arduino UNO (5 V)
 Libraries to install:
   - TinyGPSPlus by Mikal Hart
   - DHT sensor library by Adafruit
   - Adafruit Unified Sensor
   - MAX6675 library (commonly "MAX6675 library" by Adafruit-compatible vendors)

 Wiring:
   GPS TX -> D3; GPS RX <- D2 (optional; use a level shifter/divider if GPS RX is not 5V tolerant)
   DHT11 DATA -> D4
   MAX6675 SO -> D12, CS -> D10, SCK -> D13
   UNO D1/TX -> voltage divider/level shifter -> ESP32 GPIO16 (RX2)
   ESP32 GPIO17 (TX2) -> UNO D0/RX
   GND shared

 UART link is 9600 baud, newline-delimited compact JSON.
 Disconnect the UNO D0/D1 UART wires while uploading a sketch. During operation,
 the UNO hardware Serial port is dedicated to the ESP32 link; USB Serial Monitor
 debugging is therefore unavailable on the UNO.
*/

#include <SoftwareSerial.h>
#include <TinyGPSPlus.h>
#include <DHT.h>
#include <max6675.h>
#include <ArduinoJson.h>

static const uint8_t GPS_RX_PIN = 3;  // Arduino receives GPS TX
static const uint8_t GPS_TX_PIN = 2;  // Arduino sends to GPS RX (optional)
static const uint8_t DHT_PIN = 4;
static const uint8_t MAX6675_SO_PIN = 12;
static const uint8_t MAX6675_CS_PIN = 10;
static const uint8_t MAX6675_SCK_PIN = 13;
static const uint32_t REPORT_INTERVAL_MS = 1000;
static const uint32_t GPS_BAUD = 9600;
static const uint32_t LINK_BAUD = 9600;

SoftwareSerial gpsSerial(GPS_RX_PIN, GPS_TX_PIN);
TinyGPSPlus gps;
DHT dht(DHT_PIN, DHT11);
MAX6675 thermocouple(MAX6675_SCK_PIN, MAX6675_CS_PIN, MAX6675_SO_PIN);

uint32_t lastReport = 0;
String commandLine;

void readGpsContinuously() {
  gpsSerial.listen();
  while (gpsSerial.available()) gps.encode(gpsSerial.read());
}

void sendTelemetry() {
  float ambient = dht.readTemperature();
  float humidity = dht.readHumidity();
  float engine = thermocouple.readCelsius();

  StaticJsonDocument<384> doc;
  doc["type"] = "telemetry";
  if (isnan(ambient)) doc["ambientTempC"] = nullptr;
  else doc["ambientTempC"] = ambient;

  if (isnan(humidity)) doc["humidityPct"] = nullptr;
  else doc["humidityPct"] = humidity;

  if (isnan(engine) || engine < -20 || engine > 1100) doc["engineTempC"] = nullptr;
  else doc["engineTempC"] = engine;

  bool fix = gps.location.isValid() && gps.location.age() < 5000;
  doc["gpsFix"] = fix;
  if (fix) {
    doc["latitude"] = gps.location.lat();
    doc["longitude"] = gps.location.lng();
  } else {
    doc["latitude"] = nullptr;
    doc["longitude"] = nullptr;
  }

  if (gps.satellites.isValid()) doc["satellites"] = gps.satellites.value();
  else doc["satellites"] = nullptr;

  if (gps.speed.isValid()) doc["speedKmh"] = gps.speed.kmph();
  else doc["speedKmh"] = nullptr;

  // Fan state remains UNKNOWN until a real feedback input is wired and implemented.
  doc["fan"] = "UNKNOWN";
  doc["fanMode"] = "AUTO";

  // ArduinoJson emits one compact JSON object, followed by newline.
  serializeJson(doc, Serial);
  Serial.println();
}

void handleGatewayCommands() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n') {
      StaticJsonDocument<192> cmd;
      DeserializationError err = deserializeJson(cmd, commandLine);
      if (!err && String((const char*)(cmd["type"] | "")) == "command") {
        const char* name = cmd["command"] | "";
        // Add only commands that are deliberately assigned to the UNO.
        // Cooling safety logic must remain local and must not depend on the app.
        if (strcmp(name, "REQUEST_DIAGNOSTICS") == 0) {
          // A telemetry report will follow at the next reporting interval.
        }
      }
      commandLine = "";
    } else if (commandLine.length() < 180) {
      commandLine += c;
    } else {
      commandLine = "";
    }
  }
}

void setup() {
  Serial.begin(LINK_BAUD);    // Hardware UART dedicated to ESP32 gateway
  gpsSerial.begin(GPS_BAUD);
  dht.begin();
  delay(500);
}

void loop() {
  readGpsContinuously();
  handleGatewayCommands();

  if (millis() - lastReport >= REPORT_INTERVAL_MS) {
    lastReport = millis();
    sendTelemetry();
  }
}

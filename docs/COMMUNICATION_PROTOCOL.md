# AIRTECH GSE communication protocol

## BLE service
- Service: `7a1e0001-6d5a-4b3c-9a10-1234567890ab`
- Telemetry (ESP32 → dashboard): `7a1e0002-6d5a-4b3c-9a10-1234567890ab`
- Commands (dashboard → ESP32): `7a1e0003-6d5a-4b3c-9a10-1234567890ab`

## Telemetry
The UNO sends one compact JSON object per line to the ESP32 at 9600 baud.
The ESP32 adds gateway metadata and publishes the JSON over BLE notifications.

Example fields include `engineTempC`, `ambientTempC`, `humidityPct`, `gpsFix`,
`latitude`, `longitude`, `satellites`, `speedKmh`, `fan` and `fanMode`.

## Command envelope
```json
{"type":"command","command":"REQUEST_DIAGNOSTICS","value":null,"source":"operator-ui"}
```

The firmware currently accepts the diagnostic request for forwarding. Cooling
commands are recognised but deliberately do not operate a physical output.

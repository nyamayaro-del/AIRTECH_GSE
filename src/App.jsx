import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Battery, Bluetooth, Camera, Fan, Gauge, MapPin, Radio, Wifi, AlertTriangle, Power, RefreshCw, Thermometer, Navigation } from 'lucide-react'

const BLE_SERVICE_UUID = '7a1e0001-6d5a-4b3c-9a10-1234567890ab'
const BLE_RX_UUID = '7a1e0002-6d5a-4b3c-9a10-1234567890ab' // notify: device -> app
const BLE_TX_UUID = '7a1e0003-6d5a-4b3c-9a10-1234567890ab' // write: app -> device

const initial = {
  engineTempC: null, ambientTempC: null, humidityPct: null,
  fan: 'UNKNOWN', fanMode: 'AUTO', batteryV: null,
  latitude: null, longitude: null, gpsFix: false, satellites: null, speedKmh: null,
  fodStatus: 'UNKNOWN', fodCount: 0, raspberryPi: 'OFFLINE', esp32cam: 'OFFLINE',
  system: 'DISCONNECTED', lastUpdate: null, alarms: []
}

export default function App() {
  const [telemetry, setTelemetry] = useState(initial)
  const [transport, setTransport] = useState('none')
  const [wifiUrl, setWifiUrl] = useState('ws://192.168.4.1:81')
  const [cameraUrl, setCameraUrl] = useState('')
  const [threshold, setThreshold] = useState(85)
  const [manualFan, setManualFan] = useState(false)
  const [message, setMessage] = useState('Not connected')
  const [demoMode, setDemoMode] = useState(false)
  const wsRef = useRef(null)
  const bleRef = useRef({ device: null, tx: null, rx: null })

  const connected = transport !== 'none'
  const gpsText = useMemo(() => {
    if (!telemetry.gpsFix || telemetry.latitude == null || telemetry.longitude == null) return 'No GPS fix'
    return `${Number(telemetry.latitude).toFixed(6)}, ${Number(telemetry.longitude).toFixed(6)}`
  }, [telemetry])

  function ingest(raw) {
    try {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw
      setTelemetry(prev => ({ ...prev, ...data, lastUpdate: new Date().toLocaleTimeString() }))
    } catch (e) {
      setMessage('Received data that was not valid JSON')
    }
  }

  async function connectBLE() {
    setDemoMode(false)
    if (!navigator.bluetooth) {
      setMessage('Web Bluetooth is unavailable in this browser. Try Chrome or Edge on a supported device.')
      return
    }
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [BLE_SERVICE_UUID] }]
      })
      device.addEventListener('gattserverdisconnected', () => {
        setTransport('none'); setMessage('BLE disconnected')
      })
      const server = await device.gatt.connect()
      const service = await server.getPrimaryService(BLE_SERVICE_UUID)
      const rx = await service.getCharacteristic(BLE_RX_UUID)
      const tx = await service.getCharacteristic(BLE_TX_UUID)
      await rx.startNotifications()
      rx.addEventListener('characteristicvaluechanged', event => {
        const bytes = event.target.value
        const text = new TextDecoder().decode(bytes)
        ingest(text)
      })
      bleRef.current = { device, tx, rx }
      setTransport('ble'); setMessage(`Connected by BLE: ${device.name || 'ESP32 gateway'}`)
    } catch (e) {
      setMessage(`BLE connection failed: ${e.message}`)
    }
  }

  //trying to fix the classic vs BLE connectivity problem
  async function connectSerial() {
    setDemoMode(false)
    setTransport('none')

    if (!navigator.serial) {
      setMessage('Web Serial is unavailable. Use Chrome or Edge on desktop.')
      return
    }

    try {
      const port = await navigator.serial.requestPort()
      await port.open({ baudRate: 9600 })

      const reader = port.readable.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      setTransport('serial')
      setMessage('Connected via Web Serial')

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        // The UNO sends newline-delimited JSON
        let newlineIndex
        while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newlineIndex).trim()
          buffer = buffer.slice(newlineIndex + 1)
          if (line) ingest(line)
        }
      }

      reader.releaseLock()
      await port.close()
      setTransport('none')
    } catch (e) {
      setMessage(`Serial connection failed: ${e.message}`)
    }
  }

  //command for sending 

  function connectWiFi() {
    setDemoMode(false)
    try {
      if (wsRef.current) wsRef.current.close()
      const ws = new WebSocket(wifiUrl)
      ws.onopen = () => { setTransport('wifi'); setMessage('Wi-Fi WebSocket connected') }
      ws.onmessage = event => ingest(event.data)
      ws.onerror = () => setMessage('Wi-Fi connection error. Check the gateway address and network.')
      ws.onclose = () => { setTransport('none'); setMessage('Wi-Fi disconnected') }
      wsRef.current = ws
    } catch (e) {
      setMessage(`Wi-Fi connection failed: ${e.message}`)
    }
  }

  async function sendCommand(command, value = null) {
    const packet = JSON.stringify({ type: 'command', command, value, source: 'operator-ui' })
    try {
      if (transport === 'ble' && bleRef.current.tx) {
        await bleRef.current.tx.writeValue(new TextEncoder().encode(packet))
        setMessage(`Command sent: ${command}`)
      } else if (transport === 'wifi' && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(packet)
        setMessage(`Command sent: ${command}`)
      } else {
        setMessage('Connect to the GSE gateway before sending commands.')
      }
    } catch (e) {
      setMessage(`Command failed: ${e.message}`)
    }
  }

  useEffect(() => {
    if (!demoMode) return
    setTransport('demo')
    setMessage('Demo mode running — simulated values only, no hardware is connected.')
    let tick = 0
    const timer = window.setInterval(() => {
      tick += 1
      const t = 68 + Math.round(5 * Math.sin(tick / 5))
      setTelemetry({
        engineTempC: t,
        ambientTempC: 27,
        humidityPct: 42,
        fan: t >= threshold ? 'ON (SIMULATED)' : 'OFF (SIMULATED)',
        fanMode: 'AUTO (SIMULATED)',
        batteryV: 12.4,
        latitude: -17.8252 + tick * 0.00001,
        longitude: 31.0335 + tick * 0.00001,
        gpsFix: true,
        satellites: 8,
        speedKmh: 2.5,
        fodStatus: 'CLEAR (SIMULATED)',
        fodCount: 0,
        raspberryPi: 'SIMULATED',
        esp32cam: 'SIMULATED',
        system: 'DEMO',
        lastUpdate: new Date().toLocaleTimeString(),
        alarms: []
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [demoMode, threshold])

  useEffect(() => () => {
    try { wsRef.current?.close() } catch { }
    try { bleRef.current.device?.gatt?.disconnect() } catch { }
  }, [])

  const alarms = [
    telemetry.engineTempC != null && telemetry.engineTempC >= threshold ? `Engine temperature at/above ${threshold} °C` : null,
    telemetry.gpsFix === false ? 'GPS fix unavailable' : null,
    telemetry.fan === 'FAULT' ? 'Cooling fan fault reported' : null
  ].filter(Boolean)

  const fmt = (v, suffix = '') => v == null ? '--' : `${v}${suffix}`

  return <div className="shell">
    <header className="topbar">
      <div><div className="brand">AIRTECH <span>GSE</span></div><div className="subtitle">SMART GROUND SUPPORT EQUIPMENT</div></div>
      <div className={`connection ${connected ? 'online' : ''}`}><span className="dot" /> {connected ? (transport === 'demo' ? 'DEMO MODE' : transport.toUpperCase() + ' CONNECTED') : 'OFFLINE'}</div>
    </header>

    <main>
      <section className="welcome">
        <div><div className="eyebrow">CONTROL CENTRE</div><h1>Aircraft GSE overview</h1><p>Live telemetry, subsystem status and operator controls.</p></div>
        <div className="updated">Last update: {telemetry.lastUpdate || 'Never'}</div>
      </section>

      <section className="connect card">
        <div className="section-title"><Radio size={18} /> Communications</div>
        <div className="connect-grid">
          <button className="primary" onClick={connectBLE}><Bluetooth size={17} /> Connect BLE</button>
          <button className="secondary" onClick={() => { setDemoMode(v => !v); if (demoMode) { setTransport('none'); setMessage('Demo mode stopped'); } }}><Activity size={17} /> {demoMode ? 'Stop demo' : 'Start demo'}</button>
          <div className="wifi-connect"><input value={wifiUrl} onChange={e => setWifiUrl(e.target.value)} aria-label="Wi-Fi WebSocket URL" /><button onClick={connectWiFi}><Wifi size={17} /> Connect Wi-Fi</button></div>
        </div>
        <div className="message">{message}</div>
      </section>

      <section className="metrics">
        <Metric icon={<Thermometer />} label="ENGINE TEMPERATURE" value={fmt(telemetry.engineTempC, ' °C')} note="Thermocouple reading" />
        <Metric icon={<Fan />} label="COOLING FAN" value={telemetry.fan} note={`Mode: ${telemetry.fanMode || 'UNKNOWN'}`} />
        <Metric icon={<MapPin />} label="GPS STATUS" value={telemetry.gpsFix ? 'FIXED' : 'NO FIX'} note={`${telemetry.satellites ?? '--'} satellites`} />
        <Metric icon={<Battery />} label="BATTERY VOLTAGE" value={fmt(telemetry.batteryV, ' V')} note="Gateway telemetry" />
      </section>

      <section className="two-col">
        <div className="card">
          <div className="section-title"><Navigation size={18} /> GPS position</div>
          <div className="coordinate"><span>Latitude</span><strong>{fmt(telemetry.latitude)}</strong></div>
          <div className="coordinate"><span>Longitude</span><strong>{fmt(telemetry.longitude)}</strong></div>
          <div className="coordinate"><span>Speed</span><strong>{fmt(telemetry.speedKmh, ' km/h')}</strong></div>
          <div className="map-placeholder"><MapPin size={28} /><strong>{gpsText}</strong><span>Map integration placeholder — add a map provider/API when deploying.</span></div>
        </div>

        <div className="card">
          <div className="section-title"><Fan size={18} /> Engine cooling control</div>
          <div className="temperature-large">{fmt(telemetry.engineTempC, ' °C')}</div>
          <div className="muted">Engine thermocouple • Ambient: {fmt(telemetry.ambientTempC, ' °C')} • Humidity: {fmt(telemetry.humidityPct, ' %')}</div>
          <label className="field-label">Automatic cooling threshold: {threshold} °C</label>
          <input className="range" type="range" min="50" max="110" value={threshold} onChange={e => setThreshold(Number(e.target.value))} />
          <button className="secondary full" onClick={() => sendCommand('SET_TEMP_THRESHOLD', threshold)}>Send threshold to controller</button>
          <div className="button-row">
            <button className="primary" onClick={() => sendCommand('FAN_MANUAL_ON')}>Fan ON</button>
            <button className="secondary" onClick={() => sendCommand('FAN_MANUAL_OFF')}>Fan OFF</button>
            <button className="outline" onClick={() => sendCommand('FAN_AUTO')}>AUTO</button>
          </div>
          <p className="safety-note">The ESP32 must enforce temperature limits and fail-safe cooling locally. The app is an operator interface, not the safety controller.</p>
        </div>
      </section>

      <section className="two-col">
        <div className="card">
          <div className="section-title"><Camera size={18} /> FOD camera and detection</div>
          <div className="camera-frame">
            {cameraUrl ? <img src={cameraUrl} alt="GSE camera stream" /> : <div><Camera size={34} /><span>Camera stream not configured</span></div>}
          </div>
          <label className="field-label">Camera stream URL</label>
          <input value={cameraUrl} onChange={e => setCameraUrl(e.target.value)} placeholder="http://raspberry-pi.local:8080/stream" />
          <div className="status-row"><span>FOD detection</span><strong>{telemetry.fodStatus}</strong></div>
          <div className="status-row"><span>Detection events</span><strong>{telemetry.fodCount}</strong></div>
          <div className="status-row"><span>Raspberry Pi</span><strong>{telemetry.raspberryPi}</strong></div>
          <div className="status-row"><span>ESP32-CAM</span><strong>{telemetry.esp32cam}</strong></div>
        </div>
        <div className="card">
          <div className="section-title"><Activity size={18} /> Diagnostics</div>
          {alarms.length ? alarms.map((a, i) => <div className="alarm" key={i}><AlertTriangle size={17} />{a}</div>) : <div className="healthy"><Activity size={18} /> No active application-level alarms</div>}
          <div className="status-row"><span>System state</span><strong>{telemetry.system}</strong></div>
          <div className="status-row"><span>GPS</span><strong>{telemetry.gpsFix ? 'AVAILABLE' : 'UNAVAILABLE'}</strong></div>
          <div className="status-row"><span>BLE / Wi-Fi</span><strong>{transport.toUpperCase()}</strong></div>
          <button className="outline full" onClick={() => sendCommand('REQUEST_DIAGNOSTICS')}><RefreshCw size={16} /> Request diagnostics</button>
        </div>
      </section>
      <footer>AIRTECH GSE • Prototype interface v0.3 • Hardware values are shown only when received from a connected controller.</footer>
    </main>
  </div>
}

function Metric({ icon, label, value, note }) {
  return <div className="metric card"><div className="metric-head">{icon}<span>{label}</span></div><strong>{value}</strong><small>{note}</small></div>
}

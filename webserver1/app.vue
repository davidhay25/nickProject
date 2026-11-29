<script setup lang="ts">
import type { MonitorSnapshot } from './shared/types/monitor'


const snapshot = ref<MonitorSnapshot>({
  connection: 'connecting',
  connectionMessage: 'Connecting to the MQTT broker',
  devices: [],
})
const now = ref(Date.now())
let eventSource: EventSource | undefined
let clock: ReturnType<typeof setInterval> | undefined

const devices = computed(() => [...snapshot.value.devices].sort((a, b) => a.id.localeCompare(b.id)))

onMounted(() => {
  eventSource = new EventSource('/api/events')
  eventSource.addEventListener('monitor', (event) => {
    snapshot.value = JSON.parse((event as MessageEvent<string>).data) as MonitorSnapshot
  })
  clock = setInterval(() => {
    now.value = Date.now()
  }, 1_000)
})

onBeforeUnmount(() => {
  eventSource?.close()
  if (clock) {
    clearInterval(clock)
  }
})

function connectionLabel(connection: MonitorSnapshot['connection']): string {
  return {
    connecting: 'Connecting',
    connected: 'Broker connected',
    reconnecting: 'Reconnecting',
    offline: 'Broker offline',
  }[connection]
}

function formatAge(timestamp: number): string {
  const seconds = Math.max(0, Math.floor((now.value - timestamp) / 1_000))
  if (seconds < 5) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ago`
}
</script>

<template>
  <main class="page-shell">
    <div class="dashboard">
      <header class="topbar">
        <a class="brand" href="/" aria-label="Stepper monitor home">
          <span class="brand-mark" aria-hidden="true"><span /></span>
          <span>FIELDNOTE<span class="brand-light"> / MOTION</span></span>
        </a>
        <div class="connection" :class="`connection--${snapshot.connection}`" :title="snapshot.connectionMessage">
          <span class="connection-dot" />
          {{ connectionLabel(snapshot.connection) }}
        </div>
      </header>

      <section class="intro">
        <p class="eyebrow">DEVICE OPERATIONS <span>·</span> LIVE TELEMETRY</p>
        <div class="intro-row">
          <div>
            <h1>Motion monitor</h1>
            <p class="subtitle">A live view of your connected stepper devices.</p>
          </div>
          <div class="device-count"><strong>{{ devices.length.toString().padStart(2, '0') }}</strong><span>DEVICES SEEN</span></div>
        </div>
      </section>

      <section class="device-section" aria-labelledby="devices-title">
        <div class="section-heading">
          <h2 id="devices-title">Devices</h2>
          <span class="live-label"><span class="live-dot" /> AUTO-REFRESHING</span>
        </div>

        <div v-if="devices.length" class="device-grid">
          <article v-for="device in devices" :key="device.id" class="device-card">
            <div class="card-topline">
              <div class="device-identity">
                <span class="device-icon" aria-hidden="true">↗</span>
                <div>
                  <h3>{{ device.id }}</h3>
                  <p class="device-topic">{{ device.lastTopic }}</p>
                </div>
              </div>
              <span v-if="device.status" class="state-pill" :class="device.status.running ? 'state-pill--running' : 'state-pill--stopped'">
                <span />{{ device.status.running ? 'Running' : 'Stopped' }}
              </span>
              <span v-else class="state-pill state-pill--unknown"><span />Awaiting status</span>
            </div>

            <div class="angle-display">
              <span class="metric-label">POSITION</span>
              <div><strong>{{ device.angle?.toFixed(1) ?? '—' }}</strong><span>°</span></div>
            </div>

            <div class="metrics-grid">
              <div class="metric">
                <span class="metric-label">SPEED</span>
                <strong>{{ device.status ? `${device.status.speed} RPM` : '—' }}</strong>
              </div>
              <div class="metric">
                <span class="metric-label">DIRECTION</span>
                <strong>{{ device.status?.direction ?? '—' }}</strong>
              </div>
              <div class="metric">
                <span class="metric-label">TARGET</span>
                <strong>{{ device.status?.goto == null ? '—' : `${device.status.goto}°` }}</strong>
              </div>
              <div class="metric">
                <span class="metric-label">LAST MESSAGE</span>
                <strong>{{ formatAge(device.lastSeen) }}</strong>
              </div>
            </div>
          </article>
        </div>

        <div v-else class="empty-state">
          <span class="empty-icon" aria-hidden="true">⌁</span>
          <h3>Waiting for device messages</h3>
          <p>When the broker is connected, retained angle and status messages will appear here.</p>
          <code>stepper/angle · stepper/status</code>
        </div>
      </section>

      <aside class="identity-note">
        <span class="note-icon" aria-hidden="true">i</span>
        <p><strong>Device identity</strong> Current firmware uses a shared topic prefix, so devices may appear as one until each publishes under <code>stepper/&lt;device-id&gt;/…</code>.</p>
      </aside>

      <footer class="footer"><span>FIELDNOTE / MOTION</span><span>READ-ONLY TELEMETRY</span></footer>
    </div>
  </main>
</template>

<style>
@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap');

:root {
  color-scheme: light;
  font-family: 'DM Sans', sans-serif;
  color: #17211e;
  background: #f2f4f1;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  --muted: #78827e;
  --line: #e6eae6;
  --green: #2f785d;
}

* { box-sizing: border-box; }
body { margin: 0; min-width: 320px; }
button, a { font: inherit; }
code, .metric-label, .eyebrow, .live-label, .device-count span, .footer { font-family: 'DM Mono', monospace; }

.page-shell { min-height: 100vh; padding: 0 28px; background: radial-gradient(ellipse at 50% -20%, #fff 0, #f2f4f1 62%); }
.dashboard { width: min(1056px, 100%); margin: 0 auto; }
.topbar { height: 78px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #e4e9e4; }
.brand { display: flex; align-items: center; gap: 11px; color: #26342e; text-decoration: none; font-family: 'Space Grotesk', sans-serif; font-size: 13px; font-weight: 700; letter-spacing: .075em; }
.brand-light { color: #8a9690; font-weight: 500; }
.brand-mark { width: 25px; height: 25px; display: grid; place-items: center; border: 1.5px solid #43896c; border-radius: 8px; transform: rotate(-8deg); }
.brand-mark span { width: 9px; height: 9px; border: 2px solid #43896c; border-radius: 50%; }
.connection { display: flex; align-items: center; gap: 9px; border: 1px solid #e1e7e1; border-radius: 20px; padding: 8px 12px; color: #63706a; font-size: 12px; font-weight: 600; }
.connection-dot, .live-dot { width: 7px; height: 7px; border-radius: 50%; background: #a7b0aa; }
.connection--connected { color: #317557; background: #f2f8f3; border-color: #dceade; }
.connection--connected .connection-dot { background: #45a271; box-shadow: 0 0 0 3px #dcefe1; }
.connection--reconnecting .connection-dot, .connection--connecting .connection-dot { background: #d69a43; animation: pulse 1.5s infinite; }
.connection--offline { color: #9c554d; background: #fff7f5; border-color: #f0dfda; }
.connection--offline .connection-dot { background: #cf7565; }
.intro { padding: 53px 0 34px; }
.eyebrow { margin: 0 0 15px; color: #728078; font-size: 10px; font-weight: 500; letter-spacing: .13em; }
.eyebrow span { padding: 0 5px; color: #c1c9c2; }
.intro-row { display: flex; justify-content: space-between; align-items: flex-end; }
h1, h2, h3, p { margin-top: 0; }
h1 { margin-bottom: 7px; color: #1a2721; font-family: 'Space Grotesk', sans-serif; font-size: clamp(32px, 5vw, 42px); line-height: 1.15; letter-spacing: -.055em; }
.subtitle { margin: 0; color: #7d8983; font-size: 14px; }
.device-count { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; padding-bottom: 4px; }
.device-count strong { font-family: 'Space Grotesk', sans-serif; font-size: 26px; font-weight: 500; letter-spacing: -.04em; }
.device-count span { color: #929c95; font-size: 9px; letter-spacing: .1em; }
.device-section { padding-top: 7px; }
.section-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 13px; }
.section-heading h2 { margin: 0; font-family: 'Space Grotesk', sans-serif; font-size: 16px; font-weight: 600; letter-spacing: -.02em; }
.live-label { display: flex; align-items: center; gap: 7px; color: #909b94; font-size: 9px; letter-spacing: .08em; }
.live-dot { width: 6px; height: 6px; background: #59a477; box-shadow: 0 0 0 3px #e1efe4; }
.device-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 430px), 1fr)); gap: 14px; }
.device-card { overflow: hidden; border: 1px solid #e3e8e2; border-radius: 12px; background: rgba(255,255,255,.82); box-shadow: 0 5px 20px #26392d08; }
.card-topline { min-height: 79px; padding: 17px 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 1px solid #edf0ed; }
.device-identity { display: flex; min-width: 0; align-items: center; gap: 12px; }
.device-icon { width: 35px; height: 35px; flex: 0 0 auto; display: grid; place-items: center; border: 1px solid #e3ece5; border-radius: 10px; color: #408064; background: #f4f8f4; font-size: 18px; }
.device-identity h3 { overflow: hidden; max-width: 240px; margin: 0 0 3px; color: #25322c; font-family: 'Space Grotesk', sans-serif; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.device-topic { overflow: hidden; max-width: 240px; margin: 0; color: #9aa39d; font-family: 'DM Mono', monospace; font-size: 9px; text-overflow: ellipsis; white-space: nowrap; }
.state-pill { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 7px; padding: 6px 9px; border: 1px solid #e5e9e5; border-radius: 20px; color: #78837c; font-size: 10px; font-weight: 600; }
.state-pill > span { width: 6px; height: 6px; border-radius: 50%; background: #9aa49c; }
.state-pill--running { border-color: #d9eade; color: #3d7958; background: #f5faf5; }
.state-pill--running > span { background: #4a9b69; }
.state-pill--stopped { color: #767e79; background: #f8f9f7; }
.state-pill--unknown { border-color: #eee8d8; color: #928151; background: #fffdf6; }
.state-pill--unknown > span { background: #c7a64b; }
.angle-display { padding: 21px 20px 19px; }
.metric-label { display: block; color: #9aa49d; font-size: 9px; font-weight: 500; letter-spacing: .1em; }
.angle-display > div { display: flex; align-items: baseline; gap: 4px; padding-top: 7px; }
.angle-display strong { color: #1d3127; font-family: 'Space Grotesk', sans-serif; font-size: 47px; font-weight: 500; line-height: 1; letter-spacing: -.07em; }
.angle-display > div > span { color: #73917e; font-size: 19px; }
.metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; padding: 14px 20px 17px; border-top: 1px solid #edf0ed; background: #fcfdfb; }
.metric { min-width: 0; }
.metric strong { display: block; overflow: hidden; margin-top: 6px; color: #36443b; font-size: 11px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.empty-state { min-height: 250px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 30px; border: 1px dashed #dce4dc; border-radius: 12px; background: #ffffff70; text-align: center; }
.empty-icon { width: 41px; height: 41px; display: grid; place-items: center; margin-bottom: 14px; border-radius: 12px; color: #458265; background: #eaf3ec; font-size: 25px; }
.empty-state h3 { margin-bottom: 6px; font-family: 'Space Grotesk', sans-serif; font-size: 15px; font-weight: 600; }
.empty-state p { max-width: 370px; margin-bottom: 15px; color: #818d85; font-size: 12px; line-height: 1.6; }
.empty-state code, .identity-note code { padding: 4px 7px; border: 1px solid #e5eae4; border-radius: 5px; color: #66756a; background: #f7f9f6; font-size: 10px; }
.identity-note { display: flex; align-items: flex-start; gap: 10px; margin-top: 18px; padding: 13px 15px; border: 1px solid #e6e9e3; border-radius: 9px; color: #818a83; background: #f9faf7; }
.note-icon { width: 17px; height: 17px; flex: 0 0 auto; display: grid; place-items: center; border: 1px solid #cad4cb; border-radius: 50%; color: #75877a; font-family: Georgia, serif; font-size: 11px; font-style: italic; }
.identity-note p { margin: 0; font-size: 11px; line-height: 1.7; }
.identity-note strong { margin-right: 4px; color: #54635a; font-weight: 600; }
.identity-note code { padding: 2px 4px; font-size: 9px; }
.footer { display: flex; justify-content: space-between; margin-top: 57px; padding: 16px 0 23px; border-top: 1px solid #e4e9e4; color: #a0aaa3; font-size: 8px; letter-spacing: .1em; }
@keyframes pulse { 50% { box-shadow: 0 0 0 4px #dbeade; } }

@media (max-width: 560px) {
  .page-shell { padding: 0 17px; }
  .topbar { height: 68px; }
  .brand { gap: 8px; font-size: 11px; }
  .connection { gap: 7px; padding: 7px 9px; font-size: 10px; }
  .intro { padding: 41px 0 29px; }
  .subtitle { max-width: 240px; font-size: 12px; line-height: 1.5; }
  .device-count strong { font-size: 22px; }
  .metrics-grid { grid-template-columns: repeat(2, 1fr); row-gap: 16px; }
  .card-topline { padding: 15px; }
  .angle-display { padding-right: 15px; padding-left: 15px; }
  .metrics-grid { padding-right: 15px; padding-left: 15px; }
  .footer { margin-top: 42px; }
}
</style>
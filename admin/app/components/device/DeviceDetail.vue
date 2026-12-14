<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import type { DeviceCommand } from '../../../shared/commands'
import { seriesColor } from '../../../shared/chartPalette'
import { useDeviceCommands } from '../../composables/useDeviceCommands'
import { useDialModel } from '../../composables/useDialModel'
import { useFeedDownload } from '../../composables/useFeedDownload'
import { useNodeEnvironmentHistory } from '../../composables/useEnvironmentHistory'
import { useFeedsStore } from '../../stores/feeds'
import { useFleetStore } from '../../stores/fleet'
import { useSettingsStore } from '../../stores/settings'

const props = defineProps<{ id: string }>()
const id = toRef(props, 'id')
const fleetStore = useFleetStore()
const feedsStore = useFeedsStore()
const settingsStore = useSettingsStore()
const device = fleetStore.byId(id)
const status = computed(() => device.value?.status)
const { shownAngle, rpm } = useDialModel(device)
const commands = useDeviceCommands(id)
const { download } = useFeedDownload()

const state = computed(() => {
  if (!status.value) {
    return '-'
  }
  if (status.value.goto !== null) {
    return `moving to ${Math.round(status.value.goto) % 360}°`
  }
  return status.value.running ? 'running' : 'stopped'
})
const angle = computed(() => device.value?.angle ?? status.value?.angle ?? null)
const selectedTab = ref<'control' | 'stepper' | 'command' | 'environment' | 'messages' | null>(null)
const envSupported = computed(() => status.value?.supported?.includes('environment') ?? false)
const tab = computed({
  get: () => selectedTab.value ?? (envSupported.value ? 'environment' : 'control'),
  set: (value) => { selectedTab.value = value },
})
const envEnabled = computed(() => status.value?.features?.environment === true)
const envHours = ref(24)
const nodeColor = computed(() => {
  const index = fleetStore.sortedDevices
    .filter(d => d.status?.supported?.includes('environment'))
    .findIndex(d => d.id === props.id)
  return seriesColor(Math.max(index, 0))
})
const envHistory = useNodeEnvironmentHistory(
  id,
  computed(() => status.value?.name),
  computed(() => tab.value === 'environment'),
  envHours,
)
const stepperEnabled = computed(() => status.value?.features?.stepper !== false)
const tabs = computed(() => [
  ...(envSupported.value ? [{ key: 'environment' as const, label: 'Environment' }] : []),
  ...(stepperEnabled.value ? [{ key: 'stepper' as const, label: 'Stepper' }] : []),
  ...(stepperEnabled.value ? [{ key: 'command' as const, label: 'Command' }] : []),
  { key: 'control' as const, label: 'Configuration' },
  { key: 'messages' as const, label: 'Messages' },
])
const commandDisabled = computed(() => commands.pending.value || device.value?.online === false)
const errorMessage = computed(() => (
  commands.error.value || (device.value?.online === false ? 'Device is offline' : '')
))
const rxEntries = computed(() => feedsStore.rx[props.id] ?? [])
const txEntries = computed(() => feedsStore.tx[props.id] ?? [])
const rxPaused = computed(() => feedsStore.paused[props.id]?.rx ?? false)
const txPaused = computed(() => feedsStore.paused[props.id]?.tx ?? false)

function send(command: DeviceCommand): void {
  void commands.send(command)
}

async function rename(name: string): Promise<void> {
  await commands.send({ cmd: 'rename', value: name })
  if (!commands.error.value) {
    await navigateTo('/devices')
  }
}

// Ask the device for its current note whenever it is selected (or becomes known/online).
watch(
  () => `${props.id}|${device.value?.online !== false}`,
  (key) => {
    if (key.endsWith('|true')) {
      void commands.send({ cmd: 'getnote' }, true)
    }
  },
  { immediate: true },
)

async function setFeature(name: string, enabled: boolean): Promise<void> {
  await commands.send({ cmd: 'features', value: { [name]: enabled } })
}

function clearFeed(kind: 'rx' | 'tx'): void {
  feedsStore.clear(kind, props.id)
}

function setFeedPaused(kind: 'rx' | 'tx', value: boolean): void {
  feedsStore.setPaused(kind, props.id, value)
}

function downloadFeed(kind: 'rx' | 'tx'): void {
  const entries = kind === 'rx' ? rxEntries.value : txEntries.value
  const direction = kind === 'rx' ? 'device-to-admin' : 'admin-to-device'
  download(entries, `${status.value?.name ?? props.id}-${direction}`)
}
</script>

<template>
  <DeviceNotFound v-if="!device || !status" :id="props.id" />
  <section v-else class="device-detail">
    <DeviceHeader :status="status" :online="device.online" />

    <div class="device-tabs" role="tablist">
      <button
        v-for="t in tabs"
        :key="t.key"
        type="button"
        role="tab"
        :aria-selected="tab === t.key"
        :class="{ active: tab === t.key }"
        @click="tab = t.key"
      >
        {{ t.label }}
      </button>
    </div>

    <DeviceEvents v-if="status.events?.length" :events="status.events" :entries="rxEntries" />

    <template v-if="tab === 'environment'">
      <DeviceEnvironment
        :enabled="envEnabled"
        :supported="envSupported"
        :reading="device.environment"
        :history="envHistory"
        :hours="envHours"
        :color="nodeColor"
        @update:hours="envHours = $event"
      />
    </template>

    <div v-if="tab === 'stepper' && stepperEnabled" class="device-overview">
      <div class="device-readouts">
        <DeviceAngleDial :angle="shownAngle" :goto="status.goto" />
        <DeviceStepperStatus :angle="angle" :rpm="rpm" :state="state" />
      </div>

      <div class="device-controls">
        <SpeedSlider :speed="status.speed" :max="settingsStore.maxRpm" :disabled="commandDisabled" @commit="send({ cmd: 'speed', value: $event })" />
        <DirectionToggle :direction="status.direction" :disabled="commandDisabled" @change="send({ cmd: 'direction', value: $event })" />
        <RunToggle :running="status.running" :disabled="commandDisabled" @change="send({ cmd: $event })" />
        <GotoForm :disabled="commandDisabled" @submit="send({ cmd: 'goto', value: $event })" />
        <DeviceErrorLine :message="errorMessage" />
      </div>
    </div>

    <div v-if="tab === 'command' && stepperEnabled">
      <div class="device-controls">
        <StepperCommandForm
          :device-name="status?.name ?? props.id"
          :disabled="commandDisabled"
          :response="device.stepperResponse"
          :response-at="device.stepperResponseAt"
          @send="send({ cmd: 'stepperCommand', value: $event })"
          @set-zero="send({ cmd: 'setZero' })"
        />
        <DeviceErrorLine :message="errorMessage" />
      </div>
    </div>

    <div v-if="tab === 'control'" class="device-overview">
      <div class="device-readouts">
        <DeviceStatusTable :show-motor="false" :angle="angle" :rpm="rpm" :state="state" :mem-free="status.mem_free ?? null" :mem-total="status.mem_total ?? null" :mem-free-raw="status.mem_free_raw ?? null" :flash-free="status.flash_free ?? null" :flash-total="status.flash_total ?? null" />
      </div>

      <div class="device-controls">
        <div style="display: flex; flex-wrap: nowrap; gap: 1.5rem; align-items: flex-start">
          <FeatureToggles
            v-if="status.supported?.length"
            :supported="status.supported"
            :features="status.features ?? {}"
            :disabled="commandDisabled"
            @change="setFeature"
          />
          <DeviceIntervalForm
            v-if="envSupported"
            :interval="status.env_interval"
            :disabled="commandDisabled || !envEnabled"
            @interval="send({ cmd: 'interval', value: $event })"
          />
        </div>
        <p v-if="envSupported && envEnabled && device.environment?.sensor" class="muted" style="margin: 0">
          Sensor: {{ device.environment.sensor }}
        </p>
        <NoteForm
          :note="device.note"
          :disabled="commandDisabled"
          @save="send({ cmd: 'setnote', value: $event })"
        />
        <RenameForm :disabled="commandDisabled" @submit="rename" />
        <DeviceErrorLine :message="errorMessage" />
      </div>
    </div>

    <div v-if="tab === 'messages'" class="feed-grid">
      <MessageFeed
        title="Device → admin"
        :entries="rxEntries"
        :paused="rxPaused"
        @clear="clearFeed('rx')"
        @download="downloadFeed('rx')"
        @update:paused="setFeedPaused('rx', $event)"
      />
      <MessageFeed
        title="Admin → device"
        :entries="txEntries"
        :paused="txPaused"
        @clear="clearFeed('tx')"
        @download="downloadFeed('tx')"
        @update:paused="setFeedPaused('tx', $event)"
      />
    </div>
  </section>
</template>
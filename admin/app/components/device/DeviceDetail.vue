<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import type { DeviceCommand } from '../../../shared/commands'
import { seriesColor } from '../../../shared/chartPalette'
import { useDeviceCommands } from '../../composables/useDeviceCommands'
import { useFeedDownload } from '../../composables/useFeedDownload'
import { useNodeEnvironmentHistory } from '../../composables/useEnvironmentHistory'
import { useFeedsStore } from '../../stores/feeds'
import { useFleetStore } from '../../stores/fleet'

const props = defineProps<{ id: string }>()
const id = toRef(props, 'id')
const fleetStore = useFleetStore()
const feedsStore = useFeedsStore()
const device = fleetStore.byId(id)
const status = computed(() => device.value?.status)
const commands = useDeviceCommands(id)
const { download } = useFeedDownload()

// Motors of this device, in the order it reports them; one is selected for control.
const motors = computed(() => Object.keys(device.value?.steppers ?? {}))
const chosenMotor = ref<string | null>(null)
const selectedMotor = computed(() => (
  chosenMotor.value && motors.value.includes(chosenMotor.value) ? chosenMotor.value : motors.value[0] ?? ''
))
const selectedStepper = computed(() => device.value?.steppers[selectedMotor.value])
watch(id, () => { chosenMotor.value = null })
const selectedTab = ref<'control' | 'stepper' | 'environment' | 'messages' | null>(null)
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

let commandSeq = 0

// Every motor message uses the full command structure: cmd + id + identifier, so the device replies to it.
function send(command: DeviceCommand): void {
  if (command.cmd === 'motor') {
    commandSeq += 1
    const value = {
      ...command.value,
      id: command.value.id ?? Math.random().toString(36).slice(2, 10),
      identifier: command.value.identifier ?? commandSeq,
    }
    void commands.send({ ...command, value })
    return
  }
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
    <DeviceHeader :status="status" :online="device.online" :steppers="device.steppers" />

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

    <template v-if="tab === 'stepper' && stepperEnabled">
      <MotorSelector :motors="motors" :selected="selectedMotor" @select="chosenMotor = $event" />
      <p v-if="!motors.length" class="muted">This device reports no steppers.</p>
    </template>

    <DeviceMotorPanel
      v-if="tab === 'stepper' && stepperEnabled && selectedStepper"
      :key="`${props.id}/${selectedMotor}`"
      :device="device"
      :motor="selectedMotor"
      :disabled="commandDisabled"
      :error-message="errorMessage"
      @send="send"
    />

    <div v-if="tab === 'stepper' && stepperEnabled && selectedStepper">
      <div class="device-controls">
        <StepperCommandForm
          :key="`${props.id}/${selectedMotor}`"
          :motor="selectedMotor"
          :disabled="commandDisabled"
          :response="selectedStepper.response"
          :response-at="selectedStepper.responseAt"
          @send="send({ cmd: 'motor', motor: selectedMotor, value: $event })"
          @set-zero="send({ cmd: 'motor', motor: selectedMotor, value: { cmd: 'setZero' } })"
        />
      </div>
    </div>

    <div v-if="tab === 'control'" class="device-overview">
      <div class="device-readouts">
        <DeviceStatusTable :show-motor="false" :angle="null" :rpm="null" state="-" :mem-free="status.mem_free ?? null" :mem-total="status.mem_total ?? null" :mem-free-raw="status.mem_free_raw ?? null" :flash-free="status.flash_free ?? null" :flash-total="status.flash_total ?? null" />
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
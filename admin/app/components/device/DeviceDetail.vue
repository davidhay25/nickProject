<script setup lang="ts">
import { computed, toRef } from 'vue'
import type { DeviceCommand } from '../../../shared/commands'
import { useDeviceCommands } from '../../composables/useDeviceCommands'
import { useDialModel } from '../../composables/useDialModel'
import { useFeedDownload } from '../../composables/useFeedDownload'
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

    <div class="device-overview">
      <div class="device-readouts">
        <DeviceAngleDial :angle="shownAngle" :goto="status.goto" />
        <DeviceStatusTable :angle="angle" :rpm="rpm" :state="state" />
      </div>

      <div class="device-controls">
        <SpeedSlider :speed="status.speed" :max="settingsStore.maxRpm" :disabled="commandDisabled" @commit="send({ cmd: 'speed', value: $event })" />
        <DirectionToggle :direction="status.direction" :disabled="commandDisabled" @change="send({ cmd: 'direction', value: $event })" />
        <RunToggle :running="status.running" :disabled="commandDisabled" @change="send({ cmd: $event })" />
        <GotoForm :disabled="commandDisabled" @submit="send({ cmd: 'goto', value: $event })" />
        <RenameForm :disabled="commandDisabled" @submit="rename" />
        <DeviceErrorLine :message="errorMessage" />
      </div>
    </div>

    <div class="feed-grid">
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
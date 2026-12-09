import { shallowRef, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type { DeviceCommand } from '../../shared/commands'

function errorText(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'Failed to send command'
  }

  const value = error as {
    data?: { statusMessage?: unknown; message?: unknown }
    statusMessage?: unknown
    message?: unknown
  }
  for (const candidate of [value.data?.statusMessage, value.data?.message, value.statusMessage, value.message]) {
    if (typeof candidate === 'string' && candidate) {
      return candidate
    }
  }
  return 'Failed to send command'
}

export function useDeviceCommands(id: MaybeRefOrGetter<string>) {
  const error = shallowRef('')
  const pending = shallowRef(false)

  async function send(command: DeviceCommand, quiet = false): Promise<void> {
    if (quiet) {
      try {
        await $fetch(`/api/devices/${encodeURIComponent(toValue(id))}/command`, { method: 'POST', body: command })
      } catch {
        // background request: don't disturb the form state
      }
      return
    }
    error.value = ''
    pending.value = true
    try {
      await $fetch(`/api/devices/${encodeURIComponent(toValue(id))}/command`, {
        method: 'POST',
        body: command,
      })
    } catch (cause) {
      error.value = errorText(cause)
    } finally {
      pending.value = false
    }
  }

  return { send, error, pending }
}
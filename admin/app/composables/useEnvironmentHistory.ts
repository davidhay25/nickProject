import { computed, onScopeDispose, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { mergeHistory, toPoints } from '../../shared/environmentHistory'
import type { EnvironmentPoint, FleetDevice } from '../../shared/types/fleet'
import { useFleetStore } from '../stores/fleet'

export function useNodeEnvironmentHistory(
  id: Ref<string>,
  name: Ref<string | undefined>,
  active: Ref<boolean>,
  hours?: Ref<number>,
): Readonly<Ref<EnvironmentPoint[]>> {
  const fleetStore = useFleetStore()
  const dbHistory = ref<EnvironmentPoint[]>([])
  let requestToken = 0

  async function loadHistory(token: number): Promise<void> {
    try {
      const rows = await $fetch(`/api/devices/${encodeURIComponent(name.value ?? id.value)}/environment-history`, {
        query: hours ? { hours: hours.value } : undefined,
      })
      if (token === requestToken) {
        dbHistory.value = toPoints(rows)
      }
    } catch {
      if (token === requestToken) {
        dbHistory.value = []
      }
    }
  }

  watch([id, name, active, () => hours?.value], ([, , isActive]) => {
    const token = ++requestToken
    if (isActive) {
      void loadHistory(token)
    }
  }, { immediate: true })
  onScopeDispose(() => { requestToken++ })

  return computed(() => mergeHistory(
    dbHistory.value,
    fleetStore.envHistory[id.value] ?? [],
    Date.now(),
  ))
}

export function useFleetEnvironmentHistory(
  devices: Ref<FleetDevice[]>,
  hours?: Ref<number>,
): Readonly<Ref<Record<string, EnvironmentPoint[]>>> {
  const fleetStore = useFleetStore()
  const dbHistory = ref<Record<string, EnvironmentPoint[]>>({})
  const nodeTokens = new Map<string, number>()
  const loadedNames = new Map<string, string>()
  let loadedHours: number | undefined

  async function loadNodeHistory(device: FleetDevice, name: string): Promise<void> {
    const { id } = device
    const token = (nodeTokens.get(id) ?? 0) + 1
    nodeTokens.set(id, token)
    loadedNames.set(id, name)
    dbHistory.value = { ...dbHistory.value, [id]: [] }

    try {
      const rows = await $fetch(`/api/devices/${encodeURIComponent(name)}/environment-history`, {
        query: hours ? { hours: hours.value } : undefined,
      })
      if (nodeTokens.get(id) === token) {
        dbHistory.value = { ...dbHistory.value, [id]: toPoints(rows) }
      }
    } catch {
      if (nodeTokens.get(id) === token) {
        dbHistory.value = { ...dbHistory.value, [id]: [] }
      }
    }
  }

  watch(
    () => JSON.stringify([hours?.value, devices.value.map(device => [device.id, device.status?.name ?? device.id])]),
    () => {
      const hoursChanged = loadedHours !== hours?.value
      loadedHours = hours?.value
      const currentDevices = devices.value
      const currentIds = new Set(currentDevices.map(device => device.id))

      for (const id of loadedNames.keys()) {
        if (!currentIds.has(id)) {
          nodeTokens.set(id, (nodeTokens.get(id) ?? 0) + 1)
          loadedNames.delete(id)
          const nextHistory = { ...dbHistory.value }
          delete nextHistory[id]
          dbHistory.value = nextHistory
        }
      }

      for (const device of currentDevices) {
        const name = device.status?.name ?? device.id
        if (hoursChanged || loadedNames.get(device.id) !== name) {
          void loadNodeHistory(device, name)
        }
      }
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    for (const id of nodeTokens.keys()) {
      nodeTokens.set(id, (nodeTokens.get(id) ?? 0) + 1)
    }
  })

  return computed(() => {
    const now = Date.now()
    return Object.fromEntries(devices.value.map(({ id }) => [
      id,
      mergeHistory(dbHistory.value[id] ?? [], fleetStore.envHistory[id] ?? [], now),
    ]))
  })
}
import { defineStore } from 'pinia'
import { computed } from 'vue'

export const useSettingsStore = defineStore('settings', () => {
  const config = useRuntimeConfig().public

  return {
    maxRpm: computed(() => Number(config.maxRpm)),
    startRpm: computed(() => Number(config.startRpm)),
    accelRpmS: computed(() => Number(config.accelRpmS)),
    gotoRpm: computed(() => Number(config.gotoRpm)),
    feedMax: computed(() => Math.max(1, Math.floor(Number(config.feedMax)))),
  }
})
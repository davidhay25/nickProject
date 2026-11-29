export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  devtools: { enabled: true },
  runtimeConfig: {
    mqttUrl: 'mqtt://127.0.0.1:1883',
    mqttUsername: '',
    mqttPassword: '',
    mqttTopicPrefix: 'node',
  },
  typescript: {
    strict: true,
    typeCheck: true,
  },
})
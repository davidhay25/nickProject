export default defineNuxtConfig({
  srcDir: 'app/',
  ssr: false,
  compatibilityDate: '2025-01-01',
  modules: ['@pinia/nuxt'],
  components: [{ path: '~/components', pathPrefix: false }],
  css: ['~/assets/css/main.css'],
  devtools: { enabled: true },
  typescript: {
    strict: true,
    typeCheck: true,
  },
  nitro: {
    preset: 'node-server',
  },
  runtimeConfig: {
    mqttUrl: 'mqtt://127.0.0.1:1883',
    mqttUsername: '',
    mqttPassword: '',
    mqttTopicPrefix: 'node',
    public: {
      maxRpm: 15,
      startRpm: 2,
      accelRpmS: 20,
      gotoRpm: 15,
      feedMax: 100,
    },
  },
})
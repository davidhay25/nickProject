import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'

export interface FeedEntry {
  time: string
  topic: string
  payload: string
}

type FeedKind = 'rx' | 'tx'
type PauseState = { rx: boolean; tx: boolean }

export const useFeedsStore = defineStore('feeds', () => {
  const rx = ref<Record<string, FeedEntry[]>>({})
  const tx = ref<Record<string, FeedEntry[]>>({})
  const paused = ref<Record<string, PauseState>>({})
  const maxEntries = shallowRef(100)

  function getPauseState(id: string): PauseState {
    paused.value[id] ??= { rx: false, tx: false }
    return paused.value[id]
  }

  function push(kind: FeedKind, id: string, entry: FeedEntry): void {
    if (getPauseState(id)[kind]) {
      return
    }
    const feeds = kind === 'rx' ? rx.value : tx.value
    const entries = feeds[id] ??= []
    entries.push(entry)
    if (entries.length > maxEntries.value) {
      entries.splice(0, entries.length - maxEntries.value)
    }
  }

  function clear(kind: FeedKind, id: string): void {
    const feeds = kind === 'rx' ? rx.value : tx.value
    feeds[id] = []
  }

  function setPaused(kind: FeedKind, id: string, value: boolean): void {
    getPauseState(id)[kind] = value
  }

  function setMaxEntries(value: number): void {
    maxEntries.value = Math.max(1, Math.floor(value))
    for (const entriesById of [rx.value, tx.value]) {
      for (const entries of Object.values(entriesById)) {
        if (entries.length > maxEntries.value) {
          entries.splice(0, entries.length - maxEntries.value)
        }
      }
    }
  }

  function forget(id: string): void {
    delete rx.value[id]
    delete tx.value[id]
    delete paused.value[id]
  }

  return { rx, tx, paused, push, clear, setPaused, setMaxEntries, forget }
})
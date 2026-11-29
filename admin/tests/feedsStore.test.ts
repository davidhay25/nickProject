import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useFeedsStore } from '../app/stores/feeds'

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('feeds store', () => {
  it('caps each feed at its configured entry limit', () => {
    const store = useFeedsStore()
    store.setMaxEntries(3)
    for (let index = 0; index < 5; index++) {
      store.push('rx', 'bench-a', { time: String(index), topic: 'node/bench-a/angle', payload: String(index) })
    }

    expect(store.rx['bench-a'].map(entry => entry.payload)).toEqual(['2', '3', '4'])
  })

  it('skips paused pushes and clears only the selected feed', () => {
    const store = useFeedsStore()
    store.push('rx', 'bench-a', { time: '1', topic: 'node/bench-a/angle', payload: '1' })
    store.push('tx', 'bench-a', { time: '1', topic: 'node/bench-a/start', payload: '' })
    store.setPaused('rx', 'bench-a', true)
    store.push('rx', 'bench-a', { time: '2', topic: 'node/bench-a/angle', payload: '2' })

    expect(store.rx['bench-a']).toHaveLength(1)

    store.clear('rx', 'bench-a')

    expect(store.rx['bench-a']).toEqual([])
    expect(store.tx['bench-a']).toHaveLength(1)
  })
})
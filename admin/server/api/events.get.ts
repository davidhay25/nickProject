import { setResponseHeader } from 'h3'
import type { FleetEvent } from '../../shared/types/fleet'
import { fleetState } from '../utils/fleetState'

export default defineEventHandler((event) => {
  const response = event.node.res
  setResponseHeader(event, 'content-type', 'text/event-stream; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-cache, no-transform')
  setResponseHeader(event, 'connection', 'keep-alive')
  response.flushHeaders()

  const send = (message: FleetEvent) => {
    if (!response.destroyed && !response.writableEnded) {
      response.write(`data: ${JSON.stringify(message)}\n\n`)
    }
  }
  const unsubscribe = fleetState.subscribe(send)
  send(fleetState.getSnapshot())

  const heartbeat = setInterval(() => {
    if (!response.destroyed && !response.writableEnded) {
      response.write(': keepalive\n\n')
    }
  }, 20_000)

  return new Promise<void>((resolve) => {
    response.once('close', () => {
      clearInterval(heartbeat)
      unsubscribe()
      resolve()
    })
  })
})
import { setResponseHeader } from 'h3'
import { getMonitorSnapshot, subscribeToMonitor } from '../../utils/monitorState'

export default defineEventHandler((event) => {
  const response = event.node.res
  setResponseHeader(event, 'content-type', 'text/event-stream; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-cache, no-transform')
  setResponseHeader(event, 'connection', 'keep-alive')
  response.flushHeaders()

  const sendSnapshot = () => {
    if (!response.destroyed) {
      response.write(`event: monitor\ndata: ${JSON.stringify(getMonitorSnapshot())}\n\n`)
    }
  }

  const unsubscribe = subscribeToMonitor(sendSnapshot)
  sendSnapshot()

  const heartbeat = setInterval(() => {
    if (!response.destroyed) {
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
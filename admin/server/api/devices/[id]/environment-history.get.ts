import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'

const BASE = 'http://192.168.86.30:1880/environment'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing device id' })
  }
  const hours = Number(getQuery(event).hours)
  const hoursParam = Number.isFinite(hours) && hours > 0 ? `&hours=${Math.floor(hours)}` : ''
  try {
    const res = await fetch(`${BASE}?name=${encodeURIComponent(id)}${hoursParam}`, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
    return await res.json()
  } catch (err) {
    throw createError({ statusCode: 502, statusMessage: `Environment history unavailable: ${(err as Error).message}` })
  }
})

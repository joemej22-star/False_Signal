import { firearms } from './arsenal.js'

// Deterministic, weapon-specific climb and lateral drift. The first round is centered;
// trigger discipline gives a fresh pattern after the recovery window.
export function sprayFor(id, index) {
  if (!firearms[id]?.automatic || index <= 0) return { yaw: 0, pitch: 0 }
  let seed = 0
  for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0
  const n = Math.min(28, index), category = firearms[id].category
  const climb = category === 'SMG' ? 0.00165 : category.toLowerCase() === 'machine gun' ? 0.0028 : 0.00235
  const phase = (seed % 13) / 13 * Math.PI
  return {
    pitch: Math.min(0.077, climb * n + 0.004 * (1 - Math.exp(-n / 5))),
    yaw: (Math.sin(n * 0.26 + phase) - Math.sin(phase)) * Math.min(0.028, n * 0.0019),
  }
}
export function sprayIndex(id, previous, at, now, count) {
  return id === previous && now - at <= Math.max(420, (firearms[id]?.interval || 0) * 1.6)
    ? Math.min(28, (count || 0) + 1) : 0
}

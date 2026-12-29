// Gameplay tuning in world units. Shared with the authoritative server and renderer.
export const tacticalGrenades = Object.freeze({
  smoke: { name: 'Smoke Grenade', short: 'SMOKE', color: 0xbcc8cc, fuse: 1600, duration: 22000, radius: 10.5 },
  he_grenade: { name: 'High Explosive Grenade', short: 'HE', color: 0x739357, fuse: 1500, radius: 10.5 },
  molotov: { name: 'Molotov', short: 'MOLOTOV', color: 0xff8b38, fuse: 1500, duration: 12000, radius: 9.5 },
  decoy_grenade: { name: 'Decoy Grenade', short: 'DECOY', color: 0x7198ca, fuse: 1300, duration: 16000 },
  flashbang: { name: 'Flashbang', short: 'FLASH', color: 0xece7dc, fuse: 1200, radius: 16 },
})
export const tacticalIds = Object.freeze(Object.keys(tacticalGrenades))
export const isTactical = (id) => Object.hasOwn(tacticalGrenades, id)
export const smokeShape = Object.freeze({ radius: tacticalGrenades.smoke.radius, height: 4.2, center: 1.8 })

function relative(p, smoke) {
  return {
    x: (p.x - smoke.x) / smokeShape.radius,
    y: (p.y - smoke.y - smokeShape.center) / smokeShape.height,
    z: (p.z - smoke.z) / smokeShape.radius,
  }
}
export function insideSmoke(p, smoke) {
  const q = relative(p, smoke)
  return q.x * q.x + q.y * q.y + q.z * q.z < 1
}
// Segment/ellipsoid intersection, not merely the distance between two players.
export function smokeObscures(devices, a, b) {
  for (const smoke of devices || []) {
    if (smoke.type !== 'smoke') continue
    const p = relative(a, smoke), q = relative(b, smoke)
    const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z
    const length = dx * dx + dy * dy + dz * dz
    const t = length ? Math.min(1, Math.max(0, -(p.x * dx + p.y * dy + p.z * dz) / length)) : 0
    if ((p.x + dx * t) ** 2 + (p.y + dy * t) ** 2 + (p.z + dz * t) ** 2 < 1) return true
  }
  return false
}
// A genuine solid-white hold, followed by a smooth fade. No strobing.
export function flashOpacity(blind, now) {
  if (!blind || now >= blind.end) return 0
  if (now <= blind.full) return 1
  const left = (blind.end - now) / Math.max(1, blind.end - blind.full)
  return Math.min(1, Math.max(0, left * left * (3 - 2 * left)))
}

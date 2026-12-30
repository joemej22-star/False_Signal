// Shared tuning; identity and actions remain authoritative on the server.
export const TACTICS = Object.freeze({
  shapeCost: 2, shapeDuration: 30000,
  doorDuration: 8000, doorCooldown: 25000,
  blackoutDuration: 30000, blackoutRange: 5,
  repairDelay: 2500, repairRange: 2.6,
})
export const BLACKOUT_COLOR = 0x10131b
export const blackoutActive = s => !!s?.tactics?.blackoutUntil && s.tactics.blackoutUntil > s.now
export const visibleProfile = q => ({
  name: q?.appearance?.name ?? q?.name ?? '',
  color: q?.appearance?.color ?? q?.color,
  hat: q?.appearance?.hat ?? q?.hat,
  skin: q?.appearance?.skin ?? q?.skin ?? '',
  detective: q?.appearance?.detective ?? null,
})

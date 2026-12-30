// Deduction rules are intentionally separate from the original balanced and sandbox modes.
export const DEDUCTION = Object.freeze({
  briefing: 30000,
  pairedRelay: 4000,
  soloRelay: 11500,
  finalWindow: 45000,
  weaponRatio: 0.65,
  damageMultiplier: 0.68,
  maximumHit: 55,
  aftermath: 4500,
  probation: 25000,
  councilDuration: 18000,
  councilCooldown: 65000,
  councilLimit: 2,
  restraint: 22000,
  sabotageTime: 2600,
  sabotageCooldown: 35000,
  sabotageDelay: 12000,
  sabotageLimit: 2,
  witnessCooldown: 6500,
  publishCooldown: 7500,
  reportLimit: 28,
  meetingDuration: 16000,
  ventTravel: 2100,
  ventCooldown: 22000,
  aggressionWindow: 14000,
  aggressionLock: 5500,
  observationLimit: 8,
})
export const deductionEnabled = (settings) => !settings?.sandbox && settings?.deduction === true
export const deductionShops = Object.freeze({
  red: Object.freeze(['silenced_pistol', 'disguiser', 'prop_disguise', 'decoy_grenade']),
  blue: Object.freeze(['health_station', 'binoculars', 'armor']),
})
export const deductionGrenades = Object.freeze(['smoke', 'flashbang', 'decoy_grenade'])
export const councilReasons = Object.freeze([
  'Suspicious gunfire',
  'Conflicting account',
  'Unexplained absence',
  'Interference with relays',
  'Dangerous conduct',
])
export const isRegularWeapon = (id, firearms) => id === 'silenced_pistol' || !!firearms[id]
export const weaponCount = (n) => Math.min(n, Math.max(2, Math.ceil(n * DEDUCTION.weaponRatio)))
export const deductionDamage = (amount) =>
  Math.min(DEDUCTION.maximumHit, amount * DEDUCTION.damageMultiplier)
export function combatLock(s) {
  const until = Math.max(
    s?.deduction?.briefingUntil || 0,
    s?.deduction?.council?.end || 0,
    s?.me?.social?.lockUntil || 0,
  )
  return until > (s?.now || 0) ? until : 0
}

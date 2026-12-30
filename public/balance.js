// Central tuning shared between the authoritative server and browser.
// Sandbox is deliberately opt-in; balanced matchmaking never exposes experimental gear.
export const balancedRoles = ['Innocent', 'Detective', 'Traitor', 'Deputy', 'Informant', 'Jester', 'Glitch', 'Killer']
export const balancedUtility = ['smoke', 'he_grenade', 'molotov', 'decoy_grenade', 'flashbang', 'prop_disguise']
export const balancedShops = {
  red: ['silenced_pistol', 'tactical_knife', 'c4_bomb', 'disguiser', 'prop_disguise', 'decoy_grenade'],
  blue: ['health_station', 'armor', 'defuser', 'binoculars'],
}
export const costFor = (id, settings) => id === 'shapeshift' ? 2 : id === "sniper" ? 4 : id==='c4_bomb'&&settings?.deduction&&!settings?.sandbox?3:settings?.sandbox ? 1 : ((['c4_bomb', 'armor', 'prop_disguise'].includes(id) || (settings?.deduction && id==='silenced_pistol')) ? 2 : 1)
export const reserveFor = (weapon, guns) => weapon === "sniper" ? 0 : guns[weapon]?.[3] || 0
export const BALANCE = Object.freeze({
  relayTime: 3800, relayRange: 2.65, relaySurvive: 45000,
  armor: .85, karmaFloor: .65, friendlyDamageKarma: .75, friendlyKillKarma: 100,
  scanCooldown: 35000, testerCooldown: 50000,
  grenadeLimit: 1, creditBudget: 2,
})
// Intended damage envelope: rifles ~0.54–0.72 s body TTK before falloff;
// pistols ~0.84–1.12 s; headshots reward accuracy without every rifle one-tapping.
export function impactDamage(id, dmg, head, distance, category) {
  const shotgun = category === 'Shotgun'
  const falloff = shotgun ? Math.max(.36, 1 - Math.max(0,distance-3)*.065)
    : category === 'SMG' ? Math.max(.56,1-Math.max(0,distance-13)*.014)
    : category === 'Pistol' ? Math.max(.62,1-Math.max(0,distance-17)*.009)
    : category === 'Sniper' ? Math.max(.83,1-Math.max(0,distance-55)*.003)
    : Math.max(.72,1-Math.max(0,distance-31)*.007)
  const multiplier = head ? (shotgun ? 1.04 : category === 'Sniper' ? 1.65 : 1.75) : 1
  return dmg * multiplier * falloff
}
export const safeMutations = ['Low Gravity', 'Fog of War', 'Pistols & Knives Only', 'Steady Hands', 'Rapid Reloads']

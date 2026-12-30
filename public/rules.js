import { deductionEnabled, deductionShops } from './deduction.js'
import { balancedShops, balancedRoles, costFor } from './balance.js'
import {
  expandedRoles,
  expandedGear,
  faction,
  detective,
  teamColors,
  extraShop,
  equipmentAllowed,
} from './expansion.js'
import { firearms } from './arsenal.js'
import { importedMaps } from './map-catalog.js'
import { communityMaps } from './community-maps.js'
export const maps = [
  'Blackwood Manor',
  'Outpost Frostbite',
  'Sunken Temple',
  ...importedMaps.map((m) => m.name),
  ...communityMaps.map(m=>m.name),
]
export const isImportedMap=i=>i>=3&&i<3+importedMaps.length
export const mapTheme = (i) => (i < 3 ? i : (importedMaps[i - 3]?.theme ?? communityMaps[i-3-importedMaps.length]?.theme ?? 2))
export const areas = [
  'Estate grounds • Twilight',
  'Research base • Snowfall',
  'Temple ruins • High noon',
  ...importedMaps.map((m) => m.id + ' • Imported operations'),
  ...communityMaps.map(m=>m.area),
]
export const hats = [
  'None',
  'Detective Fedora',
  'Jester Hat',
  'Tactical Helmet',
  'Plague Mask',
  'Cyber Visor',
]
export const emotes = ['Salute', 'Wave', 'Triumph', 'Bow']
export const colors = [
  '#557580',
  '#415c92',
  '#763e4c',
  '#9e6739',
  '#657752',
  '#62518c',
  '#353942',
  '#b9b7ae',
]
export const defaults = {
  map: 0,
  max: 8,
  soloRole: 0,
  fillTo: 6,
  minutes: 5,
  prep: 20,
  ratio: 25,
  detective: 5,
  special: false,
  meetingCount: 2,
  emergencyLimit: 1,
  vents: true,
  security: true,
  strictEconomy: true,
  tasks: true,
  doorSabotage: true,
  electricalSabotage: true,
  sandbox: false,
  deduction: true,
  objectives: true,
  mutators: false,
  karma: true,
  global: false,
  bots: true,
  expanded: false,
  expandedGear: false,
  roleWeights: {},
  itemToggles: {},
}
export const ranges = {
  map: [0, maps.length - 1],
  meetingCount: [0, 3],
  emergencyLimit: [0, 2],
  max: [4, 16],
  soloRole: [0, 6 + Object.keys(expandedRoles).length],
  fillTo: [4, 16],
  minutes: [3, 10],
  prep: [15, 45],
  ratio: [15, 40],
  detective: [3, 16],
}
export const roles = {
  Innocent: ['#5ee5a5', 'Repair signal relays, investigate evidence and survive together.'],
  Detective: ['#59c7ff', 'Your badge is public. Investigate confirmed bodies and protect your team.'],
  Traitor: ['#ff5043', 'Prevent the relay transmission or eliminate the innocent team.'],
  Jester: ['#ff87bf', 'Get killed by any other player to win. You cannot deal damage or take grenade, fire or fall damage.'],
  Hypnotist: [
    '#fe7846',
    'Eliminate the innocent team. Use the defibrillator to convert a fallen Innocent.',
  ],
  Glitch: ['#86ebc2', 'You appear as an ally to traitors but cannot identify real traitors. Help the innocent team.'],
}
Object.assign(
  roles,
  Object.fromEntries(
    Object.entries(expandedRoles).map(([name, r]) => [name, [teamColors[r.team], r.description]]),
  ),
)
export const training = ['Random', ...Object.keys(roles)]
export const traitor = (r) => faction(r) === 'traitor'
export const apparent = (r) =>
  traitor(r) || r === 'Glitch' || r === 'Jester' || !!expandedRoles[r]?.apparent
export const good = (r) => faction(r) === 'good'
export const mutations = [
  'Low Gravity',
  'Sudden Death',
  'Fog of War',
  'Pistols & Knives Only',
  'Double Credits',
  'Steady Hands',
  'Rapid Reloads',
  'Heavy Gravity',
  'Vampiric Hits',
]
export const calls = [
  'Someone’s with me!',
  'I’m with @',
  'I found a body!',
  'Don’t shoot, I’m Innocent!',
  '@ is a Traitor!',
  'Check the Tester!',
]
export const guns = {
  ...Object.fromEntries(
    Object.entries(firearms).map(([id, w]) => [
      id,
      [w.name, w.damage, w.interval, w.capacity, w.pellets, w.spread, w.range],
    ]),
  ),
  silenced_pistol: ['Silenced pistol', 25, 275, 12, 1, 0.008, 70],
  golden_deagle: ['Golden Deagle', 50, 590, 6, 1, 0.004, 95],
  tactical_knife: ['Tactical knife', 36, 620, 0, 1, 0, 2.25],
  crowbar: ['Crowbar', 18, 520, 0, 1, 0, 2.45],
  newton_launcher: ['Newton launcher', 0, 1400, 5, 1, 0.002, 45],
}
export const gear = {
  holstered: ['Holstered', 'Press Y to reveal your selected equipment.'],
  magnet: ['Magneto-stick', 'Left to grab or throw, R to rotate, right to drop.'],
  scanner: ['DNA scanner', 'Trace a body, embedded blade or armed charge.'],
  defib: ['Brainwash defibrillator', 'Convert a fallen Innocent to your side. One use.'],
  silenced_pistol: ['Silenced pistol', 'Quiet fire with no tracer.'],
  tactical_knife: ['Tactical knife', 'High damage from behind. Leaves DNA on a fatal strike.'],
  c4_bomb: ['C4 charge', 'A powerful timed charge with a warning and cover-sensitive blast.'],
  jihad: ['Jihad bomb', 'A two-second warning precedes a fatal blast.'],
  newton_launcher: ['Newton launcher', 'Launch a target over a ledge.'],
  poltergeist: ['Poltergeist', 'Curse a prop or body with repeated impulses.'],
  teleporter: ['Teleporter', 'Right to set your anchor. Left to warp back.'],
  disguiser: ['Disguiser', 'Toggle your concealed identity.'],
  shapeshift: ['Shapeshifter', 'Traitor exclusive. Copy a living player’s appearance and world nametag for 30 seconds, once per round. Does not change role or voice. Press P after purchase.'],
  sniper: ['AWP', 'Traitor exclusive. Five rounds total; one-hit body or head shot at any distance. Cannot reload or transfer.'],
  radar: ['Radar', 'Automatically ping live players every 30 seconds.'],
  sabotage: ['Sabotage kit', 'Rig a station or invert a tester. One use.'],
  health_station: ['Health station', 'Deploy a limited-capacity healing station.'],
  golden_deagle: ['Golden Deagle', 'Fatal to traitors. A good target kills you instead.'],
  defuser: ['Defuser', 'Instantly disarm a planted charge.'],
  armor: ['Body armor', 'Passive 15% damage reduction in balanced games.'],
  binoculars: ['Remote binoculars', 'Zoom and identify a body at long range.'],
}
export const shops = {
  red: [
    'silenced_pistol',
    'tactical_knife',
    'c4_bomb',
    'jihad',
    'newton_launcher',
    'poltergeist',
    'teleporter',
    'disguiser',
    'radar',
    'sabotage',
  ],
  blue: ['scanner', 'health_station', 'golden_deagle', 'defuser', 'armor', 'radar', 'binoculars'],
}
Object.assign(
  gear,
  Object.fromEntries(Object.entries(expandedGear).map(([id, g]) => [id, [g.name, g.description]])),
)
export const toggleRoles = ['Detective','Jester','Glitch','Killer','Hypnotist',...Object.keys(expandedRoles).filter(x=>x!=='Killer')]
export const toggleItems = [...new Set([...Object.keys(gear).filter(id=>!['magnet','crowbar','holstered'].includes(id)),...Object.keys(firearms).filter(id=>id!=='pistol')])]
export const roleAllowed=(settings,r)=>!toggleRoles.includes(r)||settings.roleWeights?.[r]!==0
const defaultShop = (r, settings) =>
  deductionEnabled(settings) ? (traitor(r) || r==='Killer' ? deductionShops.red : detective(r) ? deductionShops.blue : []).filter(id => equipmentAllowed(settings,id)) :
  settings?.sandbox === false ? (traitor(r) || r==='Killer' ? balancedShops.red : detective(r) ? balancedShops.blue : []).filter(id => equipmentAllowed(settings,id)) :
  [
    ...new Set([
      ...(traitor(r)
        ? shops.red
        : detective(r)
          ? shops.blue
          : expandedRoles[r]?.shop === 'mixed'
            ? ['radar', 'armor', 'health_station', 'scanner', 'teleporter']
            : expandedRoles[r]?.shop === 'medical'
              ? ['health_station', 'scanner']
              : []),
      ...extraShop(r, settings),
    ]),
  ].filter((id) => equipmentAllowed(settings, id))
export const shopFor=(r,s)=>[...new Set([...defaultShop(r,s),...(traitor(r)?['sniper','shapeshift',...(deductionEnabled(s)&&s.itemToggles?.c4_bomb===true?['c4_bomb']:[])]:r==='Killer'?deductionShops.red:[])])].filter(id=>equipmentAllowed(s,id)&& (!['sniper','shapeshift'].includes(id)||traitor(r)))
export const label = (id) => id === 'relay' ? 'Signal relay' : guns[id]?.[0] || gear[id]?.[0] || id
export const weaponFiles = [
  'pistol',
  'silenced_pistol',
  'golden_deagle',
  'shotgun',
  'smg',
  'sniper',
  'newton_launcher',
  'crowbar',
  'tactical_knife',
  'c4_bomb',
  'health_station',
  'teleporter',
]
export const hatFiles = ['', 'fedora', 'jester_hat', 'tactical_helmet', 'plague_mask', 'cyber_visor']
export const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0))
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const up = (p, h = 0) => ({ x: p.x, y: p.y + h, z: p.z })
export const direction = (y, p = 0) => ({
  x: -Math.sin(y) * Math.cos(p),
  y: Math.sin(p),
  z: -Math.cos(y) * Math.cos(p),
})
export const move = (a, b, s = 1) => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s })
export const sizes = {
  crate: [0.92, 0.92, 0.92],
  barrel: [0.7, 1, 0.7],
  explosive_barrel: [0.7, 1, 0.7],
  chair: [0.62, 0.96, 0.62],
  body: [0.53, 0.37, 1.62],
}
export const textures = [
  'cobblestone',
  'oak_wood',
  'concrete_bunker',
  'snow_metal',
  'carpet_royal',
  'sandstone_temple',
]
export const fmt = (seconds) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')

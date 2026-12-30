import { balancedUtility } from './balance.js'
import { tacticalGrenades, isTactical } from './grenades.js'
// Original False Signal mechanics, inspired by the social-deduction design brief.
// Each role has its own objective and/or actionable mechanic; no external mod code is used.
const role = (team, description, ability = '', cooldown = 0, extra = {}) => ({
  team,
  description,
  ability,
  cooldown,
  ...extra,
})
export const expandedRoles = {
  Deputy: role('good', 'When the public investigator falls, inherit their badge and scanner.'),
  Doctor: role('good', 'Heal an ally in sight. Access medical supplies.', 'Heal', 12, {
    shop: 'medical',
    credits: 2,
  }),
  'Good Twin': role(
    'good',
    'Linked to an opposing twin. Neither can damage the other while others remain.',
  ),
  Mercenary: role('good', 'Buy a mixed selection of tactical equipment.', '', 0, {
    shop: 'mixed',
    credits: 3,
  }),
  Paramedic: role('good', 'Revive a fallen ally with your one-use medical device.', 'Resuscitate', 18, {
    start: ['medical_defib'],
  }),
  Phantom: role('good', 'After death, haunt your killer; return when they fall.', 'Haunt killer', 8),
  Revenger: role('good', 'Protect a bonded ally. Track their killer if they die.', 'Locate bond', 10),
  Spy: role(
    'good',
    'Appear friendly to traitors. Search fallen players for credits.',
    'Collect intel',
    12,
    { apparent: true, shop: 'mixed', credits: 1 },
  ),
  Veteran: role(
    'good',
    'When the last friendly operative remains, recover health and gain combat power.',
  ),
  Marshal: role('detective', 'Promote an operative into an appropriate deputy role.', 'Grant badge', 25),
  Medium: role(
    'detective',
    'Sense unconfirmed bodies; return if your killer falls.',
    'Sense spirits',
    10,
  ),
  Paladin: role(
    'detective',
    'Nearby allies gain gradual healing and damage resistance.',
    'Protect ally',
    18,
  ),
  Quartermaster: role(
    'detective',
    'Deploy a supply cache another operative can claim.',
    'Supply cache',
    15,
    { credits: 4 },
  ),
  Randoman: role('detective', 'Trigger a random temporary rule event.', 'Random event', 30, {
    start: ['randomat'],
  }),
  Tracker: role('detective', 'Follow recent movement signatures.', 'Track footsteps', 10),
  Assassin: role(
    'traitor',
    'Hunt the assigned target for bonus damage; attacks on others are weaker.',
    'Locate target',
    12,
  ),
  'Evil Twin': role('traitor', 'An opposing twin shares your immunity until the final duel.'),
  Impersonator: role('traitor', 'When the public investigator dies, inherit a counterfeit badge.'),
  Informant: role('traitor', 'Scan a visible player and privately learn their role.', 'Scan role', 15),
  'Loot Goblin': role('traitor', 'Move with extra stamina; dying leaves a credit cache.', 'Dash', 9, {
    credits: 3,
  }),
  'Independent Goblin': role(
    'solo',
    'Outlast every faction. Sprint with extra stamina; leave a supply cache when defeated.',
    'Dash',
    9,
    { health: 115, credits: 3, shop: 'mixed' },
  ),
  Parasite: role('traitor', 'Infect your killer after death. Return if the infection is not cured.'),
  Quack: role(
    'traitor',
    'Deploy a station that resembles a healing device but is hostile.',
    'False station',
    22,
    { start: ['death_station'] },
  ),
  Summoner: role('traitor', 'Deploy a hostile autonomous drone.', 'Summon drone', 24, { credits: 3 }),
  Taxidermist: role('traitor', 'Seal a corpse to make it unsearchable.', 'Seal body', 10),
  Beggar: role('neutral', 'Gain the allegiance of an operative who gives you equipment.', '', 0, {
    pacifist: true,
  }),
  Bodysnatcher: role(
    'neutral',
    'Claim the role of a fallen operative by targeting their body.',
    'Steal identity',
    15,
    { pacifist: true },
  ),
  Clown: role(
    'neutral',
    'Remain harmless until a side approaches victory. Then become a solo combatant.',
    '',
    0,
    { pacifist: true },
  ),
  Cupid: role(
    'neutral',
    'Bond two visible operatives. Their fate is linked; survive with your bond alive.',
    'Bind player',
    3,
    { pacifist: true },
  ),
  Detectoclown: role(
    'neutral',
    'Wear a public badge until your hidden combat objective activates.',
    '',
    0,
    { pacifist: true, publicBadge: true },
  ),
  Faker: role(
    'neutral',
    'Perform three convincing harmless gadget displays near different players.',
    'Fake device',
    12,
    { pacifist: true },
  ),
  Guesser: role(
    'neutral',
    'Guess a visible operative’s role. A correct guess exchanges roles; a miss ends your life.',
    'Guess role',
    12,
    { pacifist: true, guess: true },
  ),
  Sponge: role(
    'neutral',
    'Absorb a portion of nearby damage. Win if an opposing operative kills you.',
    '',
    0,
    { pacifist: true, health: 160 },
  ),
  Swapper: role('neutral', 'When killed, exchange role and location with your killer.', '', 0, {
    pacifist: true,
  }),
  Arsonist: role(
    'solo',
    'Tag every remaining operative with a virtual charge, then trigger your objective.',
    'Mark target / activate',
    4,
    { pacifist: true },
  ),
  Cannibal: role(
    'solo',
    'Tag close opponents to banish them from the round. Must be the last remaining operative.',
    'Consume',
    8,
    { health: 115 },
  ),
  Drunk: role(
    'neutral',
    'Your assignment becomes clear after a short delay. Stay alive until then.',
    '',
    0,
    { pacifist: true },
  ),
  'Hive Mind': role(
    'hive',
    'Assimilate fallen opponents into your faction. Damage is shared with bonded members.',
    'Locate hive',
    10,
  ),
  Killer: role(
    'monster',
    'Eliminate every other living operative except Jesters. You have 135 HP, steadier aim, a restricted equipment shop and a false green tester result.',
    '',
    0,
    { health: 135, credits: 2, shop: 'red' },
  ),
  'Mad Scientist': role('monster', 'Reanimate corpses into the monster faction.', 'Reanimate', 15),
  'Old Man': role(
    'neutral',
    'Survive the round with one health point to share in the winning team’s result.',
    '',
    0,
    { health: 1, pacifist: true },
  ),
  Taskmaster: role(
    'neutral',
    'Visit three secret checkpoints and use your ability at each.',
    'Complete task',
    3,
    { pacifist: true },
  ),
  Vindicator: role(
    'good',
    'After death, return as an independent operative tasked with defeating your killer.',
    'Locate nemesis',
    10,
  ),
  Zombie: role(
    'monster',
    'Use a close-range infection strike; defeated targets join your faction.',
    'Infect',
    4,
    { health: 130 },
  ),
  Vampire: role(
    'monster',
    'Drain a nearby opponent to restore health and convert a fallen target.',
    'Drain / cloak',
    8,
    { health: 115 },
  ),
  Amnesiac: role('neutral', 'Adopt the role of the first corpse you inspect.', 'Remember', 8, {
    pacifist: true,
  }),
  Astronaut: role(
    'good',
    'Begin a public vote to remove a suspected operative. Majority needed.',
    'Call vote',
    40,
  ),
  Blight: role('neutral', 'Your attacker receives a timed damaging status after your death.', '', 0, {
    pacifist: true,
  }),
  Venom: role('traitor', 'Apply a timed damaging status to a visible enemy.', 'Venom dart', 12),
  Blocker: role(
    'traitor',
    'While alive, prevent other teams from searching sealed bodies.',
    'Seal body',
    10,
  ),
  Bodyguard: role(
    'good',
    'Assigned a client; grant them a temporary protection field.',
    'Shield client',
    15,
  ),
  Clairvoyant: role(
    'good',
    'Privately scan a nearby operative to learn their faction.',
    'Sense faction',
    16,
  ),
  Defector: role(
    'neutral',
    'After your hidden assignment activates, join the traitor faction.',
    'Defect',
    20,
    { pacifist: true },
  ),
  Guardian: role('good', 'Grant a visible ally a brief invulnerable field.', 'Shield ally', 18),
  Heretic: role('solo', 'Trade a portion of your vitality for a short offensive boost.', 'Empower', 12, {
    health: 120,
  }),
  Hitman: role(
    'traitor',
    'Earn additional shop credits by defeating designated targets.',
    'Locate contract',
    10,
  ),
  Janitor: role('traitor', 'Remove an unconfirmed corpse from view.', 'Hide evidence', 15),
  Lycanthrope: role(
    'solo',
    'Transform when the field thins; gain vitality and a close-range attack.',
    'Transform',
    12,
  ),
  Marker: role(
    'neutral',
    'Mark every other living operative without dealing damage.',
    'Paint target',
    3,
    { pacifist: true },
  ),
  Necromancer: role(
    'monster',
    'Return fallen operatives to life on your monster team.',
    'Raise ally',
    15,
  ),
  Occultist: role('good', 'Create a temporary protective ward.', 'Protective ward', 16),
  Restless: role('solo', 'Return once after death, then fight alone.', 'Locate survivors', 12),
  'Serial Killer': role(
    'solo',
    'Eliminate the field; receive a private signal pointing to nearby opponents.',
    'Track victim',
    10,
    { health: 130 },
  ),
  Hidden: role('solo', 'Become briefly cloaked, then strike.', 'Cloak', 14),
  Wrath: role('good', 'After being killed, return once with an offensive boost.', 'Rally', 12),
  Sniffer: role(
    'good',
    'Privately trace nearby corpses and their last known killer.',
    'Trace scent',
    10,
  ),
  Banker: role('good', 'Generate credits and share purchases with other players.', 'Mint credit', 25, {
    shop: 'mixed',
    credits: 2,
  }),
  Pharaoh: role(
    'neutral',
    'Protect a bonded shrine. Survive with it intact or replace it once.',
    'Place shrine',
    20,
    { start: ['shrine'], pacifist: true },
  ),
  Priest: role(
    'good',
    'Bind an ally to a protective field and cleanse harmful effects.',
    'Cleanse ally',
    14,
  ),
}
export const teamColors = {
  good: '#72e4b8',
  detective: '#63c9ff',
  traitor: '#ff7063',
  neutral: '#ed95dd',
  solo: '#e0bc73',
  monster: '#9cd173',
  hive: '#b693ef',
}
export const faction = (r) =>
  expandedRoles[r]?.team === 'detective'
    ? 'good'
    : expandedRoles[r]?.team ||
      {
        Innocent: 'good',
        Detective: 'good',
        Glitch: 'good',
        Traitor: 'traitor',
        Hypnotist: 'traitor',
        Jester: 'neutral',
      }[r] ||
      ''
export const detective = (r) => r === 'Detective' || expandedRoles[r]?.team === 'detective'
export const harmless = (p) =>
  !p.activeRole && (p.role === 'Jester' || !!expandedRoles[p.role]?.pacifist)
export const hostile = (r) => ['traitor', 'solo', 'monster', 'hive'].includes(faction(r))
export const teamKey = (p) =>
  p.activeRole === 'clown' || p.activeRole === 'vengeance'
    ? p.id
    : p.role==='Killer'||faction(p.role) === 'solo'
      ? p.id
      : faction(p.role)
export const publicBadge = (p) =>
  detective(p.role) || !!expandedRoles[p.role]?.publicBadge || !!p.fakeBadge
export const roleIcon = (r) =>
  ['Innocent', 'Detective', 'Traitor', 'Jester', 'Hypnotist'].includes(r)
    ? r.toLowerCase()
    : detective(r)
      ? 'detective'
      : faction(r) === 'traitor'
        ? 'traitor'
        : faction(r) === 'neutral'
          ? 'jester'
          : 'innocent'
const item = (name, description, kind, shop = 'red', opts = {}) => ({
  name,
  description,
  kind,
  shop,
  ...opts,
})
export const expandedGear = {
  incendiary: item('Incendiary grenade', 'Throw a temporary damaging energy field.', 'grenade', 'both', {
    color: 0xff9553,
  }),
  smoke: item(tacticalGrenades.smoke.name, 'A dense screening cloud cuts sight for 15 seconds.', 'grenade', 'both', { color: tacticalGrenades.smoke.color }),
  he_grenade: item(tacticalGrenades.he_grenade.name, 'Moderate blast damage; solid cover blocks most damage.', 'grenade', 'both', { color: tacticalGrenades.he_grenade.color }),
  molotov: item(tacticalGrenades.molotov.name, 'Denies a small area with temporary fire.', 'grenade', 'both', { color: tacticalGrenades.molotov.color }),
  decoy_grenade: item(tacticalGrenades.decoy_grenade.name, 'Imitates real rifle fire in irregular bursts without doing damage.', 'grenade', 'both', { color: tacticalGrenades.decoy_grenade.color }),
  flashbang: item(tacticalGrenades.flashbang.name, 'Blinds exposed operatives with a pure white screen, then fades.', 'grenade', 'both', { color: tacticalGrenades.flashbang.color }),
  discombobulator: item('Discombobulator', 'Throw a harmless high-force pulse.', 'grenade', 'both', {
    color: 0x8fdeff,
  }),
  flare: item('Flare tool', 'Erase a body’s physical evidence at close range.', 'target'),
  decoy: item('Signal decoy', 'Deploy a false radar contact.', 'place'),
  radio: item('Noise emitter', 'Deploy a repeating false gunfire signal.', 'place'),
  visualizer: item(
    'Scene visualizer',
    'Privately reconstruct the death position and suspect trace.',
    'target',
    'blue',
  ),
  ump_prototype: item('Disruption carbine', 'Disorient a visible player briefly.', 'target', 'blue'),
  gravity_bomb: item(
    'Gravity well',
    'Deploy a temporary field that attracts operatives and props.',
    'place',
  ),
  cluster_bomb: item(
    'Cluster charge',
    'Throw a charge that generates smaller energy bursts.',
    'grenade',
  ),
  radiant_grenade: item('Radiant grenade', 'Throw a strong delayed energy burst.', 'grenade'),
  ceiling_snare: item('Ceiling snare', 'Deploy an immobilizing proximity trap.', 'place'),
  tripmine: item('Proximity mine', 'Deploy a short-range armed trap.', 'place'),
  laser_mine: item('Beam mine', 'Deploy a directional proximity trap.', 'place'),
  slam_mine: item('Pulse mine', 'Deploy a short-range shock trap.', 'place'),
  seeker: item('Seeker drone', 'Deploy a moving autonomous pulse drone.', 'place'),
  harpoon: item('Harpoon', 'Launch a short-range high-impact game projectile.', 'target'),
  stealth_sniper: item('Covert marksman device', 'One powerful silent precision shot.', 'target'),
  death_station: item('Death station', 'Place an imitation of a healing station.', 'place'),
  turret: item('Sentry turret', 'Deploy a temporary automatic enemy scanner and shooter.', 'place'),
  brain_parasite: item('Disruption dart', 'Temporarily disrupt the target’s controls.', 'target'),
  boomer: item('Burst drone', 'Deploy a drone that detonates near an enemy.', 'place'),
  skitter: item('Skitter drone', 'Deploy a fast short-range hostile drone.', 'place'),
  swarm: item('Swarm beacon', 'Deploy two autonomous drones.', 'place'),
  door_locker: item('Door locker', 'Temporarily lock a targeted door shut.', 'target'),
  poison_dart: item('Poison dart', 'Apply a timed virtual damage status.', 'target'),
  sentinel: item(
    'Sentinel statue',
    'Deploy a slow autonomous guardian that moves when unobserved.',
    'place',
  ),
  prop_disguise: item('Prop disguise', 'Hide your name and render a crate shell around you.', 'toggle'),
  cloak: item('Cloaking device', 'Temporarily conceal your character.', 'toggle', 'both'),
  false_death: item('Decoy watch', 'Feign elimination with a false body and brief cloak.', 'toggle'),
  medical_defib: item(
    'Medical defibrillator',
    'Resuscitate a fallen friendly operative.',
    'target',
    'blue',
  ),
  homerun_bat: item(
    'Impact baton',
    'Launch a nearby operative away with a heavy pulse.',
    'target',
    'both',
  ),
  grapple: item('Grapple launcher', 'Pull yourself toward a visible solid surface.', 'target', 'both'),
  jetpack: item('Boost pack', 'Gain a short upward impulse. Recharge between uses.', 'toggle', 'both'),
  double_jump: item('Air assist', 'Gain an additional boost while airborne.', 'toggle', 'both'),
  speed_boost: item('Sprint injector', 'Temporarily increase running speed.', 'toggle', 'both'),
  juggernaut: item('Reinforced suit', 'Gain extra health and temporary resistance.', 'toggle', 'blue'),
  portal: item(
    'Linked phase gates',
    'Place two nearby ground gates. Walk between them.',
    'place',
    'both',
  ),
  randomat: item('Random event trigger', 'Start a temporary random rule event.', 'toggle', 'blue'),
  freeze: item('Cryo projector', 'Briefly immobilize a visible operative.', 'target', 'blue'),
  taser: item('Stun tool', 'Briefly disrupt aiming and movement.', 'target', 'blue'),
  cuffs: item(
    'Restraint tool',
    'Prevent an adjacent operative from firing for a short time.',
    'target',
    'blue',
  ),
  microwave: item(
    'Recovery unit',
    'Deploy a medical field that restores nearby health.',
    'place',
    'blue',
  ),
  reverse: item('Reversal field', 'Briefly reflect part of incoming damage.', 'toggle', 'both'),
  random_launcher: item(
    'Prop launcher',
    'Launch an original physics prop in the aimed direction.',
    'target',
    'both',
  ),
  shrine: item('Signal shrine', 'Place a protected objective beacon.', 'place', 'none'),
  supply: item('Supply cache', 'Deploy a cache another player can claim.', 'place', 'none'),
  cure: item('Antidote', 'Cleanse harmful status effects on a nearby operative.', 'target', 'blue'),
  ward: item('Protective ward', 'Place a temporary resistance field.', 'place', 'blue'),
}
export const roleNames = Object.keys(expandedRoles)
export const itemNames = Object.keys(expandedGear)
export const randomEvents = [
  'Moon gravity',
  'Sudden death',
  'Dense fog',
  'Sidearms only',
  'Credit windfall',
  'Public badges',
  'Silent radios',
  'Glass cannon',
  'Healing pulse',
  'Speed surge',
  'Democracy',
  'Everyone investigated',
  'Grenade resupply',
  'Quick reloads',
  'Heavy gravity',
  'Vampiric hits',
  'Full magazines',
]
export const equipmentAllowed = (settings, id) =>
  settings.itemToggles?.[id] !== false && (!expandedGear[id] || (settings.sandbox === false ? balancedUtility.includes(id) : (isTactical(id) || settings.expandedGear !== false)))
export const extraShop = (r, settings) => {
  if (!settings.expandedGear || settings.sandbox === false) return []
  let type = expandedRoles[r]?.shop || (faction(r) === 'traitor' ? 'red' : detective(r) ? 'blue' : '')
  return itemNames.filter(
    (id) =>
      equipmentAllowed(settings, id) &&
      (type === 'mixed'
        ? ['red', 'blue', 'both'].includes(expandedGear[id].shop)
        : type === 'medical'
          ? ['medical_defib', 'microwave', 'cure', 'ward'].includes(id)
          : type && [type, 'both'].includes(expandedGear[id].shop)),
  )
}

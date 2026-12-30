// A WebSocket delivers frames in order. Send changes relative to the last frame actually
// enqueued on that socket, after per-player role and voice redaction.
const fields = {
  roster: [
    'pos',
    'yaw',
    'pitch',
    'lean',
    'speed',
    'c',
    'airborne',
    'held',
    'flash',
    'hidden',
    'emote',
    'voice',
    'ping',
    'role',
    'state',
    'ally',
    'karma',
    'cloaked',
    'shell',
    'ride',
    'silent',
    'appearance',
  ],
  me: [
    'motion',
    'hp',
    'stamina',
    'slot',
    'inv',
    'ammo',
    'reload',
    'credits',
    'ect',
    'possess',
    'holding',
    'hidden',
    'warp',
    'boom',
    'taunt',
    'pulses',
    'radio',
    'role',
    'alive',
    'maxHp',
    'ability',
    'holstered',
    'ride',
    'spray',
    'reserve',
    'repair',
    'purchased',
    'social',
    'tactics',
  ],
}
function equal(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i])) return false
    return true
  }
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => equal(a[k], b[k]))
}
function encodeRow(prev, next, fields) {
  let values = null
  for (let i = 0; i < fields.length; i++) {
    const k = fields[i]
    if (equal(next[k], prev[k])) continue
    values ??= [0]
    values[0] |= 1 << i
    values.push(next[k] ?? null)
  }
  return values
}
function decodeRow(prev, changes, fields) {
  if (!changes) return prev
  const row = { ...prev }
  let n = 1
  for (let i = 0; i < fields.length; i++)
    if (changes[0] & (1 << i)) {
      const value = changes[n++],
        key = fields[i]
      if (value === null) delete row[key]
      else row[key] = value
    }
  return row
}
export function encodeFrame(prev, s) {
  if (
    !prev ||
    prev.me.id !== s.me.id ||
    prev.phase !== s.phase ||
    prev.round !== s.round ||
    s.phase === 'lobby' ||
    s.seq % 40 === 0 ||
    prev.roster.length !== s.roster.length ||
    s.roster.some((q, i) => q.id !== prev.roster[i].id || !!q.pos !== !!prev.roster[i].pos)
  )
    return s
  const delta = { type: 'delta', base: prev.seq, seq: s.seq, now: s.now }
  for (const k of ['panels', 'loot', 'devices', 'trap', 'tested', 'end', 'host', 'event', 'mod', 'objective', 'deduction', 'tactics'])
    if (!equal(prev[k], s[k])) delta[k] = s[k]
  // A topology change replaces the prop list. Otherwise sleepers cost no bytes.
  if (s.props.length !== prev.props.length || s.props.some((r, i) => prev.props[i][0] !== r[0]))
    delta.props = s.props
  else
    for (let i = 0; i < s.props.length; i++)
      if (!equal(prev.props[i], s.props[i])) (delta.p ??= []).push([i, s.props[i]])
  const me = encodeRow(prev.me, s.me, fields.me)
  if (me) delta.m = me
  for (let i = 0; i < s.roster.length; i++) {
    const row = encodeRow(prev.roster[i], s.roster[i], fields.roster)
    if (row) (delta.r ??= []).push([i, row])
  }
  return delta
}
export function decodeFrame(prev, packet) {
  if (packet.type === 'state') return packet
  if (!prev || packet.base !== prev.seq) return null
  const { type, base, m, r, p, ...updates } = packet
  const s = { ...prev, ...updates, me: decodeRow(prev.me, m, fields.me) }
  if (r) {
    s.roster = prev.roster.slice()
    for (const [i, row] of r) s.roster[i] = decodeRow(prev.roster[i], row, fields.roster)
  }
  if (p) {
    s.props = prev.props.slice()
    for (const [i, row] of p) s.props[i] = row
  }
  return s
}

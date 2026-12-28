import test from 'node:test'
import assert from 'node:assert/strict'
import { Comms } from '../public/audio.js'
test('Voice changes outgoing recipients by life state and role and updates wall EQ', () => {
  const messages = [],
    voice = new Comms(
      (m) => messages.push(m),
      () => {},
    )
  voice.id = 'self'
  voice.stream = {}
  voice.ctx = { currentTime: 0 }
  voice.data = new Float32Array(1)
  voice.an = { getFloatTimeDomainData() {} }
  voice.chirp = () => {}
  voice.blocked = () => true
  const s = (voice.state = {
    phase: 'live',
    settings: { global: false },
    me: { alive: true, role: 'Traitor', radio: ['friend'] },
    roster: [
      { id: 'self', pos: [0, 0, 0], yaw: 0 },
      { id: 'friend', pos: [1, 0, 3], voice: 'talk' },
      { id: 'enemy', pos: [2, 0, 1], voice: 'talk' },
      { id: 'dead', voice: 'talk' },
    ],
  })
  for (let q of s.roster.slice(1))
    voice.peers.set(q.id, {
      out: { gain: {} },
      eq: { frequency: {}, Q: {} },
      spatial: { positionX: {}, positionY: {}, positionZ: {} },
      direct: { gain: {} },
      spatialMix: { gain: {} },
      gain: {
        gain: {
          setTargetAtTime(value) {
            this.value = value
          },
        },
      },
    })
  const recipient = () => [...voice.peers.values()].map((o) => o.out.gain.value)
  globalThis.document = { getElementById: () => null, querySelector: () => ({}) }
  try {
    voice.keys.t = true
    voice.route()
    assert.deepEqual(recipient(), [1, 1, 0])
    assert.equal(voice.peers.get('friend').eq.frequency.value, 780)
    voice.keys.v = true
    voice.route()
    assert.deepEqual(recipient(), [1, 0, 0])
    assert.equal(messages.at(-1).mode, 'radio')
    s.roster[1].voice = 'radio'
    voice.route()
    assert.equal(voice.peers.get('friend').eq.type, 'bandpass')
    s.me.alive = false
    voice.keys.v = false
    voice.route()
    assert.deepEqual(recipient(), [0, 0, 1])
    assert.equal(voice.peers.get('enemy').gain.gain.value, 0)
    s.phase = 'lobby'
    voice.route()
    assert.deepEqual(recipient(), [1, 1, 1])
    voice.keys.t = false
    voice.route()
    assert.deepEqual(recipient(), [0, 0, 0])
  } finally {
    delete globalThis.document
  }
})

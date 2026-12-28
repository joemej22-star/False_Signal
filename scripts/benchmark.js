import { Room } from '../src/round.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
import assert from 'node:assert/strict'
const r = new Room('PERF0', () => {})
r.configure({ max: 16, bots: false })
const list = Array.from({ length: 16 }, (_, i) => r.add({ name: 'Player ' + i }))
r.start()
let bytes = 0,
  diff = 0,
  prev = [],
  clients = [],
  tot = 0
for (let i = 0; i < 120; i++) {
  for (const [idx, p] of list.entries())
    r.control(p, {
      type: 'input',
      inputId: i + 1,
      f: 1,
      fast: i % 60 > 45,
      s: Math.sin(i / 12 + idx),
      yaw: Math.cos(i / 7 + idx / 2),
      pitch: 0.16 * Math.sin(i / 6),
      jump: i % 23 === 0,
    })
  r.step(r.now + 50)
  const frame = r.frame()
  for (const [idx, p] of list.entries()) {
    const snap = r.snapshot(p, frame)
    const packet = encodeFrame(prev[idx], snap)
    const wire = JSON.stringify(packet)
    bytes += Buffer.byteLength(JSON.stringify(snap))
    diff += Buffer.byteLength(wire)
    clients[idx] = decodeFrame(clients[idx], JSON.parse(wire))
    assert.deepEqual(clients[idx], JSON.parse(JSON.stringify(snap)))
    prev[idx] = snap
    tot++
  }
}
console.log({ bytes, diff, tot, reduction: 1 - diff / bytes })
r.close()

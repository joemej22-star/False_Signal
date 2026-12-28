import test from 'node:test'
import assert from 'node:assert/strict'
import WS from 'ws'
import { once } from 'node:events'
import { createServer } from '../server.js'
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function local(t) {
  const { server, rooms, wss } = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let address = '127.0.0.1:' + server.address().port
  t.after(async () => {
    for (const ws of wss.clients) ws.terminate()
    await new Promise((r) => server.close(r))
  })
  return { address, rooms }
}
async function open(address) {
  let ws = new WS('ws://' + address + '/ws', { origin: 'http://' + address }),
    queue = [],
    frames = 0
  ws.on('message', (b) => {
    let m = JSON.parse(b)
    queue.push(m)
    if (m.type === 'state') frames++
  })
  await once(ws, 'open')
  return {
    ws,
    queue,
    count: () => frames,
    send: (m) => ws.send(JSON.stringify(m)),
    async next(test) {
      const deadline = Date.now() + 5000
      while (Date.now() < deadline) {
        let i = queue.findIndex((v) => (typeof test === 'string' ? v.type === test : test(v)))
        if (i >= 0) return queue.splice(i, 1)[0]
        await delay(10)
      }
      throw Error('Message timed out: ' + test)
    },
  }
}
test('HTTP serves the game and assets and keeps server code private', async (t) => {
  const { address } = await local(t)
  for (let [url, code] of [
    ['/', 200],
    ['/assets/models/operative_default.glb', 200],
    ['/three/build/three.module.js', 200],
    ['/server.js', 404],
    ['/src/round.js', 404],
    ['/package.json', 404],
    ['/health', 200],
  ]) {
    let res = await fetch('http://' + address + url)
    assert.equal(res.status, code)
    await res.arrayBuffer()
  }
})
test('WS room codes, invite join, signaling isolation, guest limits and host migration', async (t) => {
  const { address, rooms } = await local(t)
  let [h, g, x] = await Promise.all([open(address), open(address), open(address)])
  h.send({ type: 'create', name: 'Host' })
  x.send({ type: 'create', name: 'Other host' })
  let a = await h.next('joined'),
    b = await x.next('joined')
  assert.match(a.code, /^[A-Z2-9]{5}$/)
  assert.notEqual(a.code, b.code)
  g.send({ type: 'join', name: 'Guest', code: a.code.toLowerCase() })
  let c = await g.next('joined')
  assert.equal(c.code, a.code)
  g.send({ type: 'signal', to: a.id, signal: { description: { type: 'offer', sdp: 'sample' } } })
  g.send({ type: 'config', settings: { max: 14 } })
  g.send({ type: 'start' })
  let offer = await h.next('signal')
  assert.equal(offer.from, c.id)
  assert.equal(offer.signal.description.sdp, 'sample')
  await delay(220)
  assert.equal(x.queue.filter((m) => m.type === 'signal').length, 0)
  assert.equal(rooms.get(a.code).settings.max, 8)
  assert.equal(rooms.get(a.code).phase, 'lobby')
  h.send({ type: 'leave' })
  await h.next('left')
  await g.next((m) => m.type === 'state' && m.host === c.id)
})
test('16 concurrent WebSockets receive individualized live snapshots at the nominal 20 Hz tick', async (t) => {
  const { address, rooms } = await local(t)
  const list = await Promise.all(Array.from({ length: 16 }, () => open(address)))
  let h = list[0]
  h.send({ type: 'create', name: 'Host' })
  let { code } = await h.next('joined')
  h.send({ type: 'config', settings: { max: 16, bots: false } })
  await h.next((m) => m.settings?.max === 16)
  await Promise.all(
    list.slice(1).map(async (g, i) => {
      g.send({ type: 'join', code, name: 'Guest' + i })
      await g.next('joined')
    }),
  )
  h.send({ type: 'start' })
  await h.next((m) => m.phase === 'prep')
  const r = rooms.get(code)
  r.end = Date.now()
  let live = await Promise.all(list.map((c) => c.next((m) => m.phase === 'live')))
  assert.equal(new Set(live.map((m) => m.me.id)).size, 16)
  for (let m of live) {
    assert.equal(m.roster.length, 16)
    assert.ok(m.me.role)
    assert.ok(m.roster.filter((p) => p.id !== m.me.id && p.role).every((p) => p.role === 'Detective'))
  }
  let before = list.map((c) => c.count()),
    timer = setInterval(() => list.forEach((c, i) => c.send({ type: 'input', f: 1, yaw: i / 7 })), 50)
  await delay(1450)
  clearInterval(timer)
  const received = list.map((c, i) => c.count() - before[i])
  t.diagnostic('1.45 seconds · frames per client ' + Math.min(...received) + '–' + Math.max(...received))
  assert.ok(Math.min(...received) > 14)
  assert.ok(r.living.length === 16)
})
test('Render health check, converted model manifest and WAV content types are served', async (t) => {
  const { address } = await local(t)
  const url = 'http://' + address
  const health = await fetch(url + '/healthz')
  assert.deepEqual(await health.json(), { ok: true, rooms: 0 })
  assert.equal(health.headers.get('cache-control'), 'no-store')
  const head = await fetch(url + '/healthz', { method: 'HEAD' })
  assert.equal(await head.text(), '')
  const assets = [
    ['/assets/classic/manifest.json', 'application/json'],
    ['/assets/classic/pistol_view.glb', 'model/gltf-binary'],
    ['/assets/audio/cs16/glock18-1.wav', 'audio/wav'],
  ]
  for (const [file, type] of assets) {
    const r = await fetch(url + file)
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('content-type'), type)
    assert.ok((await r.arrayBuffer()).byteLength > 0)
  }
})
test('Render external origin can upgrade through a rewritten Host without accepting unrelated origins', async (t) => {
  const previous = process.env.RENDER_EXTERNAL_URL
  process.env.RENDER_EXTERNAL_URL = 'https://false-signal-test.onrender.com'
  t.after(() => {
    if (previous === undefined) delete process.env.RENDER_EXTERNAL_URL
    else process.env.RENDER_EXTERNAL_URL = previous
  })
  const { address } = await local(t)
  const accepted = new WS('ws://' + address + '/ws', { origin: process.env.RENDER_EXTERNAL_URL })
  await once(accepted, 'open')
  accepted.close()
  const rejected = new WS('ws://' + address + '/ws', { origin: 'https://unrelated.example' })
  await once(rejected, 'error')
  assert.notEqual(rejected.readyState, WS.OPEN)
})

test('WebP, PNG and compressed GLB variants have distinct validators and revalidate correctly', async (t) => {
  const { address } = await local(t)
  const url = 'http://' + address + '/assets/'
  const img = url + 'textures/cobblestone_albedo.png'
  const png = await fetch(img, { headers: { accept: 'image/png' } })
  assert.equal(png.headers.get('content-type'), 'image/png')
  const size = (await png.arrayBuffer()).byteLength
  const webp = await fetch(img, { headers: { accept: 'image/webp,image/*' } })
  assert.equal(webp.headers.get('content-type'), 'image/webp')
  assert.equal(webp.headers.get('vary'), 'Accept')
  assert.ok((await webp.arrayBuffer()).byteLength < size)
  const etag = webp.headers.get('etag')
  assert.notEqual(etag, png.headers.get('etag'))
  const cached = await fetch(img, { headers: { accept: 'image/webp', 'if-none-match': etag } })
  assert.equal(cached.status, 304)
  const model = url + 'classic/pistol_view.glb'
  const zipped = await fetch(model, { headers: { 'accept-encoding': 'gzip' } })
  assert.equal(zipped.headers.get('content-encoding'), 'gzip')
  const clean = await fetch(model, { headers: { 'accept-encoding': 'identity' } })
  assert.equal(clean.headers.get('content-encoding'), null)
  assert.notEqual(clean.headers.get('etag'), zipped.headers.get('etag'))
  const raw = Buffer.from(await clean.arrayBuffer())
  assert.deepEqual(Buffer.from(await zipped.arrayBuffer()), raw)
  assert.ok(raw.length > Number(zipped.headers.get('content-length')))
})

test('Compact sockets can recover from a missing frame without changing legacy clients', async (t) => {
  const { address, rooms } = await local(t)
  const [host, guest] = await Promise.all([open(address), open(address)])
  host.send({ type: 'create', name: 'Host', frames: 1 })
  const h = await host.next('joined')
  guest.send({ type: 'join', name: 'Guest', code: h.code })
  await guest.next('joined')
  host.send({ type: 'start' })
  const first = await host.next((s) => s.type === 'state' && s.phase === 'prep')
  const next = await host.next('delta')
  assert.equal(next.base, first.seq)
  assert.equal(rooms.get(h.code).host, h.id)
  host.send({ type: 'resync' })
  const full = await host.next((s) => s.type === 'state' && s.phase === 'prep' && s.seq > next.seq)
  assert.ok(full.seq - next.seq < 20)
  assert.ok(full.me.motion)
  await guest.next((s) => s.type === 'state' && s.phase === 'prep' && s.seq > full.seq)
  assert.equal(
    guest.queue.some((s) => s.type === 'delta'),
    false,
  )
})

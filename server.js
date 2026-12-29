import http from 'node:http'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import https from 'node:https'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { randomInt } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { Room } from './src/round.js'
import { encodeFrame } from './public/frames.js'
import { traitor } from './public/rules.js'
const root = path.dirname(fileURLToPath(import.meta.url))
const mounts = {
  '/three/': 'node_modules/three/',
  '/fonts/': 'node_modules/@fontsource/',
  '/': 'public/',
}
const compressed = new Map()
const pack = promisify(gzip)
// Keep one promise per requested asset, shared by simultaneous lobby joins.
async function encoded(file, tag) {
  let cached = compressed.get(file)
  if (cached?.tag !== tag) {
    if (compressed.size >= 48) compressed.delete(compressed.keys().next().value)
    cached = { tag, data: fs.promises.readFile(file).then((data) => pack(data, { level: 4 })) }
    compressed.set(file, cached)
  }
  try {
    return await cached.data
  } catch (err) {
    compressed.delete(file)
    throw err
  }
}
const types = {
  '.webp': 'image/webp',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
}
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function capacity(key, fallback, ceiling) {
  const n = Number(process.env[key])
  return Number.isInteger(n) && n > 0 ? Math.min(ceiling, n) : fallback
}
function code() {
  return Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('')
}
export function createServer(tls = null) {
  const rooms = new Map()
  const maxRooms = capacity('MAX_ROOMS', 48, 48)
  const maxClients = capacity('MAX_CONNECTIONS', 256, 256)
  const serve = (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=()')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: ws: wss:; frame-ancestors 'none'",
    )
    const fail = () => {
      res.writeHead(404)
      res.end('Not found')
    }
    if (!['GET', 'HEAD'].includes(req.method)) return fail()
    let url
    try {
      url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    } catch {
      return fail()
    }
    if (url === '/health' || url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ ok: true, rooms: rooms.size }))
    }
    if (url === '/') url = '/index.html'
    const mount = Object.keys(mounts).find((s) => url.startsWith(s))
    if (!mount || url.includes('\\') || url.includes('\0')) return fail()
    const dir = path.resolve(root, mounts[mount]),
      file = path.resolve(dir, url.slice(mount.length)),
      type = types[path.extname(file)]
    if (!file.startsWith(dir + path.sep) || !type) return fail()
    async function streamAsset() {
      let real = file,
        mime = type
      let stat = await fs.promises.stat(file)
      if (!stat.isFile()) return fail()
      if (type === 'image/png') {
        res.setHeader('Vary', 'Accept')
        if (req.headers.accept?.includes('image/webp')) {
          const alt = file.slice(0, -4) + '.webp'
          const info = await fs.promises.stat(alt).catch(() => null)
          if (info?.isFile() && info.mtimeMs >= stat.mtimeMs) {
            real = alt
            mime = 'image/webp'
            stat = info
          }
        }
      }
      const canPack = stat.size > 2048 && /\.(glb|js|css|html|json)$/.test(real)
      if (canPack) res.setHeader('Vary', 'Accept-Encoding')
      const gz = canPack && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] || '')
      const tag = 'W/"' + stat.size + '-' + Math.floor(stat.mtimeMs) + '-' + (gz ? 'gzip' : mime) + '"'
      res.setHeader('ETag', tag)
      res.setHeader(
        'Cache-Control',
        /\.(glb|webp|png|woff2|wav)$/.test(real) ? 'public,max-age=86400' : 'no-cache',
      )
      if (req.headers['if-none-match'] === tag) {
        res.writeHead(304)
        return res.end()
      }
      const body = gz ? await encoded(real, tag) : null
      if (res.destroyed) return
      if (body) res.setHeader('Content-Encoding', 'gzip')
      res.writeHead(200, { 'Content-Type': mime, 'Content-Length': body?.length ?? stat.size })
      if (req.method === 'HEAD') return res.end()
      if (body) return res.end(body)
      const stream = fs.createReadStream(real)
      res.on('close', () => stream.destroy())
      stream.on('error', () => res.destroy()).pipe(res)
    }
    streamAsset().catch(() => (res.headersSent ? res.destroy() : fail()))
  }
  const server = tls ? https.createServer(tls, serve) : http.createServer(serve)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false })
  let iceServers = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
  ]
  if (process.env.ICE_SERVERS) iceServers = JSON.parse(process.env.ICE_SERVERS)
  server.on('upgrade', (req, socket, head) => {
    try {
      if (
        req.url !== '/ws' ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host &&
          req.headers.origin !== process.env.PUBLIC_ORIGIN &&
          req.headers.origin !== process.env.RENDER_EXTERNAL_URL)
      )
        return socket.destroy()
      if (wss.clients.size >= maxClients) return socket.destroy()
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    } catch {
      socket.destroy()
    }
  })
  function write(ws, v) {
    if (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 512 * 1024) ws.send(JSON.stringify(v))
  }
  function send(p, v) {
    write(p?.socket, v)
  }
  wss.on('connection', (ws) => {
    let room,
      p,
      tokens = 145,
      last = Date.now()
    ws.pongAt = Date.now()
    ws.on('pong', () => {
      ws.pongAt = Date.now()
      if (p && ws.sent) p.ping = Date.now() - ws.sent
    })
    function leave() {
      if (room && p) {
        room.leave(p)
        if (!room.humans.length) rooms.delete(room.code)
      }
      room = p = null
    }
    ws.on('close', leave)
    ws.on('error', () => ws.terminate())
    ws.on('message', (buf, binary) => {
      const now = Date.now()
      tokens = Math.min(145, tokens + (now - last) * 0.09)
      last = now
      if (binary || --tokens < 0) return
      let data
      try {
        data = JSON.parse(buf.toString())
      } catch {
        return
      }
      if (!data || typeof data.type !== 'string') return
      try {
        if (data.type === 'leave') {
          leave()
          return write(ws, { type: 'left' })
        }
        if (!p) {
          if (!['create', 'join'].includes(data.type)) return
          let id = String(data.code || '')
            .trim()
            .toUpperCase()
          if (data.type === 'create') {
            if (rooms.size >= maxRooms) throw Error('The server has reached capacity.')
            do {
              id = code()
            } while (rooms.has(id))
            rooms.set(id, new Room(id, send))
          }
          let found = rooms.get(id)
          if (!found) throw Error('Room not found. Check the five-character code.')
          p = found.add(data)
          p.socket = ws
          p.compact = data.frames === 1
          room = found
          found.fill()
          send(p, { type: 'joined', code: id, id: p.id, iceServers })
          return
        }
        if (data.type === 'resync') {
          p.sentFrame = null
          return
        }
        if (data.type === 'signal') {
          let to = room.players.get(data.to)
          if (!to || to === p || to.bot || !data.signal) return
          return send(to, { type: 'signal', from: p.id, signal: data.signal })
        }
        if (data.type === 'voiceData') {
          if (typeof data.data !== 'string' || data.data.length === 0 || data.data.length > 24000) return
          const rate = Number(data.rate)
          if (!Number.isFinite(rate) || rate < 8000 || rate > 96000) return
          const lobby = room.phase === 'lobby' || room.phase === 'post'
          const radio = data.mode === 'radio' && p.alive && traitor(p.role) && !lobby
          const payload = { type: 'voiceData', from: p.id, data: data.data, rate, mode: radio ? 'radio' : 'talk' }
          for (const to of room.players.values()) {
            if (to === p || to.bot || !to.socket) continue
            if (!lobby && to.alive !== p.alive) continue
            if (radio && !traitor(to.role)) continue
            send(to, payload)
          }
          return
        }
        room.control(p, data)
      } catch (err) {
        if (p) console.error(err)
        write(ws, { type: 'error', text: p ? 'Action failed.' : err.message })
      }
    })
  })
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (Date.now() - ws.pongAt > 90000) {
        ws.terminate()
        continue
      }
      ws.sent = Date.now()
      ws.ping()
    }
  }, 8000)
  // Fixed 20 Hz physics with bounded recovery after a delayed event loop.
  // Send one fresh snapshot after catch-up rather than a burst of stale frames.
  let nextTick = Date.now() + 50
  const loop = setInterval(() => {
    const wall = Date.now()
    if (wall < nextTick) return
    const ticks = Math.min(3, Math.floor((wall - nextTick) / 50) + 1)
    if (wall - nextTick >= 150) nextTick = wall - (ticks - 1) * 50
    const first = nextTick
    nextTick += ticks * 50
    for (let room of rooms.values())
      try {
        for (let i = 0; i < ticks; i++) {
          const time = first + i * 50
          if (time > room.now) room.step(time)
        }
        if ((room.phase === 'lobby' || room.phase === 'post') && room.seq % 4) continue
        let base = room.frame()
        for (let p of room.humans) {
          const ws = p.socket
          if (ws?.readyState !== WebSocket.OPEN || ws.bufferedAmount > 96 * 1024) continue
          const frame = room.snapshot(p, base)
          if (!p.compact) {
            send(p, frame)
            continue
          }
          const packet = encodeFrame(p.sentFrame, frame)
          send(p, packet)
          p.sentFrame = frame
        }
      } catch (e) {
        console.error(e)
        room.broadcast({ type: 'error', text: 'Round stopped. Returning to lobby.' })
        room.lobby()
      }
  }, 15)
  server.on('close', () => {
    clearInterval(loop)
    clearInterval(beat)
    for (let r of rooms.values()) r.close()
    wss.close()
  })
  return { server, rooms, wss }
}
if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  let tls = null
  if (process.argv.includes('--https')) {
    if (process.env.TLS_KEY && process.env.TLS_CERT)
      tls = { key: fs.readFileSync(process.env.TLS_KEY), cert: fs.readFileSync(process.env.TLS_CERT) }
    else {
      const { default: selfsigned } = await import('selfsigned')
      let pair = await selfsigned.generate([{ name: 'commonName', value: 'localhost' }], {
        days: 30,
        keySize: 2048,
        algorithm: 'sha256',
        extensions: [
          {
            name: 'subjectAltName',
            altNames: [
              { type: 2, value: 'localhost' },
              { type: 7, ip: '127.0.0.1' },
            ],
          },
        ],
      })
      tls = { key: pair.private, cert: pair.cert }
    }
  }
  const port = Number(process.env.PORT || 3000)
  const { server, wss } = createServer(tls)
  server.listen(port, process.env.HOST || '0.0.0.0', () =>
    console.log('False Signal listening on ' + (tls ? 'https' : 'http') + ' port ' + port),
  )
  let shuttingDown = false
  function shutdown() {
    if (shuttingDown) return
    shuttingDown = true
    for (const ws of wss.clients) ws.close(1012, 'Server restarting')
    server.close(() => process.exit(0))
    setTimeout(() => {
      for (const ws of wss.clients) ws.terminate()
      process.exit(0)
    }, 5000).unref()
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

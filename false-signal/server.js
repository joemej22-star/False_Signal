import http from 'node:http'
import https from 'node:https'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { randomInt } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { Room } from './src/round.js'
const root = path.dirname(fileURLToPath(import.meta.url))
const mounts = {
  '/three/': 'node_modules/three/',
  '/fonts/': 'node_modules/@fontsource/',
  '/': 'public/',
}
const types = {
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
    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) return fail()
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': stat.size,
        'Cache-Control': /\.(glb|png|woff2|wav)$/.test(file) ? 'public,max-age=86400' : 'no-cache',
      })
      if (req.method === 'HEAD') return res.end()
      fs.createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
    })
  }
  const server = tls ? https.createServer(tls, serve) : http.createServer(serve)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false })
  let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }]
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
          room = found
          found.fill()
          send(p, { type: 'joined', code: id, id: p.id, iceServers })
          return
        }
        if (data.type === 'signal') {
          let to = room.players.get(data.to)
          if (!to || to === p || to.bot || !data.signal) return
          return send(to, { type: 'signal', from: p.id, signal: data.signal })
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
  const loop = setInterval(() => {
    for (let room of rooms.values())
      try {
        room.step(Date.now())
        if (room.phase === 'lobby' && room.seq % 4) continue
        let base = room.frame()
        for (let p of room.humans) send(p, room.snapshot(p, base))
      } catch (e) {
        console.error(e)
        room.broadcast({ type: 'error', text: 'Round stopped. Returning to lobby.' })
        room.lobby()
      }
  }, 50)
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

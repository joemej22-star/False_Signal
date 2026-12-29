import test from 'node:test'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { once } from 'node:events'
import { createServer } from '../server.js'

test('Jenggo WebSocket voice relay: valid packets stay in-room and preserve routing and rate validation', async (t) => {
  const { server, wss, rooms } = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    for (const ws of wss.clients) ws.terminate()
    await new Promise((resolve) => server.close(resolve))
  })
  const addr = '127.0.0.1:' + server.address().port
  const open = async () => {
    const ws = new WebSocket('ws://' + addr + '/ws', { origin: 'http://' + addr })
    const queue = []
    ws.on('message', (b) => queue.push(JSON.parse(b)))
    await once(ws, 'open')
    return { queue, send: (m) => ws.send(JSON.stringify(m)), next: async (type) => {
      const deadline = Date.now() + 5000
      while (Date.now() < deadline) {
        const i = queue.findIndex((m) => m.type === type)
        if (i >= 0) return queue.splice(i, 1)[0]
        await new Promise((r) => setTimeout(r, 15))
      }
      throw new Error('Timed out: ' + type)
    } }
  }
  const [a,b,c,d] = await Promise.all(Array.from({length:4}, open))
  a.send({type:'create', name:'Host'})
  d.send({type:'create', name:'Other room'})
  const h = await a.next('joined')
  await d.next('joined')
  for (const [ws,name] of [[b,'Guest B'],[c,'Guest C']]) ws.send({type:'join', code:h.code, name})
  const [g,k] = await Promise.all([b.next('joined'),c.next('joined')])
  const data = Buffer.from(new Int16Array([16000,-16000]).buffer).toString('base64')
  a.send({type:'voiceData',mode:'talk',rate:16000,data})
  for (const ws of [b,c]) assert.deepEqual(await ws.next('voiceData'), {type:'voiceData',from:h.id,data,rate:16000,mode:'talk'})
  const r = rooms.get(h.code)
  r.configure({bots:false})
  r.start()
  r.reveal()
  r.players.get(h.id).role='Traitor'
  r.players.get(g.id).role='Traitor'
  r.players.get(k.id).role='Innocent'
  a.send({type:'voiceData',mode:'radio',rate:16000,data})
  assert.equal((await b.next('voiceData')).mode,'radio')
  a.send({type:'voiceData',mode:'talk',rate:100,data})
  await new Promise((resolve) => setTimeout(resolve, 160))
  for(const ws of [a,b,c,d]) assert.equal(ws.queue.filter(m=>m.type==='voiceData').length, 0)
})

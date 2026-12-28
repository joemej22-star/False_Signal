import { traitor, mapTheme } from './rules.js'

export const classicShots = {
  pistol: ['glock18-1', 'glock18-2'],
  silenced_pistol: ['usp1', 'usp2'],
  golden_deagle: ['deagle-1', 'deagle-2'],
  shotgun: ['m3-1'],
  smg: ['mp5-1', 'mp5-2'],
  sniper: ['awp1'],
  tactical_knife: ['knife_slash1', 'knife_slash2', 'knife_stab'],
  blast: ['sg_explode'],
}
export const classicReloads = {
  pistol: ['clipout1', 'clipin1'],
  silenced_pistol: ['usp_clipout', 'usp_clipin', 'usp_sliderelease'],
  golden_deagle: ['de_clipout', 'de_clipin', 'de_deploy'],
  shotgun: ['m3_insertshell', 'm3_pump'],
  smg: ['mp5_clipout', 'mp5_clipin', 'mp5_slideback'],
  sniper: ['awp_clipout', 'awp_clipin', 'boltdown'],
}
const extra = [
  'generic_reload',
  'knife_deploy1',
  'knife_hit1',
  'dryfire_pistol',
  'dryfire_rifle',
  'ric_conc-1',
  'ric_metal-1',
]

// One outbound audio bus per peer. Silence is applied before the track enters WebRTC.
export class Comms {
  constructor(send, note) {
    this.send = send
    this.note = note
    this.peers = new Map()
    this.volumes = new Map()
    this.keys = {}
    this.mode = ''
    this.enabled = true
    this.threshold = 0.04
    this.open = false
    this.level = 0
  }
  init() {
    if (!this.ctx) {
      let c = (this.ctx = new AudioContext())
      this.master = c.createGain()
      this.master.gain.value = this.enabled ? 0.68 : 0
      this.master.connect(c.destination)
      this.mic = c.createGain()
      this.an = c.createAnalyser()
      this.an.fftSize = 512
      this.data = new Float32Array(512)
      this.mic.connect(this.an)
      this.timer = setInterval(() => this.route(), 45)
      this.noises = new Map()
      this.samples = new Map()
      this.loadSamples()
    }
    this.ctx.resume().catch(() => {})
  }
  async enable(id = '') {
    this.init()
    if (!navigator.mediaDevices?.getUserMedia) {
      this.note('Microphone requires HTTPS or localhost.')
      return []
    }
    try {
      let stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(id ? { deviceId: { exact: id } } : {}),
        },
      })
      if (!this.id) {
        stream.getTracks().forEach((t) => t.stop())
        return []
      }
      this.stopMic()
      this.stream = stream
      this.source = this.ctx.createMediaStreamSource(stream)
      this.source.connect(this.mic)
      if (this.ctx.createScriptProcessor) {
        const proc = this.ctx.createScriptProcessor(2048, 1, 1)
        const sink = this.ctx.createGain()
        sink.gain.value = 0
        proc.onaudioprocess = (ev) => {
          if (!this.mode || !this.id) return
          let needRelay = false
          for (const p of this.peers.values()) {
            if (p.relay) {
              needRelay = true
              break
            }
          }
          if (!needRelay) return
          const input = ev.inputBuffer.getChannelData(0)
          const step = Math.max(1, Math.round(this.ctx.sampleRate / 16000))
          const outLen = Math.floor(input.length / step)
          const pcm = new Int16Array(outLen)
          for (let i = 0; i < outLen; i++) {
            const s = Math.max(-1, Math.min(1, input[i * step]))
            pcm[i] = s < 0 ? s * 32768 : s * 32767
          }
          const bytes = new Uint8Array(pcm.buffer)
          let bin = ''
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
          this.send({
            type: 'voiceData',
            mode: this.mode,
            rate: Math.round(this.ctx.sampleRate / step),
            data: btoa(bin),
          })
        }
        this.mic.connect(proc)
        proc.connect(sink)
        sink.connect(this.ctx.destination)
        this.relayProc = proc
        this.relaySink = sink
      }
      return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput')
    } catch {
      this.note('Microphone unavailable. Check the device and browser permission.')
      return []
    }
  }
  stopMic() {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.source?.disconnect()
    this.relayProc?.disconnect()
    this.relaySink?.disconnect()
    if (this.relayProc) this.relayProc.onaudioprocess = null
    this.relayProc = null
    this.relaySink = null
    this.stream = null
    this.source = null
    this.level = 0
  }
  setup(id, iceServers) {
    this.init()
    this.id = id
    this.iceServers = iceServers
  }
  close(id) {
    let p = this.peers.get(id)
    if (!p) return
    p.pc.onicecandidate = null
    p.pc.close()
    this.mic.disconnect(p.out)
    p.out.disconnect()
    p.source?.disconnect()
    p.gain.disconnect()
    p.audio?.pause()
    if (p.audio) p.audio.srcObject = null
    this.peers.delete(id)
  }
  reset() {
    this.stopMic()
    for (let id of [...this.peers.keys()]) this.close(id)
    this.state = null
    this.id = null
    this.mode = ''
    this.volumes.clear()
    this.keys = {}
  }
  ambience(map) {
    map = mapTheme(map)
    this.stopAmbience()
    const c = this.ctx
    if (!c) return
    const wind = c.createBuffer(1, c.sampleRate * 5, c.sampleRate)
    const seq = wind.getChannelData(0)
    let sample = 0
    for (let i = 0; i < seq.length; i++) {
      sample = sample * 0.984 + (Math.random() - 0.5) * 0.145
      seq[i] = sample * (0.72 + 0.23 * Math.sin((i / seq.length) * 2 * Math.PI))
    }
    const src = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      level = c.createGain()
    src.buffer = wind
    src.loop = true
    filter.type = 'bandpass'
    filter.frequency.value = [184, 410, 260][map]
    filter.Q.value = 0.64
    level.gain.value = [0.135, 0.18, 0.09][map]
    src.connect(filter).connect(level).connect(this.master)
    src.start()
    const hum = c.createOscillator(),
      g = c.createGain()
    hum.type = 'triangle'
    hum.frequency.value = [47, 74, 51][map]
    g.gain.value = map === 1 ? 0.018 : 0.008
    hum.connect(g).connect(this.master)
    hum.start()
    this.bed = [src, hum]
  }
  stopAmbience() {
    for (const node of this.bed || []) {
      node.stop()
      node.disconnect()
    }
    this.bed = null
    this.steps = new Map()
  }
  footsteps(s, cam) {
    if (!this.enabled || !this.steps) return
    for (let q of s.roster) {
      if (!q.pos || q.speed < 0.65 || q.airborne || q.c || s.now < (this.steps.get(q.id) || 0)) continue
      const d = Math.hypot(cam.x - q.pos[0], cam.y - q.pos[1] - 1.3, cam.z - q.pos[2])
      if (d > 12) continue
      let v = (q.id === s.me.id ? 0.055 : 0.12) / (1 + d * 0.35)
      this.noise(0.12, v, [1250, 2150, 830][mapTheme(s.settings.map)])
      this.tone(mapTheme(s.settings.map) === 1 ? 165 : 94, 0.12, v * 0.62, 37)
      this.steps.set(q.id, s.now + (q.speed > 5 ? 276 : 411))
    }
  }
  tone(hz, duration = 0.12, volume = 0.095, end = hz, delay = 0, type = 'sine') {
    let c = this.ctx
    if (!c || !this.enabled) return
    let node = c.createOscillator(),
      gain = c.createGain(),
      t = c.currentTime + delay
    node.type = type
    node.frequency.setValueAtTime(hz, t)
    node.frequency.exponentialRampToValueAtTime(Math.max(10, end), t + duration)
    gain.gain.setValueAtTime(volume, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    node.connect(gain).connect(this.master)
    node.start(t)
    node.stop(t + duration)
  }
  noise(duration, volume, hz) {
    let c = this.ctx
    if (!c || !this.enabled) return
    let buffer = this.noises.get(duration)
    if (!buffer) {
      buffer = c.createBuffer(1, Math.floor(duration * c.sampleRate), c.sampleRate)
      const a = buffer.getChannelData(0)
      for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 3
      this.noises.set(duration, buffer)
    }
    let src = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      g = c.createGain()
    src.buffer = buffer
    g.gain.value = volume
    filter.type = 'lowpass'
    filter.frequency.value = hz
    src.connect(filter).connect(g).connect(this.master)
    src.start()
  }
  chirp() {
    this.tone(1370, 0.075, 0.05, 1040)
    this.tone(930, 0.12, 0.035, 1210, 0.065)
  }
  async loadSamples() {
    const names = new Set([
      ...Object.values(classicShots).flat(),
      ...Object.values(classicReloads).flat(),
      ...extra,
    ])
    // Limit concurrent downloads on a cold Render instance.
    const queue = [...names]
    const worker = async () => {
      while (queue.length) {
        const name = queue.shift()
        try {
          const response = await fetch('/assets/audio/cs16/' + name + '.wav')
          if (!response.ok) continue
          const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer())
          this.samples.set(name, buffer)
        } catch {
          /* retain synthesized sound if decoding or delivery fails */
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
  }
  sample(name, volume = 0.65, delay = 0, spatial = null) {
    const c = this.ctx,
      buffer = this.samples?.get(name)
    if (!c || !buffer || !this.enabled) return false
    const src = c.createBufferSource(),
      g = c.createGain()
    src.buffer = buffer
    g.gain.value = volume
    if (spatial) {
      const pan = c.createPanner()
      pan.panningModel = 'HRTF'
      pan.distanceModel = 'inverse'
      pan.refDistance = 3
      pan.rolloffFactor = 1.1
      pan.positionX.value = spatial.x
      pan.positionY.value = spatial.y
      pan.positionZ.value = spatial.z
      src.connect(pan)
      if (spatial.blocked) {
        const low = c.createBiquadFilter()
        low.type = 'lowpass'
        low.frequency.value = 1250
        pan.connect(low).connect(g)
      } else pan.connect(g)
    } else src.connect(g)
    g.connect(this.master)
    src.start(c.currentTime + delay)
    return true
  }
  reload(kind, duration = 1.8) {
    const names = classicReloads[kind] || ['generic_reload']
    if (names[0] && this.samples?.has(names[0])) {
      names.forEach((name, i) =>
        this.sample(name, 0.43, i === 0 ? 0 : duration * (i === 1 ? 0.55 : 0.84)),
      )
    } else {
      this.noise(0.15, 0.15, 4800)
      this.tone(400, 0.13, 0.045, 160, 0.16)
    }
  }
  cue(kind, dist = 0, spatial = null) {
    const v = 1 / (1 + 0.13 * dist)
    const sounds = classicShots[kind]
    if (sounds) {
      const name = sounds[Math.floor(Math.random() * sounds.length)]
      const gain = kind === 'silenced_pistol' ? 0.37 : kind === 'tactical_knife' ? 0.52 : 0.73
      if (this.sample(name, gain * (spatial ? 1 : v), 0, spatial)) return
    }
    if (kind === 'test' || kind === 'radio') this.chirp()
    else if (kind === 'glass') this.noise(0.55, 0.38 * v, 12000)
    else if (kind === 'blast') {
      this.noise(1.65, 0.99 * v, 920)
      this.tone(127, 1.5, 0.95 * v, 18)
    } else if (kind === 'cry' || kind === 'alarm') {
      for (let i = 0; i < 6; i++) this.tone(420, 0.33, 0.26 * v, 1100, i * 0.31, 'sawtooth')
      if (kind === 'cry' && this.enabled && v > 0.24 && 'speechSynthesis' in window) {
        let u = new SpeechSynthesisUtterance('Get back!')
        u.volume = v
        u.rate = 1.5
        speechSynthesis.speak(u)
      }
    } else if (kind === 'reveal') {
      this.tone(230, 0.84, 0.23, 38)
      this.tone(280, 0.8, 0.17, 42, 0.18)
      this.tone(550, 0.6, 0.09, 130, 0.47)
    } else if (kind === 'hit') {
      this.tone(1570, 0.08, 0.11, 580)
      this.noise(0.08, 0.13, 2400)
    } else if (kind === 'tactical_knife' || kind === 'crowbar') this.noise(0.24, 0.34 * v, 750)
    else if (kind === 'silenced_pistol') {
      this.tone(400, 0.13, 0.25 * v, 68)
      this.noise(0.09, 0.23 * v, 1100)
    } else {
      this.noise(kind === 'shotgun' ? 0.43 : 0.29, 0.86 * v, 3300)
      this.tone(163, 0.24, 0.48 * v, 33)
    }
  }
  peer(id) {
    if (this.peers.has(id)) return this.peers.get(id)
    let c = this.ctx,
      pc = new RTCPeerConnection({ iceServers: this.iceServers }),
      out = c.createGain(),
      bus = c.createMediaStreamDestination()
    out.gain.value = 0
    this.mic.connect(out)
    out.connect(bus)
    pc.addTrack(bus.stream.getAudioTracks()[0], bus.stream)
    let p = {
      id,
      pc,
      out,
      bus,
      queue: [],
      gain: c.createGain(),
      eq: c.createBiquadFilter(),
      spatial: c.createPanner(),
      direct: c.createGain(),
      spatialMix: c.createGain(),
    }
    p.gain.gain.value = 0
    p.eq.type = 'lowpass'
    p.eq.frequency.value = 18000
    p.spatial.panningModel = 'HRTF'
    p.spatial.distanceModel = 'inverse'
    p.spatial.refDistance = 3
    p.spatial.maxDistance = 38
    p.spatial.rolloffFactor = 1.45
    p.eq.connect(p.direct).connect(p.gain)
    p.eq.connect(p.spatial).connect(p.spatialMix).connect(p.gain)
    p.gain.connect(this.master)
    pc.ontrack = (e) => {
      let stream = e.streams[0] || new MediaStream([e.track])
      p.source?.disconnect()
      if (p.audio) {
        p.audio.pause()
        p.audio.srcObject = null
      }
      p.audio = new Audio()
      p.audio.autoplay = true
      p.audio.playsInline = true
      p.audio.muted = true
      p.audio.srcObject = stream
      p.audio.play().catch(() => {})
      p.source = c.createMediaStreamSource(stream)
      p.source.connect(p.eq)
      if (c.state === 'suspended') c.resume?.().catch(() => {})
    }
    const signal = (signal) => this.send({ type: 'signal', to: id, signal })
    pc.onicecandidate = (e) => {
      if (e.candidate) signal({ candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        p.restarted = false
        p.relay = false
      } else if (pc.connectionState === 'failed') {
        p.relay = true
        if (this.id < id && !p.restarted) {
          p.restarted = true
          ;(async () => {
            pc.restartIce?.()
            await pc.setLocalDescription(await pc.createOffer({ iceRestart: true }))
            signal({ description: pc.localDescription })
          })().catch(() => this.note('Using server relay for voice chat.'))
        } else {
          this.note('Using server relay for voice chat.')
        }
      }
    }
    this.peers.set(id, p)
    if (this.id < id)
      (async () => {
        await pc.setLocalDescription(await pc.createOffer())
        signal({ description: pc.localDescription })
      })().catch(() => this.note('Could not open voice link.'))
    return p
  }
  async signal({ from, signal }) {
    if (!this.id || !window.RTCPeerConnection) return
    try {
      let p = this.peer(from),
        pc = p.pc
      if (signal.description) {
        await pc.setRemoteDescription(signal.description)
        if (signal.description.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer())
          this.send({ type: 'signal', to: from, signal: { description: pc.localDescription } })
        }
        for (let cand of p.queue) await pc.addIceCandidate(cand)
        p.queue = []
      } else if (signal.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate)
        else p.queue.push(signal.candidate)
      }
    } catch {
      this.note('Voice negotiation interrupted.')
    }
  }
  receiveRelay({ from, data, rate }) {
    if (!this.id || !this.enabled || !this.ctx || !data) return
    const p = this.peers.get(from)
    if (!p || p.pc.connectionState === 'connected') return
    if (this.ctx.state === 'suspended') this.ctx.resume?.().catch(() => {})
    const bin = atob(data)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const pcm = new Int16Array(bytes.buffer)
    if (!pcm.length) return
    const buf = this.ctx.createBuffer(1, pcm.length, rate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.connect(p.eq)
    const now = this.ctx.currentTime
    const start = Math.max(p.relayTime || now, now)
    src.start(start)
    p.relayTime = start + buf.duration
  }
  update(state, blocked) {
    this.state = state
    this.blocked = blocked
    if (!this.id || !window.RTCPeerConnection) return
    let ids = state.roster.filter((q) => !q.bot && q.id !== this.id).map((q) => q.id)
    for (let id of ids) this.peer(id)
    for (let id of this.peers.keys()) if (!ids.includes(id)) this.close(id)
    this.route()
  }
  route() {
    const s = this.state
    if (!s || !this.id) return
    let c = this.ctx,
      now = performance.now(),
      me = s.me,
      lobby = s.phase === 'lobby' || s.phase === 'post'
    if (this.stream) {
      this.an.getFloatTimeDomainData(this.data)
      let total = 0
      for (let x of this.data) total += x * x
      this.level = Math.sqrt(total / this.data.length)
      if (this.level > this.threshold) this.hold = now + 280
    }
    let meter = document.getElementById('meter')
    if (meter) meter.value = Math.min(1, this.level * 5)
    let radio = this.keys.v && me.alive && traitor(me.role) && !lobby
    const mode = !this.stream
      ? ''
      : radio
        ? 'radio'
        : this.keys.t || (this.open && now < this.hold)
          ? 'talk'
          : ''
    if (mode !== this.mode || now > (this.resend || 0)) {
      if (mode !== this.mode && (mode === 'radio' || this.mode === 'radio')) this.chirp()
      this.mode = mode
      this.resend = now + 900
      this.send({ type: 'voice', mode })
      document.querySelector('#transmit').textContent =
        mode === 'radio'
          ? 'V   •   TRAITOR RADIO'
          : mode
            ? me.alive || lobby
              ? 'MIC   •   LIVE'
              : 'MIC   •   SPECTATORS'
            : ''
    }
    let self = s.roster.find((q) => q.id === this.id)
    for (let [id, p] of this.peers) {
      let other = s.roster.find((q) => q.id === id)
      if (!other) {
        p.out.gain.value = 0
        p.gain.gain.value = 0
        continue
      }
      const same = lobby || !!other.pos === !!me.alive,
        allowed = same && mode && (mode !== 'radio' || me.radio?.includes(id))
      p.out.gain.value = allowed ? 1 : 0
      let remoteRadio = other.voice === 'radio',
        global = remoteRadio || s.settings.global || !me.alive || lobby
      if (remoteRadio !== p.radio && remoteRadio) this.chirp()
      p.radio = remoteRadio
      let audible = same && other.voice && (!remoteRadio || me.radio?.includes(id)),
        distance = 0
      if (audible && c.state === 'suspended') c.resume?.().catch(() => {})
      if (!audible && p.listening === false) continue
      p.listening = !!audible
      if (audible && !global && self?.pos && other.pos) {
        let [x, y, z] = other.pos.map((v, i) => v - self.pos[i]),
          yaw = self.yaw
        distance = Math.hypot(x, y, z)
        p.spatial.positionX.value = x * Math.cos(yaw) - z * Math.sin(yaw)
        let depth = x * Math.sin(yaw) + z * Math.cos(yaw),
          pitch = self.pitch || 0
        p.spatial.positionY.value = y * Math.cos(pitch) + depth * Math.sin(pitch)
        p.spatial.positionZ.value = depth * Math.cos(pitch) - y * Math.sin(pitch)
        if (now > (p.lastLOS || 0)) {
          p.wall = this.blocked?.(self.pos, other.pos)
          p.lastLOS = now + 165
        }
      }
      p.eq.type = remoteRadio ? 'bandpass' : 'lowpass'
      p.eq.Q.value = remoteRadio ? 1.25 : 0.6
      p.eq.frequency.value = remoteRadio ? 1600 : !global && p.wall ? 780 : 19000
      p.direct.gain.value = global ? 1 : 0
      p.spatialMix.gain.value = global ? 0 : 1
      p.gain.gain.setTargetAtTime(
        audible && (global || distance < 38) ? (this.volumes.get(id) ?? 1) : 0,
        c.currentTime,
        0.014,
      )
    }
  }
}

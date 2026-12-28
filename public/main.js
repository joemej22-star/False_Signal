import { loadImported } from './imported-world.js'
import { decodeFrame } from './frames.js'
import { scope, zoomable, isCursorWarp } from './handling.js'
import { icon } from './icons.js'
import { Comms } from './audio.js'
import {
  training,
  areas,
  maps,
  roles,
  hats,
  colors,
  emotes,
  label,
  gear,
  guns,
  shops,
  traitor,
  calls,
  fmt,
  clamp,
  mutations,
} from './rules.js'
import { View, locker, loadAssets } from './view.js'
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)]
const hidden = (e, b) => ($(e).hidden = !!b)
const safe = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const action = (name, text, cls = 'chip') =>
  '<button class="' + cls + '" data-action="' + name + '">' + text + '</button>'
const row = (left, right) => '<div class="spread"><span>' + left + '</span>' + right + '</div>'
const tag = (s) => '<span class="tag">' + s + '</span>'
const options = (list, v) =>
  list
    .map(
      (x, i) => '<option value="' + i + '" ' + (i === v ? 'selected' : '') + '>' + safe(x) + '</option>',
    )
    .join('')
const img = (role) =>
  '<img alt="" src="/assets/ui/icon_' + (role === 'Glitch' ? 'innocent' : role.toLowerCase()) + '.png">'
const check = (id, v) =>
  '<input aria-label="' + id + '" type="checkbox" id="' + id + '" ' + (v ? 'checked' : '') + '>'
const slider = (id, v, min, max, step = 1) =>
  '<input aria-label="' +
  id +
  '" type="range" id="' +
  id +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" value="' +
  v +
  '">'
const controlRows = [
  ['Move / sprint', 'W A S D · Shift'],
  ['Jump / crouch', 'Space · Ctrl'],
  ['Lean left / right', 'Q · E'],
  ['Interact / search / pick up', 'E'],
  ['Aim / fire / reload', 'RMB · LMB · R'],
  ['Choose gear', '0–9 · Wheel'],
  ['Magneto-stick', '0'],
  ['Carry or throw / rotate / drop', 'LMB · R · RMB'],
  ['Toggle flashlight', 'F'],
  ['Equipment shop', 'C'],
  ['Radio wheel / text chat', 'Z · Enter'],
  ['Talk / traitor radio', 'T · V'],
  ['Scoreboard / kill taunt', 'Tab · G'],
  ['Free flight / follow / traitor view', '1 · 2 · 3'],
  ['Cycle target / possess prop', 'Click · E'],
  ['Haunt / release', 'Space · E'],
  ['Performance display', 'F3'],
  ['Pause menu', 'Esc'],
]
const controls = () =>
  '<div class="split">' +
  [controlRows.slice(0, 9), controlRows.slice(9)]
    .map(
      (a) =>
        '<div class="col">' +
        a.map(([name, key]) => row(name, '<kbd>' + key + '</kbd>')).join('') +
        '</div>',
    )
    .join('') +
  '</div>'
const roleCards = () =>
  '<div class="split">' +
  Object.entries(roles)
    .map(
      ([k, [c, d]]) =>
        '<div class="role">' +
        img(k) +
        '<div><h4 style="color:' +
        c +
        '">' +
        k +
        '</h4><p>' +
        d +
        '</p></div></div>',
    )
    .join('') +
  '</div>'
const randomName = () =>
  ['Wraith', 'Harbor', 'Delta', 'Raven', 'Lynx', 'Cinder', 'Slate', 'Jackal', 'Vector', 'Mantis'][
    Math.floor(Math.random() * 10)
  ] +
  '_' +
  (10 + Math.floor(Math.random() * 90))
let profile = {
  name: randomName(),
  color: colors[0],
  hat: 0,
  emote: 0,
  quality: 'Balanced',
  sens: 1,
  aimSens: 0.72,
  rawMouse: true,
  fov: 78,
  adaptive: true,
  motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.8,
  stats: false,
  threshold: 0.04,
  sound: true,
  open: false,
}
try {
  Object.assign(profile, JSON.parse(localStorage.getItem('signal.profile') || '{}'))
} catch {}
const save = () => localStorage.setItem('signal.profile', JSON.stringify(profile))
$('#name').value = profile.name
for (let el of $$('[data-i]')) el.outerHTML = icon(el.dataset.i)
for (let i = 0; i < 29; i++) {
  let e = document.createElement('span')
  e.style.cssText =
    'left:' +
    (23 + Math.random() * 77) +
    '%;top:' +
    (Math.random() * 95 + 8) +
    '%;animation-delay:-' +
    Math.random() * 10 +
    's;animation-duration:' +
    (5 + Math.random() * 7) +
    's'
  $('#embers').append(e)
}
let ws,
  state,
  view,
  dialog = '',
  section = 'play',
  stopPreview,
  toastTimer,
  previewToken = 0,
  roomMode = '',
  loadingMap = null,
  roomKey = '',
  waiting = false,
  inGame = false,
  hosted = false,
  rosterHash = '',
  controlsHash = '',
  lastInput = 0,
  held = {},
  firing = false,
  zoom = false,
  radial = 0,
  revealTimer,
  deviceList = [],
  chatTimer = 0,
  nextShot = 0,
  shotId = 0,
  inputId = 0,
  pendingSlot = -1,
  pendingAt = 0,
  tapTimer,
  lastYaw = 0,
  lastPitch = 0,
  resyncing = false,
  lastTick = 0,
  lastHp = 0,
  renderFailed = false
const predictedShots = new Map()
const canvas = $('#game'),
  audio = new Comms(send, note)
audio.open = profile.open
audio.threshold = profile.threshold
audio.enabled = profile.sound
$('[data-action=sound]').innerHTML = icon(profile.sound ? 'sound' : 'muted')
function note(text) {
  let b = $('#toast')
  b.textContent = text
  b.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => b.classList.remove('show'), 3000)
}
function send(m) {
  if (ws?.readyState === 1) {
    ws.send(JSON.stringify(m))
    return true
  }
  return false
}
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws')
  ws.onopen = () => {
    $('#status').className = 'on'
    $('#status').innerHTML = '<b></b> Server online'
  }
  ws.onclose = () => {
    $('#status').className = ''
    $('#status').innerHTML = '<b></b> Offline'
    if (state) {
      reset()
      note('Lost connection. Returning to the menu.')
    }
    waiting = false
    setTimeout(connect, 1600)
  }
  ws.onmessage = ({ data }) => {
    let m = JSON.parse(data)
    if (m.type === 'joined') {
      waiting = false
      audio.setup(m.id, m.iceServers)
      roomKey = m.code
      history.replaceState(null, '', '?room=' + m.code)
      close(false)
      stopPreview?.()
      loadAssets().catch(() => {})
      rosterHash = controlsHash = ''
    } else if (m.type === 'state' || m.type === 'delta') {
      const next = decodeFrame(state, m)
      if (next) {
        resyncing = false
        update(next)
      } else if (!resyncing) resyncing = send({ type: 'resync' })
    } else if (m.type === 'signal') audio.signal(m)
    else if (m.type === 'voiceData') audio.receiveRelay(m)
    else if (m.type === 'left') reset()
    else if (m.type === 'toast' || m.type === 'error') {
      waiting = false
      note(m.text)
    } else if (m.type === 'chat') chat(m)
    else if (m.type === 'evidence') evidence(m.details)
    else if (m.type === 'wires') wires(m)
    else if (m.type === 'camera' && view) view.cameraFeed = 0
    else if (m.type === 'hurt' && view) {
      let q = $('#hurt'),
        v = view.cam.position
      let a = m.from ? Math.atan2(m.from[0] - v.x, v.z - m.from[2]) + view.yaw : 0
      q.style.transform = 'translate(-50%,-50%) rotate(' + a + 'rad)'
      q.animate([{ opacity: 1 }, { opacity: 0 }], 550)
    } else if (m.type === 'hit') {
      audio.cue('hit')
      const hit = $('#hit')
      hit.style.color = m.headshot ? '#ffbf6f' : '#fff'
      hit.animate(
        [
          { opacity: 1, scale: m.headshot ? 1.36 : 1.1 },
          { opacity: 0, scale: 0.88 },
        ],
        { duration: 220, easing: 'ease-out' },
      )
    } else if ((m.type === 'shot' || m.type === 'fx') && view && inGame) {
      const own = m.id === state.me.id,
        predicted = own && m.type === 'shot' && predictedShots.delete(m.shot)
      if (!predicted) {
        const v = view.cam.position,
          p = m.origin || m.pos
        const d = Math.hypot(p[0] - v.x, p[1] - v.y, p[2] - v.z)
        const local = view.cam.worldToLocal(v.clone().fromArray(p))
        local.blocked = d > 3 && view.occluded(v, v.clone().fromArray(p))
        audio.cue(m.weapon || m.effect, d, own ? null : local)
      }
      view.event(m, predicted)
    }
  }
}
function reset() {
  state = null
  audio.reset()
  waiting = false
  inGame = false
  roomKey = ''
  stopPlay()
  close(false)
  deviceList = []
  history.replaceState(null, '', location.pathname)
  hidden('#menu', false)
  hidden('#lobby', true)
  hidden('#feed', true)
  $('#feed').innerHTML = ''
  navigate('play')
}
function connectRoom(type) {
  if (waiting) return
  let code = $('#code')?.value.trim().toUpperCase() || ''
  if (type === 'join' && !/^[A-Z0-9]{5}$/.test(code)) return note('Enter a five-character room code.')
  profile.name =
    $('#name')
      .value.replace(/[^a-zA-Z0-9 _.\-]/g, '')
      .trim()
      .slice(0, 18) || randomName()
  $('#name').value = profile.name
  save()
  if (
    !send({
      type,
      code,
      name: profile.name,
      hat: profile.hat,
      color: profile.color,
      emote: profile.emote,
      frames: 1,
    })
  )
    return note('Waiting for the server. Try again in a moment.')
  waiting = true
  audio.init()
}
function navigate(page) {
  if (state) return
  stopPreview?.()
  stopPreview = null
  previewToken++
  section = page
  for (let n of $$('nav button')) n.classList.toggle('selected', n.dataset.action === page)
  hidden('#home', page !== 'play')
  hidden('#sub', page === 'play')
  $('#sub').innerHTML = ''
  if (page === 'locker') {
    $('#sub').innerHTML =
      '<div class="panel col"><div class="spread"><h2>Locker</h2>' +
      action('play', icon('close'), 'square') +
      '</div><div class="split"><div><canvas id="model"></canvas><div style="text-align:center">' +
      tag('Drag to rotate') +
      '</div></div><div class="col"><label>Outfit tint</label><div class="row wrap">' +
      colors
        .map(
          (c, i) =>
            '<button title="Tint ' +
            (i + 1) +
            '" data-action="tint:' +
            i +
            '" style="background:' +
            c +
            '" class="swatch ' +
            (c === profile.color ? 'on' : '') +
            '"></button>',
        )
        .join('') +
      '</div><hr><label>Headgear</label><div class="row wrap">' +
      hats.map((h, i) => action('hat:' + i, h, 'chip ' + (i === profile.hat ? 'on' : ''))).join('') +
      '</div><hr><label for="emote">Kill taunt & victory</label><select id="emote">' +
      options(emotes, profile.emote) +
      '</select>' +
      action('play', icon('check') + ' Done', 'primary') +
      '</div></div></div>'
    const n = previewToken
    loadAssets().then(() => {
      if (n === previewToken && $('#model'))
        try {
          stopPreview = locker($('#model'), profile)
        } catch {
          note('Enable WebGL 2 for the 3D preview.')
        }
    })
  } else if (page === 'manual') manual('roles')
}
function manual(tab) {
  let items = { roles: 'Roles', controls: 'Controls', maps: 'Maps', play: 'How to play' }
  let content =
    tab === 'roles'
      ? roleCards()
      : tab === 'controls'
        ? controls()
        : tab === 'maps'
          ? maps
              .map(
                (m, i) =>
                  '<div class="role"><div><h3>' +
                  m +
                  '</h3><p>' +
                  ([
                    'Search the library and the watchtower east of the courtyard. Take either side staircase down to find the tester. The foyer floor can open.',
                    'Look for the blue core in the middle of the compound. Keep an eye on the blast doors. Take the upper catwalks to bypass the gas.',
                    'Cross the wooden bridge for a rune test on the north altar. Both stone galleries lead to higher ground. The crypt is accessible from either flank.',
                  ][i] ??
                    'Imported layout with a tester, secured Traitor room, gas trap, scattered equipment and movable props.') +
                  '</p></div></div>',
              )
              .join('') +
            '<p>Traitors can open secured panels and operate traps. The original three maps feature concealed passages and vents. Imported maps include a secured operations room with CCTV and a localized gas trap.</p>'
          : '<div class="col"><p>Start with a private room. Invite friends or leave smart bots on. Loot weapons during preparation. Your secret assignment arrives when the clock starts.</p><p>Survive the timer or eliminate the other team. Check bodies with E, compare witnesses, and question suspicious callouts over voice. The tester reports the person using it. A sabotaged tester can lie.</p><p>Use C for role equipment. Death unlocks free flight, player cameras and ghost possession. Keep the mystery alive by talking only with other spectators. Review the evidence and the kill timeline after each match.</p><p>Special roles enter the pool with five or more participants. Friendly kills reduce karma. Enable damage scaling to penalize repeat offenders.</p></div>'
  $('#sub').innerHTML =
    '<div class="panel col"><div class="spread"><h2>Field manual</h2>' +
    action('play', icon('close'), 'square') +
    '</div><div class="row wrap">' +
    Object.entries(items)
      .map(([k, v]) => action('manual:' + k, v, 'chip ' + (tab === k ? 'on' : '')))
      .join('') +
    '</div>' +
    content +
    '</div>'
}
function release() {
  firing = zoom = false
  held = {}
  clearTimeout(tapTimer)
  audio.keys = {}
  audio.route()
  if (inGame && state) transmit()
}
function modal(id, title, body, wide = false, locked = false) {
  dialog = id
  release()
  if (document.pointerLockElement) document.exitPointerLock()
  hidden('#overlay', false)
  $('#dialog').className = wide ? 'wide' : ''
  $('#dialog').innerHTML =
    '<div class="spread"><h3>' +
    title +
    '</h3>' +
    (locked ? '' : action('close', icon('close'), 'square')) +
    '</div>' +
    body
  $('#dialog').scrollTop = 0
}
function close(capture = true) {
  if (dialog === 'inspect') {
    previewToken++
    stopPreview?.()
    stopPreview = null
  }
  dialog = ''
  hidden('#overlay', true)
  $('#dialog').innerHTML = ''
  if (capture && inGame && state?.phase !== 'post') lock()
}
function join(code = '') {
  modal(
    'join',
    'Join a room',
    '<p>Enter the five-character code from your host.</p><input class="code" id="code" placeholder="XK92P" maxlength="5" autocomplete="off" value="' +
      safe(code) +
      '">' +
      action('submitJoin', icon('join') + ' Join game', 'primary'),
  )
  $('#code').focus()
}
function micControls() {
  return (
    '<div class="col">' +
    row(
      '<strong>Microphone</strong>',
      action('enableMic', audio.stream ? 'Disconnect mic' : 'Enable mic', 'chip'),
    ) +
    '<select aria-label="Input device" id="device" style="width:100%;max-width:none"><option value="">Default microphone</option>' +
    deviceList
      .map(
        (d, i) =>
          '<option value="' +
          safe(d.deviceId) +
          '" ' +
          (audio.stream?.getAudioTracks()[0]?.getSettings().deviceId === d.deviceId ? 'selected' : '') +
          '>' +
          safe(d.label || 'Mic ' + (i + 1)) +
          '</option>',
      )
      .join('') +
    '</select><meter id="meter" min="0" max="1" value="0"></meter>' +
    row('Open mic', check('open', profile.open)) +
    row('Voice threshold', slider('threshold', profile.threshold, 0.001, 0.15, 0.001)) +
    '<p class="sm">Hold T to speak. Hold V for traitor radio. Browser voice is peer-to-peer. Use private rooms with people you trust.</p></div>'
  )
}
function readout(id) {
  if (id === 'fov') return profile[id] + '°'
  if (id === 'sens') return profile[id].toFixed(2) + '×'
  return Math.round(profile[id] * 100) + '%'
}
function settings() {
  const bar = (name, id, min, max, step) =>
    row(
      name + ' <output id="read-' + id + '">' + readout(id) + '</output>',
      slider(id, profile[id], min, max, step),
    )
  const match = state && state.phase !== 'lobby'
  modal(
    'settings',
    'Settings',
    '<div class="split tuning"><div class="col"><h4>Handling</h4>' +
      bar('Mouse speed', 'sens', 0.2, 3, 0.05) +
      bar('Aim speed', 'aimSens', 0.2, 1, 0.01) +
      bar('Field of view', 'fov', 65, 100, 1) +
      bar('Weapon motion', 'motion', 0, 1, 0.05) +
      row('Raw mouse input', check('rawMouse', profile.rawMouse)) +
      '<p class="sm">Hold right click to aim. Raw input bypasses mouse acceleration where supported.</p></div>' +
      '<div class="col"><h4>Display & sound</h4>' +
      row(
        'Graphics',
        '<select id="quality">' +
          ['Performance', 'Balanced', 'Ultra']
            .map((q) => '<option ' + (q === profile.quality ? 'selected' : '') + '>' + q + '</option>')
            .join('') +
          '</select>',
      ) +
      row('Adaptive resolution', check('adaptive', profile.adaptive)) +
      row('Performance display · F3', check('statsToggle', profile.stats)) +
      row('Sound', check('sound', profile.sound)) +
      '<p class="sm">Adaptive resolution adjusts 3D detail as frame rate changes. Ultra adds ambient occlusion and bloom.</p></div></div>' +
      (match ? '<hr>' + micControls() : '') +
      action('close', 'Done', 'primary'),
    true,
  )
}
function roster(p, score = false) {
  let me = p.id === state.me.id,
    vol = audio.volumes.get(p.id) ?? 1
  return (
    '<div class="row rosterRow ' +
    (p.voice ? 'speaking' : '') +
    '"><button title="Preview outfit" class="avatar" ' +
    (score ? 'disabled' : 'data-action="inspect:' + p.id + '"') +
    ' style="background:' +
    safe(p.color) +
    '">' +
    icon(p.bot ? 'bot' : 'person') +
    '</button><div class="grow"><strong>' +
    safe(p.name) +
    '</strong> ' +
    (me ? tag('You') : '') +
    (p.id === state.host ? ' ' + icon('crown', 'crown') : '') +
    '<div class="sm" style="color:#abb8c6">' +
    (score
      ? (p.role ? '<b style="color:' + roles[p.role][0] + '">' + p.role + '</b> · ' : '') +
        p.state +
        ' · ' +
        p.karma +
        ' karma'
      : hats[p.hat]) +
    '</div></div>' +
    (score && !me && !p.bot
      ? '<button aria-label="Mute" class="bare" data-action="mute:' +
        p.id +
        '">' +
        icon(vol ? 'sound' : 'muted') +
        '</button>' +
        slider('volume-' + p.id, vol, 0, 1.5, 0.05)
      : '') +
    (p.bot ? tag('AI') : icon('mic', 'mic') + ' ' + tag(p.ping + ' ms')) +
    '</div>'
  )
}
function lobby() {
  const s = state,
    host = s.host === s.me.id,
    m = s.settings
  if (roomMode !== 'lobby' || hosted !== host) {
    roomMode = 'lobby'
    hosted = host
    rosterHash = controlsHash = ''
    $('#lobby').innerHTML =
      '<div class="col"><div class="spread"><div class="row"><img width="36" src="/signal.svg"><h3>Private lobby</h3></div><div class="row">' +
      action('settings', icon('gear'), 'square') +
      action('leave', 'Leave room') +
      '</div></div><div class="split"><div class="panel col"><div class="spread"><div><label>Room code</label><div class="codeText">' +
      s.code +
      '</div></div>' +
      action('copy', icon('copy') + ' Copy invite link', 'secondary') +
      '</div><hr><div class="spread"><h3 id="count"></h3>' +
      tag(host ? 'Host' : 'Guest') +
      '</div><div id="roster"></div><div id="micro">' +
      micControls() +
      '</div></div><div class="panel col"><div class="spread"><h3>Match settings</h3>' +
      tag(host ? 'Host controls' : 'Host controlled') +
      '</div><div id="settingsList"></div>' +
      (host
        ? action('start', icon('play') + ' Start game', 'primary big')
        : '<p>Waiting for the host to start.</p>') +
      '</div></div></div>'
  }
  let rh = JSON.stringify(s.roster)
  if (rh !== rosterHash) {
    rosterHash = rh
    $('#roster').innerHTML = s.roster.map((p) => roster(p)).join('')
  }
  $('#count').textContent = 'Players   ' + s.roster.length + ' / ' + m.max
  const solo = host && s.roster.filter((p) => !p.bot).length === 1 && m.bots
  if (m.map >= 3) loadImported(m.map).catch(() => {})
  const key = JSON.stringify(m) + solo
  if (
    key === controlsHash ||
    ($('#settingsList').contains(document.activeElement) &&
      document.activeElement.matches('input[type=range]'))
  )
    return
  controlsHash = key
  const toggle = (k, name) => row(name, check('set-' + k, m[k]))
  const range = (k, name, min, max, unit) =>
    row(
      name,
      '<span class="row"><b id="v-' +
        k +
        '">' +
        m[k] +
        unit +
        '</b>' +
        slider('set-' + k, m[k], min, max) +
        '</span>',
    )
  $('#settingsList').innerHTML =
    row('Map', '<select id="set-map">' + options(maps, m.map) + '</select>') +
    '<div class="tag">' +
    areas[m.map] +
    '</div><hr>' +
    range('max', 'Max players', 4, 16, '') +
    range('minutes', 'Round time', 3, 10, 'm') +
    range('prep', 'Preparation', 15, 45, 's') +
    range('ratio', 'Traitor ratio', 15, 40, '%') +
    range('detective', 'Detective minimum', 3, 16, '') +
    '<hr>' +
    toggle('special', 'Special roles pack') +
    toggle('mutators', 'Random round mutators') +
    toggle('karma', 'Karma damage scaling') +
    toggle('global', 'Global voice') +
    toggle('bots', 'Add smart AI bots') +
    (m.bots ? range('fillTo', 'Fill room to', 4, m.max, '') : '') +
    (solo
      ? row(
          'Solo practice role',
          '<select id="set-soloRole">' +
            options(m.special ? training : training.slice(0, 4), m.soloRole) +
            '</select>',
        )
      : '')
  if (!host) for (let n of $$('#settingsList input,#settingsList select')) n.disabled = true
}
function startPlay(s, imported = null) {
  roomMode = 'playing'
  hidden('#backdrop', true)
  predictedShots.clear()
  pendingSlot = -1
  nextShot = 0
  writes.clear()
  lastInventory = ''
  lastReload = 0
  hidden('#reload', true)
  hidden('#lobby', true)
  $('#lobby').replaceChildren()
  hidden('#menu', true)
  hidden('#game', false)
  hidden('#hud', false)
  close(false)
  release()
  $('#reveal').innerHTML = ''
  try {
    view ??= new View(canvas, profile.quality)
    view.begin(s, profile.quality, profile, imported)
    audio.ambience(s.settings.map)
    inGame = true
  } catch (e) {
    console.error(e)
    renderFailed = true
    modal(
      'failed',
      'Graphics unavailable',
      '<p>WebGL 2 could not start. Enable hardware acceleration or try a different browser.</p>' +
        action('leave', 'Return to menu', 'primary'),
      false,
      true,
    )
  }
}
function stopPlay() {
  inGame = false
  loadingMap = null
  roomMode = ''
  renderFailed = false
  release()
  if (document.pointerLockElement) document.exitPointerLock()
  audio.stopAmbience()
  view?.disposeWorld()
  hidden('#backdrop', false)
  hidden('#game', true)
  hidden('#hud', true)
  hidden('#chat', true)
  close(false)
  clearTimeout(revealTimer)
}
function update(s) {
  let last = state
  state = s
  if (!last) hidden('#menu', true)
  if (s.phase === 'lobby') {
    if (inGame || renderFailed || loadingMap) stopPlay()
    hidden('#lobby', false)
    lobby()
  } else {
    if (!inGame && !renderFailed && s.settings.map >= 3) {
      if (!loadingMap) {
        const token = (loadingMap = { code: s.code, round: s.round, map: s.settings.map })
        note('Loading ' + maps[token.map] + '…')
        loadImported(token.map)
          .then((imported) => {
            if (
              loadingMap !== token ||
              state?.code !== token.code ||
              state.round !== token.round ||
              state.phase === 'lobby'
            )
              return
            loadingMap = null
            startPlay(state, imported)
            if (!inGame) return
            if (state.phase === 'post') {
              view.draw(keys(), false)
              post()
            } else {
              hud(state)
              if (state.me.role && state.me.alive) reveal(state.me.role)
            }
          })
          .catch((e) => {
            if (loadingMap !== token) return
            loadingMap = null
            renderFailed = true
            modal(
              'failed',
              'Map unavailable',
              '<p>The level could not be downloaded. Please reconnect to the room.</p>' +
                action('leave', 'Leave room', 'primary'),
              false,
              true,
            )
            console.error(e)
          })
      }
      return
    }
    if (!inGame && !renderFailed) startPlay(s)
    else if (inGame) view.sync(s)
    if (!inGame) return
    if (pendingSlot === s.me.slot || performance.now() - pendingAt > 450) pendingSlot = -1
    if (s.me.slot !== last?.me?.slot || s.me.inv[s.me.slot] !== last?.me?.inv?.[last?.me?.slot]) {
      zoom = firing = false
      clearTimeout(tapTimer)
    }
    if (s.phase === 'post') {
      if (last?.phase !== 'post') {
        view.draw(keys(), false)
        post()
      }
      let timer = $('#postTime')
      if (timer) timer.textContent = 'Lobby in ' + Math.ceil((s.end - s.now) / 1000) + 's'
    } else {
      if (s.me.role && s.me.role !== last?.me?.role && s.me.alive) reveal(s.me.role)
      if (!s.me.alive && last?.me?.alive) {
        predictedShots.clear()
        nextShot = 0
        release()
        close(false)
        $('#reveal').innerHTML = ''
        note('Eliminated. You can now spectate or haunt a prop.')
      }
      if (s.me.reload > 0 && !last?.me?.reload) {
        audio.reload(s.me.inv[s.me.slot], Math.max(0.1, (s.me.reload - s.now) / 1000))
      }
      audio.footsteps(s, view.cam.position)
      hud(s)
    }
  }
  audio.update(s, (a, b) => inGame && view.blocked(a, b))
}
function reveal(role) {
  const [color, desc] = roles[role]
  audio.cue('reveal')
  let el = $('#reveal')
  el.style.color = color
  el.innerHTML = img(role) + '<div><h2>' + role + '</h2><p>' + desc + '</p></div>'
  clearTimeout(revealTimer)
  revealTimer = setTimeout(() => (el.innerHTML = ''), 3450)
}
const writes = new Map()
let lastInventory = '',
  lastReload = 0
function write(id, value, html = false) {
  if (writes.get(id) === value) return
  writes.set(id, value)
  document.getElementById(id)[html ? 'innerHTML' : 'textContent'] = value
}
function hud(s) {
  const p = s.me,
    id = p.inv[p.slot],
    r = p.role
  write(
    'timer',
    (s.phase === 'prep' ? 'PREP   ' : '') + fmt(Math.max(0, Math.ceil((s.end - s.now) / 1000))),
  )
  write(
    'objective',
    s.tested
      ? 'TEST · ' + s.tested.name + '  /  ' + (s.tested.red ? 'RED' : 'GREEN')
      : s.trap
        ? 'TRAP ACTIVE'
        : p.boom
          ? 'BLAST IMMINENT'
          : p.warp
            ? 'WARP CHARGING'
            : s.mod || (s.phase === 'prep' ? 'Scavenge weapons · E to pick up' : ''),
  )
  const identity =
    (p.alive && r ? img(r) : '') +
    '<div><h3>' +
    (!p.alive ? ['Free flight', 'Following', 'Traitor view'][view.viewMode] : r || 'Preparing') +
    '</h3>' +
    tag(p.alive && p.credits ? p.credits + ' credits  /  C  Shop' : maps[s.settings.map]) +
    '</div>'
  if (writes.get('identity') !== identity) {
    $('#identity').style.color = p.alive && r ? roles[r][0] : '#f5f8fc'
    write('identity', identity, true)
  }
  const low = p.alive && p.hp <= 30,
    capacity = guns[id]?.[3]
  const hp = p.alive ? p.hp : p.ect
  write('hp', hp)
  write('unit', p.alive ? 'HP' : 'Ectoplasm')
  write('ammo', p.alive && capacity ? p.ammo + ' / ' + capacity : '')
  const setBar = (selector, value) => {
    if (writes.get(selector) !== value) {
      $(selector).style.transform = 'scaleX(' + value / 100 + ')'
      writes.set(selector, value)
    }
  }
  setBar('#life', hp)
  setBar('#stamina', p.alive ? p.stamina : 0)
  const mode = !p.alive ? 'ghost' : low ? 'low' : ''
  if (writes.get('mode') !== mode) {
    $('#health').className = mode
    $('#vignette').classList.toggle('low', low)
    writes.set('mode', mode)
  }
  const reloading = p.alive && p.reload > s.now ? p.reload : 0
  if (lastReload !== reloading) {
    const reload = $('#reload')
    reload.hidden = !reloading
    if (reloading)
      reload.firstElementChild.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration: reloading - s.now,
        fill: 'forwards',
      })
    lastReload = reloading
  }
  const inventory = p.alive ? p.inv.join('|') : ''
  if (inventory !== lastInventory || writes.get('slot') !== p.slot) {
    lastInventory = inventory
    writes.set('slot', p.slot)
    write(
      'inv',
      p.alive
        ? p.inv
            .map(
              (item, i) =>
                '<span class="' +
                (i === p.slot ? 'active' : '') +
                '"><small>' +
                (i < 10 ? i : '•') +
                '</small>' +
                label(item) +
                '</span>',
            )
            .join('')
        : '',
      true,
    )
  }
  write(
    'hint',
    p.alive
      ? (p.taunt > s.now ? 'G  Taunt   ·   ' : '') +
          'E  Use    F  Light    Z  Radio    T  Talk    Tab  Roster    Esc  Menu'
      : '1  Fly    2  Follow    3  Traitor view    Click  Cycle    E  Possess    Space  Hop',
  )
  if (p.hp <= 30 && p.alive && s.now - lastHp > 943) {
    lastHp = s.now
    audio.tone(81, 0.2, 0.14, 33)
    audio.tone(72, 0.22, 0.12, 29, 0.17)
  }
  if (s.now - lastTick > 990) {
    lastTick = s.now
    for (let b of s.devices)
      if (b.type === 'bomb' && Math.hypot(view.cam.position.x - b.x, view.cam.position.z - b.z) < 11)
        audio.tone(967, 0.06, 0.065, 917)
  }
  if (dialog === 'wires' && !s.devices.some((b) => b.id === Number($('#dialog').dataset.bomb)))
    close(false)
  if (dialog === 'board' && !$('#dialog').contains(document.activeElement))
    write('scores', s.roster.map((q) => roster(q, true)).join(''), true)
}
function pause() {
  if (!inGame || state.phase === 'post') return
  modal(
    'pause',
    'Match menu',
    action('close', 'Resume', 'primary') +
      action('controls', 'Controls') +
      action('settings', 'Settings & voice') +
      action('board', 'Scoreboard') +
      (state.host === state.me.id ? action('toLobby', 'End match for everyone') : '') +
      action('leave', 'Leave room') +
      '<p class="sm">The round continues while this menu is open.</p>',
  )
}
function board() {
  writes.delete('scores')
  modal(
    'board',
    'Scoreboard',
    '<div id="scores">' + state.roster.map((q) => roster(q, true)).join('') + '</div>',
    true,
  )
}
function shop() {
  const p = state.me,
    items = traitor(p.role) ? shops.red : p.role === 'Detective' ? shops.blue : null
  if (!items || !p.alive) return note('Only detectives and traitors can buy equipment.')
  modal(
    'shop',
    'Equipment   /   ' + p.credits + ' credits',
    '<div class="shop">' +
      items
        .map(
          (id) =>
            '<button data-action="buy:' +
            id +
            '" ' +
            (p.inv.includes(id) ||
            p.credits < 1 ||
            (id === 'newton_launcher' && state.mod === mutations[3])
              ? 'disabled'
              : '') +
            '>' +
            icon(id === 'health_station' ? 'cross' : id) +
            '<div><strong>' +
            label(id) +
            ' · ' +
            (p.inv.includes(id) ? 'Owned' : '1 CR') +
            '</strong><small>' +
            gear[id][1] +
            '</small></div></button>',
        )
        .join('') +
      '</div>' +
      (traitor(p.role)
        ? row(
            'C4 fuse · seconds',
            '<select id="fuse">' +
              [45, 60, 75, 90, 105, 120].map((n) => '<option>' + n + '</option>').join('') +
              '</select>',
          )
        : ''),
    true,
  )
}
function evidence(d) {
  modal(
    'evidence',
    'Body confirmed',
    '<div class="role">' +
      img(d.role) +
      '<div><h3>' +
      safe(d.name) +
      '</h3><strong style="color:' +
      roles[d.role][0] +
      '">' +
      d.role +
      '</strong></div></div>' +
      row('Time since death', fmt(d.seconds)) +
      row('Cause of death', safe(d.why)) +
      row('Last words', safe(d.last)) +
      row('Witnesses', safe(d.witnesses.join(', ') || 'None')) +
      (d.blade ? '<p>Embedded blade found. A DNA scanner can trace it.</p>' : '') +
      action('close', 'Close report', 'primary'),
  )
}
function wires(b) {
  let names = ['Crimson', 'Gold', 'Cyan', 'Violet'],
    colors = ['#f6443d', '#dbb447', '#2dd6d0', '#c887f7']
  modal(
    'wires',
    'Disarm C4',
    '<p>Cut the wire at the unpowered terminal. A wrong cut triggers the charge.</p><div class="col">' +
      names
        .map(
          (n, i) =>
            '<button data-action="wire:' +
            b.id +
            ',' +
            i +
            '" class="chip">' +
            n +
            ' <span style="height:5px;background:' +
            colors[i] +
            ';flex:1"></span> ' +
            (i === b.hint ? '○ 0 V' : '● 9 V') +
            '</button>',
        )
        .join('') +
      '</div>',
  )
  $('#dialog').dataset.bomb = b.id
}
function wheel() {
  radial = 0
  modal(
    'wheel',
    'Quick radio',
    '<div class="wheel">' +
      calls
        .map(
          (c, i) =>
            '<button style="left:' +
            (50 + 33 * Math.sin((i * Math.PI) / 3)) +
            '%;top:' +
            (50 - 36 * Math.cos((i * Math.PI) / 3)) +
            '%" data-action="call:' +
            i +
            '">' +
            c.replace('@', '[target]') +
            '</button>',
        )
        .join('') +
      '</div>',
    true,
  )
  $$('.wheel button').forEach(
    (b, i) =>
      (b.onmouseenter = () => {
        radial = i
        $$('.wheel button').forEach((e) => e.classList.toggle('chosen', e === b))
      }),
  )
}
function chat(m) {
  let f = $('#feed')
  hidden('#feed', false)
  let div = document.createElement('div')
  div.innerHTML = '<b>' + safe(m.name) + (m.radio ? ' [Radio]' : '') + '</b>  ' + safe(m.text)
  f.append(div)
  if (f.children.length > 4) f.firstChild.remove()
  if (m.radio) audio.chirp()
  clearTimeout(chatTimer)
  chatTimer = setTimeout(() => {
    hidden('#feed', true)
    f.innerHTML = ''
  }, 6500)
}
function post() {
  const p = state.result
  clearTimeout(revealTimer)
  $('#reveal').innerHTML = ''
  modal(
    'post',
    safe(p.winner) + ' win',
    '<div class="spread"><p>' +
      safe(p.reason) +
      '</p>' +
      tag('<span id="postTime"></span>') +
      '</div><div class="split"><div class="col">' +
      ['Sharpest shooter', 'Master deceiver', 'Forensic expert']
        .map((t, i) => row(tag(t), '<strong>' + safe(p.awards[i]) + '</strong>'))
        .join('') +
      '<hr>' +
      p.scores
        .map((q) =>
          row(
            '<b style="color:' + roles[q.role][0] + '">' + safe(q.name) + '</b>',
            tag(q.role + ' · ' + q.kills + ' K · ' + (q.delta > 0 ? '+' : '') + q.delta + ' karma'),
          ),
        )
        .join('') +
      '</div><div class="col"><h4>Kill timeline</h4><canvas width="460" height="326" id="replay"></canvas>' +
      slider('timeline', 0, 0, Math.max(1, p.events.length - 1)) +
      '<p id="eventText"></p></div></div>',
    true,
    true,
  )
  replay(0)
}
function replay(index) {
  let c = $('#replay')
  if (!c) return
  let ctx = c.getContext('2d'),
    e = state.result.events[index]
  ctx.clearRect(0, 0, 460, 326)
  ctx.save()
  const m = view.map
  if (m.imported) {
    const [lo, hi] = m.bounds,
      scale = Math.min(438 / (hi[0] - lo[0]), 304 / (hi[2] - lo[2]))
    ctx.translate(230, 163)
    ctx.scale(scale, scale)
    ctx.translate(-(hi[0] + lo[0]) / 2, -(hi[2] + lo[2]) / 2)
    ctx.fillStyle = '#263747'
    const { p, i } = m.collision
    ctx.beginPath()
    for (let j = 0; j < i.length; j += 3) {
      const a = i[j] * 3,
        b = i[j + 1] * 3,
        c = i[j + 2] * 3
      const area = (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[c] - p[a])
      if (area > -0.1) continue
      ctx.moveTo(p[a], p[a + 2])
      ctx.lineTo(p[b], p[b + 2])
      ctx.lineTo(p[c], p[c + 2])
      ctx.closePath()
    }
    ctx.fill()
  } else {
    ctx.translate(230, 163)
    ctx.scale(7, 7)
  }
  ctx.fillStyle = '#364757'
  for (let b of view.map.boxes)
    if (b.y > 0.2 && b.y < 3) ctx.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d)
  if (e) {
    if (e.from) {
      ctx.strokeStyle = '#ff7155'
      ctx.lineWidth = 0.32
      ctx.beginPath()
      ctx.moveTo(e.from[0], e.from[2])
      ctx.lineTo(e.to[0], e.to[2])
      ctx.stroke()
      ctx.fillStyle = '#ffb566'
      ctx.beginPath()
      ctx.arc(e.from[0], e.from[2], 0.68, 0, 7)
      ctx.fill()
    }
    ctx.fillStyle = '#ff413c'
    ctx.beginPath()
    ctx.arc(e.to[0], e.to[2], 0.72, 0, 7)
    ctx.fill()
  }
  ctx.restore()
  $('#eventText').textContent = e
    ? fmt(e.at) + '  ·  ' + e.k + ' → ' + e.v + '  /  ' + e.why
    : 'No recorded eliminations.'
}
async function lock() {
  if (!inGame || dialog || !$('#chat').hidden || document.pointerLockElement === canvas) return
  try {
    if (profile.rawMouse) {
      try {
        await canvas.requestPointerLock({ unadjustedMovement: true })
        return
      } catch (error) {
        if (error.name !== 'NotSupportedError' && error.name !== 'TypeError') throw error
      }
    }
    await canvas.requestPointerLock()
  } catch {
    note('Click the game to capture your mouse.')
  }
}
function toggleSound() {
  profile.sound = !profile.sound
  audio.enabled = profile.sound
  audio.init()
  audio.master.gain.value = profile.sound ? 0.68 : 0
  $('[data-action=sound]').innerHTML = icon(profile.sound ? 'sound' : 'muted')
  save()
}
async function mic(id) {
  if (audio.stream && id === undefined) {
    audio.stopMic()
    deviceList = []
  } else deviceList = await audio.enable(id)
  if (dialog === 'settings') settings()
  else if ($('#micro')) $('#micro').innerHTML = micControls()
}
async function handle(a) {
  let [key, v] = a.split(':')
  if (key !== 'sound') {
    audio.init()
    audio.tone(670, 0.055, 0.033, 415)
  }
  if (['play', 'locker', 'manual'].includes(key)) {
    if (v) manual(v)
    else navigate(key)
  }
  if (key === 'inspect' && state?.phase === 'lobby') {
    let q = state.roster.find((q) => q.id === v)
    if (!q) return
    modal(
      'inspect',
      safe(q.name),
      '<canvas id="model"></canvas>' + row(tag('Drag to rotate'), hats[q.hat]),
    )
    const n = ++previewToken
    loadAssets().then(() => {
      if (n === previewToken && $('#model'))
        try {
          stopPreview = locker($('#model'), q)
        } catch {
          note('WebGL 2 is unavailable.')
        }
    })
  }
  if (key === 'shuffle') {
    $('#name').value = profile.name = randomName()
    save()
  }
  if (key === 'tint' || key === 'hat') {
    if (key === 'tint') profile.color = colors[+v]
    else profile.hat = +v
    save()
    navigate('locker')
  }
  if (key === 'create') connectRoom('create')
  if (key === 'join') join()
  if (key === 'submitJoin') connectRoom('join')
  if (key === 'enableMic') await mic()
  if (key === 'sound') toggleSound()
  if (key === 'settings') settings()
  if (key === 'controls') modal('controls', 'Controls', controls(), true)
  if (key === 'leave') send({ type: 'leave' })
  if (key === 'close') close()
  if (key === 'copy') {
    const link = location.origin + location.pathname + '?room=' + roomKey
    try {
      await navigator.clipboard.writeText(link)
      note('Invite link copied.')
    } catch {
      modal('copy', 'Invite link', '<input id="link" value="' + safe(link) + '" readonly>')
      $('#link').select()
    }
  }
  if (key === 'start') {
    const code = state?.code,
      map = state?.settings.map
    if (map >= 3) {
      const button = $('[data-action=start]')
      if (button) button.disabled = true
      note('Loading ' + maps[map] + '…')
      try {
        await loadImported(map)
      } catch {
        note('Map download failed. Try again.')
        if (button) button.disabled = false
        return
      }
      if (state?.code !== code || state?.phase !== 'lobby' || state?.settings.map !== map) {
        if (button) button.disabled = false
        return
      }
    }
    send({ type: 'start' })
    note('Preparing ' + maps[map] + '…')
  }
  if (key === 'toLobby')
    modal(
      'end',
      'End the match?',
      '<p>All players will return to the lobby.</p>' +
        action('confirmEnd', 'End match', 'primary') +
        action('close', 'Cancel'),
    )
  if (key === 'confirmEnd') send({ type: 'lobby' })
  if (key === 'board') board()
  if (key === 'mute') {
    audio.volumes.set(v, audio.volumes.get(v) === 0 ? 1 : 0)
    board()
  }
  if (key === 'buy') {
    send({ type: 'buy', item: v, timer: Number($('#fuse')?.value || 45) })
    close()
  }
  if (key === 'wire') {
    let [id, wire] = v.split(',').map(Number)
    send({ type: 'wire', id, wire })
    close()
  }
  if (key === 'call') {
    send({ type: 'call', n: +v })
    close()
  }
}
document.addEventListener('click', (e) => {
  let a = e.target.closest('[data-action]')
  if (a && !a.disabled) handle(a.dataset.action)
  if (e.target === $('#overlay') && !['post', 'failed'].includes(dialog)) close()
})
document.addEventListener('input', (e) => {
  let { id, value: v } = e.target
  if (id === 'name') {
    profile.name = v
    save()
  }
  if (id.startsWith('set-') && e.target.type === 'range') {
    let k = id.slice(4)
    $('#v-' + k).textContent = v + ({ minutes: 'm', prep: 's', ratio: '%' }[k] || '')
  }
  if (['sens', 'aimSens', 'fov', 'motion', 'threshold'].includes(id)) {
    profile[id] = Number(v)
    const out = $('#read-' + id)
    if (out) out.textContent = readout(id)
    audio.threshold = profile.threshold
    save()
  }
  if (id.startsWith('volume-')) audio.volumes.set(id.slice(7), Number(v))
  if (id === 'timeline') replay(+v)
})
document.addEventListener('change', (e) => {
  let { id, value, checked, type } = e.target
  if (id.startsWith('set-')) {
    let k = id.slice(4),
      v = type === 'checkbox' ? checked : Number(value)
    e.target.blur()
    controlsHash = ''
    send({ type: 'config', settings: { [k]: v } })
  }
  if (id === 'device') mic(value)
  if (id === 'emote') {
    profile.emote = Number(value)
    save()
  }
  if (id === 'sound') toggleSound()
  if (id === 'open') {
    profile.open = audio.open = checked
    save()
  }
  if (id === 'adaptive' || id === 'statsToggle' || id === 'rawMouse') {
    profile[id === 'statsToggle' ? 'stats' : id] = checked
    save()
    if (inGame && id === 'adaptive') {
      view.budget.reset()
      view.resize()
    }
  }
  if (id === 'quality') {
    profile.quality = value
    save()
    if (inGame) {
      view.quality = value
      view.resize()
    }
  }
})
window.addEventListener('resize', () => {
  if (inGame) view.resize()
})
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    return
  }
  release()
  if (inGame && !dialog && $('#chat').hidden && state?.phase !== 'post') pause()
})
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
document.addEventListener('mousemove', (e) => {
  if (!inGame || dialog || document.pointerLockElement !== canvas || isCursorWarp(e)) return
  const focus = zoom && zoomable(current()) && !(state.me.reload > state.now)
  const speed = 0.0022 * profile.sens * (focus ? profile.aimSens * (scope(current()) ? 0.6 : 1) : 1)
  const dx = e.movementX * speed,
    dy = e.movementY * speed
  view.yaw -= dx
  view.pitch = clamp(view.pitch - dy, -1.53, 1.53)
  view.pullX = clamp(view.pullX + dx, -0.35, 0.35)
  view.pullY = clamp(view.pullY + dy, -0.3, 0.3)
})
function current() {
  const p = state?.me
  return p?.inv?.[p.slot]
}
function shoot(alt = false, automatic = false) {
  if (
    dialog ||
    !inGame ||
    document.pointerLockElement !== canvas ||
    !state.me.alive ||
    state.phase === 'post' ||
    view.cameraFeed >= 0
  )
    return
  const now = performance.now(),
    p = state.me,
    id = current(),
    gun = guns[id]
  if (gun && !alt && pendingSlot < 0) {
    if (state.phase !== 'live' || p.reload > state.now) return
    const wait = nextShot - now
    if (wait > 0) {
      if (!automatic && wait <= 75) {
        clearTimeout(tapTimer)
        tapTimer = setTimeout(() => shoot(false, true), Math.ceil(wait) + 1)
      }
      return
    }
  }
  transmit()
  const shot = ++shotId
  if (!send({ type: 'fire', alt, shot }) || alt || !gun || pendingSlot >= 0) return
  if (gun[3] && !p.ammo) {
    nextShot = now + 180
    return
  }
  nextShot = now + gun[2]
  for (const [key, time] of predictedShots) if (now - time > 2500) predictedShots.delete(key)
  predictedShots.set(shot, now)
  view.kickGun(id, id === 'silenced_pistol' || !gun[3])
  audio.cue(id)
}
canvas.addEventListener('mousedown', (e) => {
  if (!inGame || dialog) return
  if (document.pointerLockElement !== canvas) {
    lock()
    return
  }
  if (view.cameraFeed >= 0) {
    view.cameraFeed = (view.cameraFeed + 1) % 3
    return
  }
  if (!state.me.alive) {
    view.spectate++
    return
  }
  if (e.button === 0) {
    firing = true
    shoot()
  }
  if (e.button === 2) {
    zoom = zoomable(current())
    if (zoom) transmit()
    if (['magnet', 'teleporter'].includes(current())) shoot(true)
  }
})
document.addEventListener('mouseup', (e) => {
  if (!e.button) firing = false
  if (e.button === 2 && zoom) {
    zoom = false
    transmit()
  }
})
function select(slot) {
  if (!state.me.alive) {
    if (slot >= 1 && slot <= 3) view.cycle(slot - 1)
    return
  }
  if (!state.me.inv[slot]) return
  pendingSlot = slot
  pendingAt = performance.now()
  clearTimeout(tapTimer)
  send({ type: 'slot', slot })
  zoom = firing = false
  transmit()
}
canvas.addEventListener('wheel', (e) => {
  if (!inGame || dialog || !state.me.alive) return
  if (!e.deltaY || document.pointerLockElement !== canvas) return
  let p = state.me,
    n = p.inv.length
  select(((pendingSlot < 0 ? p.slot : pendingSlot) + Math.sign(e.deltaY) + n) % n)
})
const movement = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'KeyQ',
  'KeyE',
  'KeyR',
])
document.addEventListener('keydown', (e) => {
  const k = e.code
  if (inGame && k === 'F3') {
    e.preventDefault()
    if (!e.repeat) {
      profile.stats = !profile.stats
      if ($('#statsToggle')) $('#statsToggle').checked = profile.stats
      save()
    }
    return
  }
  if (inGame && !dialog && $('#chat').hidden && (movement.has(k) || k === 'Tab' || k === 'KeyF'))
    e.preventDefault()
  if (e.target === $('#chat')) {
    if (k === 'Enter' || k === 'Escape') {
      let text = e.target.value
      if (k === 'Enter' && text) send({ type: 'say', text })
      e.target.value = ''
      hidden('#chat', true)
      lock()
    }
    return
  }
  if (e.target === $('#code') && k === 'Enter') return connectRoom('join')
  if (k === 'Escape') {
    if (dialog && !['post', 'failed'].includes(dialog)) {
      close()
      return
    }
    if (!inGame && section !== 'play') navigate('play')
    else if (inGame && !document.pointerLockElement) pause()
    return
  }
  if (e.target.matches('input:not([type=checkbox],[type=range]),select,textarea')) return
  if (!state || e.repeat) return
  if (k === 'KeyT' || k === 'KeyV') {
    if (!audio.stream) {
      note('Enable your microphone in Settings to talk.')
      return
    }
    audio.keys[k === 'KeyT' ? 't' : 'v'] = true
    audio.route()
    return
  }
  if (k === 'Enter' && !dialog && state.phase !== 'post') {
    release()
    hidden('#chat', false)
    if (document.pointerLockElement) document.exitPointerLock()
    $('#chat').focus()
    return
  }
  if (!inGame || state.phase === 'post') return
  if (k === 'Tab') {
    e.preventDefault()
    if (dialog === 'board') close()
    else if (!dialog) board()
    return
  }
  if (dialog) {
    if (k === 'KeyC' && dialog === 'shop') close()
    return
  }
  if (k === 'KeyC') {
    shop()
    return
  }
  if (k === 'KeyZ' && state.me.alive) {
    wheel()
    return
  }
  if (k.startsWith('Digit')) {
    select(Number(k.slice(5)))
    return
  }
  held[k] = true
  if (movement.has(k) && k !== 'KeyE') transmit()
  if (k === 'KeyE') {
    if ($('#prompt').textContent.startsWith('E  /')) held[k] = false
    if (view.cameraFeed >= 0) {
      held[k] = false
      view.cameraFeed = -1
      return
    }
    if (!state.me.alive) {
      send({ type: 'possess', id: view.hover })
      view.viewMode = 0
    } else {
      transmit()
      send({ type: 'use' })
    }
  }
  if (k === 'KeyR' && !state.me.holding) {
    clearTimeout(tapTimer)
    send({ type: 'reload' })
  }
  if (k === 'KeyF') send({ type: 'flash' })
  if (k === 'KeyG') send({ type: 'taunt' })
  if (['ControlLeft', 'Space', 'KeyF', 'KeyR', 'KeyW', 'KeyS'].includes(k)) e.preventDefault()
})
document.addEventListener('keyup', (e) => {
  const wasHeld = held[e.code]
  held[e.code] = false
  if (wasHeld && movement.has(e.code)) transmit()
  if (e.code === 'KeyT' || e.code === 'KeyV') {
    audio.keys[e.code === 'KeyT' ? 't' : 'v'] = false
    audio.route()
  }
  if (e.code === 'KeyZ' && dialog === 'wheel') handle('call:' + radial)
})
window.addEventListener('blur', release)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) release()
})
function keys() {
  const k = (code) => Number(!!held[code])
  return {
    f: k('KeyW') - k('KeyS'),
    s: k('KeyD') - k('KeyA'),
    fast: !!(held.ShiftLeft || held.ShiftRight),
    crouch: !!(held.ControlLeft || held.ControlRight),
    jump: !!held.Space,
    rotate: !!held.KeyR,
    lean: k('KeyE') - k('KeyQ'),
  }
}
function transmit() {
  if (!inGame || !state || state.phase === 'post') return
  const input = view.cameraFeed >= 0 || dialog || !$('#chat').hidden ? {} : keys()
  input.aim = zoom && zoomable(current()) && !(state.me.reload > state.now)
  const now = performance.now()
  if (send({ type: 'input', ...input, inputId: ++inputId, yaw: view.yaw, pitch: view.pitch })) {
    view.motion.record(inputId, now, view.yaw, input)
    lastYaw = view.yaw
    lastPitch = view.pitch
    lastInput = now
  }
}
setInterval(() => {
  if (!inGame || state.phase === 'post') return
  const now = performance.now()
  if (
    firing &&
    current() === 'smg' &&
    now >= nextShot &&
    state.phase === 'live' &&
    !state.me.reload &&
    pendingSlot < 0
  ) {
    shoot(false, true)
  }
  const active =
    held.KeyW || held.KeyA || held.KeyS || held.KeyD || view.yaw !== lastYaw || view.pitch !== lastPitch
  if (now - lastInput >= (active ? 30 : 170)) transmit()
}, 10)
function draw() {
  if (inGame && !document.hidden && view.scene && state?.phase !== 'post') {
    if (!dialog || performance.now() - view.time > 1000 / 30) view.draw(keys(), zoom)
  }
  requestAnimationFrame(draw)
}
connect()
draw()
let invite = new URLSearchParams(location.search).get('room')
if (invite) join(invite)

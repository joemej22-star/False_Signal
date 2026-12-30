import { blackoutActive } from './tactics.js'
import { deductionEnabled, deductionShops, deductionGrenades, councilReasons, combatLock } from './deduction.js'
import { balancedRoles, balancedShops, balancedUtility, costFor } from './balance.js'
import {
  expandedRoles,
  expandedGear,
  roleNames,
  itemNames,
  roleIcon,
  teamColors,
  faction,
  detective,
} from './expansion.js'
import { loadImported } from './imported-world.js'
import { decodeFrame } from './frames.js'
import { scope, zoomable, isCursorWarp } from './handling.js'
import { firearms, automaticGun } from './arsenal.js'
import { icon } from './icons.js'
import { Comms, classicReloads } from './audio.js'
import { skinCatalog, validSkin } from './skins.js'
import { tacticalGrenades, isTactical, flashOpacity } from './grenades.js'
import {
  training,
  areas,
  maps, isImportedMap, toggleRoles, toggleItems,
  roles,
  hats,
  colors,
  emotes,
  label,
  gear,
  guns,
  shopFor,
  traitor,
  calls,
  fmt,
  clamp,
  mutations,
} from './rules.js'
import { View, locker, loadAssets, loadLockerAssets } from './view.js'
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
const img = (role) => '<img alt="" src="/assets/ui/icon_' + roleIcon(role) + '.png">'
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
  ['Jump / crouch', 'Space · X'],
  ['Lean left / right', 'Q · E'],
  ['Interact / search / pick up', 'E'],
  ['Silent walk', 'Left Alt · hold'],
  ['Aim / fire / reload', 'RMB · LMB · R'],
  ['Choose / holster gear', '0–9 · Wheel · Y'],
  ['Magneto-stick', '0'],
  ['Drive / leave vehicle', 'E · W/S · A/D'],
  ['Cycle tactical grenades / throw', 'U · LMB'],
  ['Carry or throw / rotate / drop', 'LMB · R · RMB'],
  ['Toggle flashlight', 'F'],
  ['Equipment shop', 'C'],
  ['Traitor tactics / disguise', 'P'],
  ['Role ability / share purchased gear', 'H · B'],
  ['Vote yes / no', 'J · N'],
  ['Case file / security review', 'L'],
  ['Traitor relay interference', 'K'],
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
const groupNames = {
  good: 'Innocent team',
  detective: 'Investigators',
  traitor: 'Traitor team',
  neutral: 'Neutral objectives',
  solo: 'Independent threats',
  monster: 'Monster team',
  hive: 'Hive team',
}
const roleCards = () =>
  Object.entries(groupNames)
    .map(([team, name]) => {
      const rows = Object.entries(roles).filter(
        ([r]) =>
          (state?.settings?.sandbox || ((state?.settings?.deduction??true)?['Innocent','Detective','Traitor'].includes(r):balancedRoles.includes(r))) && (expandedRoles[r]?.team === team ||
          (!expandedRoles[r] &&
            (team === 'detective' ? r === 'Detective' : r !== 'Detective' && faction(r) === team))),
      )
      if (!rows.length) return ''
      return (
        '<details class="catalog-group" ' +
        (['good', 'detective', 'traitor'].includes(team) ? 'open' : '') +
        '><summary style="color:' +
        teamColors[team] +
        '">' +
        name +
        ' <span>' +
        rows.length +
        '</span></summary><div class="split">' +
        rows
          .map(
            ([k, [c, d]]) =>
              '<div class="role">' +
              img(k) +
              '<div><h4 style="color:' +
              c +
              '">' +
              safe(k) +
              '</h4><p>' +
              safe(d) +
              '</p>' +
              (expandedRoles[k]?.ability ? tag('H · ' + safe(expandedRoles[k].ability)) : '') +
              '</div></div>',
          )
          .join('') +
        '</div></details>'
      )
    })
    .join('')
const deviceCatalog = () =>
  '<div class="shop">' +
  Object.entries({...Object.fromEntries([...new Set([...Object.values(balancedShops).flat(),'scanner','shapeshift'])].filter(id=>gear[id]).map(id=>[id,{name:gear[id][0],description:gear[id][1],kind:'Equipment',shop:balancedShops.red.includes(id)||id==='shapeshift'?'Traitor':'Detective'}])),...expandedGear})
    .filter(([id]) => state?.settings?.sandbox || id==='scanner' || ((state?.settings?.deduction??true)?deductionGrenades.includes(id)||Object.values(deductionShops).some(list=>list.includes(id)):balancedUtility.includes(id)||Object.values(balancedShops).some(list=>list.includes(id))))
    .map(
      ([id, g]) =>
        '<div class="device-card">' +
        icon('bag') +
        '<div><strong>' +
        safe(g.name) +
        '</strong><small>' +
        safe(g.description) +
        '</small><span class="tag">' +
        safe(g.kind) +
        ' · ' +
        safe(g.shop) +
        '</span></div></div>',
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
  skin: '',
  color: colors[0],
  hat: 0,
  emote: 0,
  quality: 'Balanced',
  sens: 1,
  aimSens: 0.72,
  rawMouse: true,
  fov: 78,
  adaptive: true,
  fpsLimit: 0,
  motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.8,
  stats: false,
  threshold: 0.04,
  sound: true,
  effects: 0.9,
  voice: 1,
  ambience: 0.65,
  open: false,
}
try {
  Object.assign(profile, JSON.parse(localStorage.getItem('signal.profile') || '{}'))
} catch {}
const save = () => localStorage.setItem('signal.profile', JSON.stringify(profile))
if(!/^[a-f0-9]{32}$/.test(profile.playerKey||'')){
  profile.playerKey=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
  try{save()}catch{}
}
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
  shotBudget = null,
  localShotAt = -Infinity,
  reloadCueAt = -Infinity,
  localGround = null,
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
audio.setMix({ effects: profile.effects, voice: profile.voice, ambience: profile.ambience })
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
    else if (m.type === 'supply') supplyMenu(m)
    else if (m.type === 'task') taskMenu(m)
    else if (m.type === 'taskComplete'){if(dialog==='task')close();}
    else if (m.type==='powerTask')powerMenu(m)
    else if (m.type==='powerComplete'&&dialog==='power')close()
    else if(m.type==='reloadSound'&&view&&inGame){const c=view.cam.position,d=Math.hypot(m.pos[0]-c.x,m.pos[1]-c.y,m.pos[2]-c.z);if(d<20){const spatial={x:m.pos[0],y:m.pos[1]+1,z:m.pos[2],distance:d,blocked:view.occluded(c,c.clone().fromArray(m.pos)),refDistance:1.6,rolloff:1.5};const sounds=classicReloads[m.weapon]||['generic_reload'];sounds.forEach((name,i)=>{if(!audio.sample(name,.39,i?m.duration/1000*.68:0,spatial,1))audio.noise(.1,.08,3100,spatial,1)})}}
    else if (m.type === 'wires') wires(m)
    else if (m.type === 'camera' && view) view.cameraFeed = 0
    else if (m.type === 'hurt' && view) {
      let q = $('#hurt'),
        v = view.cam.position
      let a = m.from ? Math.atan2(m.from[0] - v.x, v.z - m.from[2]) + view.yaw : 0
      q.style.transform = 'translate(-50%,-50%) rotate(' + a + 'rad)'
      q.animate([{ opacity: 1 }, { opacity: 0 }], 550)
      audio.cue('hurt')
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
        if (d < 95 || own) {
          const point = v.clone().fromArray(p)
          const spatial = {
            x: p[0],
            y: p[1],
            z: p[2],
            distance: d,
            blocked: !own && d > 3 && view.occluded(v, point),
          }
          audio.listener(view.cam)
          audio.cue(m.weapon || m.effect, d, own ? null : spatial)
        }
      }
      if (m.type === 'shot' && !m.quiet) {
        // At most one solid-surface impact per shot, chosen by proximity to the listener.
        let closest = null,
          range = 7
        const pos = view.cam.position
        for (const [point, normal, blood] of m.impacts || [])
          if (normal && !blood) {
            const d = Math.hypot(point[0] - pos.x, point[1] - pos.y, point[2] - pos.z)
            if (d < range) {
              range = d
              closest = point
            }
          }
        if (closest)
          audio.impact({
            x: closest[0],
            y: closest[1],
            z: closest[2],
            distance: range,
            blocked: range > 2 && view.occluded(pos, pos.clone().fromArray(closest)),
          })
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
  hidden('#chatHint', true)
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
      skin: validSkin(profile.skin),
      hat: profile.hat,
      color: profile.color,
      emote: profile.emote,
      playerKey: profile.playerKey,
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
      '</div></div><div class="col"><label for="skin">Character skin</label><select id="skin">' +
      skinCatalog.map(([id, title]) => '<option value="' + id + '"' + (validSkin(profile.skin) === id ? ' selected' : '') + '>' + safe(title) + '</option>').join('') +
      '</select><input id="skinSearch" type="search" placeholder="Search 31 skins" aria-label="Search character skins" autocomplete="off"><div class="skin-gallery">' +
      skinCatalog.map(([id,title]) => '<button type="button" class="skin-card' + (validSkin(profile.skin) === id ? ' active' : '') + '" data-skin-card="' + safe(title.toLowerCase()) + '" data-action="skin:' + id + '" aria-pressed="' + (validSkin(profile.skin) === id) + '">' + 
      (id ? '<img src="/assets/skins/' + id + '.webp" alt="" loading="lazy" decoding="async">' : '<span class="classic-skin-card">FS</span>') + '<span>' + safe(title) + '</span></button>').join('') +
      '</div><label>Outfit tint (classic)</label><div class="row wrap">' +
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
    loadLockerAssets(profile).then(() => {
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
  let items = {
    roles: 'Roles',
    controls: 'Controls',
    maps: 'Maps',
    arsenal: 'Arsenal',
    devices: 'Utilities',
    play: 'How to play',
  }
  let content =
    tab === 'roles'
      ? roleCards()
      : tab === 'devices'
        ? deviceCatalog()
        : tab === 'controls'
          ? controls()
          : tab === 'arsenal'
            ? '<p>All 24 standard firearms rotate across the maps. Deduction uses one firearm per player, with scarce weapons and ammunition; pickups replace the carried firearm. Balanced and Sandbox allow a primary and separate sidearm.</p><div class="arsenal-list">' +
              Object.entries(firearms)
                .map(
                  ([id, w]) =>
                    '<div class="arsenal-row"><div><strong>' +
                    safe(w.name) +
                    '</strong><small>' +
                    safe(w.category) +
                    (w.automatic ? ' · Automatic' : ' · Single shot') +
                    '</small></div><div><b>' +
                    w.capacity +
                    '</b><small>Magazine</small></div><div><b>' +
                    (w.reload / 1000).toFixed(2) +
                    's</b><small>Reload</small></div></div>',
                )
                .join('') +
              '</div>'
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
              : '<div class="col"><p>Start with a private room. Invite friends or leave smart bots on. Loot weapons during preparation. Your secret assignment arrives when the clock starts.</p><p>Repair the signal relays with E and survive the final transmission window, or eliminate the other team. If the relays are not synchronized by the deadline, Traitors win. Check bodies with E, compare witnesses, and question suspicious callouts over voice. Deduction limits tester charges and disables lethal map traps. A green scan is not proof of innocence. Press L for the case file, publish witnessed gunfire, and request a bounded security review. Press J or N to vote. A successful review restricts weapons temporarily, not a role or life.</p><p>Use C for role equipment. Death unlocks free flight, player cameras and ghost possession. Keep the mystery alive by talking only with other spectators. Review the evidence and the kill timeline after each match.</p><p>Deduction uses three core roles with optional Jester, Glitch and Killer, scheduled discussions, audible two-way vents and a 30-second briefing ceasefire, paired relay repairs, scarce ammunition and temporary weapon restrictions. Traitors can use K near relays to disrupt progress. Complete relay repairs and verify physical evidence to earn public supply tokens. Visit a supply station to buy scarce equipment. Role and item bans are host-controlled. Friendly damage and kills reduce karma after the round, preventing public karma from revealing hidden roles. Expanded roles and experimental items require Sandbox.</p></div>'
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
  if(dialog==='power'&&id!=='power')send({type:'powerCancel'})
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
  if(dialog==='power')send({type:'powerCancel'})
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
      row(
        'Frame limit',
        '<select id="fpsLimit">' +
          [0, 30, 60, 90, 120, 144]
            .map(
              (n) =>
                '<option value="' +
                n +
                '" ' +
                (n === profile.fpsLimit ? 'selected' : '') +
                '>' +
                (n ? n + ' FPS' : 'Display refresh') +
                '</option>',
            )
            .join('') +
          '</select>',
      ) +
      row('Performance display · F3', check('statsToggle', profile.stats)) +
      row('Sound', check('sound', profile.sound)) +
      bar('Game effects', 'effects', 0, 1.25, 0.05) +
      bar('Voice volume', 'voice', 0, 1.25, 0.05) +
      bar('Map ambience', 'ambience', 0, 1, 0.05) +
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
  if (isImportedMap(m.map)) loadImported(m.map).catch(() => {})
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
    range('ratio', 'Traitor ratio', m.sandbox?15:20, m.sandbox?40:30, '%') +
    range('detective', 'Detective minimum', 3, 16, '') +
    '<hr>' +
    toggle('sandbox','Experimental sandbox (chaos rules)') +
    (m.sandbox ? toggle('special','Special roles pack')+toggle('expanded','Expanded roles & factions')+
      toggle('expandedGear','Expanded gadgets & grenades')+
      (host?action('expansion','Configure sandbox utilities','secondary'):tag('Host controls sandbox rules'))
      : toggle('deduction','Deduction rules · recommended')+
      (m.deduction ? toggle('special','Optional Jester / Glitch / Killer')+toggle('strictEconomy','Task-earned supply economy')+toggle('tasks','Interactive operation tasks')+toggle('vents','Audible service vents')+toggle('security','Rogue security drones')+range('meetingCount','Scheduled discussions',0,3,'')+range('emergencyLimit','Emergency calls per match',0,2,'')+'<small class="tag">Protected briefing · scarce weapons · co-op relays · evidence review</small>'
       :toggle('objectives','Relay objective · prevent camping')+toggle('special','Optional support role (8+ players)')+
      '<small class="tag">Balanced · limited ammo and equipment</small>')) +
    (!m.sandbox&&host?action('bans','Role & item bans','secondary'):'')+
    toggle('doorSabotage','Traitor remote doors') + toggle('electricalSabotage','Traitor electrical sabotage') +
    toggle('mutators', 'Random round mutators') +
    (deductionEnabled(m)?'<small class="tag">Anti-RDM karma is required in Deduction.</small>':toggle('karma', m.sandbox?'Karma damage scaling':'Anti-RDM karma')) +
    toggle('global', 'Global voice') +
    toggle('bots', 'Add smart AI bots') +
    (m.bots ? range('fillTo', 'Fill room to', 4, m.max, '') : '') +
    (solo
      ? row(
          'Solo practice role',
          '<select id="set-soloRole">' +
            training.map((r,i)=>[r,i]).filter(([r,i])=>m.sandbox?(m.special?(m.expanded||i<7):i<4):((i<4||(m.special&&balancedRoles.includes(r)))&&m.roleWeights?.[r]!==0))
              .map(([r,i])=>'<option value="'+i+'" '+(i===m.soloRole?'selected':'')+'>'+safe(r)+'</option>').join('') +
            '</select>',
        )
      : '')
  if (!host) for (let n of $$('#settingsList input,#settingsList select')) n.disabled = true
}
function banSettings(){
  const m=state?.settings;if(!m||state.phase!=='lobby'||state.host!==state.me.id)return
  const roster=['Detective','Jester','Glitch','Killer',...(m.deduction?[]:['Deputy','Informant'])]
  modal('bans','Pre-match bans','<p>Innocent and Traitor are required. Optional role pack must also be enabled. Jester 5+, Glitch 6+, Killer 9+ players. Disabled items cannot spawn, be picked up, or be purchased.</p><h4>Roles</h4><div class="config-grid">'+roster.map(r=>'<label class="config-entry"><span><b>'+safe(r)+'</b><small>'+safe(roles[r][1])+'</small></span><input type="checkbox" data-role-ban="'+safe(r)+'" '+(m.roleWeights?.[r]!==0?'checked':'')+'></label>').join('')+'</div><h4>Equipment</h4><div class="config-grid">'+toggleItems.filter(id=>m.deduction?[...deductionShops.red,...deductionShops.blue,...deductionGrenades,'scanner','sniper','shapeshift','c4_bomb',...Object.keys(firearms)].includes(id):[...balancedShops.red,...balancedShops.blue,...balancedUtility,'scanner','sniper','shapeshift',...Object.keys(firearms)].includes(id)).map(id=>'<label class="config-entry"><span>'+safe(label(id))+'</span><input type="checkbox" data-gear-toggle="'+safe(id)+'" '+((m.deduction&&id==='c4_bomb'?m.itemToggles?.[id]===true:m.itemToggles?.[id]!==false)?'checked':'')+'></label>').join('')+'</div>'+action('applyBans','Apply bans','primary'),true)
}
function taskMenu(m){
  modal('task',safe(m.title)+' · '+m.step+'/'+m.total,'<p>Stay within reach of the terminal. Every role can complete tasks.</p><h4>'+safe(m.prompt)+'</h4><div class="guess-grid">'+m.options.map((o,i)=>action('taskAnswer:'+m.nonce+','+i,safe(o),'primary')).join('')+'</div><small>Wait for the reader to settle (brief server-enforced delay). Taking damage or leaving cancels the task.</small>')
  const buttons=$$('[data-action^="taskAnswer:"]');for(const b of buttons)b.disabled=true;setTimeout(()=>{for(const b of buttons)if(b.isConnected)b.disabled=false},Math.max(0,m.ready-m.now)+150)
}
function powerMenu(m){
  if(!inGame||!state?.me.alive)return
  const names=['Lighting','Auxiliary','Distribution','Safety','Main circuit']
  const match=m.goal===m.value
  modal('power','Restore electrical power','<p>Match each breaker to its target position, then restore the circuit. Stay near the panel; damage or moving away interrupts repair.</p>'+
    '<div class="breaker-list">'+names.map((name,i)=>{
      const target=!!(m.goal&(1<<i)),actual=!!(m.value&(1<<i))
      return '<div class="breaker-row"><div><b>'+name+'</b><small>Target: '+(target?'ON':'OFF')+'</small></div><button data-action="power:'+m.nonce+','+i+'" class="breaker-switch '+(actual?'on':'')+'" aria-label="Toggle '+name+'">'+(actual?'ON':'OFF')+'</button><span class="breaker-status '+(actual===target?'match':'')+'">'+(actual===target?'MATCH':'MISMATCH')+'</span></div>'
    }).join('')+'</div><button class="primary" data-action="power:'+m.nonce+',-1" '+(!match||m.now<m.ready?'disabled':'')+'>Restore power</button><small class="tag">Power also restores automatically after the sabotage expires.</small>')
  const confirm=$('[data-action="power:'+m.nonce+',-1"]')
  if(match&&confirm&&m.now<m.ready)setTimeout(()=>{if(confirm.isConnected)confirm.disabled=false},m.ready-m.now+100)
}
function tacticsMenu(){
  const s=state,p=s?.me,t=p?.tactics
  if(!t||!p.alive)return note('Only living Traitors can use tactical deception.')
  const secs=n=>Math.max(0,Math.ceil((n-s.now)/1000))
  const enabled=(key,caption,ok,cls='secondary')=>'<button class="'+cls+'" data-action="'+key+'" '+(ok?'':'disabled')+'>'+caption+'</button>'
  const targets=s.roster.filter(q=>q.id!==p.id&&q.pos&&q.state==='Alive')
  const shape=t.shapeUntil>s.now?'<p>Disguised · '+secs(t.shapeUntil)+'s remaining.</p>'+action('stopShape','Restore my appearance','secondary'):
      t.shapeUsed?'<p>Disguise used this round.</p>':t.shapeOwned?
      '<p>Copy the selected player’s current true outward profile for 30 seconds. Your role, voice and evidence stay unchanged.</p><select id="shapeTarget" aria-label="Disguise target">'+targets.map(q=>'<option value="'+safe(q.id)+'">'+safe(q.name)+'</option>').join('')+'</select>'+enabled('activateShape','Activate disguise',t.allowed&&targets.length>0,'primary'):
      '<p>Purchase in your Traitor equipment shop · 2 credits · one use.</p>'+action('openTacticShop','Open equipment shop','secondary')
  const doorList=t.doorEnabled?(t.doors.length?t.doors.map(d=>'<div class="tactical-door"><div><b>'+safe(d.name)+'</b><small>'+Math.round(d.x)+', '+Math.round(d.z)+' · '+(d.lockedUntil>s.now?'LOCKED '+secs(d.lockedUntil)+'s':d.open?'OPEN':'CLOSED')+'</small></div><div>'+enabled('tacticDoor:'+d.id+',lock','Lock',t.allowed&&s.now>=t.doorReady&&d.lockedUntil<=s.now)+enabled('tacticDoor:'+d.id+',open','Open',t.allowed&&(!d.open)&&(s.now>=t.doorReady||d.lockedUntil>s.now))+'</div></div>').join(''):'<p>No controllable service doors on this map.</p>'):'<p>Disabled by host.</p>'
  const power=t.electricalEnabled?(t.blackoutUsed?'<p>Electrical sabotage used this round.</p>':'<p>Reduce everyone’s visibility to 5 m for up to 30 seconds. Anyone can restore power at the breaker panel.</p>'+enabled('tacticBlackout','Cut electrical power · free',t.allowed,'primary')):'<p>Electrical sabotage unavailable.</p>'
  modal('tactics','Traitor tactics','<div class="tactics-section"><h4>Shapeshifter</h4>'+shape+'</div><div class="tactics-section"><h4>Remote doors · free</h4><p>Locks reopen after 8s. Shared 25s cooldown'+(t.doorReady>s.now?' · '+secs(t.doorReady)+'s remaining':'')+'.</p><div class="tactical-doors">'+doorList+'</div></div><div class="tactics-section"><h4>Electrical · one free team use</h4>'+power+'</div>'+(!t.allowed?'<p class="tag">Unavailable during briefing, meetings or weapon restrictions.</p>':''),true)
}
function supplyMenu(m){
  modal('supply','Public supply station · '+m.tokens+' tokens','<p>Earn supply tokens through relay repairs, evidence collection or completing an operation task. Stock is shared by every role and finite.</p><div class="shop">'+(m.items.length?m.items.map(o=>'<button data-action="supplyBuy:'+o.id+'" '+(m.tokens<o.cost?'disabled':'')+'><div><strong>'+safe(label(o.item))+' · '+o.cost+' tokens</strong><small>Limited shared stock</small></div></button>').join(''):'<p>Stock exhausted.</p>')+'</div>',true)
}
function expansionSettings() {
  const m = state?.settings
  if (!m || state.host !== state.me.id || state.phase !== 'lobby') return
  const roleRows = Object.entries(groupNames)
    .map(([team, title]) => {
      const names = roleNames.filter((r) => expandedRoles[r].team === team)
      if (!names.length) return ''
      return (
        '<details class="catalog-group" open><summary style="color:' +
        teamColors[team] +
        '">' +
        title +
        '</summary><div class="config-grid">' +
        names
          .map(
            (r) =>
              '<label class="config-entry"><span><b>' +
              safe(r) +
              '</b><small>' +
              safe(expandedRoles[r].description) +
              '</small></span><input type="number" min="0" max="100" value="' +
              (m.roleWeights?.[r] ?? 60) +
              '" data-role-weight="' +
              safe(r) +
              '" aria-label="' +
              safe(r) +
              ' spawn weight"></label>',
          )
          .join('') +
        '</div></details>'
      )
    })
    .join('')
  const items = [...itemNames,'shapeshift']
    .map(
      (id) =>
        '<label class="config-entry"><span><b>' +
        safe(expandedGear[id]?.name||gear[id]?.[0]) +
        '</b><small>' +
        safe(expandedGear[id]?.description||gear[id]?.[1]) +
        '</small></span><input type="checkbox" data-gear-toggle="' +
        id +
        '" ' +
        (m.itemToggles?.[id] !== false ? 'checked' : '') +
        '></label>',
    )
    .join('')
  modal(
    'expansion',
    'Expanded match configuration',
    '<div class="expansion-options">' +
      row('Expanded role pack', check('exp-roles', m.expanded)) +
      row('Expanded equipment', check('exp-gear', m.expandedGear)) +
      '<p>All roles start with the five enabled tactical grenades, even when expanded equipment is off. Each item toggle independently controls availability. Role weight: 0 disables spawning; 100 gives greater selection weight within its faction. Core factions remain represented. Special roles pack must be enabled. Solo practice can override role selection.</p></div><div class="row wrap">' +
      action('weightsOff', 'Disable all roles') +
      action('weightsDefault', 'Reset role weights') +
      action('itemsOn', 'Enable all utilities') +
      action('itemsOff', 'Disable all utilities') +
      '</div><h4>Role selection weights</h4>' +
      roleRows +
      '<h4>Equipment availability</h4><div class="config-grid">' +
      items +
      '</div><div class="expansion-footer">' +
      action('applyExpansion', 'Apply match configuration', 'primary') +
      '</div>',
    true,
  )
}
function guessMenu() {
  modal(
    'guess',
    'Guess the targeted role',
    '<p>Aim at an operative before choosing a role. The server checks your last aim.</p><div class="guess-grid">' +
      Object.keys(roles)
        .map((r, i) => action('guessRole:' + i, safe(r)))
        .join('') +
      '</div>',
    true,
  )
}
function startPlay(s, imported = null) {
  roomMode = 'playing'
  hidden('#backdrop', true)
  predictedShots.clear()
  pendingSlot = -1
  nextShot = 0
  shotBudget = null
  localGround = null
  reloadCueAt = -Infinity
  writes.clear()
  lastInventory = ''
  lastReload = 0
  hidden('#reload', true)
  hidden('#lobby', true)
  $('#lobby').replaceChildren()
  hidden('#menu', true)
  hidden('#game', false)
  hidden('#hud', false)
  hidden('#chatHint', false)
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
  updateFlash(null)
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
  hidden('#chatHint', false)
  hidden('#chat', true)
  close(false)
  clearTimeout(revealTimer)
}
function update(s) {
  let last = state
  state = s
  updateFlash(s)
  if (!last) hidden('#menu', true)
  if (s.phase === 'lobby') {
    if (inGame || renderFailed || loadingMap) stopPlay()
    hidden('#lobby', false)
    hidden('#chatHint', false)
    lobby()
  } else {
    if (!inGame && !renderFailed && isImportedMap(s.settings.map)) {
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
    if (
      s.me.slot !== last?.me?.slot ||
      s.me.inv[s.me.slot] !== last?.me?.inv?.[last?.me?.slot] ||
      s.me.holstered !== last?.me?.holstered
    ) {
      audio.cancelReload()
      shotBudget = s.me.ammo
      nextShot = 0
      reloadCueAt = -Infinity
      zoom = firing = false
      clearTimeout(tapTimer)
    }
    if (
      shotBudget == null ||
      performance.now() - localShotAt > 320 ||
      (last?.me?.reload && !s.me.reload)
    )
      shotBudget = s.me.ammo
    else if (Number.isFinite(s.me.ammo)) shotBudget = Math.min(shotBudget, s.me.ammo)
    if (s.phase === 'post') {
      audio.cancelReload()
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
        audio.cancelReload()
        localGround = null
        nextShot = 0
        release()
        close(false)
        $('#reveal').innerHTML = ''
        note('Eliminated. You can now spectate or haunt a prop.')
      }
      if (s.me.reload > 0 && !last?.me?.reload) {
        if (performance.now() - reloadCueAt > 350)
          audio.reload(s.me.inv[s.me.slot], Math.max(0.1, (s.me.reload - s.now) / 1000))
      }
      const grounded = !!s.me.motion?.[4]
      if (s.me.alive && localGround && !localGround.ground && grounded && localGround.vy < -2.7)
        audio.land(Math.min(1.5, Math.abs(localGround.vy) / 6))
      localGround = s.me.alive ? { ground: grounded, vy: s.me.motion?.[3] || 0 } : null
      audio.listener(view.cam)
      audio.footsteps({...s,roster:s.roster.filter(q=>!q.silent)}, view.cam.position, (pos) =>
        view.blocked([view.cam.position.x, view.cam.position.y - 1.3, view.cam.position.z], pos),
      )
      audio.devices(s, view.cam.position, (p) =>
        view.occluded(view.cam.position, view.cam.position.clone().set(p.x, p.y, p.z)),
      )
      hud(s)
    }
  }
  audio.update(s, (a, b) => inGame && view.blocked(a, b))
}
function reveal(role) {
  const [color, desc] = roles[role] || ['#fff', 'Your assignment changed.']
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
    id = p.holstered ? 'holstered' : p.inv[p.slot],
    r = p.role
  write(
    'timer',
    (s.phase === 'prep' ? 'PREP   ' : '') + fmt(Math.max(0, Math.ceil(((s.deduction?.council?.end || s.end) - s.now) / 1000))),
  )
  write(
    'objective',
    s.deduction?.council ? (s.deduction.council.kind==='meeting'?'DISCUSSION · CEASEFIRE · COMPARE ACCOUNTS':'SECURITY REVIEW · CEASEFIRE · J / N TO VOTE')
      : s.deduction?.briefingUntil>s.now ? 'BRIEFING · NO COMBAT · '+Math.ceil((s.deduction.briefingUntil-s.now)/1000)+'s'
      : s.deduction?.outageUntil>s.now?'NETWORK OUTAGE · RESET A + B · '+Math.ceil((s.deduction.outageUntil-s.now)/1000)+'s':p.social?.ventUntil>s.now?'VENT TRANSIT · STAY STILL': p.social?.sabotageUntil>s.now ? 'INTERFERING WITH RELAY · '+Math.ceil((p.social.sabotageUntil-s.now)/1000)+'s'
      : p.social?.lockUntil>s.now ? 'WEAPONS RESTRICTED · '+Math.ceil((p.social.lockUntil-s.now)/1000)+'s'
      : s.tested
      ? 'TEST · ' + s.tested.name + '  /  ' + (s.tested.red ? 'RED' : 'GREEN')
      : s.trap
        ? 'TRAP ACTIVE'
        : p.boom
          ? 'BLAST IMMINENT'
          : p.warp
            ? 'WARP CHARGING'
            : p.repair>s.now ? 'REPAIRING RELAY · '+Math.ceil((p.repair-s.now)/1000)+'s'
              : s.objective ? (s.phase==='prep'?'Prepare · loot one weapon':s.objective.sent?'TRANSMISSION SENT · survive the clock':'SIGNAL RELAYS · '+s.objective.done+'/'+s.objective.need+' synchronized · find terminals')
                : s.mod || (s.phase === 'prep' ? 'Scavenge weapons · E to pick up' : ''),
  )
  const identity =
    (p.alive && r ? img(r) : '') +
    '<div><h3>' +
    (!p.alive ? ['Free flight', 'Following', 'Traitor view'][view.viewMode] : r || 'Preparing') +
    '</h3>' +
    tag(
      p.alive && shopFor(r, s.settings).length
        ? p.credits + ' credits  /  C  Shop'
        : maps[s.settings.map],
    ) +
    '</div>'
  if (writes.get('identity') !== identity) {
    $('#identity').style.color = p.alive && r ? roles[r][0] : '#f5f8fc'
    write('identity', identity, true)
  }
  const low = p.alive && p.hp <= 30,
    capacity = guns[id]?.[3]
  const hp = p.alive ? p.hp : p.ect
  write('hp', hp)
  const ability = p.ability
  const vote = ability?.vote
  write(
    'abilityHud',
    ((p.alive || r === 'Phantom') && ability?.ability
      ? '<b>H · ' +
        safe(ability.ability) +
        '</b> <span>' +
        (ability.ready ? ability.ready + 's' : 'READY') +
        '</span><small>' +
        safe(ability.objective) +
        '</small>'
      : p.alive && ability?.objective
        ? '<small>' + safe(ability.objective) + '</small>'
        : '') +
      (ability?.status?.length
        ? '<small class="effect-status">' + safe(ability.status.join(' · ')) + '</small>'
        : '') +
      (p.alive&&p.tactics?'<small><b>P · TRAITOR TACTICS</b>'+(p.tactics.shapeUntil>s.now?' · disguise '+Math.ceil((p.tactics.shapeUntil-s.now)/1000)+'s':'')+'</small>':'') +
      (p.alive&&blackoutActive(s)?'<small class="effect-status">POWER FAILURE · '+Math.ceil((s.tactics.blackoutUntil-s.now)/1000)+'s · E at Electrical panel (purple map marker)</small>':'') +
      (s.event
        ? '<small>EVENT · ' +
          safe(s.event.name) +
          ' · ' +
          Math.max(0, Math.ceil((s.event.end - s.now) / 1000)) +
          's</small>'
        : '') +
      (vote && p.alive
        ? '<small>Vote: ' +
          safe(vote.target) +
          ' · J yes / N no · ' +
          vote.yes +
          '/' +
          vote.no +
          '</small>'
        : '') +
      (s.deduction&&p.alive
        ? '<small><b>L · CASE FILE</b> · '+s.deduction.records.length+' records · '+(p.social?.tokens||0)+' supply tokens'+(s.deduction.nextMeeting>s.now?' · discussion in '+Math.ceil((s.deduction.nextMeeting-s.now)/1000)+'s':'')+' · '+s.deduction.emergencyLeft+' emergency calls'+
        (p.social?.canSabotage?' · K near relay to interfere':'')+'</small>'+
        (s.deduction.council?.kind==='meeting'?'<small class="effect-status">'+safe(s.deduction.council.reason)+' · compare reports in local voice or text.</small>':s.deduction.council?'<small class="effect-status">Review: '+safe(s.roster.find(q=>q.id===s.deduction.council.target)?.name||'Departed player')+
         ' · '+safe(s.deduction.council.reason)+' · '+s.deduction.council.cast+'/'+s.deduction.council.eligible+' ballots · '+(p.social?.voted?'Ballot recorded':'J restrict / N reject')+'</small>':'')
        :''),
    true,
  )
  if(dialog==='case')refreshCase(s)

  write('unit', p.alive ? 'HP' : 'Ectoplasm')
  write('ammo', p.alive && capacity ? (shotBudget ?? p.ammo) + ' / ' + (id==='sniper'?0:s.settings.sandbox?capacity:(p.reserve??0)) : '')
  const setBar = (selector, value) => {
    if (writes.get(selector) !== value) {
      $(selector).style.transform = 'scaleX(' + value / 100 + ')'
      writes.set(selector, value)
    }
  }
  setBar('#life', p.alive ? Math.min(100, (100 * hp) / (p.maxHp || 100)) : hp)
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
                (i === p.slot ? 'active' : '') + (isTactical(item) ? ' tactical' : '') +
                '" title="' + safe(label(item)) + '"><small>' +
                (i < 10 ? i : '•') +
                '</small>' +
                (tacticalGrenades[item]?.short || safe(label(item))) +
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
          (isTactical(id) ? label(id) + ' · LMB  Throw   U  Next grenade   ·   ' : 'U  Grenades   ·   ') +
          'E  Use    F  Light    Z  Radio    T  Talk    Tab  Roster'+(s.deduction?'    L  Case file':'')+'    Esc  Menu'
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
      (state.deduction?action('case','Case file · L'):'')+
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
function caseFile() {
  if(!state?.deduction)return note('Case file is available in Deduction mode.')
  for(const k of ['caseEvents','casePrivate','caseStatus','caseVote'])writes.delete(k)
  const p=state.me
  modal('case','Case file · evidence and testimony',
    '<div id="caseStatus"></div><div class="case-columns"><div><h4>Shared incident log</h4><div id="caseEvents" class="case-log"></div></div>'+
    '<div><h4>Personal observations</h4><div id="casePrivate" class="case-log"></div></div></div>'+
    (p.alive?'<div id="caseVote"></div><div class="case-review"><h4>Request security review</h4><p class="sm">An observation is not proof of guilt. Two-thirds of living participants must support a temporary restriction. Nobody is executed or role-tested. Taking 12 damage releases the review restriction so suspects cannot be freely executed.</p>'+
    row('Person to review','<select id="reviewTarget">'+state.roster.filter(q=>q.id!==p.id&&q.pos&&q.state==='Alive').map(q=>'<option value="'+safe(q.id)+'">'+safe(q.name)+'</option>').join('')+'</select>')+
    row('Reason','<select id="reviewReason">'+councilReasons.map((r,i)=>'<option value="'+i+'">'+safe(r)+'</option>').join('')+'</select>')+
    action('callReview','Request review','primary')+'</div>':'<p class="sm">Spectators may read shared evidence but cannot publish or vote.</p>'),true)
  refreshCase(state)
}
function refreshCase(s) {
  if(!s.deduction||!$('#caseEvents'))return
  const d=s.deduction,p=s.me,c=d.council
  const time=t=>fmt(Math.max(0,t))
  write('caseEvents',d.records.slice().reverse().map(e=>'<article><div class="case-meta">'+safe(e.type.toUpperCase())+' · '+time(e.at)+'</div><p>'+safe(e.text)+'</p>'+
    (e.witnesses?.length?'<small>Near the body: '+safe(e.witnesses.join(', '))+' (not proof of involvement)</small>':'')+
    (Number.isFinite(e.observedAt)?'<small>Observed at '+time(e.observedAt)+'</small>':'')+'</article>').join('')||'<p class="sm">No incidents reported yet.</p>',true)
  write('casePrivate',(p.social?.observations||[]).slice().reverse().map(o=>'<article><div class="case-meta">'+time(o.at)+'</div><p>'+safe(o.text)+'</p>'+
    (o.published?tag('Published'):p.alive?action('publishObs:'+o.id,'Publish observation','chip'):'')+'</article>').join('')||'<p class="sm">Witness gunfire directly to record an observation. Reports identify conduct, not allegiance.</p>',true)
  write('caseStatus',c?'Ceasefire · '+Math.ceil((c.end-s.now)/1000)+'s · '+(c.kind==='meeting'?'Discussion only.':c.cast+'/'+c.eligible+' ballots.')+' Discuss in proximity voice or room text chat.':
    d.briefingUntil>s.now?'Protected briefing · '+Math.ceil((d.briefingUntil-s.now)/1000)+'s · talk and gather resources.':
    'Reviews remaining: '+d.reviewsLeft+' · '+(d.reviewReady>s.now?'Cooldown '+Math.ceil((d.reviewReady-s.now)/1000)+'s':'Evidence required to nominate.'),false)
  if($('#caseVote'))write('caseVote',c&&c.kind!=='meeting'&&p.alive?'<div class="case-ballot"><b>Review '+safe(s.roster.find(q=>q.id===c.target)?.name||'Departed player')+'</b><p>'+safe(c.reason)+' · '+c.threshold+' votes required.</p>'+
    (p.social?.voted?tag('Your ballot is recorded'):action('reviewVote:yes','Restrict weapons · J','primary')+action('reviewVote:no','Reject · N','secondary'))+'</div>':'',true)
  const btn=$('[data-action=callReview]')
  if(btn)btn.disabled=!p.alive||!!c||d.briefingUntil>s.now||d.reviewReady>s.now||d.reviewsLeft<=0||p.social?.called||s.objective?.sent||s.end-s.now<30000||
    s.roster.filter(q=>q.state==='Alive').length<4||!d.records.some(e=>['body','witness','sabotage'].includes(e.type))
}
function shop() {
  const p = state.me,
    items = shopFor(p.role, state.settings)
  if (!items.length || !p.alive) return note('Your current role has no equipment shop.')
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
            p.credits < costFor(id,state.settings) || p.purchased?.includes(id) ||
            (['newton_launcher','sniper'].includes(id) && state.mod === mutations[3])
              ? 'disabled'
              : '') +
            '>' +
            icon(id === 'health_station' ? 'cross' : id==='shapeshift'?'watch':expandedGear[id] ? 'bag' : id) +
            '<div><strong>' +
            label(id) +
            ' · ' +
            (id==='shapeshift'&&p.tactics?.shapeOwned&&!p.tactics?.shapeUsed?'Owned · P':p.inv.includes(id) ? 'Owned' : p.purchased?.includes(id) ? 'Used' : costFor(id,state.settings)+' CR') +
            '</strong><small>' +
            gear[id][1] +
            '</small></div></button>',
        )
        .join('') +
      '</div>' +
      (items.includes('c4_bomb')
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
            tag(
              q.role +
                (q.bonus ? ' · Objective met' : '') +
                ' · ' +
                q.kills +
                ' K · ' +
                (q.delta > 0 ? '+' : '') +
                q.delta +
                ' karma',
            ),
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
    canvas.focus({ preventScroll: true })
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
  audio.master.gain.setTargetAtTime(profile.sound ? 0.68 : 0, audio.ctx.currentTime, 0.025)
  if (!profile.sound) window.speechSynthesis?.cancel()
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
  if (key === 'skin' && !state) {
    profile.skin = validSkin(v); save(); navigate('locker'); return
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
    loadLockerAssets(q).then(() => {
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
  if (key === 'expansion') expansionSettings()
  if(key==='bans')banSettings()
  if(key==='applyBans'&&state?.host===state?.me?.id&&state.phase==='lobby'){send({type:'config',settings:{roleWeights:Object.fromEntries($$('[data-role-ban]').map(e=>[e.dataset.roleBan,e.checked?100:0])),itemToggles:Object.fromEntries($$('[data-gear-toggle]').map(e=>[e.dataset.gearToggle,e.checked]))}});controlsHash='';close(false)}
  if(key==='power'){const [nonce,index]=v.split(',').map(Number);send({type:'powerSwitch',nonce,index});return}
  if(key==='openTacticShop'){shop();return}
  if(key==='activateShape'){const target=$('#shapeTarget')?.value;if(target)send({type:'tactic',action:'shape',target});close();return}
  if(key==='stopShape'){send({type:'tactic',action:'unshape'});close();return}
  if(key==='tacticDoor'){const [id,command]=v.split(',');send({type:'tactic',action:'door',id:Number(id),command});close();return}
  if(key==='tacticBlackout'){send({type:'tactic',action:'blackout'});close();return}
  if(key==='taskAnswer'){const [nonce,answer]=v.split(',').map(Number);send({type:'taskAnswer',nonce,answer})}
  if(key==='supplyBuy'){send({type:'supplyBuy',id:Number(v)});close()}
  if (key === 'weightsOff' || key === 'weightsDefault')
    for (const el of $$('[data-role-weight]')) el.value = key === 'weightsOff' ? 0 : 60
  if (key === 'itemsOn' || key === 'itemsOff')
    for (const el of $$('[data-gear-toggle]')) el.checked = key === 'itemsOn'
  if (key === 'applyExpansion' && state?.host === state?.me?.id && state.phase === 'lobby') {
    const roleWeights = Object.fromEntries(
      $$('[data-role-weight]').map((el) => [el.dataset.roleWeight, Math.round(clamp(el.value, 0, 100))]),
    )
    const itemToggles = Object.fromEntries(
      $$('[data-gear-toggle]').map((el) => [el.dataset.gearToggle, el.checked]),
    )
    send({
      type: 'config',
      settings: {
        expanded: $('#exp-roles').checked,
        expandedGear: $('#exp-gear').checked,
        roleWeights,
        itemToggles,
      },
    })
    controlsHash = ''
    close(false)
  }
  if (key === 'guessRole') {
    send({ type: 'ability', guess: Object.keys(roles)[Number(v)] })
    close()
  }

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
    if (isImportedMap(map)) {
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
  if(key==='case')caseFile()
  if(key==='publishObs')send({type:'publish',id:Number(v)})
  if(key==='callReview'){
    const target=$('#reviewTarget')?.value,reason=Number($('#reviewReason')?.value)
    if(target&&Number.isInteger(reason))send({type:'review',target,reason})
  }
  if(key==='reviewVote')send({type:'reviewVote',yes:v==='yes'})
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
  if (e.target.id === 'skinSearch') {
    const query = e.target.value.trim().toLowerCase()
    for (const card of $$('[data-skin-card]')) card.hidden = !card.dataset.skinCard.includes(query)
    return
  }
  let { id, value: v } = e.target
  if (id === 'name') {
    profile.name = v
    save()
  }
  if (id.startsWith('set-') && e.target.type === 'range') {
    let k = id.slice(4)
    $('#v-' + k).textContent = v + ({ minutes: 'm', prep: 's', ratio: '%' }[k] || '')
  }
  if (['sens', 'aimSens', 'fov', 'motion', 'threshold', 'effects', 'voice', 'ambience'].includes(id)) {
    profile[id] = Number(v)
    const out = $('#read-' + id)
    if (out) out.textContent = readout(id)
    audio.threshold = profile.threshold
    audio.setMix({ effects: profile.effects, voice: profile.voice, ambience: profile.ambience })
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
  if (id === 'skin') { profile.skin = validSkin(value); save(); navigate('locker'); return }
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
  if (id === 'fpsLimit') {
    profile.fpsLimit = Number(value)
    save()
    if (inGame) {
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
  const speed =
    (state.me.ability?.status?.includes('Disrupted') ? 0.0011 : 0.0022) *
    profile.sens *
    (focus ? profile.aimSens * (scope(current()) ? 0.6 : 1) : 1)
  const dx = e.movementX * speed,
    dy = e.movementY * speed
  view.yaw -= dx
  view.pitch = clamp(view.pitch - dy, -1.53, 1.53)
  view.pullX = clamp(view.pullX + dx, -0.35, 0.35)
  view.pullY = clamp(view.pullY + dy, -0.3, 0.3)
})
function current() {
  const p = state?.me
  return p?.holstered ? 'holstered' : p?.inv?.[p.slot]
}
function shoot(alt = false, automatic = false) {
  if (
    dialog ||
    !inGame ||
    document.pointerLockElement !== canvas ||
    !state.me.alive ||
    state.me.ride ||
    state.me.ability?.status?.includes('Restrained') ||
    state.phase === 'post' ||
    view.cameraFeed >= 0
  )
    return
  const now = performance.now(),
    p = state.me,
    id = current(),
    gun = guns[id]
  if (id === 'holstered') return
  if (gun && combatLock(state)) { if(!automatic&&now-nextShot>300){note('Weapons restricted. Use the case file or complete tasks.');nextShot=now+300}return }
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
  if (!send({ type: 'fire', alt, shot })) return
  if (!gun && pendingSlot < 0) { view.gadgetAt = now; return }
  if (alt || pendingSlot >= 0) return
  if (gun[3] && (!p.ammo || shotBudget === 0)) {
    audio.dry(id)
    nextShot = now + 300
    return
  }
  if (gun[3]) shotBudget = Math.max(0, (shotBudget ?? p.ammo) - 1)
  localShotAt = now
  // Carry small browser scheduling delays forward instead of accumulating them.
  nextShot =
    (automatic && now - nextShot < Math.min(45, gun[2] / 2) && nextShot > 0 ? nextShot : now) + gun[2]
  for (const [key, time] of predictedShots) if (now - time > 2500) predictedShots.delete(key)
  predictedShots.set(shot, now)
  view.kickGun(id, id === 'silenced_pistol' || !gun[3], true)
  audio.cue(id)
  if (gun[3]) $('#ammo').textContent = shotBudget + ' / ' + (state.settings.sandbox?gun[3]:(p.reserve??0))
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
    if (['magnet', 'teleporter', 'tactical_knife'].includes(current())) shoot(true)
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
  audio.cancelReload()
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
  'AltLeft',
  'AltRight',
  'KeyX',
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
  if (k === 'KeyM' && inGame && !dialog && state.phase !== 'post') {
    e.preventDefault()
    const radar = $('#radar')
    if (radar && view) {
      view.minimapExpanded = radar.classList.toggle('expanded')
      view.drawMinimap()
    }
    return
  }
  if (k === 'Enter' && !dialog && state.phase !== 'post') {
    release()
    hidden('#chat', false)
    hidden('#feed', false)
    if (document.pointerLockElement) document.exitPointerLock()
    $('#chat').focus()
    return
  }
  if (!inGame || state.phase === 'post') return
  if((k==='KeyJ'||k==='KeyN')&&state.deduction?.council&&state.deduction.council.kind!=='meeting'&&state.me.alive){send({type:'reviewVote',yes:k==='KeyJ'});return}
  if(k==='KeyL'&&state.deduction){e.preventDefault();if(dialog==='case')close();else if(!dialog)caseFile();return}
  if(k==='KeyK'&&!dialog&&state.deduction&&state.me.social?.canSabotage){transmit();send({type:'interfere'});return}
  if (k === 'Tab') {
    e.preventDefault()
    if (dialog === 'board') close()
    else if (!dialog) board()
    return
  }
  if(k==='KeyP'){e.preventDefault();if(dialog==='tactics')close();else if(!dialog)tacticsMenu();return}
  if (dialog) {
    if (k === 'KeyC' && dialog === 'shop') close()
    return
  }
  if (k === 'KeyC') {
    shop()
    return
  }
  if (k === 'KeyH') {
    if (!state.me.ability?.ability) return note('No active ability for this role.')
    transmit()
    if (state.me.role === 'Guesser' && state.me.alive) guessMenu()
    else send({ type: 'ability' })
    return
  }
  if (k === 'KeyB' && state.me.alive) {
    transmit()
    send({ type: 'share' })
    return
  }
  if ((k === 'KeyJ' || k === 'KeyN') && state.me.ability?.vote) {
    send({ type: 'vote', yes: k === 'KeyJ' })
    return
  }

  if (k === 'KeyZ' && state.me.alive) {
    wheel()
    return
  }
  if (k === 'KeyU' && state.me.alive && document.pointerLockElement === canvas) {
    e.preventDefault()
    const p = state.me
    const slots = p.inv.map((id, i) => isTactical(id) ? i : -1).filter((i) => i >= 0)
    if (!slots.length) return note('No tactical grenades remaining.')
    const currentSlot = pendingSlot < 0 ? p.slot : pendingSlot
    select(slots[(slots.indexOf(currentSlot) + 1) % slots.length])
    return
  }
  if (k.startsWith('Digit')) {
    select(Number(k.slice(5)))
    return
  }
  if (document.pointerLockElement !== canvas) return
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
    const id = current(),
      cap = guns[id]?.[3]
    if (id!=='sniper'&&cap && state.me.ammo < cap && (state.settings.sandbox||state.me.reserve>0) && !state.me.reload && performance.now() - reloadCueAt > 350) {
      reloadCueAt = performance.now()
      audio.reload(id, (firearms[id]?.reload ?? 1350) / 1000)
    }
    send({ type: 'reload' })
  }
  if (k === 'KeyF') send({ type: 'flash' })
  if (k === 'KeyG') send({ type: 'taunt' })
  if (k === 'KeyY') {
    zoom = firing = false
    send({ type: 'holster' })
    return
  }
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
  if (document.pointerLockElement !== canvas || document.hidden) return { f: 0, s: 0 }
  const k = (code) => Number(!!held[code])
  return {
    f: k('KeyW') - k('KeyS'),
    s: k('KeyD') - k('KeyA'),
    fast: !!(held.ShiftLeft || held.ShiftRight)&&!(held.AltLeft||held.AltRight),
    walk:!!(held.AltLeft||held.AltRight),
    crouch: !!(held.KeyX || held.ControlLeft || held.ControlRight),
    jump: !!held.Space,
    rotate: !!held.KeyR,
    lean: k('KeyE') - k('KeyQ'),
  }
}
function transmit() {
  if (!inGame || !state || state.phase === 'post') return
  const input = view.cameraFeed >= 0 || dialog || !$('#chat').hidden ? {} : keys()
  input.aim =
    document.pointerLockElement === canvas &&
    zoom &&
    zoomable(current()) &&
    !(state.me.reload > state.now)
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
    automaticGun(current()) &&
    now >= nextShot &&
    state.phase === 'live' &&
    !state.me.reload &&
    pendingSlot < 0
  ) {
    shoot(false, true)
  }
  const active =
    firing ||
    zoom ||
    Object.keys(held).some((k) => movement.has(k) && held[k]) ||
    view.yaw !== lastYaw ||
    view.pitch !== lastPitch
  if (now - lastInput >= (active ? 30 : 170)) transmit()
}, 10)
let flashClock = null
function updateFlash(s) {
  flashClock = s?.phase === 'live' && s.me.alive && s.me.ability?.blind
    ? { blind: s.me.ability.blind, now: s.now, received: performance.now() }
    : null
  drawFlash()
}
function drawFlash() {
  const opacity = flashClock ? flashOpacity(flashClock.blind, flashClock.now + performance.now() - flashClock.received) : 0
  const layer = $('#grenadeFlash')
  layer.hidden = opacity <= 0
  if (opacity > 0) layer.style.opacity = String(opacity)
}
function draw() {
  drawFlash()
  if (inGame && !document.hidden && view.scene && state?.phase !== 'post') {
    const cap = dialog ? 30 : profile.fpsLimit
    if (!cap || performance.now() - view.time >= 1000 / cap - 1.1) {
      view.draw(keys(), zoom)
      audio.listener(view.cam)
    }
  }
  requestAnimationFrame(draw)
}
connect()
draw()
let invite = new URLSearchParams(location.search).get('room')
if (invite) join(invite)

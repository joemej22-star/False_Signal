// Metres. North is negative Z. All geometry that blocks play is shared with the server.
import { importedMaps } from './map-catalog.js'
import { communityLayout } from './community-maps.js'
export function layout(index) {
  if(index>=3+importedMaps.length)return communityLayout(index,index-3-importedMaps.length)
  const manor = index === 0,
    frost = index === 1,
    temple = index === 2
  const boxes = [],
    decor = [],
    switches = [],
    props = [],
    loot = [],
    lights = [],
    labels = [],
    holes = [],
    spawns = [],
    patrol = []
  const stone = manor ? 'cobble' : frost ? 'snow' : 'sand',
    wall = manor ? 'plaster' : frost ? 'concrete' : 'sand',
    trim = manor ? 'oak' : frost ? 'metal' : 'bronze',
    floor = manor ? 'oak' : stone
  function block(x, y, z, w, h, d, m = wall, k = '', solid = true) {
    const b = { x, y, z, w, h, d, m, k }
    ;(solid ? boxes : decor).push(b)
    return b
  }
  const detail = (x, y, z, w, h, d, m) => block(x, y, z, w, h, d, m, '', false)
  function slab(x, y, z, w, d, m = floor, k = '') {
    block(x, y - 0.17, z, w, 0.34, d, m, k)
  }
  function sign(x, y, z, text, angle = 0, w = 3) {
    labels.push({ x, y, z, text, angle, w })
  }
  function control(type, x, y, z, name, link = '') {
    switches.push({ type, x, y, z, name, link, id: switches.length })
  }
  function lamp(x, y, z, c = 'warm') {
    detail(x, y, z, 0.29, 0.41, 0.29, c)
    detail(x, y + 0.23, z, 0.38, 0.06, 0.38, trim)
    lights.push({ x, y, z, c })
  }
  function pillar(x, z, h = 4, y = 0, m = trim) {
    block(x, y + h / 2, z, 0.68, h, 0.68, m)
    for (let a of [y + 0.18, y + h - 0.18]) detail(x, a, z, 0.93, 0.36, 0.93, trim)
    for (let a of [y + 0.42, y + h - 0.42]) detail(x, a, z, 0.77, 0.1, 0.77, 'brass')
  }
  function stairs(x, y, z, dx, dz, w = 3, m = floor, rise = 4) {
    let n = Math.round(rise / 0.2)
    for (let i = 0; i < n; i++)
      block(
        x + (dx * (i + 0.5)) / n,
        y + ((i + 1) * rise) / n - 0.161,
        z + (dz * (i + 0.5)) / n,
        dx ? Math.abs(dx / n) + 0.004 : w,
        0.322,
        dz ? Math.abs(dz / n) + 0.004 : w,
        m,
      )
    patrol.push([x, y, z], [x + dx, y + rise, z + dz])
  }
  function rail(x, y, z, w, d) {
    block(x, y + 0.81, z, w, 0.115, d, trim)
    for (let i = 0; i < Math.ceil(Math.max(w, d)); i++) {
      let t = (i + 0.5) / Math.ceil(Math.max(w, d)) - 0.5
      detail(x + t * w, y + 0.39, z + t * d, 0.078, 0.78, 0.078, trim)
    }
  }
  function door(x, z, k, secret = false, w = 3) {
    block(x, 1.55, z, w, 3.1, 0.26, secret && manor ? 'books' : secret ? wall : trim, k)
    block(x, 3.55, z, w, 0.9, 0.36, wall)
    control(secret ? 'secret' : 'door', x, 1.25, z, secret ? 'Hidden panel' : 'Door', k)
  }
  function windowPane(x, z, k, w = 3) {
    block(x, 0.375, z, w, 0.75, 0.25, wall)
    block(x, 2.98, z, w, 0.22, 0.25, trim)
    block(x, 1.815, z, w, 2.13, 0.09, 'glass', k)
    for (let j of [-1, 1]) detail(x + j * w * 0.49, 1.82, z, 0.08, 2.17, 0.17, trim)
  }
  function gap(x, z, w, d) {
    holes.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2])
  }
  gap(-18, 0, 3.8, 8)
  gap(18, 0, 3.8, 8)
  if (!frost) gap(0, 0, temple ? 9 : 5, temple ? 8 : 5)
  const xs = [...new Set([-24, 24, ...holes.flatMap((a) => a.slice(0, 2))])].sort((a, b) => a - b)
  const zs = [...new Set([-22, 22, ...holes.flatMap((a) => a.slice(2))])].sort((a, b) => a - b)
  for (let i = 1; i < xs.length; i++)
    for (let j = 1; j < zs.length; j++) {
      let x = (xs[i - 1] + xs[i]) / 2,
        z = (zs[j - 1] + zs[j]) / 2
      if (!holes.some(([a, b, c, d]) => x > a && x < b && z > c && z < d))
        slab(x, 0, z, xs[i] - xs[i - 1], zs[j] - zs[j - 1], manor && z < 4 ? 'oak' : stone)
    }
  slab(0, -4, 0, 48, 44, temple ? 'sand' : 'concrete')
  for (let s of [-1, 1]) {
    block(24.3 * s, 1, 0, 0.6, 10, 45, wall)
    block(0, 1, 22.3 * s, 48, 10, 0.6, wall)
    detail(24 * s, 6, 0, 0.84, 0.26, 45, trim)
    detail(0, 6, 22 * s, 48, 0.26, 0.84, trim)
    stairs(18 * s, -4, -4, 0, 8, 3.75, temple ? 'sand' : 'metal')
    sign(18 * s, 0.95, 5.8, manor ? '↓ DUNGEON' : frost ? '↓ SERVICE' : '↓ CRYPT', 0, 2.9)
    // Lower ring and twin low-clearance ventilation shortcuts
    for (let j of [-1, 1]) {
      block(s * 10, -2, j * 10, 0.6, 3.68, 12, wall)
      block(s * 5, -2, j * 9, 6, 3.68, 0.6, wall)
      pillar(s * 7, j * 5, 3.65, -4)
      lamp(s * 7, -1.76, j * 4.54, frost ? 'cyan' : 'warm')
      block(s * 14, -2, j * 14, 5.5, 3.7, 0.32, trim)
      patrol.push([s * 17, -4, j * 8], [s * 11, 0, j * 12])
    }
    block(s * 12, -1.48, 0, 0.75, 2.29, 8, 'metal')
    for (let j of [-1, 1]) block(s * 12, -2.14, j * 3.75, 2, 3.72, 0.5, 'metal')
    for (let j = -3; j <= 3; j++) detail(s * 12, -2.5, j, 1.9, 0.07, 0.14, 'edge')
    sign(s * 12, -1.84, 3.99, 'VENT', 0, 1.74)
    lamp(s * 19, -1.49, -8, 'cyan')
    for (let j of [-1, 1]) {
      block(s * 19, -2, j * 14, 0.52, 3.8, 6, wall)
      lamp(s * 18, -1.9, j * 15.5, 'warm')
    }
  }
  // A concealed north chamber. Its entrance and switch labels are private.
  block(-5.3, 2, -18.5, 0.6, 4, 7, wall)
  block(5.3, 2, -18.5, 0.6, 4, 7, wall)
  slab(0, 4, -18.5, 11.2, 7)
  for (let s of [-1, 1]) block(3.55 * s, 2, -15, 4.1, 4, 0.4, manor ? 'books' : wall)
  door(0, -15, 'hidden', true)
  for (let p of [-1, 1]) {
    detail(p * 2, 1.74, -21.7, 3.3, 1.93, 0.26, 'metal')
    detail(p * 2, 1.74, -21.53, 3.07, 1.69, 0.08, 'screen')
    lamp(p * 3.95, 2.9, -19, 'red')
  }
  control('camera', 0, 1.32, -20.8, 'Security feeds')
  control(
    'trap',
    2.7,
    1.18,
    -16.6,
    manor ? 'Drop the floor' : frost ? 'Lockdown + gas' : 'Collapse bridge',
  )
  control(
    'trap',
    -5,
    1.19,
    -12.8,
    manor ? 'Drop the floor' : frost ? 'Lockdown + gas' : 'Collapse bridge',
  )
  if (!frost) {
    slab(0, 0, 0, temple ? 3.8 : 5, temple ? 8 : 5, temple ? 'oak' : 'carpet', 'pit')
    if (temple)
      for (let i of [-1, 1]) {
        detail(i * 1.9, -0.4, 0, 0.12, 0.14, 8, 'bronze')
      }
  }
  if (manor) {
    // Two-floor hall with a split balcony, a library wing and an exterior tower
    for (let s of [-1, 1]) {
      block(13 * s, 4, -4.25, 0.48, 8, 19.5, 'plaster')
      for (let z of [-12, -6, 0, 5]) {
        pillar(s * 6, z, 7.75, 0, 'oak')
        lamp(s * 6, 2.6, z + 0.46)
      }
      slab(s * 9.4, 4, -2.6, 7, 19.2, 'oak')
      rail(s * 5.99, 4, -2, 0.13, 15)
      block(11.3 * s, 2, 5, 3.4, 4, 0.5)
      block(3.3 * s, 2, 5, 2.6, 4, 0.5)
      windowPane(7.1 * s, 5, 'glass' + s, 5)
      block(8 * s, 6, 5, 10, 4, 0.48)
      detail(8 * s, 5.8, 5.29, 3, 2, 0.12, 'warm')
      rail(9.5 * s, 4, 6.96, 7, 0.14)
      stairs(s * 3.25, 0, -2, 0, -8, 3, 'oak')
      for (let i = 0; i < 10; i++)
        detail(s * 3.25, i * 0.4 + 0.209, -2.2 - i * 0.8, 1.8, 0.018, 0.4, 'carpet')
      for (let i = 0; i < 3; i++) block(s * 11.8, 1.53, -10 + i * 4, 1.4, 3.06, 3, 'books')
      for (let z of [-9, -5, -1, 3]) {
        detail(s * 12.61, 5.85, z, 0.17, 2.2, 2.4, 'carpet')
        lamp(s * 12.4, 5.7, z)
      }
    }
    block(0, 3.51, 5, 4, 0.98, 0.54)
    door(0, 5, 'foyer', false, 4)
    block(0, 6, 5, 6, 4, 0.48)
    detail(0, 5.8, 5.31, 3.35, 2.5, 0.12, 'glass')
    sign(0, 3.55, 5.35, 'BLACKWOOD', 0, 3.6)
    slab(0, 4, -12.35, 26, 4.7)
    slab(0, 8.4, -4.5, 27, 20, 'oak')
    for (let i = 0; i < 12; i++) detail(0, 8.5 + i * 0.29, -4.5, 27.6 - i * 2.1, 0.32, 20.7, 'slate')
    for (let s of [-1, 1]) {
      detail(0, 4.06, 5.41, 27, 0.32, 0.33, 'oak')
      pillar(s * 2.16, 5.5, 4)
      lamp(s * 2.16, 2.6, 5.99)
    }
    slab(17, 5, 16, 7, 7)
    stairs(3, 0, 16, 10.5, 0, 3, 'oak', 5)
    for (let x of [14, 20]) for (let z of [13, 19]) pillar(x, z, 8)
    slab(17, 8.25, 16, 7.4, 7.4, 'slate')
    rail(17, 5, 12.66, 6, 0.15)
    sign(17, 4.25, 12.45, 'WATCH', 0, 2.7)
    for (let i = 0; i < 3; i++) {
      block(-12, 1.14, 10.5 + i * 4, 5, 2.28, 0.87, 'hedge')
      lamp(-9.7, 2.63, 10.5 + i * 4)
    }
    for (let j of [-1, 1]) {
      block(j * 5, 0.47, 11.5, 3, 0.94, 1.1, 'cobble')
      pillar(j * 7, 12, 3)
      lamp(j * 7, 3.45, 12)
    }
    loot.push([17, 5, 17, 'sniper'], [-10, 4, 0, 'smg'])
  } else if (frost) {
    for (let s of [-1, 1]) {
      slab(s * 9, 4, 0, 3, 26, 'metal')
      stairs(s * 9, 0, 21, 0, -8, 3, 'metal')
      rail(s * 10.47, 4, 0, 0.1, 24)
      for (let z of [-11, -4, 4, 11]) {
        pillar(9 * s, z)
        lamp(s * 9, 4.63, z, 'cyan')
      }
      block(5.5 * s, 2, 0, 0.46, 4, 11, 'concrete')
      block(s * 3.6, 2, 5.5, 3.8, 4, 0.34)
      windowPane(s * 3.6, -5.5, 'glass' + s, 3.8)
      for (let z of [-13, 11, 16]) {
        let x = (z === 11 ? 16 : 19) * s
        block(x, 1.36, z, 7, 2.72, 2.8, s > 0 ? 'oxide' : 'cargo')
        for (let a = -3.3; a < 3.4; a += 0.38)
          for (let side of [-1, 1])
            detail(x + a, 1.36, z + side * 1.41, 0.126, 2.67, 0.12, s > 0 ? 'oxide' : 'cargo')
        sign(x, 1.57, z + 1.49, 'FS   /   ' + (z + 15), 0, 2.6)
      }
      block(17 * s, 1.3, -18, 5, 2.6, 3, 'metal')
      block(17 * s, 3.35, -18, 2.6, 1.5, 2.5, 'cyan')
    }
    for (let z of [-9, 9]) {
      slab(0, 4, z, 16, 2.7, 'metal')
      rail(0, 4, z + Math.sign(z) * 1.28, 14, 0.11)
    }
    for (let z of [-5.5, 5.5]) door(0, z, 'blast' + z, false, 3.4)
    for (let i of [-1, 1]) {
      block(i * 3.5, 2, 0, 1.46, 4, 1.46, 'cyan')
      for (let j = 0; j < 6; j++) detail(i * 3.5, 0.16 + j * 0.74, 0, 1.67, 0.185, 1.67, 'metal')
    }
    slab(0, 4, 0, 11, 11, 'metal')
    for (let i of [-1, 1]) {
      block(i * 3, 5.25, 0, 1.67, 2.5, 1.67, 'metal')
      detail(i * 3, 6.58, 0, 1.81, 0.19, 1.81, 'cyan')
      detail(i * 3, 6.98, 0, 1.47, 0.62, 1.47, 'edge')
      detail(i * 3, 5.53, 0, 1.72, 0.14, 1.72, 'brass')
      for (let j = 0; j < 3; j++) detail(i * 3, 4.32 + j * 0.32, 0.86, 1.2, 0.15, 0.07, 'slate')
      block(i * 16, 2, -5, 2.23, 4, 2.23, 'metal')
      detail(i * 16, 4.11, -5, 2.66, 0.24, 2.66, 'edge')
      detail(i * 16, 5.74, -5, 0.19, 3.42, 0.19, 'metal')
      detail(i * 16, 7.55, -5, 0.31, 0.32, 0.31, 'red')
    }
    sign(0, 3.42, 5.77, 'R-04   /   CORE', 0, 3.32)
    loot.push([0, 4, -9, 'sniper'], [-9, 4, 5, 'smg'])
  } else {
    for (let s of [-1, 1]) {
      slab(s * 10, 4, -5, 6, 17, 'sand')
      stairs(10 * s, 0, 11.5, 0, -8, 4, 'sand')
      stairs(10 * s, 0, -21.5, 0, 8, 4, 'sand')
      for (let z of [-12, -6, 0, 3]) {
        pillar(12 * s, z, 4, 0, 'sand')
        pillar(8 * s, z, 4, 0, 'sand')
      }
      for (let z of [-10, -3, 2]) pillar(11 * s, z, 3 + Math.abs(z % 3), 4, 'sand')
      for (let j = 0; j < 4; j++)
        block(s * 17, 0.39 + j * 0.78, 15, 7 - j * 1.28, 0.78, 7 - j * 1.32, 'sand')
      for (let z of [10, 18]) {
        pillar(s * 4, z, 6, 0, 'sand')
        lamp(s * 4, 3, z + 0.6)
      }
      block(s * 4, 2, 14, 4, 4, 0.46, 'sand')
      windowPane(s * 7.5, 14, 'glass' + s)
      for (let i = 0; i < 3; i++) block(s * (6 + i * 0.44), 0.48 + i * 0.92, -10, 1, 0.96, 2, 'sand')
    }
    door(0, 14, 'tomb', false, 4)
    block(0, 6.3, 10, 9.8, 0.78, 1.29, 'sand')
    slab(0, 4, -11, 14, 3, 'sand')
    rail(0, 4, -12.45, 13, 0.12)
    for (let i = 0; i < 5; i++) detail(0, 4.33 + i * 0.31, 14, 13 - i * 2, 0.34, 1.4, 'sand')
    loot.push([0, 4, -11, 'sniper'], [10, 4, -3, 'shotgun'])
  }
  const testY = manor ? -4 : 0,
    testZ = manor ? -5 : temple ? -6.55 : 0
  control(
    'test',
    0,
    testY + 0.91,
    testZ,
    manor ? 'Traitor tester' : temple ? 'Rune tester' : 'Bio-scanner',
  )
  for (let i of [-1, 1]) {
    block(1.54 * i, testY + 1.35, testZ, 0.26, 2.7, 0.48, trim)
    detail(1.54 * i, testY + 1.4, testZ + 0.249, 0.1, 2.37, 0.038, 'cyan')
  }
  block(0, testY + 2.78, testZ, 3.4, 0.25, 0.51, trim)
  sign(0, testY + 2.79, testZ + 0.27, manor ? 'TESTER' : temple ? 'RUNE  /  TRIAL' : 'BIO SCAN', 0, 2.65)
  for (let [x, z] of [
    [-4, 8],
    [4, 8],
    [-14, 6],
    [14, 6],
    [13, -11],
    [-15, -12],
    [-3, 19],
    [6, -18],
    [-8, -17],
    [-21, 5],
    [21, -6],
    [8, 2],
  ]) {
    props.push([
      x,
      0.55,
      z,
      props.length % 3 === 1 ? 'barrel' : props.length % 3 === 2 && manor ? 'chair' : 'crate',
    ])
  }
  for (let s of [-1, 1]) {
    props.push([s * 6, -3.45, -2, 'crate'], [s * 2, -3.45, 7, 'barrel'])
    loot.push(
      [s * 2, 0, 10, 'shotgun'],
      [s * 14, 0, -7, 'smg'],
      [s * 12, -4, 6, 'sniper'],
      [s * 20, 0, 9, 'smg'],
      [s * 8, 0, -18, 'shotgun'],
    )
    for (let [x, z] of [
      [2, 17.6],
      [15, 8],
      [21, 2],
      [21, -9],
      [10, -16],
      [3, 7.1],
      [6, -8],
      [12, 20],
    ]) {
      spawns.push([s * x, 0, z])
      patrol.push([s * x, 0, z])
    }
  }
  spawns.unshift(frost ? [-9, 4, 9.9] : manor ? [0, 0, 15.5] : [0, 0, 12.9])
  patrol.push([0, 0, 9], [0, 0, -11], [0, -4, 0], [-15, 0, 0], [15, 0, 0])
  return { index, boxes, decor, switches, props, loot, lights, labels, spawns, patrol }
}

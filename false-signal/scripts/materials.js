// Turn partial-alpha material scans into periodic PBR maps. Re-run after replacing a source.
import { PNG } from 'pngjs'
import fs from 'node:fs'
import { textures, clamp } from '../public/rules.js'
function src(n) {
  const file = 'scripts/sources/' + n + '.png'
  return fs.existsSync(file)
    ? PNG.sync.read(fs.readFileSync(file))
    : new PNG({ width: 1, height: 1, fill: true })
}
const dest = (n, buffer) =>
  fs.writeFileSync(
    'public/assets/textures/' + n + '.png',
    PNG.sync.write(buffer, { colorType: n.endsWith('_roughness') ? 0 : 2 }),
  )
let seed = 1
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  return (seed >>> 0) / 4294967296
}
const hash = (x, y) => Math.sin(128.51 * x + 234.13 * y) * 0.5
const N = 1024,
  T = Math.PI * 2
const base = [
  [108, 112, 118],
  [117, 77, 51],
  [143, 148, 151],
  [170, 192, 209],
  [120, 28, 39],
  [206, 159, 99],
]
function generate(id, k) {
  let raw = src(id + '_albedo'),
    rgb = base[k]
  let a = new PNG({ width: N, height: N }),
    b = new PNG({ width: N, height: N }),
    r = new PNG({ width: N, height: N }),
    height = new Float32Array(N * N)
  function pixel(x, y, ch) {
    const idx = (Math.floor((y * raw.height) / N) * raw.width + Math.floor((x * raw.width) / N)) * 4
    return ((raw.data[idx + ch] - rgb[ch]) * raw.data[idx + 3]) / 255
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const n = y * N + x,
        i = n * 4,
        u = (T * x) / N,
        v = (T * y) / N
      let W = [128, 512, 512, 256, 128, 256][k],
        H = [64, 64, 512, 256, 128, 128][k]
      let Y = y + (k === 0 ? 1.65 * Math.sin(u * 9) : 0),
        row = Math.floor(Y / H),
        X = x + ([0, 1, 5].includes(k) ? (row * W) / 2 : 0) + (k === 0 ? Math.sin(12 * v) * 2 : 0),
        column = Math.floor(X / W)
      let dx = Math.abs(X - Math.round(X / W) * W),
        dy = Math.abs(Y - Math.round(Y / H) * H)
      let grain = random() - 0.5,
        stone = k === 0 || k === 5
      let seam = Math.min(dx, dy) + (stone ? grain * 2 : 0)
      let side = k === 4 ? 0 : Math.max(0, 1 - seam / (stone ? 4 : 1.9))
      let f =
        Math.sin(8 * u + 2 * Math.sin(7 * v)) +
        Math.sin(6 * v + Math.sin(4 * u)) +
        Math.sin(14 * u + 15 * v)
      let tilt = hash(((column % (N / W)) + N / W) % (N / W), ((row % (N / H)) + N / H) % (N / H))
      let m =
        grain * (stone ? 27 : 14) +
        f * (stone ? 5 : 2.4) +
        tilt * (stone ? 34 : k === 4 ? 0 : 14) -
        side * 51
      if (k === 1) m += 8 * Math.sin(v * 130 + Math.sin(5 * u + v * 3) * 2)
      if (k === 3 && Math.hypot(dx - 13, dy - 13) < 4) m -= 48
      if (k === 4) m += 3 * Math.sin(u * 256) * Math.cos(v * 256)
      let fade = clamp(Math.min(x, N - x - 1, y, N - y - 1) / 68, 0, 1)
      for (let c = 0; c < 3; c++)
        a.data[i + c] = clamp(rgb[c] + m + pixel(x, y, c) * fade * (k === 4 ? 0.95 : 0.72), 0, 255)
      height[n] = a.data[i + 1] / 255 - side * 0.19
      r.data.fill(
        clamp((k === 3 ? 149 : k === 1 ? 177 : 219) - grain * 22 + side * 18, 0, 255),
        i,
        i + 3,
      )
      a.data[i + 3] = r.data[i + 3] = 255
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let idx = (y * N + x) * 4,
        h = (x, y) => height[((y + N) % N) * N + ((x + N) % N)]
      let dx = (h(x - 1, y) - h(x + 1, y)) * 2,
        dy = (h(x, y + 1) - h(x, y - 1)) * 2,
        s = 127 / Math.hypot(dx, dy, 1)
      b.data.set([128 + s * dx, 128 + s * dy, 128 + s, 255], idx)
    }
  dest(id + '_albedo', a)
  dest(id + '_normal', b)
  dest(id + '_roughness', r)
}
textures.forEach(generate)
for (let cold of [false, true]) {
  let id = cold ? 'skybox_blizzard' : 'skybox_twilight',
    raw = src(id),
    out = new PNG({ width: N * 2, height: N })
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N * 2; x++) {
      let a = (x * T) / N / 2,
        v = y / N,
        h = Math.min(1, v * 2.1),
        i = (y * N * 2 + x) * 4
      let m =
        0.5 +
        0.09 * Math.sin(a * 6) +
        0.024 * Math.sin(a * 19) +
        0.019 * Math.cos(a * 28) +
        0.008 * Math.cos(a * 79)
      let cloud =
        Math.sin(9 * a + 26 * v) +
        Math.sin(13 * a - 36 * v) * 0.52 +
        Math.sin(a * 5 + 9 * v) +
        Math.sin(a * 18 + 74 * v) * 0.28
      let c0 = cold ? [38, 79, 118] : [9, 16, 47],
        c1 = cold ? [216, 237, 251] : [226, 131, 116]
      let idx = (Math.floor(v * raw.height) * raw.width + Math.floor((x * raw.width) / N / 2)) * 4
      let alpha = (raw.data[idx + 3] / 255) * clamp(Math.min(x, 2 * N - 1 - x) / 165, 0, 0.73)
      let star = !cold && v < 0.42 && random() > 0.9991 ? 100 : 0
      for (let c = 0; c < 3; c++) {
        let tint = c0[c] * (1 - h) + c1[c] * h + cloud * 12 * h + star + random() * 2
        if (v > m) tint = (cold ? [126, 158, 186] : [42, 50, 74])[c] + cloud * 6
        if (v > 0.56 + 0.025 * Math.cos(23 * a) + 0.012 * Math.sin(96 * a))
          tint = (cold ? [87, 113, 142] : [19, 25, 41])[c]
        out.data[i + c] = clamp(tint * (1 - alpha) + raw.data[idx + c] * alpha, 0, 255)
      }
      out.data[i + 3] = 255
    }
  dest(id, out)
}

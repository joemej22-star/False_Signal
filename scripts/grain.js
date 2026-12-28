import { PNG } from 'pngjs'
import fs from 'node:fs'
for (let mask of [false, true]) {
  const a = new PNG({ width: 400, height: 400 })
  for (let i = 0; i < a.data.length; i += 4) {
    let v = mask ? 255 : Math.random() * 180
    a.data.set([v, v, v, mask ? (Math.random() < 0.06 ? Math.random() * 220 : 255) : 255], i)
  }
  fs.writeFileSync('public/assets/ui/' + (mask ? 'wear' : 'grain') + '.png', PNG.sync.write(a))
}

// Offline encoding only. The built-in server negotiates WebP and keeps the source PNG fallback.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
for (const dir of ['textures', 'ui']) {
  const path = 'public/assets/' + dir + '/'
  for (const fn of fs.readdirSync(path)) {
    const name = path + fn
    if (!fn.endsWith('.png') || fs.statSync(name).size < 250000) continue
    const dest = name.slice(0, -4) + '.webp'
    const quality = fn.includes('_normal') ? '95' : fn.includes('roughness') ? '86' : '91'
    const run = spawnSync(
      'magick',
      [name, '-strip', '-quality', quality, '-define', 'webp:method=5', dest],
      { stdio: 'inherit' },
    )
    if (run.error || run.status !== 0)
      throw Error('Install ImageMagick with WebP support to regenerate optional compressed textures.')
    if (fs.statSync(dest).size >= fs.statSync(name).size) fs.unlinkSync(dest)
  }
}

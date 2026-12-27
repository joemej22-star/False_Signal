import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import fs from 'node:fs'
import { files, build } from '../public/models.js'
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
for (const [id, path] of Object.entries(files)) {
  const file = 'public/assets/' + path
  if (fs.existsSync(file) && !process.argv.includes('--replace')) continue
  let g = build(id)
  g.userData.authoredSockets = true
  const data = await new GLTFExporter().parseAsync(g, { binary: true, trs: true })
  fs.writeFileSync(file, Buffer.from(data))
}

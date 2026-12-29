// Regenerate original costume meshes locally with Blender (no paid API).
import { spawnSync } from 'node:child_process'
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skinCatalog } from '../public/skins.js'
const here=dirname(fileURLToPath(import.meta.url))
const dest=join(here,'../public/assets/skins')
const temp=mkdtempSync(join(tmpdir(),'false-signal-skins-'))
function run(command,args) {
  const result=spawnSync(command,args,{stdio:'inherit'})
  if(result.error) throw result.error
  if(result.status!==0) throw new Error(command+' exited with '+result.status)
}
try {
  const cat=join(temp,'catalog.json'), previews=join(temp,'previews')
  writeFileSync(cat,JSON.stringify(skinCatalog.slice(1)))
  run(process.env.BLENDER_PATH||'blender',['-b','-t','2','--python',join(here,'generate_skins.py'),'--',dest,cat,previews])
  if(process.argv.includes('--previews'))
    run(process.env.PYTHON_PATH||(process.platform==='win32'?'python':'python3'),[join(here,'render_skin_previews.py'),previews,dest,join(here,'../False-Signal-Skins-Preview.png')])
} finally {rmSync(temp,{recursive:true,force:true})}

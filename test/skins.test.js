import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Vector3, Texture } from 'three'
import { PNG } from 'pngjs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { skinCatalog, validSkin } from '../public/skins.js'
import { prepareSkinModel } from '../public/models.js'
const dir = new URL('../public/assets/skins/', import.meta.url)
test('All thirty generated original GLB skins are valid, small, foot-aligned and articulated', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'))
  assert.equal(manifest.length, 30)
  assert.deepEqual(manifest.map(m => m.id), skinCatalog.slice(1).map(s => s[0]))
  for (const spec of manifest) {
    const bytes = await readFile(new URL(spec.file, dir))
    assert.equal(bytes.length, spec.bytes)
    assert.ok(bytes.length < 1024 * 1024, spec.id)
    assert.equal(bytes.toString('ascii',0,4),'glTF')
    const loader = new GLTFLoader()
    loader.register(parser=>({name:'VerifiedNodeTextures',async loadTexture(i){
      const info=parser.json.images[parser.json.textures[i].source]
      const raw=await parser.getDependency('bufferView',info.bufferView)
      const decoded=PNG.sync.read(Buffer.from(raw))
      const texture=new Texture({width:decoded.width,height:decoded.height,data:decoded.data})
      texture.flipY=false; texture.needsUpdate=true; return texture
    }}))
    const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
    const model = prepareSkinModel(spec.id, scene)
    const bounds = new Box3().setFromObject(model)
    assert.ok(Math.abs(bounds.min.y)<.025, spec.id)
    assert.ok(Math.abs(bounds.getSize(new Vector3()).y-1.88)<.025,spec.id)
    let triangles=0, meshes=0, normals=0
    model.traverse(n => {
      if (!n.isMesh) return
      meshes++
      triangles+=(n.geometry.index?.count ?? n.geometry.attributes.position.count)/3
      assert.ok(n.material.isMeshStandardMaterial,spec.id)
      assert.ok(n.geometry.attributes.color,spec.id+' missing vertex colors')
      assert.equal(n.material.vertexColors,true)
      assert.ok(n.geometry.attributes.uv, spec.id)
      assert.ok(n.material.map?.image?.width, spec.id)
      if(n.material.normalMap)normals++
    })
    assert.equal(triangles,spec.triangles,spec.id)
    assert.ok(normals>0,spec.id)
    assert.ok(triangles<18000 && meshes>=5,spec.id)
    const a=model.clone(true),b=model.clone(true)
    a.getObjectByName('rightArm').rotation.x=1.23
    assert.notEqual(b.getObjectByName('rightArm').rotation.x,1.23)
    assert.equal(a.userData.costume, spec.id)
    assert.ok(a.getObjectByName('RightGrip').parent.name==='rightArm')
    assert.equal(validSkin(spec.id),spec.id)
  }
})

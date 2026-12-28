import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { classicShots, classicReloads } from '../public/audio.js'

const assets = fileURLToPath(new URL('../public/assets/', import.meta.url))
const classic = path.join(assets, 'classic')
const manifest = JSON.parse(fs.readFileSync(path.join(classic, 'manifest.json')))
function glb(file) {
  const b = fs.readFileSync(path.join(classic, file))
  assert.equal(b.toString('ascii', 0, 4), 'glTF')
  assert.equal(b.readUInt32LE(4), 2)
  assert.equal(b.readUInt32LE(8), b.length)
  const n = b.readUInt32LE(12)
  const j = JSON.parse(b.toString('utf8', 20, 20 + n))
  assert.equal(b.readUInt32LE(16), 0x4e4f534a)
  assert.ok(j.images.length > 0)
  assert.ok(
    j.meshes.every((m) =>
      m.primitives.every(
        (p) => p.attributes.POSITION !== undefined && p.attributes.TEXCOORD_0 !== undefined,
      ),
    ),
  )
  return j
}
test('The supplied characters have textured meshes, independent skin data, movement clips and sockets', () => {
  assert.equal(Object.keys(manifest.characters).length, 2)
  for (const entry of Object.values(manifest.characters)) {
    const j = glb(entry)
    assert.ok(j.skins[0].joints.length >= 40)
    for (const name of ['HeadSocket', 'RightHand', 'LeftHand', 'RightThigh', 'LeftUpperArm'])
      assert.ok(j.nodes.some((n) => n.name === name))
    for (const name of ['idle', 'walk_pistol', 'run_rifle', 'crouch_pistol', 'crouchwalk_rifle'])
      assert.ok(j.animations.some((a) => a.name === name))
  }
})
test('All eight classic equipment sets have view, held and pickup GLBs with authored textures', () => {
  assert.equal(Object.keys(manifest.weapons).length, 8)
  for (const [id, modes] of Object.entries(manifest.weapons)) {
    const view = glb(modes.view)
    assert.ok(view.skins[0].joints.length > 0)
    for (const name of ['idle', 'fire', 'draw'])
      assert.ok(
        view.animations.some((a) => a.name === name),
        id + ' ' + name,
      )
    if (!['c4_bomb', 'tactical_knife'].includes(id))
      assert.ok(view.animations.some((a) => a.name === 'reload'))
    glb(modes.held)
    glb(modes.world)
  }
})
test('Every sound manifest and gameplay sample resolves to an uploaded WAV', () => {
  const names = new Set([
    ...Object.values(manifest.sounds).flat(),
    ...Object.values(classicShots).flat(),
    ...Object.values(classicReloads).flat(),
  ])
  assert.equal(names.size, 37)
  for (const name of names) {
    const b = fs.readFileSync(path.join(assets, 'audio/cs16', name + '.wav'))
    assert.equal(b.toString('ascii', 0, 4), 'RIFF')
    assert.equal(b.toString('ascii', 8, 12), 'WAVE')
  }
})

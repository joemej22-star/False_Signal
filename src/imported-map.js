import { readFileSync } from 'node:fs'
import { importedMaps } from '../public/map-catalog.js'
const cache = new Map()
export function importedLayout(index) {
  const entry = importedMaps[index - 3]
  if (!entry) throw Error('Unknown imported map')
  if (!cache.has(entry.asset)) {
    const map = JSON.parse(
      readFileSync(
        new URL('../public/assets/maps/' + entry.asset + '/world.json', import.meta.url),
        'utf8',
      ),
    )
    // The server only keeps authoritative collision, points and navigation data.
    delete map.render
    if (cache.size >= 3) cache.delete(cache.keys().next().value)
    cache.set(entry.asset, map)
  }
  return { ...cache.get(entry.asset), index, id: entry.id, asset: entry.asset }
}

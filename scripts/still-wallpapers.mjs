/**
 * Draw the still wallpapers, for places that can't run the live one:
 * recovery, the installer's art, the site.
 *
 *     node scripts/still-wallpapers.mjs OUTDIR [WIDTHxHEIGHT] [name ...]
 *
 * One moment of the live scene (packages/app-sdk/src/wallpaper), sampled with
 * the engine's own maths, with a level of noise against banding. Writes PNG.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deflateSync, crc32 } from 'node:zlib'
import { build } from 'esbuild'

const [out, size = '2560x1600', ...only] = process.argv.slice(2)
if (!out) throw new Error('usage: node scripts/still-wallpapers.mjs OUTDIR [WIDTHxHEIGHT] [name ...]')
const [w, h] = size.split('x').map(Number)
const src = resolve(import.meta.dirname, '../packages/app-sdk/src/wallpaper')
mkdirSync(out, { recursive: true })
const bundle = resolve(out, '.engine.mjs')
await build({
  stdin: { contents: `export * from './scene'; export * from './palettes'`, resolveDir: src },
  bundle: true, format: 'esm', outfile: bundle, logLevel: 'error',
})
const { scene, sampleField, oklabToRgb, PHASE_PALETTES, STATIC_HEX, paletteFromHex } = await import(pathToFileURL(bundle))
rmSync(bundle)

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4)
  n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(body))
  return Buffer.concat([n, body, c])
}
const png = (rows) => {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
const all = {
  ...Object.fromEntries(Object.entries(PHASE_PALETTES).map(([k, p]) => [`daylight-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, p])),
  ...Object.fromEntries(Object.entries(STATIC_HEX).map(([k, hex]) => [k, paletteFromHex(hex)])),
}
for (const name of only) if (!all[name]) throw new Error(`no wallpaper "${name}": ${Object.keys(all).join(', ')}`)
for (const [name, palette] of Object.entries(all)) {
  if (only.length && !only.includes(name)) continue
  // 40 s in, every mass has left its starting place.
  const sc = scene(40_000, palette), rows = Buffer.alloc((w * 3 + 1) * h)
  let seed = 1
  for (let y = 0, i = 0; y < h; y++) {
    rows[i++] = 0
    for (let x = 0; x < w; x++) {
      const rgb = oklabToRgb(sampleField(sc, (x + 0.5) / w, (y + 0.5) / h, w / h))
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = seed / 2 ** 32
      for (const v of rgb) rows[i++] = Math.min(Math.max(v, 0), 1) * 255 + noise
    }
  }
  writeFileSync(join(out, `${name}.png`), png(rows))
  console.log(name)
}

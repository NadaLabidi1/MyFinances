/**
 * Generates build/icon.png (512px) and build/icon.ico (16–256px, PNG-compressed entries)
 * with no image dependencies: shapes are rasterised from signed distance functions.
 * Design: deep green rounded square with a rising chart line and a mint dot.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'build')
const BG = [15, 59, 44]
const LINE = [236, 245, 240]
const DOT = [79, 209, 161]

// Geometry in a 0..1 unit square.
const RADIUS = 0.22
const POINTS = [[0.22, 0.68], [0.4, 0.5], [0.54, 0.6], [0.76, 0.36]]
const STROKE = 0.055
const DOT_C = [0.76, 0.36]
const DOT_R = 0.075

function sdRoundRect(x, y) {
  const qx = Math.abs(x - 0.5) - (0.5 - RADIUS)
  const qy = Math.abs(y - 0.5) - (0.5 - RADIUS)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - RADIUS
}
function sdSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
function sdLine(x, y) {
  let d = Infinity
  for (let i = 0; i < POINTS.length - 1; i++) d = Math.min(d, sdSegment(x, y, POINTS[i], POINTS[i + 1]))
  return d - STROKE / 2
}

function render(size) {
  const px = Buffer.alloc(size * size * 4)
  const aa = 1 / size
  const cover = (d) => Math.max(0, Math.min(1, 0.5 - d / aa))
  const small = size <= 32
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size, y = (j + 0.5) / size
      const a = cover(sdRoundRect(x, y))
      // Thicker strokes at tiny sizes so the glyph stays legible.
      const line = cover(small ? sdLine(x, y) - 0.02 : sdLine(x, y))
      const dot = cover(Math.hypot(x - DOT_C[0], y - DOT_C[1]) - (small ? DOT_R + 0.02 : DOT_R))
      let c = BG
      c = c.map((v, k) => v + (LINE[k] - v) * line)
      c = c.map((v, k) => v + (DOT[k] - v) * dot)
      const o = (j * size + i) * 4
      px[o] = Math.round(c[0]); px[o + 1] = Math.round(c[1]); px[o + 2] = Math.round(c[2]); px[o + 3] = Math.round(a * 255)
    }
  }
  return px
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
function crc32(buf) {
  let c = -1
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size) {
  const rgba = render(size)
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
function ico(sizes) {
  const images = sizes.map(png)
  const header = Buffer.alloc(6); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4)
  let offset = 6 + 16 * sizes.length
  const entries = sizes.map((s, i) => {
    const e = Buffer.alloc(16)
    e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
    e.writeUInt32LE(images[i].length, 8); e.writeUInt32LE(offset, 12)
    offset += images[i].length
    return e
  })
  return Buffer.concat([header, ...entries, ...images])
}

mkdirSync(OUT, { recursive: true })
writeFileSync(join(OUT, 'icon.png'), png(512))
writeFileSync(join(OUT, 'icon.ico'), ico([16, 24, 32, 48, 64, 128, 256]))
console.log('Wrote build/icon.png and build/icon.ico')

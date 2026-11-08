// Generates PNG icons from public/favicon.svg. Run: node scripts/generate-icons.mjs
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

const svg = await readFile('public/favicon.svg')

// Apple/Android expect a full-bleed square (the OS applies its own mask), so the
// tile is drawn unrotated without transparent corners there.
const fullBleed = Buffer.from(svg.toString()
  .replace(/<rect[^>]*\/>/, '<rect width="64" height="64" fill="#7c3aed"/>')
  .replace('<g transform="rotate(-6 32 32)">', '<g transform="translate(32 32) scale(0.8) translate(-32 -32)">'))

const outputs = [
  { file: 'public/favicon-32.png', input: svg, size: 32 },
  { file: 'public/apple-touch-icon.png', input: fullBleed, size: 180 },
  { file: 'public/icon-192.png', input: fullBleed, size: 192 },
  { file: 'public/icon-512.png', input: fullBleed, size: 512 },
]

for (const { file, input, size } of outputs) {
  await sharp(input, { density: 72 * size / 64 * 2 }).resize(size, size).png({ compressionLevel: 9 }).toFile(file)
  console.log(`${file} (${size}px)`)
}

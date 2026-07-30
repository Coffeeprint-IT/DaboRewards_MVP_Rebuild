/**
 * generate-icons.mjs
 *
 * One-time pre-deployment script.
 * Converts SVG sources to the PNG assets required by browsers and PWA.
 *
 * Prerequisites:
 *   pnpm add -D @resvg/resvg-js -w   (run once from the repo root)
 *
 * Usage:
 *   node scripts/generate-icons.mjs
 *
 * Outputs (written to apps/consumer-web/public/):
 *   icon-192.png        — PWA manifest icon
 *   icon-512.png        — PWA manifest icon (splash screen)
 *   apple-touch-icon.png — iOS Add-to-Home-Screen
 *   og-image.png        — Open Graph / Twitter Card (1200×630)
 */

import { Resvg }    from '@resvg/resvg-js'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath }    from 'node:url'

const __dir = dirname(fileURLToPath(import.meta.url))
const root  = resolve(__dir, '..')
const pub   = resolve(root, 'apps/consumer-web/public')

function svgToPng(svgPath, outPath, width, height) {
  const svg = readFileSync(svgPath, 'utf8')
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false },
  })
  const rendered = resvg.render()
  const png = rendered.asPng()
  writeFileSync(outPath, png)
  console.log(`✓  ${outPath.replace(root, '.')}  (${width}×${height ?? width})`)
}

const faviconSvg = resolve(pub, 'favicon.svg')
const ogSvg      = resolve(pub, 'og-image.svg')

if (!existsSync(faviconSvg)) {
  console.error(`✗  favicon.svg not found at ${faviconSvg}`)
  process.exit(1)
}
if (!existsSync(ogSvg)) {
  console.error(`✗  og-image.svg not found at ${ogSvg}`)
  process.exit(1)
}

console.log('Generating PNG assets…\n')

svgToPng(faviconSvg, resolve(pub, 'icon-192.png'),        192)
svgToPng(faviconSvg, resolve(pub, 'icon-512.png'),        512)
svgToPng(faviconSvg, resolve(pub, 'apple-touch-icon.png'), 180)
svgToPng(ogSvg,      resolve(pub, 'og-image.png'),       1200, 630)

console.log('\nDone. Add these files to git and redeploy.')
console.log('Then update vite.config.ts manifest icons to include icon-192.png and icon-512.png.')

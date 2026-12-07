#!/usr/bin/env node
/**
 * @file generate-icons.mjs
 * One-off PWA icon generator (dev-only, uses sharp — NOT a runtime dep).
 * Renders public/medistock.svg to PNG at the sizes the web manifest needs.
 * Run once with `node scripts/generate-icons.mjs`, then `npm uninstall sharp`.
 *
 * Artwork: the SVG is a cyan rounded square on transparency. Every PNG is
 * composited onto the app background (#030712) so no launcher ever shows
 * black/transparent corners. The maskable icon keeps the artwork at 80%
 * inside the safe zone, per the maskable-icon spec.
 */
import sharp from 'sharp';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const BG = '#030712';
const svg = await sharp(join(root, 'public', 'medistock.svg'))
  .png()
  .toBuffer();

async function icon(name, size, artworkSize) {
  const art = await sharp(svg).resize(artworkSize, artworkSize).png().toBuffer();
  await sharp({
    create: { width: size, height: size, channels: 4, background: BG }
  })
    .composite([
      {
        input: art,
        left: Math.round((size - artworkSize) / 2),
        top: Math.round((size - artworkSize) / 2)
      }
    ])
    .png()
    .toFile(join(outDir, name));
  process.stdout.write(`wrote public/icons/${name} (${size}x${size})\n`);
}

await icon('icon-192.png', 192, 192);
await icon('icon-512.png', 512, 512);
await icon('icon-maskable-512.png', 512, 410);
await icon('apple-touch-icon.png', 180, 180);
process.stdout.write('done — 4 icons generated\n');

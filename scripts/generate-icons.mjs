import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const ICONS_DIR = path.join(ROOT, 'public', 'icons');
const IOS_ICON_DIR = path.join(
  ROOT,
  'ios',
  'App',
  'App',
  'Assets.xcassets',
  'AppIcon.appiconset'
);

const OUTPUTS = [
  // Web / PWA
  { src: 'icon.svg', dest: path.join(ICONS_DIR, 'icon-1024.png'), size: 1024, bg: '#0B0D14' },
  { src: 'icon.svg', dest: path.join(ICONS_DIR, 'icon-512.png'), size: 512, bg: '#0B0D14' },
  {
    src: 'icon-maskable.svg',
    dest: path.join(ICONS_DIR, 'icon-maskable-512.png'),
    size: 512,
    bg: '#0B0D14'
  },
  { src: 'icon.svg', dest: path.join(ICONS_DIR, 'icon-192.png'), size: 192, bg: '#0B0D14' },
  { src: 'icon.svg', dest: path.join(ICONS_DIR, 'apple-touch-icon.png'), size: 180, bg: '#0B0D14' },
  { src: 'icon.svg', dest: path.join(ICONS_DIR, 'favicon-32.png'), size: 32, bg: '#0B0D14' },
  { src: 'icon-light.svg', dest: path.join(ICONS_DIR, 'icon-light-192.png'), size: 192, bg: '#F7F8FA' },
  { src: 'icon-light.svg', dest: path.join(ICONS_DIR, 'icon-light-180.png'), size: 180, bg: '#F7F8FA' },
  { src: 'icon-light.svg', dest: path.join(ICONS_DIR, 'favicon-light-32.png'), size: 32, bg: '#F7F8FA' },
  // Root fallback for external signers
  { src: 'icon.svg', dest: path.join(ROOT, 'public', 'apple-touch-icon.png'), size: 180, bg: '#0B0D14' },
  // iOS 18 AppIcon
  { src: 'icon-light.svg', dest: path.join(IOS_ICON_DIR, 'AppIcon-Light.png'), size: 1024, bg: '#F7F8FA' },
  { src: 'icon.svg', dest: path.join(IOS_ICON_DIR, 'AppIcon-Dark.png'), size: 1024, bg: '#0B0D14' },
  { src: 'icon-tinted.svg', dest: path.join(IOS_ICON_DIR, 'AppIcon-Tinted.png'), size: 1024, bg: '#0A0B0E' }
];

async function samplePixel(filePath, x, y) {
  const { data, info } = await sharp(filePath)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const idx = (y * info.width + x) * info.channels;
  return [data[idx], data[idx + 1], data[idx + 2]];
}

async function main() {
  const svgBuffers = new Map();
  for (const name of ['icon.svg', 'icon-maskable.svg', 'icon-light.svg', 'icon-tinted.svg']) {
    svgBuffers.set(name, await fs.readFile(path.join(ICONS_DIR, name)));
  }

  for (const out of OUTPUTS) {
    const svg = svgBuffers.get(out.src);
    await sharp(svg, { density: 144 })
      .resize(out.size, out.size, { kernel: sharp.kernel.lanczos3 })
      .flatten({ background: out.bg })
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toFile(out.dest);

    const meta = await sharp(out.dest).metadata();
    if (meta.width !== out.size || meta.height !== out.size) {
      throw new Error(`Dimension mismatch for ${out.dest}: got ${meta.width}x${meta.height}, expected ${out.size}x${out.size}`);
    }
    if (meta.channels !== 3 || meta.hasAlpha) {
      throw new Error(`Alpha channel detected in ${out.dest}: channels=${meta.channels}, hasAlpha=${meta.hasAlpha}`);
    }
    console.log(
      `OK ${path.relative(ROOT, out.dest)} (${meta.width}x${meta.height}, RGB, no alpha)`
    );
  }

  // Sanity pixel checks on 1024px iOS icons
  for (const file of ['AppIcon-Dark.png', 'AppIcon-Light.png', 'AppIcon-Tinted.png']) {
    const full = path.join(IOS_ICON_DIR, file);
    const corner = await samplePixel(full, 10, 10);
    const dot = await samplePixel(full, 699, 325);
    const lightFacet = await samplePixel(full, 495, 420);
    const darkFacet = await samplePixel(full, 529, 420);
    const lum = (rgb) => Math.round(0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]);
    console.log(
      `VERIFY ${file}: corner=${JSON.stringify(corner)} dot=${JSON.stringify(dot)} lightFacet=${JSON.stringify(lightFacet)}(L=${lum(lightFacet)}) darkFacet=${JSON.stringify(darkFacet)}(L=${lum(darkFacet)})`
    );
    if (lum(lightFacet) <= lum(darkFacet)) {
      throw new Error(`Expected lightFacet brighter than darkFacet in ${file}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

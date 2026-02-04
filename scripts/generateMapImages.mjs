import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const INPUT_PATH = path.join(ROOT, "public", "map", "base.png");
const OUTPUT_DIR = path.join(ROOT, "public", "map", "generated");

const ensureDir = async () => {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
};

const resizeToMaxWidth = async (input, output, maxWidth) => {
  await sharp(input)
    .resize({ width: maxWidth, withoutEnlargement: true })
    .png()
    .toFile(output);
};

const extractQuadrant = async ({ left, top, width, height }, output, maxSize) => {
  const extracted = sharp(INPUT_PATH).extract({ left, top, width, height });
  const meta = await extracted.metadata();
  const outWidth = meta.width ?? width;
  const outHeight = meta.height ?? height;
  const scale = Math.min(1, maxSize / outWidth, maxSize / outHeight);
  if (scale < 1) {
    await extracted
      .resize({ width: Math.round(outWidth * scale), height: Math.round(outHeight * scale) })
      .png()
      .toFile(output);
  } else {
    await extracted.png().toFile(output);
  }
};

const main = async () => {
  await ensureDir();

  const baseMeta = await sharp(INPUT_PATH).metadata();
  const width = baseMeta.width ?? 0;
  const height = baseMeta.height ?? 0;
  if (!width || !height) {
    throw new Error("Unable to read base.png dimensions");
  }

  await resizeToMaxWidth(INPUT_PATH, path.join(OUTPUT_DIR, "base_low.png"), 2048);
  await resizeToMaxWidth(INPUT_PATH, path.join(OUTPUT_DIR, "base_mid.png"), 4096);

  const halfWidth = Math.floor(width / 2);
  const halfHeight = Math.floor(height / 2);
  const rightWidth = width - halfWidth;
  const bottomHeight = height - halfHeight;

  const quadrants = [
    { id: "q0", left: 0, top: 0, width: halfWidth, height: halfHeight },
    { id: "q1", left: halfWidth, top: 0, width: rightWidth, height: halfHeight },
    { id: "q2", left: 0, top: halfHeight, width: halfWidth, height: bottomHeight },
    { id: "q3", left: halfWidth, top: halfHeight, width: rightWidth, height: bottomHeight },
  ];

  for (const quad of quadrants) {
    const output = path.join(OUTPUT_DIR, `base_hi_${quad.id}.png`);
    await extractQuadrant(quad, output, 8192);
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

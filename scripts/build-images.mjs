import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const output = path.join(root, "dist");
const supportedExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const goodsWidths = [360, 640, 960, 1200];
const profileSource = "assets/img/uploads/series-stand.png";
const profileTarget = "assets/img/derived/profile-default-400.webp";
const webpOptions = { quality: 90, effort: 6, alphaQuality: 100 };

const normalize = value => String(value || "").replace(/^\.\//, "").replaceAll("\\", "/");
const hash = value => createHash("sha256").update(value).digest("hex").slice(0, 16);

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
}

const goodsData = await readJson("data/goods.json");
const seriesData = await readJson("data/series.json");
const ssData = await readJson("data/ss.json");
const goods = Array.isArray(goodsData) ? goodsData : goodsData.goods;
const series = Array.isArray(seriesData) ? seriesData : seriesData.series;
const ssEntries = Array.isArray(ssData?.entries)
  ? ssData.entries
  : (Array.isArray(ssData?.sections) ? ssData.sections : []).flatMap(section => Array.isArray(section.entries) ? section.entries : []);
const usages = new Map();
const detailSources = new Set();

function register(source, widths) {
  const key = normalize(source);
  if (!key || !supportedExtensions.has(path.extname(key).toLowerCase())) return;
  if (!usages.has(key)) usages.set(key, new Set());
  widths.forEach(width => usages.get(key).add(width));
}

for (const item of goods || []) {
  register(item.image, goodsWidths);
  detailSources.add(normalize(item.image));
}
for (const item of series || []) register(item.cover, [256]);
for (const item of ssEntries) {
  register(item.image, [1200, 1600]);
  detailSources.add(normalize(item.image));
}
register(profileSource, [400]);

function orientedSize(metadata) {
  const rotated = Number(metadata.orientation) >= 5 && Number(metadata.orientation) <= 8;
  return {
    width: rotated ? metadata.height : metadata.width,
    height: rotated ? metadata.width : metadata.height
  };
}

async function generate(source, target, width) {
  const targetPath = path.join(output, target);
  try {
    const existing = await sharp(targetPath).metadata();
    if (existing.format === "webp" && existing.width === width && existing.height) {
      return { width: existing.width, height: existing.height };
    }
  } catch {}

  await mkdir(path.dirname(targetPath), { recursive: true });
  await sharp(path.join(root, source))
    .rotate()
    .toColourspace("srgb")
    .resize({ width, fit: "inside", withoutEnlargement: true })
    .webp(webpOptions)
    .toFile(path.join(output, target));

  const metadata = await sharp(path.join(output, target)).metadata();
  if (metadata.width !== width || !metadata.height || metadata.format !== "webp") {
    throw new Error(`衍生图尺寸校验失败：${target}`);
  }
  return { width: metadata.width, height: metadata.height };
}

const manifest = { version: 1, images: {} };
let generatedCount = 0;
let failedCount = 0;

async function processSource(source, requestedWidths) {
  try {
    const inputPath = path.join(root, source);
    const input = await readFile(inputPath);
    const metadata = await sharp(inputPath).metadata();
    if ((metadata.pages || 1) > 1) return;
    const originalSize = orientedSize(metadata);
    if (!originalSize.width || !originalSize.height) return;

    const contentHash = hash(input);
    const pathHash = hash(source);
    const variants = [];
    const targetWidths = new Set(requestedWidths);
    if (detailSources.has(source) && originalSize.width < 960) targetWidths.add(originalSize.width);

    for (const width of [...targetWidths].sort((a, b) => a - b)) {
      if (width > originalSize.width) continue;
      const relativeTarget = `assets/img/derived/${pathHash}/${contentHash}-${width}.webp`;
      const dimensions = await generate(source, relativeTarget, width);
      variants.push({ width: dimensions.width, height: dimensions.height, src: relativeTarget });
      generatedCount += 1;
    }

    if (variants.length) {
      manifest.images[source] = {
        original: source,
        width: originalSize.width,
        height: originalSize.height,
        variants
      };
    }
  } catch (error) {
    failedCount += 1;
    console.warn(`::warning::图片优化失败，已保留原图回退：${source}：${error.message}`);
  }
}

const sources = [...usages];
let nextSourceIndex = 0;
async function worker() {
  while (nextSourceIndex < sources.length) {
    const index = nextSourceIndex++;
    await processSource(...sources[index]);
  }
}
await Promise.all(Array.from({ length: Math.min(4, sources.length) }, worker));

try {
  const sourceMetadata = await sharp(path.join(root, profileSource)).metadata();
  const sourceSize = orientedSize(sourceMetadata);
  if ((sourceMetadata.pages || 1) === 1 && sourceSize.width >= 400) {
    await generate(profileSource, profileTarget, 400);
    generatedCount += 1;
  }
} catch (error) {
  failedCount += 1;
  console.warn(`::warning::默认立绘优化失败，已保留原图回退：${error.message}`);
}

await writeFile(
  path.join(output, "data", "image-manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`
);

console.log(`图片构建完成：${generatedCount} 张衍生图，${Object.keys(manifest.images).length} 条清单记录，${failedCount} 张原图回退。`);

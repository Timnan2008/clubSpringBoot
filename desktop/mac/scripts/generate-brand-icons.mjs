import { chromium } from "playwright-core";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repository = resolve(project, "..", "..");
const brand = join(project, "assets", "brand");
const pngDirectory = join(brand, "png");
const webBrand = join(repository, "src", "main", "resources", "static", "brand");
const webPngDirectory = join(webBrand, "png");
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
const variants = ["dark", "light"];
const browserCandidates = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const executablePath = browserCandidates.find(existsSync);

if (!executablePath) {
  throw new Error("未找到 Chrome 或 Edge；请通过 CHROME_PATH 指定浏览器路径。");
}

await mkdir(pngDirectory, { recursive: true });
await mkdir(webPngDirectory, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const variant of variants) {
    const svgPath = join(brand, `logo-${variant}.svg`);
    const svg = await readFile(svgPath);
    const source = `data:image/svg+xml;base64,${svg.toString("base64")}`;
    for (const size of sizes) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        `<style>html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent}img{display:block;width:${size}px;height:${size}px}</style><img src="${source}" alt="">`,
      );
      await page.locator("img").evaluate((image) => image.decode());
      await page.screenshot({
        path: join(pngDirectory, `logo-${variant}-${size}.png`),
        omitBackground: true,
      });
    }
    await copyFile(join(pngDirectory, `logo-${variant}-512.png`), join(brand, `logo-${variant}.png`));
  }
} finally {
  await browser.close();
}

function createIco(images) {
  const headerSize = 6 + images.length * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = headerSize;
  images.forEach(({ size, data }, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size === 256 ? 0 : size, entry);
    header.writeUInt8(size === 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2);
    header.writeUInt8(0, entry + 3);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

function createIcns(images) {
  const typeBySize = new Map([
    [16, "icp4"],
    [32, "icp5"],
    [64, "icp6"],
    [128, "ic07"],
    [256, "ic08"],
    [512, "ic09"],
    [1024, "ic10"],
  ]);
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(8 + data.length);
    entry.write(typeBySize.get(size), 0, 4, "ascii");
    entry.writeUInt32BE(entry.length, 4);
    data.copy(entry, 8);
    return entry;
  });
  const header = Buffer.alloc(8);
  header.write("icns", 0, 4, "ascii");
  header.writeUInt32BE(8 + entries.reduce((total, entry) => total + entry.length, 0), 4);
  return Buffer.concat([header, ...entries]);
}

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icnsSizes = [16, 32, 64, 128, 256, 512, 1024];
const darkIco = createIco(
  await Promise.all(
    icoSizes.map(async (size) => ({
      size,
      data: await readFile(join(pngDirectory, `logo-dark-${size}.png`)),
    })),
  ),
);
const darkIcns = createIcns(
  await Promise.all(
    icnsSizes.map(async (size) => ({
      size,
      data: await readFile(join(pngDirectory, `logo-dark-${size}.png`)),
    })),
  ),
);

await writeFile(join(brand, "logo-dark.ico"), darkIco);
await writeFile(join(brand, "logo-dark.icns"), darkIcns);
await copyFile(join(brand, "logo-dark.png"), join(project, "assets", "icon.png"));
await writeFile(join(project, "assets", "icon.ico"), darkIco);
await writeFile(join(project, "assets", "icon.icns"), darkIcns);

for (const variant of variants) {
  await copyFile(join(brand, `logo-${variant}.svg`), join(webBrand, `logo-${variant}.svg`));
  await copyFile(join(brand, `logo-${variant}.png`), join(webBrand, `logo-${variant}.png`));
  for (const size of sizes) {
    await copyFile(
      join(pngDirectory, `logo-${variant}-${size}.png`),
      join(webPngDirectory, `logo-${variant}-${size}.png`),
    );
  }
}
await writeFile(join(webBrand, "logo-dark.ico"), darkIco);
await writeFile(join(repository, "src", "main", "resources", "static", "favicon.ico"), darkIco);

console.log(`已生成 ${variants.length * sizes.length} 个 PNG，以及 Windows ICO 和 macOS ICNS。`);

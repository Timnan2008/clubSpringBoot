const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const project = path.resolve(__dirname, "..");
const brand = path.join(project, "assets", "brand");
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];

function svgGeometry(source) {
  return Array.from(source.matchAll(/<(rect|path|circle|linearGradient|stop|g)\b([^>]*)>/g), ([, tag, raw]) => {
    const attributes = Array.from(
      raw.matchAll(/\b(viewBox|x|y|width|height|rx|d|cx|cy|r|x1|y1|x2|y2|offset|transform)="([^"]+)"/g),
      ([, name, value]) => `${name}=${value}`,
    );
    return `${tag}:${attributes.join(";")}`;
  });
}

function pngSize(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.subarray(1, 4).toString("ascii"), "PNG");
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

test("dark and light SVGs share one 512px geometry", () => {
  const dark = fs.readFileSync(path.join(brand, "logo-dark.svg"), "utf8");
  const light = fs.readFileSync(path.join(brand, "logo-light.svg"), "utf8");
  assert.match(dark, /viewBox="0 0 512 512"/);
  assert.match(light, /viewBox="0 0 512 512"/);
  assert.deepEqual(svgGeometry(dark), svgGeometry(light));
  for (const color of ["#11100A", "#1C46A4", "#1D74EF", "#E7508C", "#FFFFFF"])
    assert.ok(dark.includes(color), `dark logo is missing ${color}`);
  for (const color of ["#F5F7FA", "#1D74EF", "#BBE800", "#FFFFFF"])
    assert.ok(light.includes(color), `light logo is missing ${color}`);
  assert.doesNotMatch(dark, /#(?:f97316|fb923c|ff8c00)/i);
  assert.doesNotMatch(light, /#(?:e7508c|ec4899|f97316|fb923c|ff8c00)/i);
  assert.match(dark, /<rect x="32" y="32" width="448" height="448"/);
});

test("every requested PNG size is square for both themes", () => {
  for (const variant of ["dark", "light"]) {
    assert.deepEqual(pngSize(path.join(brand, `logo-${variant}.png`)), [512, 512]);
    for (const size of sizes) {
      assert.deepEqual(
        pngSize(path.join(brand, "png", `logo-${variant}-${size}.png`)),
        [size, size],
      );
    }
  }
});

test("Windows icon contains the standard multi-resolution set", () => {
  const data = fs.readFileSync(path.join(project, "assets", "icon.ico"));
  assert.equal(data.readUInt16LE(0), 0);
  assert.equal(data.readUInt16LE(2), 1);
  const count = data.readUInt16LE(4);
  const dimensions = Array.from({ length: count }, (_, index) => {
    const size = data.readUInt8(6 + index * 16);
    return size || 256;
  });
  assert.deepEqual(dimensions, [16, 24, 32, 48, 64, 128, 256]);
});

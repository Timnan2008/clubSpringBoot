import { build } from "esbuild";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);
await mkdir("dist", { recursive: true });
await build({
  absWorkingDir: root,
  entryPoints: ["src/main.jsx"],
  bundle: true,
  outdir: "dist",
  format: "esm",
  minify: true,
  sourcemap: false,
  loader: { ".svg": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
});

// 作品视频小窗单独打包，避免主界面脚本进入播放器页面。
await build({
  absWorkingDir: root,
  entryPoints: ["src/player.jsx"],
  bundle: true,
  outdir: "dist",
  format: "iife",
  minify: true,
  sourcemap: false,
  loader: { ".svg": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
});

// The registered collection references raw sources for other variants. Keep the
// vendor files intact and build just the Cloud Field dependency graph.
const cloudFieldOnly = {
  name: "threeui-cloud-field",
  setup(build) {
    build.onResolve({ filter: /\.html\?raw$/ }, (args) => {
      if (!args.importer.endsWith("NeuformIsolatedEffects.tsx")) return;
      if (args.path.endsWith("/strata-cloud.html?raw")) {
        return { path: resolve(args.resolveDir, args.path.slice(0, -4)) };
      }
      return { path: args.path, namespace: "unused-threeui-source" };
    });
    build.onResolve({ filter: /(?:NeuformBatchEffects|BellFieldBackground|StreamConvergenceBackground)$/ }, (args) => {
      if (args.importer.endsWith("PortalFieldCollection.tsx")) {
        return { path: args.path, namespace: "unused-threeui-variant" };
      }
    });
    build.onLoad({ filter: /.*/, namespace: "unused-threeui-source" }, () => ({
      contents: 'export default "";',
    }));
    build.onLoad({ filter: /.*/, namespace: "unused-threeui-variant" }, () => ({
      contents: 'throw new Error("Only the Cloud Field variant is bundled in the desktop client.");',
    }));
  },
};

const cloudFrame = await build({
  absWorkingDir: root,
  entryPoints: ["src/threeui/cloud-field-frame.jsx"],
  bundle: true,
  outdir: "dist",
  format: "iife",
  jsx: "automatic",
  minify: true,
  write: false,
  loader: { ".html": "text", ".woff2": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [cloudFieldOnly],
});
await copyFile("src/index.html", "dist/index.html");
await copyFile("src/player.html", "dist/player.html");
await copyFile("src/player.css", "dist/player.css");
await copyFile("src/theme-boot.js", "dist/theme-boot.js");
await copyFile("assets/brand/logo-dark.svg", "dist/logo-dark.svg");
await copyFile("assets/brand/logo-light.svg", "dist/logo-light.svg");
// An opaque sandbox opened over file:// cannot read sibling resources. Inline
// the bundled entry so the host frame can keep its script-only sandbox.
const cloudHtml = await readFile("src/threeui/cloud-field-frame.html", "utf8");
const cloudJs = cloudFrame.outputFiles.find((file) => file.path.endsWith(".js")).text;
const cloudCss = cloudFrame.outputFiles.find((file) => file.path.endsWith(".css")).text;
await writeFile(
  "dist/cloud-field-frame.html",
  cloudHtml
    .replace("<!-- cloud-field-style -->", () => `<style>${cloudCss}</style>`)
    .replace("<!-- cloud-field-script -->", () => `<script>${cloudJs.replace(/<\/script/gi, "<\\/script")}</script>`),
);
await copyFile("src/threeui/LICENSE", "dist/threeui-LICENSE.txt");
await copyFile("src/threeui/FONT-LICENSES.md", "dist/threeui-FONT-LICENSES.md");
console.log("客户端界面构建完成");

import { build } from "esbuild";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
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

// Keep the registered files intact and resolve only the sources shipped for each frame.
function threeUISources(files) {
  const registered = new Set(files);
  return {
    name: "threeui-sources",
    setup(build) {
      build.onResolve({ filter: /\.html\?raw$/ }, (args) => {
        const file = args.path.slice(0, -4);
        return registered.has(basename(file))
          ? { path: resolve(args.resolveDir, file) }
          : { path: args.path, namespace: "unused-threeui-source" };
      });
      build.onResolve({
        filter: /(?:NeuformBatchEffects|BellFieldBackground|StreamConvergenceBackground|ShaderButtonStudies)$/,
      }, (args) => ({ path: args.path, namespace: "unused-threeui-variant" }));
      build.onLoad({ filter: /imaginie-starfield\.html$/ }, async (args) => {
        const source = await readFile(args.path, "utf8");
        const action = await readFile("src/threeui/star-portal-action.js", "utf8");
        return {
          contents: source.replace(/<\/body>/i, () => "<script>" + action + "</script></body>"),
          loader: "text",
        };
      });
      build.onLoad({ filter: /.*/, namespace: "unused-threeui-source" }, () => ({
        contents: 'export default "";',
      }));
      build.onLoad({ filter: /.*/, namespace: "unused-threeui-variant" }, () => ({
        contents: 'throw new Error("This variant is not bundled in the desktop client.");',
      }));
    },
  };
}

async function buildShaderFrame(name, files) {
  const frame = await build({
    absWorkingDir: root,
    entryPoints: ["src/threeui/" + name + ".jsx"],
    bundle: true,
    outdir: "dist",
    format: "iife",
    jsx: "automatic",
    minify: true,
    write: false,
    loader: { ".html": "text", ".woff2": "dataurl" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [threeUISources(files)],
  });
  // An opaque sandbox opened over file:// cannot read sibling resources.
  const html = await readFile("src/threeui/" + name + ".html", "utf8");
  const js = frame.outputFiles.find((file) => file.path.endsWith(".js")).text;
  const css = frame.outputFiles.find((file) => file.path.endsWith(".css")).text;
  await writeFile(
    "dist/" + name + ".html",
    html
      .replace("<!-- threeui-style -->", () => "<style>" + css + "</style>")
      .replace("<!-- threeui-script -->", () => "<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script>"),
  );
}

await Promise.all([
  buildShaderFrame("cloud-field-frame", ["strata-cloud.html"]),
  buildShaderFrame("star-portal-frame", [
    "imaginie-starfield.html",
    "ignition-terminal.html",
    "valence-core.html",
    "aetheris-labs.html",
    "nexus-tactile.html",
    "thinking-button.html",
    "button-index.html",
  ]),
]);
await copyFile("src/index.html", "dist/index.html");
await copyFile("src/player.html", "dist/player.html");
await copyFile("src/player.css", "dist/player.css");
await copyFile("src/theme-boot.js", "dist/theme-boot.js");
await copyFile("assets/brand/logo-dark.svg", "dist/logo-dark.svg");
await copyFile("assets/brand/logo-light.svg", "dist/logo-light.svg");
await copyFile("src/threeui/LICENSE", "dist/threeui-LICENSE.txt");
await copyFile("src/threeui/FONT-LICENSES.md", "dist/threeui-FONT-LICENSES.md");
console.log("客户端界面构建完成");

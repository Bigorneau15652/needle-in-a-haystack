import esbuild from "esbuild";
import process from "process";

const production = process.argv[2] === "production";

// Le processus de recherche est compile d abord, puis son code est embarque sous forme de texte dans main.js.
const worker = await esbuild.build({
  entryPoints: ["src/worker/entry.ts"],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2020",
  platform: "browser",
  minify: production,
  logLevel: "warning",
});
const workerSource = worker.outputFiles[0].text;

const context = await esbuild.context({
  define: { __NEEDLE_WORKER__: JSON.stringify(workerSource) },
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
  format: "cjs",
  target: "es2020",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  minify: production,
  treeShaking: true,
  outfile: "main.js",
});

if (production) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}

require("fs").mkdirSync("out", { recursive: true });
const { build } = require("esbuild");
for (const [name, entry] of Object.entries({
  main: "main.js",
  preload: "preload.js",
  ui: "ui.tsx",
})) {
  const browser = name === "ui";
  build({
    plugins: [
      {
        name: "local",
        setup(b) {
          b.onResolve({ filter: /^[^./]/ }, (a) => {
            if (!a.path.startsWith("node:") && a.path !== "electron")
              return {
                path: require.resolve(a.path, { paths: [a.resolveDir] }),
              };
          });
        },
      },
    ],
    entryPoints: [entry],
    bundle: true,
    platform: browser ? "browser" : "node",
    external: browser ? [] : ["electron"],
    outfile: "out/" + name + ".js",
    jsx: "automatic",
    minify: browser,
    define: { "process.env.NODE_ENV": '"production"' },
  });
}
require("fs").copyFileSync("index.html", "out/index.html");

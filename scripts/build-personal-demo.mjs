import { build } from "vite";
import react from "@vitejs/plugin-react";
import { rename } from "node:fs/promises";
await build({
  configFile: false,
  plugins: [react()],
  base: "./",
  publicDir: false,
  build: {
    outDir: "docs/personal",
    emptyOutDir: true,
    rolldownOptions: { input: "personal-demo.html" },
  },
});
await rename("docs/personal/personal-demo.html", "docs/personal/index.html");
// Inline the entry bundle so the preview also works from file://.
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const file = "docs/personal/index.html";
let html = await readFile(file, "utf8");
for (const match of html.matchAll(
  /<script [^>]*src="\.\/([^"]+)"><\/script>|<link [^>]*href="\.\/([^"]+\.css)">/g,
)) {
  const data = await readFile(
    "docs/personal/" + (match[1] || match[2]),
    "utf8",
  );
  html = html.replace(match[0], () =>
    match[1]
      ? '<script type="module">' +
        data.replaceAll("</script", "<\\/script") +
        "</script>"
      : "<style>" + data + "</style>",
  );
}
await mkdir("dist", { recursive: true });
await writeFile(
  "dist/亦伴-跟进体验.html",
  html.replaceAll(
    'href="../',
    'href="https://yiheng-guo.github.io/ai-pm-worker/',
  ),
);

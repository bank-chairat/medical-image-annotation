import { build } from "esbuild"
import fs from "node:fs"

const { outputFiles } = await build({
  entryPoints: ["scripts/demo.tsx"], bundle: true, minify: true, write: false, format: "iife", jsx: "automatic", target: "es2020",
  loader: { ".jpg": "dataurl" }, define: { "process.env.NODE_ENV": '"production"' },
})
const font = (w) => `@font-face{font-family:Inter;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/inter/files/inter-latin-${w}-normal.woff2`).toString("base64")}) format("woff2")}`
const css = font(300) + font(400) + fs.readFileSync("app/globals.css", "utf8") + fs.readFileSync("components/reader/reader.css", "utf8")
const credits = "Demo, not for clinical use. Chest CT: CTA-cardio, 3D Slicer sample data. X-rays: pydicom-data test files. Brain MRI: ICBM 152 atlas, Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University."
fs.mkdirSync("demo", { recursive: true })
fs.writeFileSync("demo/index.html", `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>MIA</title><meta name="viewport" content="width=device-width,initial-scale=1">
<!-- ${credits} -->
<style>${css}</style></head><body><div id="app"></div><script>${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></body></html>
`)
console.log(`demo/index.html, ${(fs.statSync("demo/index.html").size / 1e6).toFixed(2)} MB`)

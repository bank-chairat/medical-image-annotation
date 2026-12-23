import { Finding, MARK, PLANE_NAME, PRIORITY, Study, measure, paint, planeOf, titleOf } from "./volume"

/** A JPEG of one finding: its slice, cropped around the mark, with the mark drawn on. */
export function keyImage(f: Finding, n: number, s: Study, v: Uint8Array, c: number, w: number, invert: boolean, mm: number | null, W = 520, H = 390) {
  const g = planeOf(s, f.plane, mm)
  const b = document.createElement("canvas")
  paint(b, s, v, f.plane, f.slice, c, w, invert)
  const cv = document.createElement("canvas")
  cv.width = W
  cv.height = H
  const x = cv.getContext("2d")!
  x.fillStyle = "#000"
  x.fillRect(0, 0, W, H)
  const fw = g.w * g.su
  const fh = g.h * g.sv
  const k = Math.min(W / fw, H / fh) * (s.modality === "XR" ? 1.7 : 1.25)
  const xs = f.pts.map((q) => q[0] * g.su * k)
  const ys = f.pts.map((q) => q[1] * g.sv * k)
  const mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2
  const clamp = (o: number, full: number, box: number) => (full <= box ? (box - full) / 2 : Math.min(0, Math.max(box - full, o)))
  const ox = clamp(W / 2 - mid(xs), fw * k, W)
  const oy = clamp(H / 2 - mid(ys), fh * k, H)
  x.imageSmoothingQuality = "high"
  x.drawImage(b, ox, oy, fw * k, fh * k)
  const p = f.pts.map((_, i) => [xs[i] + ox, ys[i] + oy])
  for (const [style, width] of [["rgba(0,0,0,.7)", 5], [MARK, 2.2]] as const) {
    x.strokeStyle = style
    x.lineWidth = width
    x.beginPath()
    if (f.kind === "ellipse") x.ellipse((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, Math.abs(p[1][0] - p[0][0]) / 2, Math.abs(p[1][1] - p[0][1]) / 2, 0, 0, 7)
    else p.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])))
    if (f.kind === "arrow") {
      const r = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0])
      for (const o of [0.45, -0.45]) {
        x.moveTo(p[1][0], p[1][1])
        x.lineTo(p[1][0] - 15 * Math.cos(r + o), p[1][1] - 15 * Math.sin(r + o))
      }
    }
    x.stroke()
  }
  x.font = "500 20px sans-serif"
  x.lineWidth = 4
  x.strokeStyle = "#000"
  x.fillStyle = MARK
  x.strokeText(String(n), 14, 28)
  x.fillText(String(n), 14, 28)
  return cv.toDataURL("image/jpeg", 0.86)
}

export const where = (f: Finding, s: Study) => (s.n > 1 && !s.axial ? `Slice ${f.slice + 1}` : s.n > 1 ? `${PLANE_NAME[f.plane]}, slice ${f.slice + 1}` : "")

export function reportText(s: Study, fs: Finding[], impression: string, v: Uint8Array | null, mm: number | null) {
  const rows = fs.map((f, i) => {
    const bits = [f.location, measure(f, s, v, mm).join(", "), where(f, s), f.priority !== "none" ? PRIORITY[f.priority] : ""].filter(Boolean)
    return `${i + 1}. ${titleOf(f)}${bits.length ? ` (${bits.join("; ")})` : ""}${f.note ? `\n   ${f.note}` : ""}`
  })
  return `${s.title}\n${s.patient}\n\nFINDINGS\n${rows.join("\n") || "None recorded."}\n\nIMPRESSION\n${impression || "Not written yet."}\n\nDraft from a demo. Not for clinical use.`
}

/** Writes a small PDF by hand: one text font pair and JPEG images, on US Letter. */
export function reportPdf(s: Study, fs: Finding[], impression: string, v: Uint8Array | null, mm: number | null, images: string[]) {
  const W = 612, H = 792, M = 54
  const pages: string[] = []
  let page = "", y = M
  const cx = document.createElement("canvas").getContext("2d")!
  const n = (q: number) => q.toFixed(2)
  const esc = (t: string) => t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, "\\$&")
  const width = (t: string, z: number, b: boolean) => { cx.font = `${b ? "bold " : ""}${z}px Helvetica, Arial, sans-serif`; return cx.measureText(t).width }
  const put = (t: string, x: number, yy: number, z: number, b = false, grey = 0.1) => { page += `BT /${b ? "B" : "F"} ${z} Tf ${grey} g ${n(x)} ${n(H - yy)} Td (${esc(t)}) Tj ET\n` }
  const room = (h: number) => { if (y + h > H - M - 14) { pages.push(page); page = ""; y = M } }
  const para = (t: string, x: number, z: number, max: number, b = false, grey = 0.1) => {
    for (const line of t.split("\n")) {
      let cur = ""
      for (const word of line.split(" ")) {
        if (cur && width(`${cur} ${word}`, z, b) > max) { room(z * 1.45); put(cur, x, (y += z * 1.45), z, b, grey); cur = word } else cur = cur ? `${cur} ${word}` : word
      }
      room(z * 1.45)
      put(cur, x, (y += z * 1.45), z, b, grey)
    }
  }
  const rule = () => { y += 10; page += `0.85 G 0.6 w ${M} ${n(H - y)} m ${W - M} ${n(H - y)} l S\n`; y += 4 }
  const head = (t: string) => { room(40); y += 10; para(t, M, 11, 500, true) }

  para(s.title, M, 18, 500, true)
  para(`${s.patient}   ${s.detail}`, M, 10, 500, false, 0.4)
  para(`Draft made ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`, M, 10, 500, false, 0.4)
  rule()
  head("Findings")
  if (!fs.length) para("None recorded.", M, 10.5, 500)
  if (!s.spacing) para(mm ? "Sizes use a scale set by hand." : "No sizes given, because this image has no scale.", M, 10, 500, false, 0.4)
  fs.forEach((f, i) => {
    room(34)
    y += 4
    para(`${i + 1}.  ${titleOf(f)}`, M, 10.5, 500, true)
    const bits = [f.location, measure(f, s, v, mm).join(", "), where(f, s), f.priority !== "none" ? PRIORITY[f.priority] : ""].filter(Boolean)
    if (bits.length) para(bits.join("   |   "), M + 16, 10, 480, false, 0.3)
    if (f.note) para(f.note, M + 16, 10, 480)
  })
  head("Impression")
  para(impression || "Not written yet.", M, 10.5, 500)
  if (images.length) {
    y += 14
    const iw = (W - 2 * M - 12) / 2, ih = iw * 0.75
    images.forEach((_, i) => {
      if (i % 2 === 0) room(ih + 14)
      page += `q ${n(iw)} 0 0 ${n(ih)} ${n(M + (i % 2) * (iw + 12))} ${n(H - y - ih)} cm /I${i} Do Q\n`
      if (i % 2 || i === images.length - 1) y += ih + 12
    })
  }
  pages.push(page)

  const bin = images.map((u) => atob(u.split(",")[1]))
  const objs: string[] = []
  const add = (o: string) => objs.push(o)
  const np = pages.length
  const first = 5 + bin.length
  add("<</Type/Catalog/Pages 2 0 R>>")
  add(`<</Type/Pages/Count ${np}/Kids[${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}]>>`)
  add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>")
  add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>")
  bin.forEach((b) => add(`<</Type/XObject/Subtype/Image/Width 520/Height 390/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>\nstream\n${b}\nendstream`))
  pages.forEach((t, i) => {
    const foot = `BT /F 8 Tf 0.45 g ${M} 34 Td (Draft from a demo. Not for clinical use.   Page ${i + 1} of ${np}) Tj ET\n`
    add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F 3 0 R/B 4 0 R>>/XObject<<${bin.map((_, j) => `/I${j} ${5 + j} 0 R`).join("")}>>>>/Contents ${first + i * 2 + 1} 0 R>>`)
    add(`<</Length ${t.length + foot.length}>>\nstream\n${t + foot}\nendstream`)
  })
  let out = "%PDF-1.4\n"
  const at: number[] = []
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const x = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((q) => `${String(q).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
  return new Blob([Uint8Array.from(out, (ch) => ch.charCodeAt(0))], { type: "application/pdf" })
}

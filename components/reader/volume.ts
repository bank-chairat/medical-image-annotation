// Image data, geometry and measurements. No React in this file.
// Scans are grey, and colored ones (Doppler, PET) use red, blue, orange and yellow. Teal and orchid stay clear of both.
/** Marks on the scan and in the report. */
export const MARK = "#3fd6d9"
/** The mark being edited. */
export const PICKED = "#e58bff"

export type Plane = "axial" | "coronal" | "sagittal"
export type Pt = [number, number]
export type Kind = "length" | "angle" | "ellipse" | "arrow"
export type Priority = "none" | "routine" | "follow" | "urgent"

export interface Finding {
  id: string
  kind: Kind
  plane: Plane
  slice: number
  pts: Pt[]
  label: string
  location: string
  priority: Priority
  note: string
}

export interface Preset { name: string; c: number; w: number }

export interface Study {
  id: string
  title: string
  modality: "CT" | "MR" | "XR"
  patient: string
  detail: string
  source: string
  src: string
  w: number
  h: number
  n: number
  cols: number
  /** mm per pixel in x, y, z. Null when the file carries no scale. */
  spacing: [number, number, number] | null
  /** True when slices lie flat, head to foot, so the other two planes can be rebuilt and labelled. */
  axial: boolean
  /** Opened by the reader, so it can be removed again. */
  added?: boolean
  presets: Preset[]
  start: [number, number, number]
  findings: Finding[]
}

// CT is stored in 8 bits, with most of the steps spent on soft tissue.
const HU = [-1024, -200, 300, 1500]
const CODE = [0, 64, 189, 255]
export const CT_VALUES = Float32Array.from({ length: 256 }, (_, c) => {
  let i = 0
  while (i < 2 && c > CODE[i + 1]) i++
  return HU[i] + ((c - CODE[i]) / (CODE[i + 1] - CODE[i])) * (HU[i + 1] - HU[i])
})
const PLAIN = Float32Array.from({ length: 256 }, (_, c) => c)
export const valuesOf = (s: Study) => (s.modality === "CT" ? CT_VALUES : PLAIN)

export async function loadVoxels(s: Study): Promise<Uint8Array> {
  const img = new Image()
  img.src = s.src
  await img.decode()
  const cv = document.createElement("canvas")
  cv.width = img.width
  cv.height = img.height
  const cx = cv.getContext("2d", { willReadFrequently: true })!
  cx.drawImage(img, 0, 0)
  const px = cx.getImageData(0, 0, cv.width, cv.height).data
  const out = new Uint8Array(s.w * s.h * s.n)
  for (let z = 0, o = 0; z < s.n; z++) {
    const ox = (z % s.cols) * s.w
    const oy = Math.floor(z / s.cols) * s.h
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) out[o++] = px[((oy + y) * cv.width + ox + x) * 4]
  }
  return out
}

/** Width, height, number of slices and pixel size of one plane. */
export function planeOf(s: Study, p: Plane, mmPerPx?: number | null) {
  const [sx, sy, sz] = s.spacing ?? [mmPerPx || 1, mmPerPx || 1, 1]
  if (p === "coronal") return { w: s.w, h: s.n, n: s.h, su: sx, sv: sz, axis: 1 }
  if (p === "sagittal") return { w: s.h, h: s.n, n: s.w, su: sy, sv: sz, axis: 0 }
  return { w: s.w, h: s.h, n: s.n, su: sx, sv: sy, axis: 2 }
}

export function sliceOf(s: Study, v: Uint8Array, p: Plane, i: number): Uint8Array {
  const { w, h } = s
  if (p === "axial") return v.subarray(i * w * h, (i + 1) * w * h)
  if (p === "coronal") {
    const out = new Uint8Array(w * s.n)
    for (let z = 0; z < s.n; z++) out.set(v.subarray((z * h + i) * w, (z * h + i + 1) * w), z * w)
    return out
  }
  const out = new Uint8Array(h * s.n)
  for (let z = 0, o = 0; z < s.n; z++) for (let y = 0; y < h; y++) out[o++] = v[(z * h + y) * w + i]
  return out
}

/** Paint one slice, with its window applied, onto a canvas at its own pixel size. */
export function paint(cv: HTMLCanvasElement, s: Study, v: Uint8Array, p: Plane, i: number, c: number, ww: number, invert: boolean) {
  const g = planeOf(s, p)
  const data = sliceOf(s, v, p, i)
  const vals = valuesOf(s)
  const lut = new Uint32Array(256)
  for (let k = 0; k < 256; k++) {
    let t = Math.min(1, Math.max(0, (vals[k] - (c - ww / 2)) / ww))
    if (invert) t = 1 - t
    const b = Math.round(t * 255)
    lut[k] = (255 << 24) | (b << 16) | (b << 8) | b
  }
  cv.width = g.w
  cv.height = g.h
  const im = new ImageData(g.w, g.h)
  const out = new Uint32Array(im.data.buffer)
  for (let k = 0; k < data.length; k++) out[k] = lut[data[k]]
  cv.getContext("2d")!.putImageData(im, 0, 0)
}

const size = (mm: number) => (mm >= 100 ? `${(mm / 10).toFixed(1)} cm` : `${mm.toFixed(1)} mm`)
const area = (mm2: number) => (mm2 >= 100 ? `${(mm2 / 100).toFixed(1)} cm²` : `${mm2.toFixed(0)} mm²`)

export function pixelLength(f: Finding) {
  const [a, b] = f.pts
  return Math.hypot(b[0] - a[0], b[1] - a[1])
}

/** The measurement as short lines of text. Sizes are left out when the image has no scale, since pixels mean nothing to a reader. */
export function measure(f: Finding, s: Study, v: Uint8Array | null, mmPerPx?: number | null): string[] {
  const g = planeOf(s, f.plane, mmPerPx)
  const scaled = !!(s.spacing || mmPerPx)
  const p = f.pts.map(([a, b]) => [a * g.su, b * g.sv] as Pt)
  if (f.kind === "length") {
    const d = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1])
    return scaled ? [size(d)] : []
  }
  if (f.kind === "angle") {
    if (p.length < 3) return []
    const a = Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]) - Math.atan2(p[2][1] - p[1][1], p[2][0] - p[1][0])
    let d = Math.abs((a * 180) / Math.PI)
    if (d > 180) d = 360 - d
    return [`${d.toFixed(1)}°`]
  }
  if (f.kind === "arrow" || !scaled) return []
  const mm2 = (Math.PI / 4) * Math.abs((p[1][0] - p[0][0]) * (p[1][1] - p[0][1]))
  const out = [area(mm2)]
  if (v && s.modality === "CT") {
    const st = stats(f, s, v)
    if (st) out.push(`${st.mean.toFixed(0)} ± ${st.sd.toFixed(0)} HU`)
  }
  return out
}

/** Is this point inside a finding's oval? */
export function inside(f: Finding, x: number, y: number): boolean {
  const [a, b] = f.pts
  const rx = Math.abs(b[0] - a[0]) / 2 || 1e-6
  const ry = Math.abs(b[1] - a[1]) / 2 || 1e-6
  return ((x - (a[0] + b[0]) / 2) / rx) ** 2 + ((y - (a[1] + b[1]) / 2) / ry) ** 2 <= 1
}

export function stats(f: Finding, s: Study, v: Uint8Array) {
  const g = planeOf(s, f.plane)
  const d = sliceOf(s, v, f.plane, f.slice)
  const vals = valuesOf(s)
  const xs = f.pts.map((q) => q[0])
  const ys = f.pts.map((q) => q[1])
  let n = 0, sum = 0, sq = 0
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(g.h - 1, Math.ceil(Math.max(...ys))); y++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(g.w - 1, Math.ceil(Math.max(...xs))); x++)
      if (inside(f, x + 0.5, y + 0.5)) {
        const q = vals[d[y * g.w + x]]
        n++
        sum += q
        sq += q * q
      }
  if (!n) return null
  const mean = sum / n
  return { mean, sd: Math.sqrt(Math.max(0, sq / n - mean * mean)), n }
}

export const KIND_NAME: Record<Kind, string> = { length: "Length", angle: "Angle", ellipse: "Area", arrow: "Arrow" }
export const PRIORITY: Record<Priority, string> = { none: "Not set", routine: "Routine", follow: "Follow up", urgent: "Urgent" }
export const PLANE_NAME: Record<Plane, string> = { axial: "Axial", coronal: "Coronal", sagittal: "Sagittal" }
export const titleOf = (f: Finding) => f.label.trim() || KIND_NAME[f.kind]

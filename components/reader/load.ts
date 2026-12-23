// Turns files the reader picks (DICOM, PNG, JPG) into studies. Everything happens in the browser: nothing is uploaded.
import { CT_VALUES, Preset, Study } from "./volume"

export interface Loaded { study: Study; voxels: Uint8Array }
export interface LoadResult { added: Loaded[]; problems: string[] }

class Unreadable extends Error {}

/* ---------- DICOM ---------- */

const LONG = new Set(["OB", "OW", "OF", "OD", "OL", "OV", "SQ", "UT", "UN", "UC", "UR", "SV", "UV"])
const IMPLICIT = "1.2.840.10008.1.2"
const EXPLICIT = "1.2.840.10008.1.2.1"
const JPEG = "1.2.840.10008.1.2.4.50"

type Tags = Map<number, { at: number; length: number }>
interface Slice {
  file: string
  rows: number
  cols: number
  frames: number
  series: string
  number: number
  position: number[] | null
  orientation: number[] | null
  spacing: number[] | null
  atDetector: boolean
  thickness: number
  modality: string
  title: string
  window: Preset | null
  /** Real values, after the file's own slope and intercept, one frame after another. */
  values: Float32Array
}

/** Walks a DICOM data set and notes where each top-level value sits. */
function walk(v: DataView, start: number, end: number, implicit: boolean, tags: Tags | null, untilDelimiter = false): number {
  let p = start
  while (p + 8 <= end) {
    const tag = v.getUint16(p, true) * 65536 + v.getUint16(p + 2, true)
    if (tag === 0xfffee00d || tag === 0xfffee0dd) {
      if (untilDelimiter) return p + 8
      p += 8
      continue
    }
    let length: number
    let at: number
    if (implicit || tag >>> 16 === 0xfffe) {
      length = v.getUint32(p + 4, true)
      at = p + 8
    } else {
      const vr = String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5))
      if (LONG.has(vr)) {
        length = v.getUint32(p + 8, true)
        at = p + 12
      } else {
        length = v.getUint16(p + 6, true)
        at = p + 8
      }
    }
    if (length === 0xffffffff) {
      if (tag === 0x7fe00010) {
        tags?.set(tag, { at, length: -1 })
        return end
      }
      p = walk(v, at, end, implicit, null, true)
      continue
    }
    tags?.set(tag, { at, length: Math.min(length, end - at) })
    if (tag === 0x7fe00010 && tags) return end
    p = at + length
  }
  return end
}

export async function readDicom(name: string, buffer: ArrayBuffer): Promise<Slice> {
  const v = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const head = bytes.length > 132 && String.fromCharCode(...bytes.subarray(128, 132)) === "DICM"
  if (!head) throw new Unreadable("isn't a scan or picture this app can read")
  const text = (t: Tags, tag: number) => {
    const e = t.get(tag)
    return e ? new TextDecoder("latin1").decode(bytes.subarray(e.at, e.at + e.length)).replace(/[\0 ]+$/, "").trim() : ""
  }

  // The first group is always explicit little endian, and says how the rest is written.
  const meta: Tags = new Map()
  let p = 132
  while (p + 8 < bytes.length && v.getUint16(p, true) === 2) {
    const long = LONG.has(String.fromCharCode(bytes[p + 4], bytes[p + 5]))
    const length = long ? v.getUint32(p + 8, true) : v.getUint16(p + 6, true)
    const at = p + (long ? 12 : 8)
    meta.set(2 * 65536 + v.getUint16(p + 2, true), { at, length })
    p = at + length
  }
  const syntax = text(meta, 0x00020010) || IMPLICIT
  if (![IMPLICIT, EXPLICIT, JPEG].includes(syntax)) throw new Unreadable("uses a kind of compression this app can't open yet")

  const t: Tags = new Map()
  walk(v, p, bytes.length, syntax === IMPLICIT, t)
  const short = (tag: number, or = 0) => { const e = t.get(tag); return e && e.length >= 2 ? v.getUint16(e.at, true) : or }
  const numbers = (tag: number) => { const s = text(t, tag); return s ? s.split("\\").map(Number) : null }
  const px = t.get(0x7fe00010)
  const rows = short(0x00280010)
  const cols = short(0x00280011)
  if (!px || !rows || !cols) throw new Unreadable("has no picture in it")

  const samples = short(0x00280002, 1)
  const bits = short(0x00280100, 16)
  const stored = short(0x00280101, bits)
  const signed = short(0x00280103) === 1
  const frames = Math.max(1, numbers(0x00280008)?.[0] ?? 1)
  const slope = numbers(0x00281053)?.[0] || 1
  const intercept = numbers(0x00281052)?.[0] || 0
  const size = rows * cols
  let values: Float32Array

  if (syntax === JPEG) {
    if (frames > 1) throw new Unreadable("is a compressed video, which this app can't open yet")
    const parts: Uint8Array<ArrayBuffer>[] = []
    let q = px.at
    for (let i = 0; q + 8 <= bytes.length && v.getUint16(q + 2, true) === 0xe000; i++) {
      const n = v.getUint32(q + 4, true)
      if (i) parts.push(bytes.slice(q + 8, q + 8 + n))
      q += 8 + n
    }
    values = Float32Array.from((await grey(new Blob(parts, { type: "image/jpeg" }), Infinity)).data)
    if (values.length !== size) throw new Unreadable("is damaged")
  } else {
    if (bits !== 8 && bits !== 16) throw new Unreadable("stores its picture in a way this app can't open yet")
    const need = (size * frames * samples * bits) / 8
    if (px.at + need > bytes.length) throw new Unreadable("is incomplete")
    values = new Float32Array(size * frames)
    const planar = short(0x00280006) === 1
    const ybr = text(t, 0x00280004).startsWith("YBR")
    const shift = 32 - stored
    for (let f = 0, o = 0; f < frames; f++) {
      for (let i = 0; i < size; i++, o++) {
        if (samples === 3) {
          const b = px.at + f * size * 3
          const c = (k: number) => bytes[planar ? b + k * size + i : b + i * 3 + k]
          values[o] = ybr ? c(0) : 0.299 * c(0) + 0.587 * c(1) + 0.114 * c(2)
        } else {
          let q = bits === 8 ? bytes[px.at + o] : v.getUint16(px.at + o * 2, true)
          q = signed ? (q << shift) >> shift : (q << shift) >>> shift
          values[o] = q * slope + intercept
        }
      }
    }
  }
  if (text(t, 0x00280004) === "MONOCHROME1") {
    let top = -Infinity
    for (const q of values) if (q > top) top = q
    for (let i = 0; i < values.length; i++) values[i] = top - values[i]
  }

  const real = (s: number[] | null) => (s && s.length > 1 && s[0] > 0 && s[1] > 0 ? s : null)
  const spacing = real(numbers(0x00280030))
  const detector = real(numbers(0x00181164))
  const c = numbers(0x00281050)?.[0]
  const w = numbers(0x00281051)?.[0]
  const modality = text(t, 0x00080060)
  const tidy = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s)
  const part = tidy(text(t, 0x00180015))
  const kind = KIND[modality] ?? "scan"
  const described = [text(t, 0x0008103e), text(t, 0x00081030)].find((s) => /[a-z]{3}/i.test(s))
  return {
    file: name, rows, cols, frames, values, modality,
    series: text(t, 0x0020000e) || name,
    number: numbers(0x00200013)?.[0] ?? 0,
    position: numbers(0x00200032),
    orientation: numbers(0x00200037),
    spacing: spacing ?? detector,
    atDetector: !spacing && !!detector,
    thickness: numbers(0x00180050)?.[0] || numbers(0x00180088)?.[0] || 1,
    // The patient's name is deliberately never read.
    title: part ? `${part} ${kind}` : described ? tidy(described) : KIND[modality] ? kind[0].toUpperCase() + kind.slice(1) : name.replace(/\.dcm$/i, ""),
    window: c !== undefined && w ? { name: "Original", c: Math.round(c), w: Math.round(w) } : null,
  }
}

const KIND: Record<string, string> = { CT: "CT", MR: "MRI", CR: "X-ray", DX: "X-ray", RG: "X-ray", XA: "X-ray", MG: "mammogram", US: "ultrasound", PT: "PET", NM: "scan" }
const CT_PRESETS: Preset[] = [{ name: "Soft tissue", c: 40, w: 400 }, { name: "Vessels", c: 200, w: 700 }, { name: "Lung", c: -550, w: 1500 }, { name: "Bone", c: 400, w: 1800 }]
const FLAT: Preset[] = [{ name: "Standard", c: 128, w: 255 }, { name: "Bright parts", c: 190, w: 130 }, { name: "Dark parts", c: 80, w: 150 }]

/** Joins the slices of one series into a single stack. */
function assemble(group: Slice[]): Loaded {
  const a = group[0]
  const o = a.orientation
  const normal = o && o.length === 6 ? [o[1] * o[5] - o[2] * o[4], o[2] * o[3] - o[0] * o[5], o[0] * o[4] - o[1] * o[3]] : null
  const depth = (s: Slice) => s.position!.reduce((q, x, i) => q + x * normal![i], 0)
  const placed = !!normal && group.every((s) => s.position?.length === 3)
  let gap = a.thickness
  let even = false
  if (placed && group.length > 1) {
    // Head first, so the top slice is nearest the head.
    group.sort((x, y) => depth(y) - depth(x))
    const gaps = group.slice(1).map((s, i) => depth(group[i]) - depth(s))
    const mid = [...gaps].sort((x, y) => x - y)[gaps.length >> 1]
    if (mid > 0.01) {
      gap = mid
      even = gaps.every((g) => Math.abs(g - mid) < mid * 0.2)
    } else group.sort((x, y) => x.number - y.number)
  } else group.sort((x, y) => x.number - y.number)

  const lying = !!o && o[0] > 0.95 && o[4] > 0.95
  const n = group.reduce((q, s) => q + s.frames, 0)
  const size = a.rows * a.cols
  const voxels = new Uint8Array(size * n)
  const ct = a.modality === "CT"
  let code: (q: number) => number
  if (ct) {
    // The inverse of CT_VALUES, as a table from -1024 to 3071 HU.
    const table = new Uint8Array(4096)
    for (let i = 0, k = 0; i < 4096; i++) {
      while (k < 255 && Math.abs(CT_VALUES[k + 1] - (i - 1024)) <= Math.abs(CT_VALUES[k] - (i - 1024))) k++
      table[i] = k
    }
    code = (q) => table[Math.min(4095, Math.max(0, Math.round(q) + 1024))]
  } else {
    const pick: number[] = []
    const every = Math.max(1, Math.floor((size * n) / 200000))
    let seen = 0
    for (const s of group) for (let i = 0; i < s.values.length; i++) if (seen++ % every === 0) pick.push(s.values[i])
    pick.sort((x, y) => x - y)
    const lo = pick[Math.floor(pick.length * 0.003)]
    const hi = pick[Math.floor(pick.length * 0.997)]
    code = (q) => ((q - lo) / (hi - lo || 1)) * 255
  }
  let at = 0
  for (const s of group) {
    for (const q of s.values) voxels[at++] = Math.min(255, Math.max(0, code(q)))
    s.values = new Float32Array(0)
  }
  const presets = ct ? (a.window ? [a.window, ...CT_PRESETS] : CT_PRESETS) : FLAT
  const axial = lying && (n === 1 || (even && group.length === n))
  return {
    voxels,
    study: make(a.title, {
      modality: ct ? "CT" : a.modality === "MR" ? "MR" : "XR",
      w: a.cols, h: a.rows, n, axial, presets,
      spacing: a.spacing ? [a.spacing[1], a.spacing[0], gap] : null,
      detail: `${n === 1 ? "One image" : `${n} slices`}${a.atDetector ? ", sizes measured at the detector" : ""}`,
    }),
  }
}

/* ---------- Pictures ---------- */

async function grey(file: Blob, max: number) {
  const b = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(b.width, b.height))
  const w = Math.round(b.width * k)
  const h = Math.round(b.height * k)
  const cv = document.createElement("canvas")
  cv.width = w
  cv.height = h
  const x = cv.getContext("2d")!
  x.drawImage(b, 0, 0, w, h)
  const d = x.getImageData(0, 0, w, h).data
  const data = new Uint8Array(w * h)
  for (let i = 0; i < data.length; i++) data[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  return { w, h, data }
}

function make(title: string, s: Pick<Study, "modality" | "w" | "h" | "n" | "axial" | "presets" | "spacing" | "detail">): Study {
  return {
    ...s, title, id: `added-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`, patient: "Added by you", source: "", src: "", cols: 1, added: true,
    start: [s.w >> 1, s.h >> 1, s.n >> 1], findings: [],
  }
}

/* ---------- Files ---------- */

const PICTURE = /\.(png|jpe?g)$/i
const SKIP = /^\.|^DICOMDIR$|\.(txt|xml|html?|pdf|json|csv|inf|exe|ini)$/i

export async function loadFiles(files: File[], progress: (done: number, all: number) => void): Promise<LoadResult> {
  const added: Loaded[] = []
  const problems: string[] = []
  const list = files.filter((f) => !SKIP.test(f.name))
  if (files.length && !list.length) problems.push("No scans in there.")
  if (list.reduce((q, f) => q + f.size, 0) > 700e6) return { added, problems: ["That's over 700 MB, which is too much for one browser tab. Try one series at a time."] }
  const series = new Map<string, Slice[]>()
  const failed = new Map<string, string[]>()
  for (let i = 0; i < list.length; i++) {
    const f = list[i]
    try {
      if (PICTURE.test(f.name)) {
        const g = await grey(f, 2400)
        added.push({ voxels: g.data, study: make(f.name.replace(PICTURE, ""), { modality: "XR", w: g.w, h: g.h, n: 1, axial: false, presets: FLAT, spacing: null, detail: "One picture" }) })
      } else {
        const s = await readDicom(f.name, await f.arrayBuffer())
        const key = [s.series, s.rows, s.cols, s.orientation?.map((q) => q.toFixed(2)).join()].join("|")
        series.set(key, [...(series.get(key) ?? []), s])
      }
    } catch (e) {
      const why = e instanceof Unreadable ? e.message : "couldn't be opened"
      failed.set(why, [...(failed.get(why) ?? []), f.name])
    }
    if (i % 5 === 0) {
      progress(i + 1, list.length)
      await new Promise((r) => setTimeout(r))
    }
  }
  for (const g of series.values()) added.push(assemble(g))
  for (const [why, names] of failed) problems.push(names.length === 1 ? `${names[0]} ${why}.` : `${names.length} files skipped. ${names[0]} ${why}.`)
  return { added, problems }
}

/** Every file in a drop, including the ones inside folders. */
export async function droppedFiles(d: DataTransfer): Promise<File[]> {
  const entries = [...d.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return [...d.files]
  const out: File[] = []
  const visit = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) return void out.push(await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)))
    const reader = (e as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (!some.length) return
      for (const q of some) await visit(q)
    }
  }
  for (const e of entries) await visit(e)
  return out
}

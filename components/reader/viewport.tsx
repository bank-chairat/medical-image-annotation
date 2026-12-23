import { useEffect, useMemo, useRef, useState } from "react"
import { Finding, Kind, Plane, Pt, Study, inside, measure, paint, planeOf, sliceOf, valuesOf } from "./volume"

export type Tool = "select" | "window" | "cross" | Kind
export interface View { zoom: number; x: number; y: number }
export interface Win { c: number; w: number }

const MARKS: Record<Plane, [string, string, string, string]> = {
  axial: ["A", "L", "P", "R"], coronal: ["S", "L", "I", "R"], sagittal: ["S", "P", "I", "A"],
}
const DRAW: Tool[] = ["length", "angle", "ellipse", "arrow"]
const CURSOR: Partial<Record<Tool, string>> = { select: "default", window: "ns-resize" }

interface Props {
  study: Study
  voxels: Uint8Array | null
  plane: Plane
  pos: [number, number, number]
  setPos: (p: [number, number, number]) => void
  win: Win
  setWin: (w: Win) => void
  invert: boolean
  view: View
  setView: (v: View) => void
  tool: Tool
  findings: Finding[]
  numbers: Map<string, number>
  selected: string | null
  select: (id: string | null) => void
  add: (f: Omit<Finding, "id" | "label" | "location" | "priority" | "note">) => void
  change: (id: string, pts: Pt[], first: boolean) => void
  mmPerPx: number | null
  linked: boolean
  showMarks: boolean
  /** Shown in the top left corner. */
  caption: string
}

export function Viewport(p: Props) {
  const { study, voxels, plane, pos, view, win, tool } = p
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const buffer = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<any>(null)
  const touches = useRef(new Map<number, Pt>())
  const [dim, setDim] = useState({ w: 0, h: 0 })
  const [draft, setDraft] = useState<{ kind: Kind; pts: Pt[] } | null>(null)
  const [hover, setHover] = useState<Pt | null>(null)

  const g = planeOf(study, plane, p.mmPerPx)
  const slice = Math.min(g.n - 1, pos[g.axis])
  const small = dim.w < 340 || dim.h < 240
  const fit = Math.min((dim.w - 12) / (g.w * g.su), (dim.h - 12) / (g.h * g.sv)) || 0.001
  const k = fit * view.zoom
  const left = dim.w / 2 + view.x - (g.w * g.su * k) / 2
  const top = dim.h / 2 + view.y - (g.h * g.sv * k) / 2
  const at = ([u, v]: Pt): Pt => [left + u * g.su * k, top + v * g.sv * k]
  const from = (x: number, y: number): Pt => [(x - left) / (g.su * k), (y - top) / (g.sv * k)]

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setDim({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  useEffect(() => setDraft(null), [tool, study.id, plane, slice])

  useEffect(() => {
    const cv = canvas.current!
    const r = window.devicePixelRatio || 1
    cv.width = Math.max(1, dim.w * r)
    cv.height = Math.max(1, dim.h * r)
    if (!voxels) return
    const b = (buffer.current ??= document.createElement("canvas"))
    paint(b, study, voxels, plane, slice, win.c, win.w, p.invert)
    const cx = cv.getContext("2d")!
    cx.imageSmoothingEnabled = true
    cx.imageSmoothingQuality = "high"
    cx.drawImage(b, left * r, top * r, g.w * g.su * k * r, g.h * g.sv * k * r)
  }, [voxels, study, plane, slice, win.c, win.w, p.invert, dim, left, top, k])

  const go = (i: number) => {
    const q = [...pos] as [number, number, number]
    q[g.axis] = Math.min(g.n - 1, Math.max(0, i))
    p.setPos(q)
  }

  // React's wheel handler is passive, so this one is attached by hand.
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  const acc = useRef(0)
  wheel.current = (e) => {
    e.preventDefault()
    if (e.ctrlKey || e.metaKey || g.n === 1) {
      const r = box.current!.getBoundingClientRect()
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.002))
    } else {
      acc.current += e.deltaY
      const step = Math.trunc(acc.current / 30)
      if (step) {
        acc.current -= step * 30
        go(slice + step)
      }
    }
  }
  useEffect(() => {
    const el = box.current!
    const fn = (e: WheelEvent) => wheel.current(e)
    el.addEventListener("wheel", fn, { passive: false })
    return () => el.removeEventListener("wheel", fn)
  }, [])

  const zoomAt = (x: number, y: number, f: number, base = view, mx = 0, my = 0) => {
    const z = Math.min(12, Math.max(0.5, base.zoom * f))
    const q = z / base.zoom
    const dx = x - dim.w / 2
    const dy = y - dim.h / 2
    p.setView({ zoom: z, x: dx - (dx - base.x) * q + mx, y: dy - (dy - base.y) * q + my })
  }

  const mine = p.findings.filter((f) => f.plane === plane && f.slice === slice)
  const near = (a: Pt, x: number, y: number, r = 9) => Math.hypot(a[0] - x, a[1] - y) < r
  const seg = (a: Pt, b: Pt, x: number, y: number) => {
    const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1
    const t = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l))
    return near([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], x, y, 8)
  }
  const hit = (f: Finding, x: number, y: number) => {
    const s = f.pts.map(at)
    if (f.kind === "ellipse") return inside(f, ...from(x, y))
    return s.slice(1).some((b, i) => seg(s[i], b, x, y))
  }
  const cross = (x: number, y: number) => {
    const [u, v] = from(x, y)
    const q = [...pos] as [number, number, number]
    const [a, b] = plane === "axial" ? [0, 1] : plane === "coronal" ? [0, 2] : [1, 2]
    q[a] = Math.round(Math.min(g.w - 1, Math.max(0, u)))
    q[b] = Math.round(Math.min(g.h - 1, Math.max(0, v)))
    p.setPos(q)
  }

  const xy = (e: React.PointerEvent): Pt => {
    const r = box.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const down = (e: React.PointerEvent) => {
    if (!voxels) return
    const [x, y] = xy(e)
    try { box.current!.setPointerCapture(e.pointerId) } catch {}
    const base = { x, y, view, win }
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, [x, y])
      if (touches.current.size === 2) {
        setDraft(null)
        return void (drag.current = { ...base, mode: "pinch", from: [...touches.current.values()] })
      }
    }
    if (e.button === 2 || tool === "window") return void (drag.current = { ...base, mode: "window" })
    if (e.button === 1) return void (drag.current = { ...base, mode: "pan" })
    if (tool === "cross") {
      drag.current = { ...base, mode: "cross" }
      return cross(x, y)
    }
    if (DRAW.includes(tool)) {
      const q = from(x, y)
      if (tool === "angle" && draft?.pts.length === 3) {
        p.add({ kind: "angle", plane, slice, pts: [draft.pts[0], draft.pts[1], q] })
        return setDraft(null)
      }
      setDraft({ kind: tool as Kind, pts: [q, q] })
      return void (drag.current = { ...base, mode: "draw" })
    }
    const sel = mine.find((f) => f.id === p.selected)
    if (sel) {
      const i = sel.pts.findIndex((q) => near(at(q), x, y, 11))
      if (i >= 0) return void (drag.current = { ...base, mode: "point", i, f: sel, first: true })
    }
    const f = [...mine].reverse().find((q) => hit(q, x, y))
    if (f) {
      p.select(f.id)
      return void (drag.current = { ...base, mode: "move", f, first: true })
    }
    p.select(null)
    drag.current = { ...base, mode: "pan" }
  }
  const move = (e: React.PointerEvent) => {
    const [x, y] = xy(e)
    setHover([x, y])
    const d = drag.current
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [x, y])
    if (d?.mode === "pinch") {
      const now = [...touches.current.values()]
      if (now.length < 2) return
      const gap = (q: Pt[]) => Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1
      const mid = (q: Pt[]) => [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2]
      const [a, b] = [mid(d.from), mid(now)]
      return zoomAt(a[0], a[1], gap(now) / gap(d.from), d.view, b[0] - a[0], b[1] - a[1])
    }
    if (!d) {
      if (draft?.kind === "angle" && draft.pts.length === 3) setDraft({ ...draft, pts: [draft.pts[0], draft.pts[1], from(x, y)] })
      return
    }
    const dx = x - d.x
    const dy = y - d.y
    if (d.mode === "pan") p.setView({ ...d.view, x: d.view.x + dx, y: d.view.y + dy })
    if (d.mode === "window") {
      const r = study.modality === "CT" ? 2.5 : 0.6
      // Up is brighter, which is what people expect.
      p.setWin({ c: Math.round(d.win.c + dy * r), w: Math.max(2, Math.round(d.win.w + dx * r * 1.5)) })
    }
    if (d.mode === "cross") cross(x, y)
    if (d.mode === "draw" && draft) setDraft({ ...draft, pts: [draft.pts[0], from(x, y)] })
    if ((d.mode === "move" || d.mode === "point") && Math.hypot(dx, dy) > 2) {
      const [a, b] = [dx / (g.su * k), dy / (g.sv * k)]
      const pts = d.f.pts.map((q: Pt, i: number) => (d.mode === "move" || i === d.i ? [q[0] + a, q[1] + b] : q)) as Pt[]
      p.change(d.f.id, pts, d.first)
      d.first = false
    }
  }
  const up = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId)
    const d = drag.current
    drag.current = null
    if (d?.mode !== "draw" || !draft) return
    const s = draft.pts.map(at)
    const long = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) > 5
    if (!long) return setDraft(null)
    if (draft.kind === "angle") return setDraft({ ...draft, pts: [...draft.pts, draft.pts[1]] })
    p.add({ ...draft, plane, slice })
    setDraft(null)
  }

  const readout = useMemo(() => {
    if (!voxels || !hover || study.modality !== "CT") return ""
    const [u, v] = from(...hover).map(Math.floor)
    if (u < 0 || v < 0 || u >= g.w || v >= g.h) return ""
    const val = valuesOf(study)[sliceOf(study, voxels, plane, slice)[v * g.w + u]]
    return `${val.toFixed(0)} HU`
  }, [hover, voxels, slice, plane, k, left, top])

  const known = !!(study.spacing || p.mmPerPx)
  const bar = [200, 100, 50, 20, 10, 5].find((m) => m * k < dim.w * 0.28) ?? 5
  const [a, b] = plane === "axial" ? [0, 1] : plane === "coronal" ? [0, 2] : [1, 2]
  const c = at([pos[a] + 0.5, pos[b] + 0.5])
  const m = MARKS[plane]

  const shape = (f: { kind: Kind; pts: Pt[] }, on: boolean) => {
    const s = f.pts.map(at)
    if (f.kind === "ellipse")
      return <ellipse cx={(s[0][0] + s[1][0]) / 2} cy={(s[0][1] + s[1][1]) / 2} rx={Math.abs(s[1][0] - s[0][0]) / 2} ry={Math.abs(s[1][1] - s[0][1]) / 2} />
    if (f.kind === "arrow") {
      const [t, h] = s
      const r = Math.atan2(h[1] - t[1], h[0] - t[0])
      const w = (o: number) => `${h[0] - 11 * Math.cos(r + o)},${h[1] - 11 * Math.sin(r + o)}`
      return <><line x1={t[0]} y1={t[1]} x2={h[0]} y2={h[1]} /><polyline points={`${w(0.45)} ${h.join()} ${w(-0.45)}`} /></>
    }
    const ends = f.kind === "length" && !on
    return <>
      <path d={"M" + s.map((q) => q.join(" ")).join("L")} />
      {ends && s.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={2.5} />)}
    </>
  }
  const tag = (f: { kind: Kind; pts: Pt[] }, lines: string[], n?: number) => {
    const s = f.pts.map(at)
    const x = f.kind === "arrow" ? s[0][0] : Math.max(...s.map((q) => q[0]))
    const y = f.kind === "arrow" ? s[0][1] : f.kind === "length" ? s[s[0][0] > s[1][0] ? 0 : 1][1] : (Math.min(...s.map((q) => q[1])) + Math.max(...s.map((q) => q[1]))) / 2
    const text = [n ? String(n) : "", ...lines].filter(Boolean)
    const w = Math.max(...text.map((t, i) => t.length * (i || !n ? 7.3 : 7.3))) || 0
    const flip = x + 12 + w > dim.w - 26
    const tx = flip ? Math.min(...s.map((q) => q[0])) - 9 : x + 9
    return <text className="rd-tag" x={tx} y={y + 4 - (text.length - 1) * 7.5} textAnchor={flip ? "end" : "start"}>
      {text.map((t, i) => <tspan key={i} x={tx} dy={i ? 15 : 0}>{t}</tspan>)}
    </text>
  }

  return (
    <div ref={box} className="rd-view" style={{ cursor: CURSOR[tool] ?? "crosshair" }} data-plane={plane}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)}
      onContextMenu={(e) => e.preventDefault()} onDoubleClick={() => tool === "select" && p.setView({ zoom: 1, x: 0, y: 0 })}>
      <canvas ref={canvas} />
      <svg width={dim.w} height={dim.h}>
        {p.linked && <g className="rd-cross">
          <path d={`M${c[0]} 0V${c[1] - 9}M${c[0]} ${c[1] + 9}V${dim.h}M0 ${c[1]}H${c[0] - 9}M${c[0] + 9} ${c[1]}H${dim.w}`} />
        </g>}
        {p.showMarks && mine.map((f) => {
          const on = f.id === p.selected
          return <g key={f.id} className={on ? "rd-mark on" : "rd-mark"} data-id={f.id}>
            <g className="halo">{shape(f, on)}</g>{shape(f, on)}
            {on && f.pts.map((q, i) => { const [x, y] = at(q); return <circle key={i} className="grip" cx={x} cy={y} r={4.5} /> })}
            {tag(f, small ? [] : measure(f, study, voxels, p.mmPerPx), p.numbers.get(f.id))}
          </g>
        })}
        {draft && <g className="rd-mark on">
          <g className="halo">{shape(draft, true)}</g>{shape(draft, true)}
          {tag(draft, measure({ ...draft, id: "", plane, slice, label: "", location: "", priority: "none", note: "" }, study, voxels, p.mmPerPx))}
        </g>}
      </svg>
      {!voxels && <p className="rd-wait">Loading scan</p>}
      {p.caption && <div className="rd-info tl"><b>{p.caption}</b></div>}
      {(g.n > 1 || readout) && <div className="rd-info tr">{g.n > 1 && (small ? slice + 1 : `${slice + 1} / ${g.n}`)}{!small && readout && <>{g.n > 1 && <br />}{readout}</>}</div>}
      {!small && (study.modality === "CT" || Math.abs(view.zoom - 1) > 0.005) && <div className="rd-info br">
        {study.modality === "CT" && <>Level {win.c}  Width {win.w}</>}
        {Math.abs(view.zoom - 1) > 0.005 && <>{study.modality === "CT" && <br />}{(view.zoom * 100).toFixed(0)}%</>}
      </div>}
      {study.axial && <>
        <span className="rd-dir t">{m[0]}</span><span className="rd-dir r">{m[1]}</span><span className="rd-dir b">{m[2]}</span><span className="rd-dir l">{m[3]}</span>
      </>}
      {!small && known && <div className="rd-scale" style={{ width: bar * k }}>{bar >= 10 ? `${bar / 10} cm` : `${bar} mm`}</div>}
      {g.n > 1 && <input className="rd-slices" type="range" min={0} max={g.n - 1} value={slice} aria-label={`${plane} slice`}
        onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onChange={(e) => go(+e.target.value)} />}
    </div>
  )
}

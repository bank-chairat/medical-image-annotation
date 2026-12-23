import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Finding, KIND_NAME, MARK, PICKED, PLANE_NAME, PRIORITY, Plane, Preset, Priority, Pt, Study, loadVoxels, measure, pixelLength, planeOf, titleOf } from "./volume"
import { Logo } from "./logo"
import { droppedFiles, loadFiles } from "./load"
import { Tool, View, Viewport, Win } from "./viewport"
import { keyImage, reportPdf, reportText, where } from "./report"

const TOOLS: [Tool, string, string, string][] = [
  ["select", "Select", "V", "Select marks, or drag the image to move it"],
  ["window", "Contrast", "W", "Brightness and contrast"], ["length", "Length", "L", "Measure a length"], ["angle", "Angle", "A", "Measure an angle"],
  ["ellipse", "Area", "E", "Measure a round area"], ["arrow", "Arrow", "R", "Point at something"],
]
const PLANES: Plane[] = ["axial", "coronal", "sagittal"]
const HOME: View = { zoom: 1, x: 0, y: 0 }
const HINT: Partial<Record<Tool, string>> = {
  window: "Drag up to brighten, sideways for contrast",
  length: "Drag from one end to the other", angle: "Drag one side, then click to end the other",
  ellipse: "Drag across the area", arrow: "Drag towards what you mean",
  cross: "Click a point to see it in every view",
}

/** A scale set by the reader: one drawn line and its real length. Delete the line and the scale goes with it. */
export interface Scale { line: string; mm: number }
export interface ReaderState { study: string; findings: Record<string, Finding[]>; impressions: Record<string, string>; scale: Record<string, Scale> }
interface Props {
  studies: Study[]
  initial?: Partial<ReaderState>
  onState?: (s: ReaderState) => void
  /** Resolves false when the file could not be saved. */
  saveFile: (name: string, file: Blob) => Promise<boolean>
}

export function Reader({ studies: samples, initial, onState, saveFile }: Props) {
  const [added, setAdded] = useState<Study[]>([])
  const studies = useMemo(() => [...added, ...samples], [samples, added])
  const [id, setId] = useState(initial?.study ?? samples[0].id)
  const study = studies.find((s) => s.id === id) ?? studies[0]
  const [vox, setVox] = useState<Record<string, Uint8Array>>({})
  const [all, setAll] = useState<Record<string, Finding[]>>(() => initial?.findings ?? Object.fromEntries(studies.map((s) => [s.id, s.findings])))
  const [impressions, setImpressions] = useState<Record<string, string>>(initial?.impressions ?? {})
  const [scale, setScale] = useState<Record<string, Scale>>(() => Object.fromEntries(Object.entries(initial?.scale ?? {}).filter(([, q]) => q?.line)))
  const [past, setPast] = useState<[string, Finding[]][]>([])
  const [future, setFuture] = useState<[string, Finding[]][]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [tool, setTool] = useState<Tool>("select")
  const [pos, setPosAll] = useState<Record<string, [number, number, number]>>(() => Object.fromEntries(studies.map((s) => [s.id, s.start])))
  const [wins, setWins] = useState<Record<string, Win>>(() => Object.fromEntries(studies.map((s) => [s.id, { c: s.presets[0].c, w: s.presets[0].w }])))
  const [views, setViews] = useState<Record<string, View>>({})
  const [layout, setLayout] = useState<Plane | "all">("axial")
  const [invert, setInvert] = useState(false)
  const [marks, setMarks] = useState(true)
  const [play, setPlay] = useState(false)
  const [dim, setDim] = useState(false)
  const [report, setReport] = useState(false)
  const [panel, setPanel] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!notice || busy) return
    const t = setTimeout(() => setNotice(""), 9000)
    return () => clearTimeout(t)
  }, [notice, busy])

  const root = useRef<HTMLDivElement>(null)
  const list = all[study.id] ?? []
  const v = vox[study.id] ?? null
  const win = wins[study.id]
  const ruler = list.find((f) => f.id === scale[study.id]?.line)
  const mm = ruler ? scale[study.id].mm / pixelLength(ruler) : null
  const solid = study.axial && study.n > 1
  const planes = solid ? (layout === "all" ? PLANES : [layout]) : (["axial"] as Plane[])
  const main = planes[0]
  const numbers = useMemo(() => new Map(list.map((f, i) => [f.id, i + 1])), [list])
  const current = list.find((f) => f.id === selected)

  useEffect(() => {
    let live = true
    ;(async () => {
      for (const s of [study, ...samples.filter((q) => q !== study)]) {
        const d = await loadVoxels(s)
        if (!live) return
        setVox((o) => ({ ...o, [s.id]: d }))
      }
    })()
    return () => void (live = false)
  }, [])
  useEffect(() => { onState?.({ study: study.id, findings: all, impressions, scale }) }, [study.id, all, impressions, scale])

  const setPos = (p: [number, number, number]) => setPosAll((o) => ({ ...o, [study.id]: p }))
  const setWin = (w: Win) => setWins((o) => ({ ...o, [study.id]: w }))
  const step = useCallback((d: number, wrap = false) => {
    const g = planeOf(study, main)
    setPosAll((o) => {
      const q = [...o[study.id]] as [number, number, number]
      const i = q[g.axis] + d
      q[g.axis] = wrap ? (i + g.n) % g.n : Math.min(g.n - 1, Math.max(0, i))
      return { ...o, [study.id]: q }
    })
  }, [study, main])
  useEffect(() => {
    if (!play) return
    const t = setInterval(() => step(1, true), 80)
    return () => clearInterval(t)
  }, [play, step])

  const keep = () => { setPast((o) => [...o.slice(-49), [study.id, list]]); setFuture([]) }
  const put = (l: Finding[]) => setAll((o) => ({ ...o, [study.id]: l }))
  const add = (f: any) => {
    const fid = `f${Date.now().toString(36)}`
    keep()
    put([...list, { ...f, id: fid, label: "", location: "", priority: "none", note: "" }])
    setSelected(fid)
    setTool("select")
    setMarks(true)
    setPanel(true)
  }
  const change = (fid: string, pts: Pt[], first: boolean) => { if (first) keep(); put(list.map((f) => (f.id === fid ? { ...f, pts } : f))) }
  const edit = (part: Partial<Finding>) => put(list.map((f) => (f.id === selected ? { ...f, ...part } : f)))
  const remove = () => { if (!current) return; keep(); put(list.filter((f) => f.id !== selected)); setSelected(null) }
  const travel = (a: typeof past, setA: any, setB: any) => {
    const last = a[a.length - 1]
    if (!last) return
    setB((o: any) => [...o, [last[0], all[last[0]]]])
    setA(a.slice(0, -1))
    setAll((o) => ({ ...o, [last[0]]: last[1] }))
    if (last[0] !== study.id) setId(last[0])
    setSelected(null)
  }
  const undo = () => travel(past, setPast, setFuture)
  const redo = () => travel(future, setFuture, setPast)
  const open = (sid: string) => { setId(sid); root.current?.scrollTo({ top: 0 }); setSelected(null); setPlay(false); setInvert(false); if (tool === "cross") setTool("select"); if (layout === "all") setLayout("axial") }
  const jump = (f: Finding) => {
    setSelected(f.id)
    setPlay(false)
    setMarks(true)
    if (tool !== "select" && tool !== "cross") setTool("select")
    const g = planeOf(study, f.plane)
    const q = [...pos[study.id]] as [number, number, number]
    q[g.axis] = f.slice
    if (layout === "all") {
      const c = [0, 1].map((i) => Math.round((Math.min(...f.pts.map((p) => p[i])) + Math.max(...f.pts.map((p) => p[i]))) / 2))
      const [a, b] = f.plane === "axial" ? [0, 1] : f.plane === "coronal" ? [0, 2] : [1, 2]
      q[a] = c[0]; q[b] = c[1]
    } else if (solid) setLayout(f.plane)
    setPos(q)
  }
  const addFiles = async (files: File[]) => {
    if (!files.length || busy) return
    setBusy(true)
    setNotice("Opening")
    try {
      const got = await loadFiles(files, (n, of) => of > 5 && setNotice(`Opening ${n} of ${of}`))
      const news = got.added.map((g) => g.study)
      if (news.length) {
        setVox((o) => ({ ...o, ...Object.fromEntries(got.added.map((g) => [g.study.id, g.voxels])) }))
        setPosAll((o) => ({ ...o, ...Object.fromEntries(news.map((s) => [s.id, s.start])) }))
        setWins((o) => ({ ...o, ...Object.fromEntries(news.map((s) => [s.id, { c: s.presets[0].c, w: s.presets[0].w }])) }))
        setAdded((o) => [...news, ...o])
        open(news[0].id)
        document.querySelector(".rd .scans")?.scrollTo({ top: 0 })
      }
      setNotice(got.problems.join(" "))
    } catch {
      setNotice("Something went wrong opening that.")
    }
    setBusy(false)
  }
  const discard = () => {
    const gone = study.id
    open(samples[0].id)
    setAdded((o) => o.filter((s) => s.id !== gone))
    setVox(({ [gone]: _, ...o }) => o)
    setAll(({ [gone]: _, ...o }) => o)
    setPast((o) => o.filter(([q]) => q !== gone))
    setFuture((o) => o.filter(([q]) => q !== gone))
  }
  const pickLayout = (l: Plane | "all") => { setLayout(l); setTool(l === "all" ? "cross" : tool === "cross" ? "select" : tool); setPlay(false) }
  const reset = () => { setViews({}); setInvert(false); setWin({ c: study.presets[0].c, w: study.presets[0].w }) }

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const t = e.target as HTMLElement
    if (report) return void (e.key === "Escape" && setReport(false))
    if (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range")) return
    const key = e.key.toLowerCase()
    if ((e.metaKey || e.ctrlKey) && key === "z") { e.preventDefault(); return e.shiftKey ? redo() : undo() }
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const hit = TOOLS.find((q) => q[2].toLowerCase() === key)
    if (hit) return setTool(hit[0])
    if (key === "c" && layout === "all") setTool("cross")
    if (key === "i") setInvert((o) => !o)
    if (key === "m") setMarks((o) => !o)
    if (key === "n") setPanel((o) => !o)
    if (key === "0") reset()
    if (key === "escape") { setTool("select"); setSelected(null) }
    if (key === "delete" || key === "backspace") remove()
    if (study.n > 1 && t.tagName !== "INPUT") {
      if (key === "arrowdown") { e.preventDefault(); step(1) }
      if (key === "arrowup") { e.preventDefault(); step(-1) }
      if (key === " " && t.tagName !== "BUTTON") { e.preventDefault(); setPlay((o) => !o) }
    }
  }
  useEffect(() => {
    const fn = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener("keydown", fn)
    return () => window.removeEventListener("keydown", fn)
  }, [])

  const preset = study.presets.findIndex((q) => q.c === win.c && q.w === win.w)

  return (
    <div ref={root} style={{ "--mark": MARK, "--picked": PICKED } as React.CSSProperties} className={`rd${dim ? " dim" : ""}${panel ? "" : " wide"}`}
      // A mouse click shouldn't leave a focus outline behind. Keyboard users still get one.
      onClick={(e) => { if (e.detail) (e.target as HTMLElement).closest("button")?.blur() }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={async (e) => { e.preventDefault(); setOver(false); addFiles(await droppedFiles(e.dataTransfer)) }}>
      <input ref={picker} type="file" multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = "" }} />
      {over && <p className="drop-here">Drop DICOM, PNG or JPG files to add them</p>}
      {panel && <aside aria-label="Scans and findings">
        <div className="top">
          <h1 title="Medical Image Annotation"><Logo /></h1>
          <button className="word add" disabled={busy} title="DICOM, PNG or JPG. Files stay on your computer." onClick={() => picker.current?.click()}>Add scan</button>
        </div>
        <p className="notice" role="status">{notice}</p>
        <div className="scans">
          {studies.map((s) => {
            const here = s.id === study.id
            const n = (all[s.id] ?? []).length
            return <section key={s.id}>
              <button className="scan" aria-current={here} title={`${s.detail}. ${s.source}`} onClick={() => !here && open(s.id)}>
                {s.title}<small>{s.patient}{!here && `, ${n ? `${n} ${n === 1 ? "finding" : "findings"}` : "no findings"}`}</small>
              </button>
              {here && !!n && <ol>
                {list.map((f, i) => {
                  const on = f.id === selected
                  return <li key={f.id} className={on ? "on" : ""}>
                    {on ? <div className="row">
                      <i>{i + 1}</i>
                      <span><input id="f-label" aria-label="Name" value={f.label} placeholder={`Name this ${KIND_NAME[f.kind].toLowerCase()}`} onChange={(e) => edit({ label: e.target.value })} /><small>{measure(f, study, v, mm).join(", ") || f.location || (f.kind === "arrow" ? KIND_NAME.arrow : "No size yet")}</small></span>
                    </div> : <button className="row" onClick={() => jump(f)}>
                      <i>{i + 1}</i>
                      <span><b>{titleOf(f)}</b><small>{measure(f, study, v, mm).join(", ") || f.location || (f.kind === "arrow" ? KIND_NAME.arrow : "No size yet")}</small></span>
                      {f.priority !== "none" && f.priority !== "routine" && <em className={f.priority}>{PRIORITY[f.priority]}</em>}
                    </button>}
                {on && <div className="form">
                  {!study.spacing && f.kind === "length" && (!ruler || ruler === f) && <Calibrate key={f.id} known={ruler ? scale[study.id].mm : null} set={(q) => {
                    setScale((o) => { const c = { ...o }; if (q) c[study.id] = { line: f.id, mm: q }; else delete c[study.id]; return c })
                    if (q && !f.label) edit({ label: "Scale reference" })
                  }} />}
                  {!study.spacing && !mm && f.kind === "ellipse" && <small className="why">To see the size, draw a Length line over something you know.</small>}
                  <input id="f-loc" aria-label="Location" value={f.location} placeholder="Where is it?" onChange={(e) => edit({ location: e.target.value })} />
                  <div className="pri" role="group" aria-label="Priority">
                    {(["routine", "follow", "urgent"] as Priority[]).map((q) => <button key={q} className={q} aria-pressed={f.priority === q} onClick={() => edit({ priority: f.priority === q ? "none" : q })}>{PRIORITY[q]}</button>)}
                  </div>
                  <textarea id="f-note" aria-label="Note" rows={1} value={f.note} placeholder="Add a note" onChange={(e) => edit({ note: e.target.value })} />
                  <div className="ends"><button className="plain" onClick={remove}>Delete</button><button className="plain" onClick={() => setSelected(null)}>Done</button></div>
                </div>}
                  </li>
                })}
              </ol>}
              {here && s.added && <button className="word" onClick={discard}>Remove scan</button>}
            </section>
          })}
        </div>
        <button className="main" onClick={() => { setReport(true); setPlay(false) }}>Report</button>
        <footer>
          <button className="word" onClick={() => setPanel(false)} title="Hide this list (N)">Hide list</button>
          <button className="word" onClick={() => setDim(!dim)} title={dim ? "Light surroundings" : "Dark surroundings, for reading in a dim room"}>{dim ? "Light" : "Dark"}</button>
        </footer>
      </aside>}

      <main>
        <div className="bar">
          {!panel && <button className="word first" onClick={() => setPanel(true)} title="Show scans and findings (N)">Scans</button>}
          {solid && <div className="tabs">
            {PLANES.map((q) => <button key={q} aria-pressed={layout === q} onClick={() => pickLayout(q)}>{PLANE_NAME[q]}</button>)}
            <button aria-pressed={layout === "all"} onClick={() => pickLayout("all")}>All three</button>
          </div>}
          <div className="seg" role="group" aria-label="View">
            {study.presets.map((q, i) => <button key={q.name} aria-pressed={i === preset} onClick={() => setWin({ c: q.c, w: q.w })}>{q.name}</button>)}
          </div>
          <span className="space" />
          {study.n > 1 && planes.length === 1 && <button className="word" onClick={() => setPlay(!play)} title="Play through the slices (Space)">{play ? "Pause" : "Play"}</button>}
          <button className="word" aria-pressed={invert} onClick={() => setInvert(!invert)} title="Swap black and white (I)">Invert</button>
          <button className="word" onClick={reset} title="Reset the view (0)">Reset</button>
          <button className="word" onClick={() => setMarks(!marks)} disabled={!list.length} title="Show or hide the marks on the scan (M)">{marks ? "Hide marks" : "Show marks"}</button>
        </div>
        <div className="card">
        <div className={planes.length > 1 ? "stage three" : "stage"}>
          {planes.map((q) => {
            const key = `${study.id}-${q}`
            return <Viewport key={key} study={study} voxels={v} plane={q} pos={pos[study.id]} setPos={setPos} win={win} setWin={setWin} invert={invert}
              view={views[key] ?? HOME} setView={(w) => setViews((o) => ({ ...o, [key]: w }))} tool={tool} findings={list} numbers={numbers}
              selected={selected} select={setSelected} add={add} change={change} mmPerPx={mm} linked={planes.length > 1} showMarks={marks}
              caption={planes.length > 1 ? PLANE_NAME[q] : panel ? "" : `${study.title}, ${study.patient}`} />
          })}
          {HINT[tool] && <p key={tool} className="hint">{HINT[tool]}</p>}
        </div>
        <div className="tools" role="toolbar" aria-label="Tools">
          <div>
            {TOOLS.map(([t, name, key, tip], i) => <button key={t} className={i === 2 ? "gap" : ""} aria-pressed={tool === t} title={`${tip} (${key})`} onClick={() => setTool(t)}>{name}</button>)}
            {planes.length > 1 && <button className="gap" aria-pressed={tool === "cross"} title="Link the three planes (C)" onClick={() => setTool("cross")}>Link</button>}
            <button className="gap" onClick={undo} disabled={!past.length}>Undo</button>
            <button onClick={redo} disabled={!future.length}>Redo</button>
          </div>
        </div>
        </div>
      </main>

      {report && <Report study={study} list={list} voxels={v} win={win} invert={invert} mm={mm} impression={impressions[study.id] ?? ""}
        setImpression={(t) => setImpressions((o) => ({ ...o, [study.id]: t }))} close={() => setReport(false)} saveFile={saveFile} />}
    </div>
  )
}

function Calibrate({ known, set }: { known: number | null; set: (mm: number | null) => void }) {
  const [t, setT] = useState(known ? String(known) : "")
  const n = parseFloat(t)
  return <div className="cal">
    <label>Real length of this line<span><input id="f-cal" inputMode="decimal" value={t} placeholder="25" onChange={(e) => setT(e.target.value)} />mm<button onClick={() => set(n)} disabled={!(n > 0) || n === known}>{known ? "Change" : "Set scale"}</button></span></label>
    <small>{known ? "Every size on this image comes from this line. Delete it and the sizes go too." : "This image has no scale. Enter the length of something you know, such as a marker, and every size will show in mm."}</small>
    {known && <button className="plain" onClick={() => { set(null); setT("") }}>Remove scale</button>}
  </div>
}

function Report({ study, list, voxels, win, invert, mm, impression, setImpression, close, saveFile }: {
  study: Study; list: Finding[]; voxels: Uint8Array | null; win: Win; invert: boolean; mm: number | null; impression: string
  setImpression: (t: string) => void; close: () => void; saveFile: Props["saveFile"]
}) {
  const images = useMemo(() => (voxels ? list.slice(0, 4).map((f, i) => keyImage(f, i + 1, study, voxels, win.c, win.w, invert, mm)) : []), [])
  const [said, setSaid] = useState("")
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  const save = async () => {
    const ok = await saveFile(`${study.id}-report.pdf`, reportPdf(study, list, impression, voxels, mm, images))
    setSaid(ok ? "Check your downloads" : "The PDF couldn't be saved here")
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(reportText(study, list, impression, voxels, mm)); setSaid("Text copied") } catch { setSaid("Copying isn't allowed here") }
  }
  return <div className="cover" onClick={(e) => e.target === e.currentTarget && close()}>
    <div className="paper" role="dialog" aria-modal="true" aria-label="Report" tabIndex={-1} ref={box}>
      <div className="acts"><span role="status">{said}</span><button onClick={copy}>Copy text</button><button className="main" onClick={save}>Save PDF</button><button className="word" onClick={close}>Close</button></div>
      <div className="sheet">
        <h2>{study.title}</h2>
        <p className="meta">{study.patient}. {study.detail}. Draft.</p>
        <h3>Findings</h3>
        {!list.length && <p>None recorded.</p>}
        {!study.spacing && <p className="meta">{mm ? "Sizes use a scale set by hand." : "No sizes given, because this image has no scale."}</p>}
        <ol>{list.map((f) => <li key={f.id}><b>{titleOf(f)}</b>{f.priority !== "none" && `, ${PRIORITY[f.priority].toLowerCase()}`}
          <small>{[f.location, measure(f, study, voxels, mm).join(", "), where(f, study)].filter(Boolean).join(" · ")}</small>{f.note && <p>{f.note}</p>}</li>)}</ol>
        <h3><label htmlFor="r-imp">Impression</label></h3>
        <textarea id="r-imp" rows={3} value={impression} placeholder="Write your conclusion" onChange={(e) => setImpression(e.target.value)} />
        <div className="keys">{images.map((s, i) => <img key={i} src={s} alt={`Finding ${i + 1}`} />)}</div>
        <p className="meta">Draft from a demo. Not for clinical use.</p>
      </div>
    </div>
  </div>
}

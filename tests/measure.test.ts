import assert from "node:assert/strict"
import test from "node:test"
import { CT_VALUES, Finding, Study, measure, planeOf } from "../components/reader/volume"

const study = { id: "s", modality: "CT", w: 100, h: 100, n: 10, spacing: [0.5, 0.5, 2], presets: [], findings: [] } as unknown as Study
const mark = (kind: Finding["kind"], pts: [number, number][], plane: Finding["plane"] = "axial"): Finding => ({ id: "f", kind, plane, slice: 0, pts, label: "", location: "", priority: "none", note: "" })

test("length uses the size of a pixel", () => assert.deepEqual(measure(mark("length", [[0, 0], [30, 40]]), study, null), ["25.0 mm"]))
test("length on a rebuilt plane uses the gap between slices", () => assert.deepEqual(measure(mark("length", [[0, 0], [0, 5]], "coronal"), study, null), ["10.0 mm"]))
test("a right angle is 90 degrees", () => assert.deepEqual(measure(mark("angle", [[10, 0], [0, 0], [0, 10]]), study, null), ["90.0°"]))
test("area of a 10 mm circle", () => assert.deepEqual(measure(mark("ellipse", [[0, 0], [20, 20]]), study, null), ["79 mm²"]))
test("no scale means no size, only angles", () => {
  const flat = { ...study, modality: "XR", spacing: null } as Study
  assert.deepEqual(measure(mark("length", [[0, 0], [30, 40]]), flat, null), [])
  assert.deepEqual(measure(mark("length", [[0, 0], [30, 40]]), flat, null, 0.2), ["10.0 mm"])
  assert.deepEqual(measure(mark("angle", [[10, 0], [0, 0], [0, 10]]), flat, null), ["90.0°"])
})
test("density of an even area", () => {
  const voxels = new Uint8Array(100 * 100 * 10).fill(114) // the code for water, 0 HU
  assert.equal(CT_VALUES[114], 0)
  assert.equal(measure(mark("ellipse", [[10, 10], [40, 40]]), study, voxels)[1], "0 ± 0 HU")
})
test("each plane has the right shape", () => {
  assert.deepEqual([planeOf(study, "coronal").h, planeOf(study, "coronal").sv], [10, 2])
  assert.deepEqual([planeOf(study, "sagittal").n, planeOf(study, "sagittal").w], [100, 100])
})

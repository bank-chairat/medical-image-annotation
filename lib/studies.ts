// The four sample scans, and the example findings marked on them. See README.md for where each scan comes from.
import type { Finding, Study } from "@/components/reader/volume"

/** Where each scan's picture is. A stack is one JPEG with its slices laid out in a grid. */
export interface Scans { ct: string; mr: string; cxr: string; ankle: string }

// Pixels across and down, number of slices, slices per row of the grid, and mm per pixel in x, y and z.
const SIZE = {
  ct: { w: 255, h: 178, n: 128, cols: 16, axial: true, spacing: [1.4938, 1.4896, 2.9883] as [number, number, number] },
  mr: { w: 207, h: 256, n: 86, cols: 12, axial: true, spacing: [0.73746, 0.73746, 1.8437] as [number, number, number] },
  cxr: { w: 955, h: 1000, n: 1, cols: 1, axial: false, spacing: null },
  ankle: { w: 506, h: 1000, n: 1, cols: 1, axial: false, spacing: null }
}

const f = (id: string, kind: Finding["kind"], slice: number, pts: any, label: string, location = "", priority: Finding["priority"] = "none", note = ""): Finding =>
  ({ id, kind, plane: "axial", slice, pts, label, location, priority, note })
const standard = { name: "Standard", c: 128, w: 255 }

export const sampleStudies = (scans: Scans): Study[] => [
  { id: "chest-ct", title: "Chest CT", modality: "CT", patient: "Sample A", detail: "CT with contrast, 128 slices, 3 mm apart", src: scans.ct, ...SIZE.ct,
    source: "CTA-cardio from the 3D Slicer sample data.",
    presets: [{ name: "Vessels", c: 200, w: 700 }, { name: "Soft tissue", c: 40, w: 400 }, { name: "Lung", c: -550, w: 1500 }, { name: "Bone", c: 400, w: 1800 }],
    start: [129, 128, 48],
    findings: [
      f("a", "length", 48, [[123, 128.8], [135.1, 128.8]], "Descending aorta, width", "Left of the spine", "routine", "Example measurement."),
      f("b", "ellipse", 96, [[42, 104], [62, 124]], "Liver, average density", "Right lobe", "routine", "Example measurement."),
    ] },
  { id: "chest-xray", title: "Chest X-ray", modality: "XR", patient: "Sample B", detail: "One frontal view", src: scans.cxr, ...SIZE.cxr,
    source: "DICOM test image from pydicom-data.", presets: [standard, { name: "Lung", c: 135, w: 160 }, { name: "Bone", c: 190, w: 130 }], start: [0, 0, 0],
    findings: [
      f("c", "ellipse", 0, [[718, 366], [812, 478]], "Round opacity", "Left mid zone", "follow", "Example finding, not a clinical read."),
      f("d", "ellipse", 0, [[700, 534], [812, 640]], "Round opacity", "Left lower zone", "follow", "Example finding, not a clinical read."),
      f("e", "arrow", 0, [[30, 560], [96, 640]], "Round opacity", "Right lower zone", "follow", "Example finding, not a clinical read."),
    ] },
  { id: "ankle-xray", title: "Ankle X-ray", modality: "XR", patient: "Sample C", detail: "Right lower leg and ankle, one view", src: scans.ankle, ...SIZE.ankle,
    source: "DICOM test image from pydicom-data.", presets: [standard, { name: "Bone", c: 175, w: 150 }, { name: "Soft tissue", c: 75, w: 150 }], start: [0, 0, 0],
    findings: [f("g", "ellipse", 0, [[234, 588], [308, 696]], "Non-ossifying fibroma", "Lower tibia, right", "routine", "The diagnosis comes from the image file's own description.")] },
  { id: "brain-mri", title: "Brain MRI", modality: "MR", patient: "Average brain", detail: "T1 atlas made from 152 people, 86 slices, 1.8 mm apart", src: scans.mr, ...SIZE.mr,
    source: "ICBM 152 atlas, McConnell Brain Imaging Centre, McGill University.",
    presets: [{ name: "Standard", c: 150, w: 230 }, { name: "Brain tissue", c: 195, w: 90 }, { name: "Fluid", c: 90, w: 180 }], start: [103, 120, 44], findings: [] },
]

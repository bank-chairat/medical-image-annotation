# MIA

MIA (Medical Image Annotation) is a scan viewer that runs in the browser. It opens CT, MRI and X-ray scans, measures things in real units, keeps a list of findings and turns them into a PDF report. Files never leave your computer.

It is a demo and a portfolio project. **It is not for clinical use.**

![MIA showing a chest CT with a measured aorta](docs/mia.png)

## What it does

- **Opens DICOM, PNG and JPG files.** Pick or drop them. The slices of a CT or MRI are sorted by their position in the body, not by file name.
- **Three linked planes.** Axial slices are rebuilt into coronal and sagittal views. Click a point and all three move to it.
- **Views for lung, bone, vessels and soft tissue**, or set brightness and contrast by dragging.
- **Measurements in real units.** Length, angle and area, plus average density in Hounsfield units (HU) on CT.
- **An honest scale.** If a file doesn't say how big a pixel is, MIA shows no sizes until you draw a line over something you know.
- **Findings** with a name, place, priority and note. Click one to go back to it.
- **A PDF report** with pictures of each finding, written by hand in about 100 lines, with no PDF library.

## Run it

You need Node.js 20.9 or newer.

```bash
git clone https://github.com/bank-chairat/medical-image-annotation
cd medical-image-annotation
npm install
npm run dev
```

Then open http://localhost:3000.

| Command | What it does |
|---|---|
| `npm test` | Tests the measurements |
| `npm run check` | Checks the types |
| `npm run build` | Builds the site |
| `npm run demo` | Builds the whole app into one file, `demo/index.html` |

Or open `demo/index.html` in a browser. It needs nothing installed.

## Shortcuts

| Key | Action |
|---|---|
| V, W | Select, contrast |
| L, A, E, R | Length, angle, area, arrow |
| Up, down, space | Move through slices, play |
| Pinch, or Ctrl/Cmd and scroll | Zoom |
| I, M, N, 0 | Invert, hide marks, hide the list, reset |
| Ctrl/Cmd Z | Undo |

## Where things are

| Path | What's in it |
|---|---|
| `components/reader/volume.ts` | Slices, planes and every measurement. No React |
| `components/reader/load.ts` | The DICOM reader, and joining slices into a stack |
| `components/reader/viewport.tsx` | One view of a scan: drawing, dragging, zooming |
| `components/reader/reader.tsx` | The screen around it: scans, tools, findings |
| `components/reader/report.ts` | The report and the PDF |
| `lib/studies.ts` | The sample scans and their example findings |

## What changed since the first version

The first version (October 2025 to January 2026) was a notes app for drawing on medical images. It had pens and a highlighter, version history, linked notes, and encrypted storage in the browser. In December 2026 it was rebuilt around reading scans.

| | First version | MIA |
|---|---|---|
| Opens | Single pictures | DICOM files and whole stacks of slices, PNG and JPG |
| Marks | Pen strokes | Measurements with a name, place and priority |
| Sizes | None | mm, cm² and HU |
| Views | One picture, or two side by side | Three linked planes |
| Output | A picture | A PDF report |
| Sample scans | Generated pictures with wrong anatomy | Real scans |

The first version also had login, version history and encrypted storage. Those were left out to keep this one focused. The old code is in the `first-version` branch.

## Limits

- Scans you add and marks you make are gone after a refresh.
- Most compressed DICOM files don't open yet. Uncompressed files and baseline JPEG do.
- Color images show in gray.
- The CT is stored in 8 bits, which keeps density within a few HU in soft tissue and is coarser in air and bone.
- MIA never reads the patient's name from a file, but some images have it printed in the picture. Use sample or anonymous scans only.

## Where the sample scans come from

- **Chest CT:** CTA-cardio from the [3D Slicer](https://www.slicer.org) sample data, under the [Slicer license](https://github.com/Slicer/Slicer/blob/main/License.txt). Taken from [niivue-images](https://github.com/neurolabusc/niivue-images) and made smaller.
- **Chest and ankle X-rays:** test images from [pydicom-data](https://github.com/pydicom/pydicom-data).
- **Brain MRI:** the ICBM 152 nonlinear atlas, version 2009, an average of 152 people, made smaller. Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University. Permission to use, copy, modify, and distribute this software and its documentation for any purpose and without fee is hereby granted, provided that the above copyright notice appear in all copies.

The marked findings are examples, not a clinical read. The ankle diagnosis comes from the image file's own description.

The logo is drawn from [Unbounded](https://fonts.google.com/specimen/Unbounded), and the backup font is [Inter](https://rsms.me/inter/). Both use the SIL Open Font License.

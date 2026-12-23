"use client"

import { Reader } from "@/components/reader/reader"
import { download } from "@/lib/download"
import { sampleStudies } from "@/lib/studies"

const studies = sampleStudies({ ct: "/scans/ct.jpg", mr: "/scans/mr.jpg", cxr: "/scans/cxr.jpg", ankle: "/scans/ankle.jpg" })

export default function Page() {
  return <Reader studies={studies} saveFile={download} />
}

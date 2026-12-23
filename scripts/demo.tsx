// The whole app as one HTML file, with the sample scans inside it. Built by `npm run demo`.
import { createRoot } from "react-dom/client"
import { Reader } from "@/components/reader/reader"
import { download } from "@/lib/download"
import { sampleStudies } from "@/lib/studies"
import ct from "../public/scans/ct.jpg"
import mr from "../public/scans/mr.jpg"
import cxr from "../public/scans/cxr.jpg"
import ankle from "../public/scans/ankle.jpg"

createRoot(document.getElementById("app")!).render(<Reader studies={sampleStudies({ ct, mr, cxr, ankle } as any)} saveFile={download} />)

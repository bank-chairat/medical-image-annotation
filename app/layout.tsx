import type { Metadata, Viewport } from "next"
import "@fontsource/inter/latin-300.css"
import "@fontsource/inter/latin-400.css"
import "@/components/reader/reader.css"
import "./globals.css"

export const metadata: Metadata = {
  title: "MIA",
  description: "Read CT, MRI and X-ray scans in the browser: scroll, measure, record findings and save a report. Demo, not for clinical use.",
}
export const viewport: Viewport = { width: "device-width", initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}

/** Saves a file made in the browser. */
export async function download(name: string, file: Blob): Promise<boolean> {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return true
}

"use client"

import type React from "react"

import { useCallback, useState } from "react"
import { Upload, FileImage, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useStorage } from "@/lib/storage-context"

interface ImageUploadProps {
  onUploadComplete?: (imageId: string) => void
}

export function ImageUpload({ onUploadComplete }: ImageUploadProps) {
  const { storage, isInitialized } = useStorage()
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [patientId, setPatientId] = useState("")

  const handleFile = useCallback(
    async (file: File) => {
      if (!storage) {
        setError("Storage not initialized")
        return
      }

      // Validate file type
      const validTypes = ["image/jpeg", "image/png", "image/dicom", "image/tiff"]
      if (!validTypes.includes(file.type) && !file.name.toLowerCase().endsWith(".dcm")) {
        setError("Invalid file type. Please upload JPEG, PNG, DICOM, or TIFF images.")
        return
      }

      // Validate file size (max 50MB)
      const maxSize = 50 * 1024 * 1024
      if (file.size > maxSize) {
        setError("File size exceeds 50MB limit")
        return
      }

      setIsUploading(true)
      setError(null)

      try {
        const imageId = await storage.storeImage(file, patientId || undefined)
        console.log("[v0] Image uploaded and encrypted:", imageId)
        setPatientId("")
        onUploadComplete?.(imageId)
      } catch (err) {
        console.error("[v0] Upload error:", err)
        setError(err instanceof Error ? err.message : "Failed to upload image")
      } finally {
        setIsUploading(false)
      }
    },
    [storage, patientId, onUploadComplete],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragging(false)

      const files = Array.from(e.dataTransfer.files)
      if (files.length > 0) {
        handleFile(files[0])
      }
    },
    [handleFile],
  )

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files
      if (files && files.length > 0) {
        handleFile(files[0])
      }
    },
    [handleFile],
  )

  if (!isInitialized) {
    return (
      <Card className="p-8">
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>Initializing secure storage...</span>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="patient-id" className="text-sm font-medium">
          Patient Identifier (Optional)
        </Label>
        <Input
          id="patient-id"
          type="text"
          placeholder="Enter anonymized patient ID"
          value={patientId}
          onChange={(e) => setPatientId(e.target.value)}
          disabled={isUploading}
          className="font-mono"
        />
        <p className="text-xs text-muted-foreground">Use anonymized identifiers only. Never enter PHI.</p>
      </div>

      <Card
        className={`relative overflow-hidden transition-colors ${
          isDragging ? "border-primary bg-accent" : "border-dashed"
        }`}
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <div className="p-12">
          <div className="flex flex-col items-center justify-center gap-4 text-center">
            {isUploading ? (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
                </div>
                <div className="space-y-1">
                  <p className="font-medium">Encrypting and storing image...</p>
                  <p className="text-sm text-muted-foreground">This may take a moment</p>
                </div>
              </>
            ) : (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <FileImage className="h-8 w-8 text-primary" />
                </div>
                <div className="space-y-1">
                  <p className="font-medium">Drag and drop medical image</p>
                  <p className="text-sm text-muted-foreground">or click to browse files</p>
                </div>
                <Button asChild disabled={isUploading}>
                  <label htmlFor="file-upload" className="cursor-pointer">
                    <Upload className="mr-2 h-4 w-4" />
                    Select Image
                  </label>
                </Button>
                <input
                  id="file-upload"
                  type="file"
                  className="hidden"
                  accept="image/jpeg,image/png,image/tiff,.dcm"
                  onChange={handleFileInput}
                  disabled={isUploading}
                />
                <p className="text-xs text-muted-foreground">Supports JPEG, PNG, TIFF, DICOM (max 50MB)</p>
              </>
            )}
          </div>
        </div>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="rounded-lg border bg-muted/30 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <svg className="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-medium">Privacy & Security</p>
            <p className="text-muted-foreground leading-relaxed">
              All images are encrypted with AES-256-GCM before storage. Data never leaves your device. This is an
              annotation tool only - not for diagnosis or treatment decisions.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

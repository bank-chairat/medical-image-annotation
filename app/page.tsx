"use client"

import { useState } from "react"
import { ImageLibrary } from "@/components/image-library"
import { AnnotationCanvas } from "@/components/annotation-canvas"
import { AuditLogViewer } from "@/components/audit-log-viewer"
import { PrivacySettings } from "@/components/privacy-settings"
import { UnifiedSettings } from "@/components/unified-settings"
import { VersionHistoryViewer } from "@/components/version-history-viewer"
import { NotesViewer } from "@/components/notes-viewer"
import { Button } from "@/components/ui/button"
import { FileImage, Settings, ScrollText, User, X, UserCircle2, History, SquareArrowDownRight, Shield } from "lucide-react"
import { useStorage } from "@/lib/storage-context"
import { useAuth } from "@/lib/auth-context"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

type RightSidebarView = "settings" | "audit" | "privacy" | "versions" | "notes" | null

type SamplePreview = {
  url: string
  name: string
  description: string
  category: string
}

export default function MedicalAnnotationApp() {
  const { storage } = useStorage()
  const { isGuest } = useAuth()
  const [selectedImageId, setSelectedImageId] = useState<string>("")
  const [imageData, setImageData] = useState<{ blob: Blob; metadata: any; annotations: any[] } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [rightSidebarView, setRightSidebarView] = useState<RightSidebarView>(null)

  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true)

  const [previewSample, setPreviewSample] = useState<SamplePreview | null>(null)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)

  const [pendingImageSelection, setPendingImageSelection] = useState<string | null>(null)
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false)
  const [lastSavedAnnotations, setLastSavedAnnotations] = useState<any[]>([])
  const [pendingSampleAdd, setPendingSampleAdd] = useState(false)
  const [pendingSamplePreview, setPendingSamplePreview] = useState<SamplePreview | null>(null)

  const [activeTab, setActiveTab] = useState<string>("library")

  const [viewportLayout, setViewportLayout] = useState<"1x1" | "1x2">("1x1")

  // Multi-viewport state
  const [activeViewportId, setActiveViewportId] = useState<string>("viewport-0")
  const [viewport1ImageData, setViewport1ImageData] = useState<{
    imageId: string
    blob: Blob
    name: string
    annotations: any[]
  } | null>(null)

  const [deletedImageIds, setDeletedImageIds] = useState<string[]>([])

  const handleImageDeleted = (deletedIds: string[]) => {
    // Clear viewport-0 if it has any of the deleted images
    if (selectedImageId && deletedIds.includes(selectedImageId)) {
      setSelectedImageId("")
      setImageData(null)
    }
    // Clear viewport-1 if it has any of the deleted images
    if (viewport1ImageData?.imageId && deletedIds.includes(viewport1ImageData.imageId)) {
      setViewport1ImageData(null)
    }
    // Notify canvas about deleted images
    setDeletedImageIds(deletedIds)
  }

  const handleViewportsChange = (newViewport0ImageId: string | null, newViewport1ImageId: string | null) => {
    // Update viewport-0 (left) state
    if (newViewport0ImageId !== selectedImageId) {
      if (newViewport0ImageId) {
        // Load the image data if changed
        storage?.getImage(newViewport0ImageId).then((data) => {
          if (data) {
            setSelectedImageId(newViewport0ImageId)
            setImageData(data)
          }
        })
      } else {
        setSelectedImageId("")
        setImageData(null)
      }
    }
    
    // Update viewport-1 (right) state
    if (newViewport1ImageId !== viewport1ImageData?.imageId) {
      if (newViewport1ImageId) {
        storage?.getImage(newViewport1ImageId).then((data) => {
          if (data) {
            setViewport1ImageData({
              imageId: newViewport1ImageId,
              blob: data.blob,
              name: data.metadata?.fileName || "Untitled",
              annotations: data.annotations || [],
            })
          }
        })
      } else {
        setViewport1ImageData(null)
      }
    }
  }

  const handleClearViewport0 = () => {
    // Clear the selection when closing/replacing the image
    setSelectedImageId("")
    setImageData(null)
  }

  const handleUpdateViewport0 = (data: { imageId: string; blob: Blob; name: string; annotations: any[] }) => {
    setSelectedImageId(data.imageId)
    setImageData({
      blob: data.blob,
      metadata: { fileName: data.name },
      annotations: data.annotations,
    })
  }

  const handleUpdateViewport1 = (data: { imageId: string; blob: Blob; name: string; annotations: any[] }) => {
    setViewport1ImageData(data)
  }

  const handleSelectImage = async (imageId: string, bypassUnsavedCheck = false) => {
    const isLoadingIntoEmptyViewport1 = activeViewportId === "viewport-1" && !viewport1ImageData

    if (!bypassUnsavedCheck && hasUnsavedChanges && selectedImageId && selectedImageId !== imageId) {
      setPendingImageSelection(imageId)
      setShowUnsavedDialog(true)
      return
    }

    if (!storage || !imageId) {
      setSelectedImageId("")
      setImageData(null)
      setPreviewSample(null)
      return
    }

    try {
      const data = await storage.getImage(imageId)
      if (data) {
        // Route to the correct viewport based on activeViewportId
        if (activeViewportId === "viewport-1") {
          // Load into viewport-1
          setViewport1ImageData({
            imageId: imageId,
            blob: data.blob,
            name: data.metadata?.fileName || "Untitled",
            annotations: data.annotations || [],
          })
        } else {
          // Load into viewport-0 (default behavior)
          setSelectedImageId(imageId)
          setPreviewSample(null)
          setImageData(data)
          setHasUnsavedChanges(false)
          setLastSavedAnnotations(data.annotations || [])
        }
      }
    } catch (err) {
      console.error("Failed to load image:", err)
    }
  }

  const handleSaveAndContinue = async () => {
    if (!storage || !selectedImageId) return

    try {
      const canvas = document.querySelector("canvas")
      if (!canvas) {
        alert("Failed to save. Canvas not found.")
        return
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob)
          else reject(new Error("Failed to export canvas"))
        }, "image/png")
      })

      const newVersionId = await storage.saveImageVersion(selectedImageId, blob, "Auto-save before switching")
      await storage.updateAnnotations(selectedImageId, [])
      setHasUnsavedChanges(false)
      setShowUnsavedDialog(false)
      setRefreshKey((k) => k + 1)

      if (pendingSamplePreview) {
        const sample = pendingSamplePreview
        setPendingSamplePreview(null)
        setSelectedImageId("")
        setImageData(null)
        setPreviewSample(sample)
      } else if (pendingSampleAdd) {
        setPendingSampleAdd(false)
        await addSampleToLibraryInternal()
      } else if (pendingImageSelection) {
        handleSelectImage(pendingImageSelection, true)
        setPendingImageSelection(null)
      }
    } catch (err) {
      console.error("Failed to save version:", err)
      alert("Failed to save. Please try again.")
    }
  }

  const handleDiscardAndContinue = async () => {
    if (storage && selectedImageId) {
      try {
        await storage.updateAnnotations(selectedImageId, lastSavedAnnotations)
      } catch (err) {
        console.error("Failed to revert annotations:", err)
      }
    }

    setHasUnsavedChanges(false)
    setShowUnsavedDialog(false)

    if (pendingSamplePreview) {
      const sample = pendingSamplePreview
      setPendingSamplePreview(null)
      setSelectedImageId("")
      setImageData(null)
      setPreviewSample(sample)
    } else if (pendingSampleAdd) {
      setPendingSampleAdd(false)
      await addSampleToLibraryInternal()
    } else if (pendingImageSelection) {
      handleSelectImage(pendingImageSelection, true)
      setPendingImageSelection(null)
    }
  }

  const handleCancelSwitch = () => {
    setShowUnsavedDialog(false)
    setPendingImageSelection(null)
    setPendingSamplePreview(null)
  }

  const handleUploadComplete = (imageId: string) => {
    setRefreshKey((k) => k + 1)
    handleSelectImage(imageId)
  }

  const handleAnnotationsChange = () => {
    setHasUnsavedChanges(true)
  }

  const handleSamplePreview = (sample: { url: string; name: string; description: string; category: string }) => {
    if (hasUnsavedChanges && selectedImageId) {
      setPendingSamplePreview(sample)
      setShowUnsavedDialog(true)
      return
    }

    setSelectedImageId("")
    setImageData(null)
    setPreviewSample(sample)
    setHasUnsavedChanges(false)
    setActiveTab("predefined")
  }

  const addSampleToLibraryInternal = async () => {
    if (!storage || !previewSample) return

    try {
      const response = await fetch(previewSample.url)
      const blob = await response.blob()
      const file = new File([blob], previewSample.name, { type: blob.type })
      const imageId = await storage.storeImage(file, previewSample.category)

      setRefreshKey((k) => k + 1)
      setHasUnsavedChanges(false)
      handleSelectImage(imageId, true)
      setPreviewSample(null)
    } catch (err) {
      console.error("Failed to load sample image:", err)
      alert("Failed to load sample image. Please try again.")
    }
  }

  const handleAddSampleToLibrary = async () => {
    if (hasUnsavedChanges && selectedImageId) {
      setPendingSampleAdd(true)
      setShowUnsavedDialog(true)
      return
    }

    await addSampleToLibraryInternal()
  }

  const handleVersionCreated = async (newVersionId: string, viewportId?: string) => {
    console.log("[v0] Version created, newVersionId:", newVersionId, "viewport:", viewportId)
    setHasUnsavedChanges(false)
    
    // Increment refresh key to trigger library reload
    setRefreshKey((k) => k + 1)
    
    // Small delay to let the library reload
    await new Promise(resolve => setTimeout(resolve, 100))
    
    if (!pendingSamplePreview && !pendingImageSelection && !pendingSampleAdd && newVersionId) {
      const targetViewport = viewportId || activeViewportId
      
      if (targetViewport === "viewport-1") {
        if (storage) {
          const data = await storage.getImage(newVersionId)
          if (data) {
            setViewport1ImageData({
              imageId: newVersionId,
              blob: data.blob,
              name: data.metadata?.fileName || "Untitled",
              annotations: data.annotations || [],
            })
          }
        }
      } else {
        // Update viewport-0
        setSelectedImageId(newVersionId)
        if (storage) {
          const data = await storage.getImage(newVersionId)
          if (data) {
            setImageData(data)
          }
        }
      }
    }
  }

  const handleVersionRestore = () => {
    setRefreshKey((k) => k + 1)
    if (selectedImageId) {
      handleSelectImage(selectedImageId)
    }
  }

  const handleClearViewport1 = () => {
    // Clear viewport 1 image data
    setViewport1ImageData(null)
    // If the cleared image was selected, clear the selection
    if (viewport1ImageData && selectedImageId === viewport1ImageData.imageId) {
      setSelectedImageId("")
    }
  }

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-background">
      <header className="flex items-center justify-between border-b bg-card px-4 py-2 flex-shrink-0 z-50">
        <div className="flex items-center gap-2">
          <FileImage className="h-5 w-5 text-primary" />
          <h1 className="text-sm font-semibold">Medical Annotation</h1>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            className={`h-8 w-8 p-0 transition-colors ${
              rightSidebarView === "versions"
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            onClick={() => setRightSidebarView(rightSidebarView === "versions" ? null : "versions")}
            disabled={!selectedImageId}
            title="Version History"
          >
            <History className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className={`h-8 w-8 p-0 transition-colors ${
              rightSidebarView === "privacy"
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            onClick={() => setRightSidebarView(rightSidebarView === "privacy" ? null : "privacy")}
            title="Privacy"
          >
            <Shield className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className={`h-8 w-8 p-0 transition-colors ${
              rightSidebarView === "audit"
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            onClick={() => setRightSidebarView(rightSidebarView === "audit" ? null : "audit")}
            disabled={!selectedImageId}
            title="Audit Log"
          >
            <ScrollText className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className={`h-8 w-8 p-0 transition-colors ${
              rightSidebarView === "settings"
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
            onClick={() => setRightSidebarView(rightSidebarView === "settings" ? null : "settings")}
            title="Settings & Account"
          >
            {isGuest ? <User className="h-4 w-4" /> : <UserCircle2 className="h-4 w-4" fill="currentColor" />}
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside
          className={`flex h-full flex-col border-r bg-sidebar transition-all duration-300 ease-in-out
            ${leftSidebarOpen ? "w-60" : "w-0 overflow-hidden"}
          `}
        >
          {leftSidebarOpen && (
            <div className="flex-1 overflow-hidden">
              <ImageLibrary
                key={refreshKey}
                onSelectImage={handleSelectImage}
                deletedImageIds={deletedImageIds}
                onDeletedImagesHandled={() => setDeletedImageIds([])}
                selectedImageId={selectedImageId}
                onUploadComplete={handleUploadComplete}
                onSamplePreview={handleSamplePreview}
                hasUnsavedChanges={hasUnsavedChanges}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                activeViewportId={activeViewportId}
                viewport0ImageId={selectedImageId}
                viewport1ImageId={viewport1ImageData?.imageId || null}
                viewportLayout={viewportLayout}
              />
            </div>
          )}
        </aside>

        <main className="relative flex flex-1 flex-col overflow-hidden bg-muted/20">
          {previewSample ? (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm">{previewSample.name}</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleAddSampleToLibrary}
                  className="h-7 text-xs font-normal hover:bg-muted"
                >
                  Add to My Notes <SquareArrowDownRight />
                </Button>
              </div>
              <div className="flex flex-1 items-center justify-center bg-muted/5 p-4">
                <div className="relative max-h-full max-w-full">
                  <img
                    src={previewSample.url || "/placeholder.svg"}
                    alt={previewSample.name}
                    className="max-h-[calc(100vh-200px)] max-w-full rounded-lg border object-contain shadow-lg"
                  />
                </div>
              </div>
              <div className="border-t bg-card px-4 py-3">
                <p className="text-sm text-muted-foreground">{previewSample.description}</p>
              </div>
            </div>
         ) : (selectedImageId && imageData) || viewport1ImageData ? (
            <AnnotationCanvas
              imageId={selectedImageId || viewport1ImageData?.imageId || ""}
              imageBlob={imageData?.blob || viewport1ImageData?.blob || new Blob()}
              imageName={imageData?.metadata?.fileName || viewport1ImageData?.name}
              existingAnnotations={imageData?.annotations || viewport1ImageData?.annotations || []}
              onAnnotationsChange={handleAnnotationsChange}
              toggleLeftSidebar={() => setLeftSidebarOpen((v) => !v)}
              isLeftSidebarOpen={leftSidebarOpen}
              hasUnsavedChanges={hasUnsavedChanges}
              onSave={() => setHasUnsavedChanges(false)}
              onVersionCreated={handleVersionCreated}
              onActiveViewportChange={setActiveViewportId}
              viewport1ImageData={viewport1ImageData}
              onClearViewport1={handleClearViewport1}
              onLayoutChange={setViewportLayout}
              onViewportsChange={handleViewportsChange}
              onUpdateViewport1={handleUpdateViewport1}
              onUpdateViewport0={handleUpdateViewport0}
              onClearViewport0={handleClearViewport0}

            
            />
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
                  <FileImage className="h-10 w-10 text-muted-foreground" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-balance text-lg font-semibold">No Note Selected</h2>
                  <p className="max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">
                    Select a note from your collection, create a blank note, or upload an image to begin annotation
                  </p>
                </div>
              </div>
            </div>
          )}

          {rightSidebarView && (
            <div className="absolute right-0 top-0 z-50 flex h-full w-80 flex-col border-l bg-sidebar shadow-2xl">
              <div className="flex items-center justify-between border-b px-3 py-2">
                <h2 className="text-sm font-semibold">
                  {rightSidebarView === "settings" && "Settings"}
                  {rightSidebarView === "audit" && "Audit Log"}
                  {rightSidebarView === "privacy" && "Privacy"}
                  {rightSidebarView === "versions" && "Version History"}
                  {rightSidebarView === "notes" && "Notes"}
                </h2>
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setRightSidebarView(null)}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto">
                {rightSidebarView === "privacy" && (
                  <div className="p-3">
                    <PrivacySettings />
                  </div>
                )}
                {rightSidebarView === "audit" && selectedImageId && (
                  <AuditLogViewer key={`audit-${selectedImageId}-${refreshKey}`} imageId={selectedImageId} />
                )}
                {rightSidebarView === "audit" && !selectedImageId && (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <ScrollText className="mb-2 h-10 w-10 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">Select an image to view its audit log</p>
                  </div>
                )}
                {rightSidebarView === "versions" && selectedImageId && (
                  <VersionHistoryViewer
                    key={`versions-${selectedImageId}-${refreshKey}`}
                    imageId={selectedImageId}
                    onRestore={handleVersionRestore}
                  />
                )}
                {rightSidebarView === "versions" && !selectedImageId && (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <History className="mb-2 h-10 w-10 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">Select an image to view its version history</p>
                  </div>
                )}
                {rightSidebarView === "notes" && (
                  <NotesViewer selectedImageId={selectedImageId} onRefresh={() => setRefreshKey((k) => k + 1)} />
                )}
                {rightSidebarView === "settings" && (
                  <div className="p-3">
                    <UnifiedSettings />
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      <AlertDialog open={showUnsavedDialog} onOpenChange={setShowUnsavedDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved annotations. Would you like to save them as a new version before continuing?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-1">
            <AlertDialogCancel onClick={handleCancelSwitch}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscardAndContinue} className="bg-destructive hover:bg-destructive/90">
              Discard
            </AlertDialogAction>
            <AlertDialogAction onClick={handleSaveAndContinue}>Save & Continue</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

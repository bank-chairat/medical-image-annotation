"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Clock, RotateCcw, FileImage } from "lucide-react"
import { useStorage } from "@/lib/storage-context"
import type { MedicalImage } from "@/lib/storage"
import { Card } from "@/components/ui/card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

interface VersionHistoryViewerProps {
  imageId: string
  onRestore?: () => void
}

export function VersionHistoryViewer({ imageId, onRestore }: VersionHistoryViewerProps) {
  const { storage } = useStorage()
  const [versions, setVersions] = useState<MedicalImage[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [restoring, setRestoring] = useState<string | null>(null)

  const loadVersions = async () => {
    if (!storage || !imageId) return

    setIsLoading(true)
    try {
      const imageVersions = await storage.getImageVersions(imageId)
      setVersions(imageVersions) // Already sorted newest first
    } catch (err) {
      console.error("Failed to load version history:", err)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadVersions()
  }, [imageId, storage])

  const handleRestore = async (versionId: string) => {
    if (!storage) return

    setRestoring(versionId)
    try {
      const newVersionId = await storage.restoreVersion(imageId, versionId)
      await loadVersions()
      onRestore?.()
    } catch (err) {
      console.error("Failed to restore version:", err)
      alert("Failed to restore version. Please try again.")
    } finally {
      setRestoring(null)
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date)
  }

  const getTimeAgo = (dateString: string) => {
    const date = new Date(dateString)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return "Just now"
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return formatDate(dateString)
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 B"
    const k = 1024
    const sizes = ["B", "KB", "MB", "GB"]
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${Math.round((bytes / Math.pow(k, i)) * 100) / 100} ${sizes[i]}`
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="flex items-center gap-2 text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-sm">Loading versions...</span>
        </div>
      </div>
    )
  }

  if (versions.length <= 1) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Clock className="h-6 w-6 text-muted-foreground" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">No version history yet</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Make changes and save to create new versions
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Clock className="h-4 w-4" />
          Version History
        </h3>
        <span className="text-xs text-muted-foreground">{versions.length} versions</span>
      </div>

      <div className="space-y-2">
        {versions.map((version, index) => {
          const isCurrentVersion = version.id === imageId
          const isLatestVersion = index === 0

          return (
            <Card
              key={version.id}
              className={`p-3 transition-all ${
                isCurrentVersion ? "border-primary bg-accent ring-1 ring-primary" : "hover:border-primary/50"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <FileImage className="h-3 w-3 text-primary flex-shrink-0" />
                    <p className="text-xs font-medium truncate">{version.metadata.fileName}</p>
                    {isLatestVersion && (
                      <span className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded">
                        Latest
                      </span>
                    )}
                    {isCurrentVersion && !isLatestVersion && (
                      <span className="px-1.5 py-0.5 text-[10px] font-medium bg-primary/10 text-primary rounded">
                        Viewing
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground">{getTimeAgo(version.metadata.uploadedAt)}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {formatFileSize(version.metadata.fileSize)}
                  </p>
                </div>

                {!isLatestVersion && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1.5 flex-shrink-0"
                        disabled={restoring === version.id}
                      >
                        {restoring === version.id ? (
                          <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        ) : (
                          <RotateCcw className="h-3 w-3" />
                        )}
                        <span className="text-xs">Restore</span>
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Restore this version?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will create a new version with the same data as this version, making it the latest.
                          You'll be able to continue working from this point.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleRestore(version.id)}>Restore Version</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

"use client"

import { useEffect, useState } from "react"
import { Clock, Eye, Upload, FileEdit, Trash2, Download, AlertCircle } from "lucide-react"
import { Card } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { useStorage } from "@/lib/storage-context"
import type { AuditEntry } from "@/lib/storage"

interface AuditLogViewerProps {
  imageId: string
}

export function AuditLogViewer({ imageId }: AuditLogViewerProps) {
  const { storage } = useStorage()
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const loadAuditLog = async () => {
      if (!storage) return

      setIsLoading(true)
      try {
        const log = await storage.getAuditLog(imageId)
        setAuditLog(log)
        console.log("[v0] Loaded audit log:", log.length, "entries")
      } catch (err) {
        console.error("[v0] Failed to load audit log:", err)
      } finally {
        setIsLoading(false)
      }
    }

    loadAuditLog()
  }, [storage, imageId])

  const getActionIcon = (action: AuditEntry["action"]) => {
    switch (action) {
      case "upload":
        return <Upload className="h-4 w-4" />
      case "view":
        return <Eye className="h-4 w-4" />
      case "annotate":
        return <FileEdit className="h-4 w-4" />
      case "export":
        return <Download className="h-4 w-4" />
      case "delete":
        return <Trash2 className="h-4 w-4" />
      default:
        return <AlertCircle className="h-4 w-4" />
    }
  }

  const getActionColor = (action: AuditEntry["action"]) => {
    switch (action) {
      case "upload":
        return "bg-blue-500/10 text-blue-700 dark:text-blue-400"
      case "view":
        return "bg-green-500/10 text-green-700 dark:text-green-400"
      case "annotate":
        return "bg-purple-500/10 text-purple-700 dark:text-purple-400"
      case "export":
        return "bg-orange-500/10 text-orange-700 dark:text-orange-400"
      case "delete":
        return "bg-red-500/10 text-red-700 dark:text-red-400"
      default:
        return "bg-gray-500/10 text-gray-700 dark:text-gray-400"
    }
  }

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp)
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date)
  }

  const formatHash = (hash: string) => {
    return `${hash.slice(0, 8)}...${hash.slice(-8)}`
  }

  if (isLoading) {
    return (
      <Card className="p-8">
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>Loading audit log...</span>
        </div>
      </Card>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b bg-muted/30 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {auditLog.length} {auditLog.length === 1 ? "entry" : "entries"}
          </h3>
        </div>
      </div>

      {auditLog.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 text-sm text-muted-foreground">
          No audit entries found
        </div>
      ) : (
        <>
          <ScrollArea className="flex-1">
            <div className="space-y-3 p-4 pb-6">
              {auditLog.map((entry) => (
                <Card key={entry.id} className="p-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${getActionColor(
                        entry.action,
                      )}`}
                    >
                      {getActionIcon(entry.action)}
                    </div>
                    <div className="flex-1 space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          {entry.action}
                        </Badge>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {formatTimestamp(entry.timestamp)}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed">{entry.details}</p>
                      <p className="font-mono text-xs text-muted-foreground" title={entry.hash}>
                        Hash: {formatHash(entry.hash)}
                      </p>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </ScrollArea>

          <div className="border-t bg-muted/30 px-4 py-3">
            <p className="text-xs text-muted-foreground">
              All actions are cryptographically hashed for tamper detection. Audit trail ensures compliance and
              accountability.
            </p>
          </div>
        </>
      )}
    </div>
  )
}

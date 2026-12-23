"use client"

import { useEffect, useState } from "react"
import { useStorage } from "@/lib/storage-context"
import type { Note } from "@/lib/storage"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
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
import { FileText, Plus, Search, Pin, Trash2, Edit2, X, ImageIcon } from "lucide-react"
import { formatDistanceToNow } from "date-fns"

interface NotesViewerProps {
  selectedImageId?: string
  onRefresh?: () => void
}

export function NotesViewer({ selectedImageId, onRefresh }: NotesViewerProps) {
  const { storage } = useStorage()
  const [notes, setNotes] = useState<Note[]>([])
  const [filteredNotes, setFilteredNotes] = useState<Note[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [filterMode, setFilterMode] = useState<"all" | "linked" | "standalone">("all")
  const [isCreating, setIsCreating] = useState(false)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [noteContent, setNoteContent] = useState("")
  const [deleteNoteId, setDeleteNoteId] = useState<string | null>(null)
  const [imageMetadata, setImageMetadata] = useState<Map<string, { fileName: string }>>(new Map())

  useEffect(() => {
    loadNotes()
    loadImageMetadata()
  }, [storage])

  const loadNotes = async () => {
    if (!storage) return
    try {
      const allNotes = await storage.getAllNotes()
      setNotes(allNotes)
    } catch (err) {
      console.error("Failed to load notes:", err)
    }
  }

  const loadImageMetadata = async () => {
    if (!storage) return
    try {
      const images = await storage.getAllImages()
      const metadata = new Map()
      images.forEach((img) => {
        metadata.set(img.id, { fileName: img.metadata.fileName })
      })
      setImageMetadata(metadata)
    } catch (err) {
      console.error("Failed to load image metadata:", err)
    }
  }

  useEffect(() => {
    let filtered = notes

    // Apply filter mode
    if (filterMode === "linked") {
      filtered = filtered.filter((note) => note.linkedImageIds.length > 0)
    } else if (filterMode === "standalone") {
      filtered = filtered.filter((note) => note.linkedImageIds.length === 0)
    }

    // Apply search query
    if (searchQuery.trim()) {
      filtered = filtered.filter((note) => note.content.toLowerCase().includes(searchQuery.toLowerCase()))
    }

    setFilteredNotes(filtered)
  }, [notes, filterMode, searchQuery])

  const handleCreateNote = async () => {
    if (!storage || !noteContent.trim()) return

    try {
      const linkedImageIds = selectedImageId ? [selectedImageId] : []
      await storage.createNote(noteContent, linkedImageIds)
      setNoteContent("")
      setIsCreating(false)
      await loadNotes()
      onRefresh?.()
    } catch (err) {
      console.error("Failed to create note:", err)
      alert("Failed to create note. Please try again.")
    }
  }

  const handleUpdateNote = async () => {
    if (!storage || !editingNoteId || !noteContent.trim()) return

    try {
      await storage.updateNote(editingNoteId, noteContent)
      setNoteContent("")
      setEditingNoteId(null)
      await loadNotes()
    } catch (err) {
      console.error("Failed to update note:", err)
      alert("Failed to update note. Please try again.")
    }
  }

  const handleDeleteNote = async () => {
    if (!storage || !deleteNoteId) return

    try {
      await storage.deleteNote(deleteNoteId)
      setDeleteNoteId(null)
      await loadNotes()
      onRefresh?.()
    } catch (err) {
      console.error("Failed to delete note:", err)
      alert("Failed to delete note. Please try again.")
    }
  }

  const handleTogglePin = async (noteId: string) => {
    if (!storage) return

    try {
      await storage.togglePinNote(noteId)
      await loadNotes()
    } catch (err) {
      console.error("Failed to toggle pin:", err)
    }
  }

  const handleUnlinkFromImage = async (noteId: string, imageId: string) => {
    if (!storage) return

    try {
      await storage.unlinkNoteFromImage(noteId, imageId)
      await loadNotes()
      onRefresh?.()
    } catch (err) {
      console.error("Failed to unlink note:", err)
    }
  }

  const startEdit = (note: Note) => {
    setEditingNoteId(note.id)
    setNoteContent(note.content)
  }

  const cancelEdit = () => {
    setEditingNoteId(null)
    setNoteContent("")
    setIsCreating(false)
  }

  return (
    <div className="flex h-full flex-col">
      {/* Search and Filter */}
      <div className="space-y-2 p-3 border-b">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant={filterMode === "all" ? "secondary" : "ghost"}
            onClick={() => setFilterMode("all")}
            className="h-7 flex-1 text-xs"
          >
            All
          </Button>
          <Button
            size="sm"
            variant={filterMode === "linked" ? "secondary" : "ghost"}
            onClick={() => setFilterMode("linked")}
            className="h-7 flex-1 text-xs"
          >
            Linked
          </Button>
          <Button
            size="sm"
            variant={filterMode === "standalone" ? "secondary" : "ghost"}
            onClick={() => setFilterMode("standalone")}
            className="h-7 flex-1 text-xs"
          >
            Solo
          </Button>
        </div>
      </div>

      {/* Notes List */}
      <ScrollArea className="flex-1">
        <div className="space-y-2 p-3">
          {/* Create/Edit Note Form */}
          {(isCreating || editingNoteId) && (
            <Card className="p-3 space-y-2 border-primary/50">
              <Textarea
                placeholder="Write your note..."
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                className="min-h-[100px] text-xs resize-none"
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={editingNoteId ? handleUpdateNote : handleCreateNote}
                  disabled={!noteContent.trim()}
                  className="h-7 flex-1 text-xs"
                >
                  {editingNoteId ? "Update" : "Create"}
                </Button>
                <Button size="sm" variant="outline" onClick={cancelEdit} className="h-7 text-xs bg-transparent">
                  Cancel
                </Button>
              </div>
            </Card>
          )}

          {/* Create Note Button */}
          {!isCreating && !editingNoteId && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsCreating(true)}
              className="h-8 w-full gap-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              {selectedImageId ? "Add Note to Image" : "Create New Note"}
            </Button>
          )}

          {/* Notes */}
          {filteredNotes.length === 0 && !isCreating && !editingNoteId && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="mb-2 h-10 w-10 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">{searchQuery ? "No notes found" : "No notes yet"}</p>
            </div>
          )}

          {filteredNotes.map((note) => (
            <Card key={note.id} className="p-3 space-y-2 hover:border-primary/30 transition-colors">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  {note.isPinned && <Pin className="h-3 w-3 text-amber-500 flex-shrink-0 fill-current" />}
                  <span className="text-[10px] text-muted-foreground truncate">
                    {formatDistanceToNow(new Date(note.updatedAt), { addSuffix: true })}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 flex-shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleTogglePin(note.id)}
                    className="h-6 w-6 p-0"
                    title={note.isPinned ? "Unpin" : "Pin"}
                  >
                    <Pin
                      className={`h-3 w-3 ${note.isPinned ? "text-amber-500 fill-current" : "text-muted-foreground"}`}
                    />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => startEdit(note)}
                    className="h-6 w-6 p-0"
                    title="Edit"
                  >
                    <Edit2 className="h-3 w-3 text-muted-foreground" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteNoteId(note.id)}
                    className="h-6 w-6 p-0"
                    title="Delete"
                  >
                    <Trash2 className="h-3 w-3 text-destructive" />
                  </Button>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">{note.content}</p>

              {note.linkedImageIds.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 border-t">
                  {note.linkedImageIds.map((imageId) => (
                    <Badge
                      key={imageId}
                      variant="secondary"
                      className="text-[10px] font-normal px-1.5 py-0.5 gap-1 group"
                    >
                      <ImageIcon className="h-2.5 w-2.5" />
                      <span className="max-w-[120px] truncate">
                        {imageMetadata.get(imageId)?.fileName || "Unknown"}
                      </span>
                      <button
                        onClick={() => handleUnlinkFromImage(note.id, imageId)}
                        className="ml-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Unlink"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      </ScrollArea>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteNoteId} onOpenChange={() => setDeleteNoteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Note</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this note? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteNote} className="bg-destructive hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

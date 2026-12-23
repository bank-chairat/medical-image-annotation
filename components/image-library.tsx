"use client"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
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
import type React from "react"
import { useEffect, useState, useMemo } from "react"
import {
  FileImage,
  Trash2,
  Calendar,
  Upload,
  Plus,
  ChevronDown,
  Search,
  RotateCcw,
  StickyNote,
  Library,
  LinkIcon,
  MoreVertical,
  Copy,
  Eye,
  Pencil,
  Filter,
  Check,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { useStorage } from "@/lib/storage-context"
import { useAuth } from "@/lib/auth-context"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"

interface MedicalImage {
  id: string
  metadata: any
  linkedNoteIds?: string[]
  originalImageId?: string
  parentVersionId?: string
}

const PREDEFINED_IMAGES = [
  {
    id: "pred-xray-chest-1",
    name: "Chest X-Ray - Normal",
    url: "/chest-x-ray-medical-scan.jpg",
    category: "X-Ray",
    description: "Normal chest radiograph",
    tags: ["Chest", "Primary"],
  },
  {
    id: "pred-xray-chest-2",
    name: "Chest X-Ray - Pneumonia",
    url: "/chest-x-ray-pneumonia-scan.jpg",
    category: "X-Ray",
    description: "Chest X-ray showing pneumonia",
    tags: ["Chest", "Pathology"],
  },
  {
    id: "pred-mri-brain-1",
    name: "Brain MRI - Axial",
    url: "/brain-mri-axial-scan.jpg",
    category: "MRI",
    description: "Axial brain MRI scan",
    tags: ["Brain", "Axial"],
  },
  {
    id: "pred-ct-abdomen-1",
    name: "CT Abdomen - Normal",
    url: "/ct-abdomen-medical-scan.jpg",
    category: "CT",
    description: "Normal abdominal CT scan",
    tags: ["Abdomen", "Primary"],
  },
  {
    id: "pred-ultrasound-1",
    name: "Ultrasound - Liver",
    url: "/ultrasound-liver-scan.jpg",
    category: "Ultrasound",
    description: "Liver ultrasound image",
    tags: ["Liver", "Primary"],
  },
  {
    id: "pred-xray-bone-1",
    name: "X-Ray - Fractured Femur",
    url: "/x-ray-fractured-femur-bone.jpg",
    category: "X-Ray",
    description: "Femur fracture X-ray",
    tags: ["Bone", "Trauma"],
  },
]

interface ImageLibraryProps {
  onSelectImage?: (imageId: string) => void
  selectedImageId?: string
  onUploadComplete?: (imageId: string) => void
  onSamplePreview?: (sample: { url: string; name: string; description: string; category: string }) => void
  hasUnsavedChanges?: boolean
  activeTab?: string
  onTabChange?: (tab: string) => void
  activeViewportId?: string
  viewport0ImageId?: string | null
  viewport1ImageId?: string | null
  viewportLayout?: "1x1" | "1x2"
  onImageDeleted?: (imageIds: string[]) => void
}

export function ImageLibrary({
  onSelectImage,
  selectedImageId,
  onUploadComplete,
  onSamplePreview,
  hasUnsavedChanges,
  activeTab,
  onTabChange,
  activeViewportId = "viewport-0",
  viewport0ImageId = null,
  viewport1ImageId = null,
  viewportLayout = "1x1",
  onImageDeleted,
}: ImageLibraryProps) {
  const { storage } = useStorage()
  const { isGuest } = useAuth()
  const [myImages, setMyImages] = useState<Array<MedicalImage>>([])
  const [groupedImages, setGroupedImages] = useState<Map<string, any[]>>(new Map())
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [myImagesSortOrder, setMyImagesSortOrder] = useState<"asc" | "desc">("desc") // newest first by default
  const [showBlankNoteDialog, setShowBlankNoteDialog] = useState(false)
  const [selectedBlankColor, setSelectedBlankColor] = useState("#ffffff")
  const [filteredMyImages, setFilteredMyImages] = useState<Array<MedicalImage>>([])
  const [renameDialogOpen, setRenameDialogOpen] = useState(false)
  const [renamingImageId, setRenamingImageId] = useState<string | null>(null)
  const [newImageName, setNewImageName] = useState("")

  const [deleteImageId, setDeleteImageId] = useState<string | null>(null)

  const [isDragging, setIsDragging] = useState(false)

  // Get unique categories from predefined images
  const categories = useMemo(() => {
    const cats = Array.from(new Set(PREDEFINED_IMAGES.map((img) => img.category)))
    return cats.sort()
  }, [])

  // Filter and sort predefined images
  const filteredPredefinedImages = useMemo(() => {
    let filtered = [...PREDEFINED_IMAGES]

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(
        (img) =>
          img.name.toLowerCase().includes(query) ||
          img.description.toLowerCase().includes(query) ||
          img.category.toLowerCase().includes(query) ||
          img.tags.some((tag) => tag.toLowerCase().includes(query)), // Added tag search
      )
    }

    if (selectedCategories.length > 0) {
      filtered = filtered.filter((img) => selectedCategories.includes(img.category))
    }

    filtered.sort((a, b) => {
      const comparison = a.name.localeCompare(b.name)
      return sortOrder === "asc" ? comparison : -comparison
    })

    return filtered
  }, [searchQuery, selectedCategories, sortOrder])

  const hasActiveFilters = searchQuery || selectedCategories.length > 0
  const hasMyImagesFilters = searchQuery

  const loadMyImages = async () => {
    if (!storage) return
    setIsLoading(true)
    try {
      const images = await storage.getAllImages()
      setMyImages(
        images.map((img) => ({
          id: img.id,
          metadata: img.metadata,
          linkedNoteIds: img.linkedNoteIds || [],
          originalImageId: img.originalImageId,
          parentVersionId: img.parentVersionId,
        })),
      )

      // Group images by version
      const grouped = await storage.getGroupedImages()
      setGroupedImages(grouped)

      // Auto-expand all groups initially
      const allGroupIds = Array.from(grouped.keys())
      setExpandedGroups(new Set(allGroupIds))
    } catch (err) {
      console.error("Failed to load images:", err)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (storage) {
      loadMyImages()
    }
  }, [storage])

  useEffect(() => {
    let filtered = [...myImages]

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter((img) => {
        const fileName = img.metadata?.fileName?.toLowerCase() || ""
        const patientId = img.metadata?.patientId?.toLowerCase() || ""
        return fileName.includes(query) || patientId.includes(query)
      })
    }

    // Sort by upload date
    const sorted = filtered.sort((a, b) => {
      const dateA = new Date(a.metadata?.uploadedAt || 0).getTime()
      const dateB = new Date(b.metadata?.uploadedAt || 0).getTime()
      return myImagesSortOrder === "desc" ? dateB - dateA : dateA - dateB
    })

    const seenGroups = new Set<string>()
    const latestVersions = sorted.filter((img) => {
      const groupId = img.originalImageId || img.id
      if (seenGroups.has(groupId)) {
        return false
      }
      seenGroups.add(groupId)
      return true
    })

    setFilteredMyImages(latestVersions)
  }, [myImages, searchQuery, myImagesSortOrder])

  const handlePredefinedImageSelect = (predefinedImage: (typeof PREDEFINED_IMAGES)[0]) => {
    if (onSamplePreview) {
      onSamplePreview({
        url: predefinedImage.url,
        name: predefinedImage.name,
        description: predefinedImage.description,
        category: predefinedImage.category,
      })
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (!file.type.startsWith("image/")) {
        alert("Please select an image file")
        return
      }
      await uploadFile(file)
    }
    // Reset input so same file can be selected again
    e.target.value = ""
  }

  const uploadFile = async (file: File) => {
    if (!storage) return

    setIsUploading(true)
    try {
      const imageId = await storage.storeImage(file, undefined)
      await loadMyImages()
      onUploadComplete?.(imageId)
      onSelectImage?.(imageId)
    } catch (err) {
      console.error("Upload failed:", err)
      alert("Failed to upload image. Please try again.")
    } finally {
      setIsUploading(false)
    }
  }

  const handleCreateBlankNote = async (color: string) => {
    if (!storage) return

    try {
      const noteId = await storage.createBlankNote(color)
      await loadMyImages()
      onSelectImage?.(noteId)
      setShowBlankNoteDialog(false)
    } catch (err) {
      console.error("Failed to create blank note:", err)
      alert("Failed to create blank note. Please try again.")
    }
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 B"
    const k = 1024
    const sizes = ["B", "KB", "MB", "GB"]
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${Math.round((bytes / Math.pow(k, i)) * 100) / 100} ${sizes[i]}`
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date)
  }

  const clearFilters = () => {
    setSearchQuery("")
    setSelectedCategories([])
  }

  const clearMyImagesFilters = () => {
    setSearchQuery("")
  }

  const toggleSortOrder = () => {
    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
  }

  const toggleMyImagesSortOrder = () => {
    setMyImagesSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
  }

  const getImageViewportStatus = (imageId: string): { inViewport0: boolean; inViewport1: boolean } => {
    // Only show badges in 1x2 layout
    if (viewportLayout !== "1x2") {
      return { inViewport0: false, inViewport1: false }
    }
    
    // Only check exact image match
    const inViewport0 = viewport0ImageId === imageId
    const inViewport1 = viewport1ImageId === imageId
    
    return { inViewport0, inViewport1 }
  }

  // Check if image can be selected (not already in the OTHER viewport)
  const canSelectImage = (imageId: string): boolean => {
    const imageGroupId = getGroupId(imageId)
    
    // Get group IDs for viewport images
    const viewport0GroupId = viewport0ImageId ? getGroupId(viewport0ImageId) || viewport0ImageId : null
    const viewport1GroupId = viewport1ImageId ? getGroupId(viewport1ImageId) || viewport1ImageId : null
    
    const currentGroupId = imageGroupId || imageId
    
    if (activeViewportId === "viewport-0") {
      // Can't select if any version from this group is in viewport-1
      return viewport1GroupId !== currentGroupId
    } else {
      // Can't select if any version from this group is in viewport-0
      return viewport0GroupId !== currentGroupId
    }
  }

  const handleImageClick = (imageId: string) => {
    if (!canSelectImage(imageId)) {
      return // Image already in other viewport, don't allow selection
    }
    onSelectImage?.(imageId)
  }

  const handleSampleClick = (sample: (typeof PREDEFINED_IMAGES)[0]) => {
    onSamplePreview?.({
      url: sample.url,
      name: sample.name,
      description: sample.description,
      category: sample.category,
    })
  }

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(groupId)) {
        next.delete(groupId)
      } else {
        next.add(groupId)
      }
      return next
    })
  }

  const getVersionCount = (imageId: string): number => {
    for (const [groupId, versions] of groupedImages) {
      if (versions.some((v) => v.id === imageId)) {
        return versions.length
      }
    }
    return 1
  }

  const getDisplayVersions = (imageId: string): any[] => {
    for (const [groupId, versions] of groupedImages) {
      if (versions.some((v) => v.id === imageId)) {
        return versions
      }
    }
    return []
  }

  const isGroupExpanded = (imageId: string): boolean => {
    for (const [groupId, versions] of groupedImages) {
      if (versions.some((v) => v.id === imageId)) {
        return expandedGroups.has(groupId)
      }
    }
    return false
  }

  const getGroupId = (imageId: string): string | null => {
    for (const [groupId, versions] of groupedImages) {
      if (versions.some((v) => v.id === imageId)) {
        return groupId
      }
    }
    return null
  }

  const handleRestoreVersion = async (versionId: string) => {
    if (!storage) return

    try {
      // Find the original image ID for this version
      const groupId = getGroupId(versionId)
      if (!groupId) return

      // Restore the version (creates a new version with the restored data)
      const newVersionId = await storage.restoreVersion(versionId, versionId)

      // Reload images to reflect the change
      await loadMyImages()

      // Select the newly created restored version
      onSelectImage?.(newVersionId)
    } catch (err) {
      console.error("Failed to restore version:", err)
    }
  }

  const handleRename = async (imageId: string) => {
    if (!storage) return

    const image = myImages.find((img) => img.id === imageId)
    if (!image) return

    setRenamingImageId(imageId)
    setNewImageName(image.metadata.fileName)
    setRenameDialogOpen(true)
  }

  const handleRenameSubmit = async () => {
    if (!storage || !renamingImageId || !newImageName.trim()) return

    try {
      await storage.renameImage(renamingImageId, newImageName.trim())
      await loadMyImages()
      setRenameDialogOpen(false)
      setRenamingImageId(null)
      setNewImageName("")
    } catch (err) {
      console.error("Failed to rename image:", err)
      alert("Failed to rename image. Please try again.")
    }
  }

  const handleDuplicate = async (imageId: string) => {
    if (!storage) return

    console.log("[v0] handleDuplicate called with imageId:", imageId)

    try {
      const newImageId = await storage.duplicateImage(imageId)
      console.log("[v0] Duplicate created, reloading images")
      await loadMyImages()
      onSelectImage?.(newImageId)
    } catch (err) {
      console.error("[v0] Failed to duplicate image:", err)
      alert("Failed to duplicate image. Please try again.")
    }
  }

  const isImageGroupInViewport = (imageId: string): boolean => {
    const versions = getDisplayVersions(imageId)
    const versionIds = [imageId, ...versions.map(v => v.id)]
    
    return versionIds.some(id => viewport0ImageId === id || viewport1ImageId === id)
  }

  const handleDelete = async (imageId: string) => {
    if (!storage) return

    // Check if image is in a viewport
    if (viewport0ImageId === imageId || viewport1ImageId === imageId) {
      alert("Please close the image from the viewport before deleting.")
      return
    }

    if (hasUnsavedChanges && selectedImageId === imageId) {
      alert("Please save or discard your changes before deleting this note.")
      return
    }

    try {
      await storage.deleteImage(imageId)
      await loadMyImages()
      if (selectedImageId === imageId) {
        onSelectImage?.("")
      }
    } catch (err) {
      console.error("Failed to delete image:", err)
    }
  }

  const handleDeleteAllVersions = async (imageIdOrGroupId: string) => {
    if (!storage) return

    console.log("[v0] handleDeleteAllVersions called with imageIdOrGroupId:", imageIdOrGroupId)

    // Get all versions in this group
    const versions = getDisplayVersions(imageIdOrGroupId)
    const versionIds = [imageIdOrGroupId, ...versions.map(v => v.id)]

    // Check if any version is in a viewport
    const isInViewport0 = versionIds.some(id => viewport0ImageId === id)
    const isInViewport1 = versionIds.some(id => viewport1ImageId === id)

    if (isInViewport0 || isInViewport1) {
      alert("Please close the image from the viewport before deleting.")
      return
    }

    if (hasUnsavedChanges && selectedImageId === imageIdOrGroupId) {
      alert("Please save or discard your changes before deleting.")
      return
    }

    // Open confirmation dialog
    setDeleteImageId(imageIdOrGroupId)
  }

  const executeDelete = async () => {
    if (!storage || !deleteImageId) return

    try {
      // Get all versions in this group BEFORE deleting
      const versions = getDisplayVersions(deleteImageId)
      const versionIds = [deleteImageId, ...versions.map(v => v.id)]
      
      await storage.deleteAllVersions(deleteImageId)
      await loadMyImages()
      
      // Notify parent about all deleted image IDs
      onImageDeleted?.(versionIds)
      
      if (selectedImageId === deleteImageId || versionIds.includes(selectedImageId || "")) {
        onSelectImage?.("")
      }
    } catch (err) {
      console.error("[v0] Failed to delete all versions:", err)
      alert("Failed to delete all versions. Please try again.")
    } finally {
      setDeleteImageId(null)
    }
  }

  const blankNoteColors = [
    { name: "White", color: "#ffffff" },
    // { name: "Lined", color: "#f8f9fa" },
    { name: "Grid", color: "#f1f3f5" },
    { name: "Yellow", color: "#fff9db" },
    { name: "Blue", color: "#e7f5ff" },
    { name: "Green", color: "#ebfbee" },
    { name: "Pink", color: "#fff0f6" },
  ]

  const toggleCategory = (category: string) => {
    setSelectedCategories((prevCategories) => {
      if (prevCategories.includes(category)) {
        return prevCategories.filter((cat) => cat !== category)
      } else {
        return [...prevCategories, category]
      }
    })
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const files = Array.from(e.dataTransfer.files)
    const imageFile = files.find((file) => file.type.startsWith("image/"))

    if (imageFile) {
      await uploadFile(imageFile)
    } else if (files.length > 0) {
      alert("Please drop an image file")
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <Dialog open={renameDialogOpen} onOpenChange={setRenameDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Note</DialogTitle>
            <DialogDescription>Enter a new name for this note and all its versions.</DialogDescription>
          </DialogHeader>
          <Input
            value={newImageName}
            onChange={(e) => setNewImageName(e.target.value)}
            placeholder="Enter new name..."
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleRenameSubmit()
              }
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRenameSubmit} disabled={!newImageName.trim()}>
              Rename
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ... existing blank note dialog ... */}
      <Dialog open={showBlankNoteDialog} onOpenChange={setShowBlankNoteDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Blank Note</DialogTitle>
            <DialogDescription>Choose a background color for your new note</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-2 py-4">
            {blankNoteColors.map((item) => (
              <button
                key={item.color}
                onClick={() => setSelectedBlankColor(item.color)}
                className={`flex flex-col items-center gap-2 p-3 transition-all duration-200
                  ${
                    selectedBlankColor === item.color
                      ? "scale-110 opacity-100"
                      : "scale-100 opacity-60 hover:opacity-100"
                  }
                `}
              >
                <div
                  className={`h-12 w-12 rounded-md transition-transform
                    ${selectedBlankColor === item.color ? "scale-105" : ""}
                  `}
                  style={{ backgroundColor: item.color }}
                />

                <span className="text-xs font-medium">{item.name}</span>
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBlankNoteDialog(false)}>
              Cancel
            </Button>
            <Button onClick={() => handleCreateBlankNote(selectedBlankColor)}>Create Note</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteImageId} onOpenChange={() => setDeleteImageId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Image</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete all versions of this image? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executeDelete} className="bg-destructive hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Tabs value={activeTab || "library"} onValueChange={onTabChange} className="flex h-full flex-col overflow-hidden">
        <TabsList className="mx-4 mt-4 grid w-auto grid-cols-2 flex-shrink-0 bg-transparent p-0 gap-1">
          <TabsTrigger
            value="library"
            className="text-xs data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <StickyNote className="mr-1 h-4 w-4" />
            My Notes
          </TabsTrigger>

          <TabsTrigger
            value="predefined"
            className="text-xs data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <Library className="mr-1 h-4 w-4" />
            Library
          </TabsTrigger>
        </TabsList>

        <TabsContent value="library" className="mt-0 flex-1 overflow-hidden">
          <div
            className="flex h-full flex-col overflow-hidden relative"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {/* {isDragging && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm border-2 border-dashed border-primary">
                <div className="text-center">
                  <Upload className="h-12 w-12 mx-auto mb-2 text-primary" />
                  <p className="text-sm font-medium">Drop image to upload</p>
                </div>
              </div>
            )} */}

            <div className="flex-shrink-0 border-b bg-muted/20 p-2">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 flex items-center border border-input rounded-md bg-background hover:bg-accent/5 transition-colors">
                  <Search className="absolute left-2 h-3 w-3 text-muted-foreground" />
                  <Input
                    placeholder="Search by filename or patient ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 pl-7 pr-20 text-xs border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
                  />

                  {/* Divider */}
                  <div className="h-4 w-px bg-border" />

                  {/* Sort dropdown inside search bar */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 flex-shrink-0 rounded-none hover:bg-transparent"
                        title="Sort options"
                      >
                        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem onClick={() => setMyImagesSortOrder("asc")} className="text-xs">
                        <div className="flex items-center justify-between w-full">
                          <span>Oldest First</span>
                          {myImagesSortOrder === "asc" && <div className="h-1.5 w-1.5 rounded-full bg-foreground" />}
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setMyImagesSortOrder("desc")} className="text-xs">
                        <div className="flex items-center justify-between w-full">
                          <span>Newest First</span>
                          {myImagesSortOrder === "desc" && <div className="h-1.5 w-1.5 rounded-full bg-foreground" />}
                        </div>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Add button with dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0 flex-shrink-0 bg-transparent"
                      disabled={isUploading}
                      title="Add note"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem
                      onClick={() => document.getElementById("file-upload")?.click()}
                      className="text-xs cursor-pointer"
                    >
                      <Upload className="mr-2 h-3.5 w-3.5" />
                      Upload New File
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setShowBlankNoteDialog(true)} className="text-xs cursor-pointer">
                      <StickyNote className="mr-2 h-3.5 w-3.5" />
                      Create Blank Note
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Hidden file input */}
                <Input
                  id="file-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  disabled={isUploading}
                  className="hidden"
                />
              </div>
            </div>

            {isLoading ? (
              <div className="flex flex-1 items-center justify-center">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <span className="text-sm">Loading...</span>
                </div>
              </div>
            ) : filteredMyImages.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                    {myImages.length === 0 ? (
                      <FileImage className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <Search className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium">{myImages.length === 0 ? "No images yet" : "No images found"}</p>
                    <p className="text-xs text-muted-foreground">
                      {myImages.length === 0 ? "Upload an image above" : "Try adjusting your search"}
                    </p>
                  </div>
                  {hasMyImagesFilters && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs mt-1 bg-transparent"
                      onClick={clearMyImagesFilters}
                    >
                      Clear search
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-2">
                <div className="space-y-1">
                  {filteredMyImages.map((image) => {
                    const versions = getDisplayVersions(image.id)
                    const versionCount = getVersionCount(image.id)
                    const isExpanded = isGroupExpanded(image.id)
                    const groupId = getGroupId(image.id)
                    const hasMultipleVersions = versionCount > 1
                    const noteCount = image.linkedNoteIds?.length || 0

                    const { inViewport0, inViewport1 } = getImageViewportStatus(image.id)
                    const isInOtherViewport = activeViewportId === "viewport-0" ? inViewport1 : inViewport0

                    return (
                      <div key={image.id}>
                        {/* Latest version card */}
                        <Card
                          className={`cursor-pointer transition-all hover:shadow-md relative ${
                            isInOtherViewport ? "opacity-50 cursor-not-allowed" : ""
                          }`}
                          onClick={() => handleImageClick(image.id)}
                        >
                          <div className="px-1 py-0.5">
                            <div className="flex items-start gap-1.5">
                              {/* Viewport indicator badges */}
                              {(inViewport0 || inViewport1) && (
                                <div className="absolute top-0.5 right-0.5 flex gap-0.5">
                                  {inViewport0 && (
                                    <span 
                                      className="flex h-4 min-w-4 px-1 items-center justify-center rounded text-[8px] font-bold bg-blue-500 text-white" 
                                      title="In left viewport"
                                    >
                                      L
                                    </span>
                                  )}
                                  {inViewport1 && (
                                    <span 
                                      className="flex h-4 min-w-4 px-1 items-center justify-center rounded text-[8px] font-bold bg-emerald-500 text-white" 
                                      title="In right viewport"
                                    >
                                      R
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="relative flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-primary/10">
                                <FileImage className="h-3.5 w-3.5 text-primary" />
                                {hasMultipleVersions && (
                                  <div className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[8px] font-bold text-primary-foreground">
                                    {versionCount}
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1">
                                  <p className="truncate text-xs font-medium leading-tight">
                                    {image.metadata.fileName}
                                  </p>
                                  {noteCount > 0 && (
                                    <span className="flex-shrink-0 flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400">
                                      <LinkIcon className="h-2 w-2" />
                                      {noteCount}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[9px] text-muted-foreground">
                                  {image.metadata.patientId && (
                                    <span className="flex items-center gap-0.5">
                                      <span className="font-medium">ID:</span>
                                      {image.metadata.patientId}
                                    </span>
                                  )}
                                  <span className="flex items-center gap-0.5">
                                    <Calendar className="h-2 w-2" />
                                    {formatDate(image.metadata.uploadedAt)}
                                  </span>
                                  <span>{formatFileSize(image.metadata.fileSize)}</span>
                                </div>
                              </div>

                              <div className="flex flex-shrink-0 items-center gap-0.5">
                               {(selectedImageId === image.id || viewport1ImageId === image.id) && (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                                      >
                                        <MoreVertical className="h-3.5 w-3.5" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-48">
                                      <DropdownMenuItem
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          handleRename(image.id)
                                        }}
                                      >
                                        <Pencil className="mr-2 h-4 w-4" />
                                        Rename
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          handleDuplicate(image.id)
                                        }}
                                      >
                                        <Copy className="mr-2 h-4 w-4" />
                                        Duplicate
                                      </DropdownMenuItem>
                                      {hasMultipleVersions && (
                                        <DropdownMenuItem
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            toggleGroup(groupId!)
                                          }}
                                        >
                                          <Eye className="mr-2 h-4 w-4" />
                                          {isExpanded ? "Hide Versions" : "Show Versions"}
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuSeparator />
                                     <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        disabled={isImageGroupInViewport(groupId!)}
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          handleDeleteAllVersions(groupId!)
                                        }}
                                      >
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Delete
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )}
                              </div>
                            </div>
                          </div>
                        </Card>

                        {isExpanded && hasMultipleVersions && (
                          <div className="ml-4 mt-1 space-y-1 border-l-2 border-muted pl-2">
                            {versions.slice(1).map((version) => {
                              const versionViewportStatus = getImageViewportStatus(version.id)
                              const versionInOtherViewport = activeViewportId === "viewport-0" 
                                ? versionViewportStatus.inViewport1 
                                : versionViewportStatus.inViewport0

                              return (
                                <Card
                                  key={version.id}
                                  className={`cursor-pointer transition-all hover:shadow-sm relative bg-muted/30 ${
                                    versionInOtherViewport ? "opacity-50 cursor-not-allowed" : ""
                                  }`}
                                  onClick={() => handleImageClick(version.id)}
                                >
                                  {/* Viewport indicator for version */}
                                  {(versionViewportStatus.inViewport0 || versionViewportStatus.inViewport1) && (
                                    <div className="absolute top-0.5 right-0.5 flex gap-0.5">
                                      {versionViewportStatus.inViewport0 && (
                                        <span className="flex h-3 min-w-3 px-0.5 items-center justify-center rounded text-[6px] font-bold bg-blue-500 text-white">
                                          L
                                        </span>
                                      )}
                                      {versionViewportStatus.inViewport1 && (
                                        <span className="flex h-3 min-w-3 px-0.5 items-center justify-center rounded text-[6px] font-bold bg-emerald-500 text-white">
                                          R
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  <div className="px-1 py-0.5">
                                    <div className="flex items-start gap-1.5">
                                      <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-muted">
                                        <FileImage className="h-3 w-3 text-muted-foreground" />
                                      </div>

                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex items-center gap-1">
                                          <p className="truncate text-[11px] font-medium leading-tight">
                                            Version {versions.length - versions.indexOf(version) - 1}
                                          </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[9px] text-muted-foreground">
                                          <span className="flex items-center gap-0.5">
                                            <Calendar className="h-2 w-2" />
                                            {formatDate(version.metadata.uploadedAt)}
                                          </span>
                                          <span>{formatFileSize(version.metadata.fileSize)}</span>
                                        </div>
                                      </div>

                                     {(selectedImageId === image.id || viewport1ImageId === image.id) && (
                                        <DropdownMenu>
                                          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                            <Button
                                              size="sm"
                                              variant="ghost"
                                              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                                            >
                                              <MoreVertical className="h-3 w-3" />
                                            </Button>
                                          </DropdownMenuTrigger>
                                          <DropdownMenuContent align="end" className="w-48">
                                            <DropdownMenuItem
                                              onClick={(e) => {
                                                e.stopPropagation()
                                                handleRestoreVersion(version.id)
                                              }}
                                            >
                                              <RotateCcw className="mr-2 h-4 w-4" />
                                              Restore
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                              className="text-destructive focus:text-destructive"
                                              onClick={(e) => {
                                                e.stopPropagation()
                                                handleDeleteAllVersions(groupId!)
                                              }}
                                            >
                                              <Trash2 className="mr-2 h-4 w-4" />
                                              Delete
                                            </DropdownMenuItem>
                                          </DropdownMenuContent>
                                        </DropdownMenu>
                                      )}
                                    </div>
                                  </div>
                                </Card>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="predefined" className="mt-0 flex-1 overflow-hidden">
          <div className="flex h-full flex-col overflow-hidden">
            <div className="flex-shrink-0 border-b bg-muted/20 p-2">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 flex items-center border border-input rounded-md bg-background hover:bg-accent/5 transition-colors">
                  <Search className="absolute left-2 h-3 w-3 text-muted-foreground" />
                  <Input
                    placeholder="Search library..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 pl-7 pr-20 text-xs border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
                  />

                  {/* Divider */}
                  <div className="h-4 w-px bg-border" />

                  {/* Sort dropdown inside search bar */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 flex-shrink-0 rounded-none hover:bg-transparent"
                        title="Sort options"
                      >
                        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem onClick={() => setSortOrder("asc")} className="text-xs">
                        <div className="flex items-center justify-between w-full">
                          <span>A to Z</span>
                          {sortOrder === "asc" && <div className="h-1.5 w-1.5 rounded-full bg-foreground" />}
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setSortOrder("desc")} className="text-xs">
                        <div className="flex items-center justify-between w-full">
                          <span>Z to A</span>
                          {sortOrder === "desc" && <div className="h-1.5 w-1.5 rounded-full bg-foreground" />}
                        </div>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Category filter dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 flex-shrink-0 hover:bg-accent relative"
                      title="Filter categories"
                    >
                      <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                      {selectedCategories.length > 0 && (
                        <div className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[8px] font-bold text-primary-foreground">
                          {selectedCategories.length}
                        </div>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Filter by category</div>
                    <DropdownMenuSeparator />
                    {categories.map((category) => {
                      const isSelected = selectedCategories.includes(category)
                      return (
                        <DropdownMenuItem
                          key={category}
                          onClick={(e) => {
                            e.preventDefault()
                            toggleCategory(category)
                          }}
                          className="cursor-pointer"
                        >
                          <div className="flex items-center gap-2 w-full">
                            <div
                              className={`h-4 w-4 rounded border flex items-center justify-center ${
                                isSelected
                                  ? "bg-black dark:bg-white border-black dark:border-white"
                                  : "border-input bg-background"
                              }`}
                            >
                              {isSelected && (
                                <Check className="h-2.5 w-2.5 text-white dark:text-black" strokeWidth={4} />
                              )}
                            </div>
                            <span className="text-xs">{category}</span>
                          </div>
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {filteredPredefinedImages.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                    <Search className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium">No images found</p>
                    <p className="text-xs text-muted-foreground">Try adjusting your search or filters</p>
                  </div>
                  {(searchQuery || selectedCategories.length > 0) && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs mt-1 bg-transparent"
                      onClick={() => {
                        setSearchQuery("")
                        setSelectedCategories([])
                      }}
                    >
                      Clear filters
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-2">
                <div className="space-y-1">
                  {filteredPredefinedImages.map((sample) => (
                    <Card
                      key={sample.id}
                      className="cursor-pointer transition-all hover:shadow-md"
                      onClick={() => handleSampleClick(sample)}
                    >
                      <div className="px-1 py-0.5">
                        <div className="flex items-start gap-1.5">
                          <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-muted">
                            <FileImage className="h-3.5 w-3.5 text-foreground" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-1.5 mb-0.5">
                              <p className="truncate text-xs font-medium leading-tight flex-1">{sample.name}</p>
                              <div className="flex flex-wrap gap-0.5 flex-shrink-0">
                                {sample.tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-1.5 py-0.5 text-[9px] font-semibold bg-muted text-foreground rounded-full"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <span className="text-[9px] text-muted-foreground line-clamp-1 leading-tight">
                              {sample.description}
                            </span>
                          </div>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

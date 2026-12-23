"use client"

import type React from "react"
import { useEffect, useRef, useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Pencil,
  Undo,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  Redo,
  Highlighter,
  Eraser,
  GripVertical,
  MoreVertical,
  Palette,
  CircleEllipsis,
  Maximize2,
  Save,
  PenTool,
  Link,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  RotateCcw,
  Settings2,
  FileImage,
  ChevronDown,
  ChevronRight,
  Calendar,
  CheckCircle2,
  XCircle,
  Sparkles,
  Columns2,
  ArrowLeftRight,
  // LinkIcon,
  // Unlink,
} from "lucide-react"
import { useStorage } from "@/lib/storage-context"
import type { Annotation, MedicalImage } from "@/lib/storage" // Imported MedicalImage for type
import { cn } from "@/lib/utils"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Slider } from "@/components/ui/slider"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import getStroke from "perfect-freehand"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog" // Imported for transform dialog
import { Card } from "@/components/ui/card" // Added for link dialog
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog" // Imported for delete pen confirmation dialog

// Define Point type for clarity and to fix lint errors
type Point = {
  x: number
  y: number
  pressure?: number // Optional pressure for stylus input
}

type ToolType =
  | "select"
  | "arrow"
  | "rectangle"
  | "freehand"
  | "text"
  | "measurement"
  | "line"
  | "highlighter"
  | "eraser"
  | "pencil"
  | "circle" // Added circle tool

type ViewportLayout = "1x1" | "1x2"

interface ViewportState {
  id: string
  imageId: string | null
  imageBlob: Blob | null
  imageName: string | null
  scale: number
  offset: { x: number; y: number }
  annotations: DrawnAnnotation[]
  rotation: number
  flipH: boolean
  flipV: boolean
  undoStack: DrawnAnnotation[][]
  redoStack: DrawnAnnotation[][]
  hasUnsavedChanges: boolean,
  currentPath: Point[]
}

interface PenConfig {
  id: string
  name: string
  size: number
  thinning: number
  smoothing: number
  streamline: number
  easing: string
  taperStart: number
  taperEnd: number
  capStart: boolean
  capEnd: boolean
  simulatePressure: boolean
}

// Simple component to display inactive viewport image
function ViewportPreview({ 
  imageBlob, 
  imageName, 
  onClick 
}: { 
  imageBlob: Blob | null
  imageName: string | null
  onClick: () => void 
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)

  useEffect(() => {
    if (imageBlob) {
      const url = URL.createObjectURL(imageBlob)
      setImageUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    return undefined
  }, [imageBlob])

  if (!imageUrl) return null

  return (
    <div 
      className="h-full w-full flex items-center justify-center bg-muted/20 cursor-pointer"
      onClick={onClick}
    >
      <img 
        src={imageUrl || "/placeholder.svg"} 
        alt={imageName || "Viewport image"} 
        className="max-h-full max-w-full object-contain"
      />
      <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 bg-black/30 transition-opacity">
        <span className="text-white text-sm font-medium px-3 py-1 bg-black/50 rounded">Click to edit</span>
      </div>
    </div>
  )
}

interface AnnotationCanvasProps {
  imageId: string
  imageBlob: Blob
  imageName?: string
  existingAnnotations: Annotation[]
  onAnnotationsChange?: () => void
  toggleLeftSidebar?: () => void
  isLeftSidebarOpen?: boolean
  hasUnsavedChanges?: boolean
  onSave?: () => void
  onVersionCreated?: (versionId: string, viewportId?: string) => void
  onActiveViewportChange?: (viewportId: string) => void
  viewport1ImageData?: { imageId: string; blob: Blob; name: string; annotations: Annotation[] } | null
  onClearViewport1?: () => void
  onLayoutChange?: (layout: "1x1" | "1x2") => void
  onViewportsChange?: (viewport0ImageId: string | null, viewport1ImageId: string | null) => void
  onUpdateViewport1?: (data: { imageId: string; blob: Blob; name: string; annotations: any[] }) => void
  onUpdateViewport0?: (data: { imageId: string; blob: Blob; name: string; annotations: any[] }) => void
  onClearViewport0?: () => void
  deletedImageIds?: string[]
  onDeletedImagesHandled?: () => void
}

interface DrawnAnnotation extends Annotation {
  selected?: boolean
  bounds?: { x: number; y: number; width: number; height: number }
}

const easingFunctions: Record<string, (t: number) => number> = {
  linear: (t: number) => t,
  easeInQuad: (t: number) => t * t,
  easeOutQuad: (t: number) => t * (2 - t),
  easeInOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeInCubic: (t: number) => t * t * t,
  easeOutCubic: (t: number) => --t * t * t + 1,
  easeInOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
  easeInSine: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  easeOutSine: (t: number) => Math.sin((t * Math.PI) / 2),
  easeInOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
}

function ViewportCanvas({
  viewport,
  isActive,
  image,
  currentColor,
  currentPen,
  canvasRef,
  onMouseDown,
  onMouseMove,
  onMouseUp,
  onWheel,
  isPanMode,
  isPanning,
  tool,
}: {
  viewport: ViewportState
  isActive: boolean
  image: HTMLImageElement | null
  currentColor: string
  currentPen: PenConfig
  canvasRef?: React.RefObject<HTMLCanvasElement>
  onMouseDown?: (e: React.MouseEvent<HTMLCanvasElement>) => void
  onMouseMove?: (e: React.MouseEvent<HTMLCanvasElement>) => void
  onMouseUp?: () => void
  onWheel?: (e: React.WheelEvent<HTMLCanvasElement>) => void
  isPanMode?: boolean
  isPanning?: boolean
  tool?: ToolType
}) {
  const localCanvasRef = useRef<HTMLCanvasElement>(null)
  const activeCanvasRef = canvasRef || localCanvasRef

  const [localImage, setLocalImage] = useState<HTMLImageElement | null>(null)

  useEffect(() => {
    if (!isActive && viewport.imageBlob) {
      const url = URL.createObjectURL(viewport.imageBlob)
      const img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => {
        setLocalImage(img)
        URL.revokeObjectURL(url)
      }
      img.src = url
    }
  }, [isActive, viewport.imageBlob])
  
  const displayImage = isActive ? image : localImage

  const imageToCanvasCoords = useCallback(
    (relX: number, relY: number) => {
      const canvas = activeCanvasRef.current
      if (!canvas || !displayImage) return { x: relX, y: relY }

      const rect = canvas.getBoundingClientRect()
      const maxWidth = rect.width
      const maxHeight = rect.height
      const imgRatio = displayImage.width / displayImage.height
      const canvasRatio = maxWidth / maxHeight

      let drawWidth = maxWidth
      let drawHeight = maxHeight

      if (imgRatio > canvasRatio) {
        drawHeight = maxWidth / imgRatio
      } else {
        drawWidth = maxHeight * imgRatio
      }

      const scaledWidth = drawWidth * viewport.scale
      const scaledHeight = drawHeight * viewport.scale
      const imgX = (maxWidth - scaledWidth) / 2 + viewport.offset.x
      const imgY = (maxHeight - scaledHeight) / 2 + viewport.offset.y

      return {
        x: imgX + relX * scaledWidth,
        y: imgY + relY * scaledHeight,
      }
    },
    [displayImage, viewport.scale, viewport.offset, activeCanvasRef],
  )

  const drawPerfectFreehandStroke = (
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    penConfig: PenConfig,
  ) => {
    if (points.length === 0) return

    const easingFunctions: Record<string, (t: number) => number> = {
      linear: (t: number) => t,
      easeInQuad: (t: number) => t * t,
      easeOutQuad: (t: number) => t * (2 - t),
      easeInOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
      easeInCubic: (t: number) => t * t * t,
      easeOutCubic: (t: number) => --t * t * t + 1,
      easeInOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
      easeInSine: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
      easeOutSine: (t: number) => Math.sin((t * Math.PI) / 2),
      easeInOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
    }

    const options = {
      size: penConfig.size,
      thinning: penConfig.thinning,
      smoothing: penConfig.smoothing,
      streamline: penConfig.streamline,
      easing: easingFunctions[penConfig.easing] || easingFunctions.linear,
      start: { taper: penConfig.taperStart, cap: penConfig.capStart },
      end: { taper: penConfig.taperEnd, cap: penConfig.capEnd },
      simulatePressure: penConfig.simulatePressure,
    }

    const inputPoints = points.map((p) => [p.x, p.y, p.pressure || 0.5])
    const stroke = getStroke(inputPoints, options)

    if (stroke.length === 0) return

    ctx.globalAlpha = penConfig.name.toLowerCase().includes("highlight") ? 0.4 : 1

    ctx.fillStyle = color
    ctx.beginPath()

    const [firstPoint] = stroke
    ctx.moveTo(firstPoint[0], firstPoint[1])

    for (let i = 1; i < stroke.length; i++) {
      const [x0, y0] = stroke[i - 1]
      const [x1, y1] = stroke[i]
      const xc = (x0 + x1) / 2
      const yc = (y0 + y1) / 2
      ctx.quadraticCurveTo(x0, y0, xc, yc)
    }

    ctx.closePath()
    ctx.fill()

    ctx.globalAlpha = 1
  }

  const redraw = useCallback(() => {
    const canvas = activeCanvasRef.current
    if (!canvas || !displayImage) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1

    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.restore()

    const maxWidth = rect.width
    const maxHeight = rect.height
    const imgRatio = displayImage.width / displayImage.height
    const canvasRatio = maxWidth / maxHeight

    let drawWidth = maxWidth
    let drawHeight = maxHeight

    if (imgRatio > canvasRatio) {
      drawHeight = maxWidth / imgRatio
    } else {
      drawWidth = maxHeight * imgRatio
    }

    const scaledWidth = drawWidth * viewport.scale
    const scaledHeight = drawHeight * viewport.scale
    const x = (maxWidth - scaledWidth) / 2 + viewport.offset.x
    const y = (maxHeight - scaledHeight) / 2 + viewport.offset.y

    // Draw the image with transformations
    ctx.save()
    ctx.translate(x + scaledWidth / 2, y + scaledHeight / 2)
    ctx.rotate((viewport.rotation * Math.PI) / 180)
    ctx.scale(viewport.flipH ? -1 : 1, viewport.flipV ? -1 : 1)
    ctx.drawImage(displayImage, -scaledWidth / 2, -scaledHeight / 2, scaledWidth, scaledHeight)
    ctx.restore()

    // Draw saved annotations
    for (const annotation of viewport.annotations) {
      ctx.save()

      if (annotation.type === "freehand" || annotation.type === "pencil" || annotation.type === "highlighter") {
        const points = annotation.data.points || []
        const pathPoints: Point[] = []
        for (let i = 0; i < points.length; i += 2) {
          const canvasCoords = imageToCanvasCoords(points[i], points[i + 1])
          pathPoints.push({ x: canvasCoords.x, y: canvasCoords.y })
        }

        const penConfigData = annotation.data.penConfig as PenConfig | undefined
        const defaultPens: PenConfig[] = [
          {
            id: "pen",
            name: "Pen",
            size: 4,
            thinning: 0.5,
            smoothing: 0.5,
            streamline: 0.5,
            easing: "linear",
            taperStart: 0,
            taperEnd: 0,
            capStart: true,
            capEnd: true,
            simulatePressure: true,
          },
          {
            id: "highlighter",
            name: "Highlighter",
            size: 20,
            thinning: -0.5,
            smoothing: 0.5,
            streamline: 0.6,
            easing: "linear",
            taperStart: 0,
            taperEnd: 0,
            capStart: false,
            capEnd: false,
            simulatePressure: false,
          },
        ]
        const penConfig = penConfigData || (annotation.type === "highlighter" ? defaultPens[1] : defaultPens[0])

        drawPerfectFreehandStroke(ctx, pathPoints, annotation.data.color || "#000000", penConfig)
      } else if (annotation.type === "arrow") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.lineCap = "round"

        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()

        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)
        const arrowLength = 15

        ctx.beginPath()
        ctx.moveTo(p2.x, p2.y)
        ctx.lineTo(
          p2.x - arrowLength * Math.cos(angle - Math.PI / 6),
          p2.y - arrowLength * Math.sin(angle - Math.PI / 6),
        )
        ctx.moveTo(p2.x, p2.y)
        ctx.lineTo(
          p2.x - arrowLength * Math.cos(angle + Math.PI / 6),
          p2.y - arrowLength * Math.sin(angle + Math.PI / 6),
        )
        ctx.stroke()
      } else if (annotation.type === "rectangle") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y)
      } else if (annotation.type === "line") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.lineCap = "round"
        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()
      } else if (annotation.type === "circle") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        const radius = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2))

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.beginPath()
        ctx.arc(p1.x, p1.y, radius, 0, 2 * Math.PI)
        ctx.stroke()
      } else if (annotation.type === "text") {
        const [rx, ry] = annotation.data.points || []
        const p = imageToCanvasCoords(rx, ry)
        const text = annotation.data.text || ""

        ctx.fillStyle = annotation.data.color || "#000000"
        ctx.font = "16px sans-serif"
        ctx.fillText(text, p.x, p.y)
      } else if (annotation.type === "measure") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        const distance = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2))
        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.lineCap = "round"
        ctx.fillStyle = annotation.data.color || "#000000"
        ctx.font = "14px sans-serif"

        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()

        const midX = (p1.x + p2.x) / 2
        const midY = (p1.y + p2.y) / 2
        const text = `${Math.round(distance)}px`
        const textWidth = ctx.measureText(text).width
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(midX - textWidth / 2 - 4, midY - 10, textWidth + 8, 20)
        ctx.fillStyle = annotation.data.color || "#000000"
        ctx.fillText(text, midX - textWidth / 2, midY + 4)
      }

      ctx.restore()
    }

    // Draw current path (in-progress drawing) - this is the KEY part for showing unsaved state
    if (viewport.currentPath.length > 0) {
      const pathPoints: Point[] = viewport.currentPath.map((p) => imageToCanvasCoords(p.x, p.y))
      drawPerfectFreehandStroke(ctx, pathPoints, currentColor, currentPen)
    }
  }, [displayImage, viewport, currentColor, currentPen, imageToCanvasCoords, activeCanvasRef])

  // Setup canvas with proper DPR
  useEffect(() => {
    const canvas = activeCanvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1

    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr

    const ctx = canvas.getContext("2d")
    if (ctx) {
      ctx.scale(dpr, dpr)
    }

    redraw()
  }, [redraw, activeCanvasRef])

  // Redraw when viewport state changes
  useEffect(() => {
    redraw()
  }, [viewport.scale, viewport.offset, viewport.annotations, viewport.currentPath, redraw,])

  return (
    <canvas
      ref={activeCanvasRef}
      className={cn(
        "h-full w-full",
        isActive &&
          (isPanMode || isPanning
            ? "cursor-grab active:cursor-grabbing"
            : tool === "select"
              ? "cursor-pointer"
              : "cursor-crosshair"),
      )}
      onMouseDown={isActive ? onMouseDown : undefined}
      onMouseMove={isActive ? onMouseMove : undefined}
      onMouseUp={isActive ? onMouseUp : undefined}
      onMouseLeave={isActive ? onMouseUp : undefined}
      onWheel={isActive ? onWheel : undefined}
    />
  )
}

export function AnnotationCanvas({
  imageId,
  imageBlob,
  imageName,
  existingAnnotations,
  onAnnotationsChange,
  toggleLeftSidebar,
  isLeftSidebarOpen,
  hasUnsavedChanges,
  onSave,
  onVersionCreated,
  onActiveViewportChange,
  viewport1ImageData,
  onClearViewport1,
  onLayoutChange,
  onViewportsChange,
  onUpdateViewport1,
  onUpdateViewport0,
  onClearViewport0,
  deletedImageIds,
  onDeletedImagesHandled,
}: AnnotationCanvasProps) {
  const { storage } = useStorage()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)

  const isSavingRef = useRef(false)

  const [tool, setTool] = useState<ToolType>("pencil")
  const [isDrawing, setIsDrawing] = useState(false)
  const [currentPath, setCurrentPath] = useState<Point[]>([])
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [annotations, setAnnotations] = useState<DrawnAnnotation[]>(existingAnnotations)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [panStart, setPanStart] = useState({ x: 0, y: 0 })
  const [undoStack, setUndoStack] = useState<DrawnAnnotation[][]>([])
  const [redoStack, setRedoStack] = useState<DrawnAnnotation[][]>([])
  const [textInput, setTextInput] = useState("")
  const [textPosition, setTextPosition] = useState<Point | null>(null)
  const [currentColor, setCurrentColor] = useState("#000000")
  const [isSaving, setIsSaving] = useState(false) // Added state for saving

  const [isDraggingAnnotation, setIsDraggingAnnotation] = useState(false)
  const [dragStartPos, setDragStartPos] = useState<Point | null>(null)
  const [showColorPicker, setShowColorPicker] = useState(false)
  const [showMoreTools, setShowMoreTools] = useState(false)
  const [isPanMode, setIsPanMode] = useState(false)

  const [toolbarPosition, setToolbarPosition] = useState<"bottom" | "top" | "left" | "right">("bottom")
  const [isToolbarVisible, setIsToolbarVisible] = useState(true)
  const [isDraggingToolbar, setIsDraggingToolbar] = useState(false)
  const [toolbarDragStart, setToolbarDragStart] = useState({ x: 0, y: 0 })
  const [toolbarDragOffset, setToolbarDragOffset] = useState({ x: 0, y: 0 })
  const [toolbarDistanceFromEdge, setToolbarDistanceFromEdge] = useState(0)
  const [showDragHint, setShowDragHint] = useState(true)

  const [selectedAnnotation, setSelectedAnnotation] = useState<string | null>(null)

  const [isTransformMode, setIsTransformMode] = useState(false)
  // Removed temp state for rotation and flip, applying immediately
  // const [tempRotation, setTempRotation] = useState(0)
  // const [tempFlipH, setTempFlipH] = useState(false)
  // const [tempFlipV, setTempFlipV] = useState(false)

  const [rotation, setRotation] = useState(0) // 0, 90, 180, 270 degrees
  const [flipH, setFlipH] = useState(false)
  const [flipV, setFlipV] = useState(false)

  // Transform state management
  const [transformUndoStack, setTransformUndoStack] = useState<
    Array<{ rotation: number; flipH: boolean; flipV: boolean }>
  >([])
  const [transformRedoStack, setTransformRedoStack] = useState<
    Array<{ rotation: number; flipH: boolean; flipV: boolean }>
  >([])

  // Load linked and available notes when storage or imageId changes
  // Update linkedNotes and availableNotes state types
  const [linkedNotes, setLinkedNotes] = useState<Array<{ id: string; name: string }>>([])
  const [showLinkDialog, setShowLinkDialog] = useState(false)
  const [availableNotes, setAvailableNotes] = useState<
    Array<{
      id: string
      metadata: MedicalImage["metadata"]
      originalImageId?: string
      parentVersionId?: string
      linkedNoteIds?: string[]
    }>
  >([])
  const [groupedAvailableNotes, setGroupedAvailableNotes] = useState<Map<string, any[]>>(new Map())
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())

  // transform dialog state removed
  const [isTransforming, setIsTransforming] = useState(false)

  const [showCustomPenDialog, setShowCustomPenDialog] = useState(false)
  const [deletePenId, setDeletePenId] = useState<string | null>(null)
  const [penSize, setPenSize] = useState(4)
  const [highlighterSize, setHighlighterSize] = useState(20)

  // Multi-viewport state
  const [viewportLayout, setViewportLayout] = useState<ViewportLayout>("1x1")
  const [viewports, setViewports] = useState<ViewportState[]>([
    {
      id: "viewport-0",
      imageId: imageId,
      imageBlob: imageBlob,
      imageName: imageName || null,
      scale: 1,
      offset: { x: 0, y: 0 },
      annotations: existingAnnotations as DrawnAnnotation[],
      rotation: 0,
      flipH: false,
      flipV: false,
      undoStack: [],
      redoStack: [],
      hasUnsavedChanges: false,
      currentPath: [],
    },
  ])
  const [activeViewportId, setActiveViewportId] = useState("viewport-0")
  const [syncViewports, setSyncViewports] = useState(true)
  const [showReplaceWarning, setShowReplaceWarning] = useState(false)
  const [pendingViewportId, setPendingViewportId] = useState<string | null>(null)

  const [showCloseViewportDialog, setShowCloseViewportDialog] = useState(false)
  const [showCloseUnsavedWarning, setShowCloseUnsavedWarning] = useState(false)
  const [viewportToClose, setViewportToClose] = useState<string | null>(null)

  const [showUnsavedSwitchWarning, setShowUnsavedSwitchWarning] = useState(false)

  const hasAnnotations = annotations.length > 0

  const handleSwitchTo1x1 = useCallback(() => {
    const viewport0 = viewports.find((vp) => vp.id === "viewport-0")
    const viewport1 = viewports.find((vp) => vp.id === "viewport-1")
    
    const viewport0HasImage = !!viewport0?.imageBlob
    const viewport1HasImage = !!viewport1?.imageBlob
    
    // Case 1: Neither has image, or only one has image - just switch
    if (!viewport0HasImage && !viewport1HasImage) {
      setViewportLayout("1x1")
      setActiveViewportId("viewport-0")
      onClearViewport1?.()
      return
    }
    
    if (viewport0HasImage && !viewport1HasImage) {
      // Keep viewport-0, close viewport-1 (empty)
      setViewportLayout("1x1")
      setActiveViewportId("viewport-0")
      onClearViewport1?.()
      return
    }
    
    if (!viewport0HasImage && viewport1HasImage) {
      // Move viewport-1's image to viewport-0
      setViewports((prev) =>
        prev.map((vp) =>
          vp.id === "viewport-0"
            ? { ...viewport1!, id: "viewport-0" }
            : vp
        )
      )
      setViewportLayout("1x1")
      setActiveViewportId("viewport-0")
      onClearViewport1?.()
      return
    }
    
    // Case 2: Both have images - ask user which to keep
      setShowCloseViewportDialog(true)
    }, [viewports, onClearViewport1])

  
    // Handler for when user selects which viewport to keep
  
    const handleKeepViewport = useCallback((keepViewportId: string) => {
      const closeViewportId = keepViewportId === "viewport-0" ? "viewport-1" : "viewport-0"
      const viewportToClose = viewports.find((vp) => vp.id === closeViewportId)
      
      // Check if the viewport being closed has unsaved changes
      if (viewportToClose?.hasUnsavedChanges) {
        setViewportToClose(closeViewportId)
        setShowCloseViewportDialog(false)
        setShowCloseUnsavedWarning(true)
        return
      }
      
      // No unsaved changes, proceed
      if (keepViewportId === "viewport-1") {
        // Move viewport-1's content to viewport-0
        const viewport1 = viewports.find((vp) => vp.id === "viewport-1")
        if (viewport1) {
          setViewports((prev) =>
            prev.map((vp) =>
              vp.id === "viewport-0"
                ? { ...viewport1, id: "viewport-0" }
                : vp
            )
          )
        }
      }
      
      setShowCloseViewportDialog(false)
      onClearViewport1?.()
      setViewportLayout("1x1")
      setActiveViewportId("viewport-0")
    }, [viewports, onClearViewport1])

  // Handler for confirming close with unsaved changes
  const handleConfirmCloseUnsaved = useCallback(() => {
    const keepViewportId = viewportToClose === "viewport-0" ? "viewport-1" : "viewport-0"
    
    if (keepViewportId === "viewport-1") {
      // Move viewport-1's content to viewport-0
      const viewport1 = viewports.find((vp) => vp.id === "viewport-1")
      if (viewport1) {
        setViewports((prev) =>
          prev.map((vp) =>
            vp.id === "viewport-0"
              ? { ...viewport1, id: "viewport-0" }
              : vp
          )
        )
      }
    }
    
    setShowCloseUnsavedWarning(false)
    setViewportToClose(null)
    onClearViewport1?.()
    setViewportLayout("1x1")
    setActiveViewportId("viewport-0")
  }, [viewports, viewportToClose, onClearViewport1])

  const handleCancelCloseUnsaved = useCallback(() => {
    setShowCloseUnsavedWarning(false)
    setViewportToClose(null)
    setShowCloseViewportDialog(true) // Go back to selection dialog
  }, [])

  const skipNextSyncRef = useRef(false)
  const shouldSyncFromViewportRef = useRef(false)
  const isSwappingRef = useRef(false)

  const [showSwapWarning, setShowSwapWarning] = useState(false)

  const handleSwapViewports = useCallback(() => {
    const viewport0 = viewports.find((vp) => vp.id === "viewport-0")
    const viewport1 = viewports.find((vp) => vp.id === "viewport-1")
    
    if (!viewport0 || !viewport1) return
    
    // Check if either viewport has unsaved changes
    if (viewport0.hasUnsavedChanges || viewport1.hasUnsavedChanges) {
      setShowSwapWarning(true)
      return
    }
    
    skipNextSyncRef.current = true
    shouldSyncFromViewportRef.current = true
    
    const newViewport0 = {
      ...viewport1,
      id: "viewport-0" as const,
    }
    const newViewport1 = {
      ...viewport0,
      id: "viewport-1" as const,
    }
    
    setViewports([newViewport0, newViewport1])
    
    // Sync local state
    const newActiveViewport = activeViewportId === "viewport-0" ? newViewport0 : newViewport1
    setAnnotations(newActiveViewport.annotations)
    setUndoStack([])
    setRedoStack([])
    setScale(newActiveViewport.scale)
    setOffset(newActiveViewport.offset)
    setRotation(newActiveViewport.rotation)
    setFlipH(newActiveViewport.flipH)
    setFlipV(newActiveViewport.flipV)
    setCurrentPath([])
    
    // Reload image
    if (newActiveViewport.imageBlob) {
      const url = URL.createObjectURL(newActiveViewport.imageBlob)
      const img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => {
        setImage(img)
        URL.revokeObjectURL(url)
      }
      img.src = url
    } else {
      setImage(null)
    }
    
    
    // Notify parent about the swap  
    const v0HasImage = !!(viewport0.imageId && viewport0.imageBlob)
    const v1HasImage = !!(viewport1.imageId && viewport1.imageBlob)

    // FIRST: Update the destinations (add images)
    if (v1HasImage) {
      onUpdateViewport0?.({
        imageId: viewport1.imageId!,
        blob: viewport1.imageBlob!,
        name: viewport1.imageName || "",
        annotations: viewport1.annotations,
      })
    }
    if (v0HasImage) {
      onUpdateViewport1?.({
        imageId: viewport0.imageId!,
        blob: viewport0.imageBlob!,
        name: viewport0.imageName || "",
        annotations: viewport0.annotations,
      })
    }

    // THEN: Clear the sources that are now empty
    if (!v1HasImage) {
      onClearViewport0?.()
    }
    if (!v0HasImage) {
      onClearViewport1?.()
    }
  }, [viewports, activeViewportId, onUpdateViewport0, onUpdateViewport1, onClearViewport0, onClearViewport1])

  // Calculate viewport count based on layout (max 2 viewports)
  const getViewportCount = () => {
    switch (viewportLayout) {
      case "1x1":
        return 1
      case "1x2":
        return 2
      default:
        return 1
    }
  }

  // Check if an image is already loaded in any viewport
  const isImageInViewport = (checkImageId: string) => {
    return viewports.some((vp) => vp.imageId === checkImageId)
  }

  // Get active viewport
  const getActiveViewport = () => viewports.find((vp) => vp.id === activeViewportId)

  // Load image into a specific viewport
  const loadImageToViewport = (viewportId: string, newImageId: string, blob: Blob, name: string, annotations: Annotation[]) => {
    setViewports((prev) =>
      prev.map((vp) =>
        vp.id === viewportId
          ? {
              ...vp,
              imageId: newImageId,
              imageBlob: blob,
              imageName: name,
              annotations: annotations as DrawnAnnotation[],
              scale: 1,
              offset: { x: 0, y: 0 },
              rotation: 0,
              flipH: false,
              flipV: false,
              undoStack: [],
              redoStack: [],
              hasUnsavedChanges: false,
              currentPath: []
            }
          : vp,
      ),
    )
    setActiveViewportId(viewportId)
  }

  // Request to load image - checks for unsaved changes first
  const requestLoadImageToViewport = (viewportId: string) => {
    const viewport = viewports.find((vp) => vp.id === viewportId)
    // Only show warning if viewport has an image AND has unsaved changes
    if (viewport?.imageBlob && viewport?.hasUnsavedChanges) {
      setPendingViewportId(viewportId)
      setShowReplaceWarning(true)
    } else {
      // Open sidebar if closed so user can select an image
      if (!isLeftSidebarOpen && toggleLeftSidebar) {
        toggleLeftSidebar()
      }
      setActiveViewportId(viewportId)
    }
  }

  // Handle replace warning confirm (discard changes)
  const handleReplaceConfirm = () => {
    if (pendingViewportId) {
      // Open sidebar if closed so user can select an image
      if (!isLeftSidebarOpen && toggleLeftSidebar) {
        toggleLeftSidebar()
      }
      setActiveViewportId(pendingViewportId)
    }
    setShowReplaceWarning(false)
    setPendingViewportId(null)
  }

  // Handle replace warning cancel
  const handleReplaceCancel = () => {
    setShowReplaceWarning(false)
    setPendingViewportId(null)
  }

  // Handle replace with save
  const handleReplaceSaveAndContinue = async () => {
    // Save current annotations first
    await handleSaveVersion()
    
    // Then proceed with the replace
    if (pendingViewportId) {
      if (!isLeftSidebarOpen && toggleLeftSidebar) {
        toggleLeftSidebar()
      }
      setActiveViewportId(pendingViewportId)
    }
    setShowReplaceWarning(false)
    setPendingViewportId(null)
  }

  // Notify parent when viewport images change
  useEffect(() => {
    if (!isSwappingRef.current) return
    
    isSwappingRef.current = false
    
    const viewport0 = viewports.find((vp) => vp.id === "viewport-0")
    const viewport1 = viewports.find((vp) => vp.id === "viewport-1")
    onViewportsChange?.(viewport0?.imageId || null, viewport1?.imageId || null)
  }, [viewports, onViewportsChange])
  

  useEffect(() => {
    onLayoutChange?.(viewportLayout)
  }, [viewportLayout, onLayoutChange])


  // Sync viewport-0 with props when image changes from parent
  useEffect(() => {
    // Skip sync if we just swapped
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false
      return
    }
    
    setViewports((prev) =>
      prev.map((vp) =>
        vp.id === "viewport-0"
          ? {
              ...vp,
              imageId: imageId,
              imageBlob: imageBlob,
              imageName: imageName || null,
              annotations: existingAnnotations as DrawnAnnotation[],
              undoStack: [],
              redoStack: [],
              hasUnsavedChanges: false,
              currentPath: [],
            }
          : vp,
      ),
    )
  }, [imageId, imageBlob, imageName, existingAnnotations])

  // Initialize viewports when layout changes
  useEffect(() => {
    const count = getViewportCount()
    setViewports((prev) => {
      const newViewports = [...prev]
      while (newViewports.length < count) {
        newViewports.push({
          id: `viewport-${newViewports.length}`,
          imageId: null,
          imageBlob: null,
          imageName: null,
          scale: 1,
          offset: { x: 0, y: 0 },
          annotations: [],
          rotation: 0,
          flipH: false,
          flipV: false,
          undoStack: [],
          redoStack: [],
          hasUnsavedChanges: false,
          currentPath: [],
        })
      }
      return newViewports.slice(0, count)
    })
  }, [viewportLayout])

  // Notify parent when active viewport changes
  useEffect(() => {
    onActiveViewportChange?.(activeViewportId)
  }, [activeViewportId, onActiveViewportChange])

  // Sync viewport-1 with prop data when it changes
  useEffect(() => {
    if (viewport1ImageData) {
      setViewports((prev) =>
        prev.map((vp) =>
          vp.id === "viewport-1"
            ? {
                ...vp,
                imageId: viewport1ImageData.imageId,
                imageBlob: viewport1ImageData.blob,
                imageName: viewport1ImageData.name,
                annotations: viewport1ImageData.annotations as DrawnAnnotation[],
                scale: 1,
                offset: { x: 0, y: 0 },
                rotation: 0,
                flipH: false,
                flipV: false,
                undoStack: [],
                redoStack: [],
                hasUnsavedChanges: false,
                currentPath: [],
              }
            : vp,
        ),
      )
    }
  }, [viewport1ImageData])

  // Handle deleted images - clear viewports that contain deleted images
  useEffect(() => {
    if (!deletedImageIds || deletedImageIds.length === 0) return

    let hasChanges = false

    setViewports((prev) =>
      prev.map((vp) => {
        if (vp.imageId && deletedImageIds.includes(vp.imageId)) {
          hasChanges = true
          return {
            ...vp,
            imageId: null,
            imageBlob: null,
            imageName: null,
            annotations: [],
            undoStack: [],
            redoStack: [],
            hasUnsavedChanges: false,
            currentPath: [],
            scale: 1,
            offset: { x: 0, y: 0 },
            rotation: 0,
            flipH: false,
            flipV: false,
          }
        }
        return vp
      })
    )

    // Clear main state if active viewport was deleted
    const activeViewport = viewports.find((vp) => vp.id === activeViewportId)
    if (activeViewport?.imageId && deletedImageIds.includes(activeViewport.imageId)) {
      setImage(null)
      setAnnotations([])
      setUndoStack([])
      setRedoStack([])
      setTransformUndoStack([])
      setTransformRedoStack([])
      setRotation(0)
      setFlipH(false)
      setFlipV(false)
      setScale(1)
      setOffset({ x: 0, y: 0 })
      setCurrentPath([])
    }

    // Notify parent that we've handled the deletion
    onDeletedImagesHandled?.()
  }, [deletedImageIds, activeViewportId, viewports, onDeletedImagesHandled])
  
  const colors = [
    "#ffffff", // white
    "#000000", // black
    "#fbbf24", // yellow/amber
    "#3b82f6", // blue
    "#10b981", // green
    "#ef4444", // red
    "#a78bfa", // purple/lavender
    "#f97316", // orange
    "#06b6d4", // teal/cyan
    "#ec4899", // pink
  ]

  const defaultPens: PenConfig[] = [
    {
      id: "pen",
      name: "Pen",
      size: 4,
      thinning: 0.5,
      smoothing: 0.5,
      streamline: 0.5,
      easing: "linear",
      taperStart: 0,
      taperEnd: 0,
      capStart: true,
      capEnd: true,
      simulatePressure: true,
    },
    {
      id: "highlighter",
      name: "Highlighter",
      size: 20,
      thinning: -0.5,
      smoothing: 0.5,
      streamline: 0.6,
      easing: "linear",
      taperStart: 0,
      taperEnd: 0,
      capStart: false,
      capEnd: false,
      simulatePressure: false,
    },
  ]

  const [customPens, setCustomPens] = useState<PenConfig[]>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("customPens")
      if (saved) {
        try {
          return JSON.parse(saved)
        } catch (e) {
          return []
        }
      }
    }
    return []
  })

  const [selectedPenId, setSelectedPenId] = useState<string>("pen")
  const [showPenCustomizer, setShowPenCustomizer] = useState(false)
  const [editingPen, setEditingPen] = useState<PenConfig | null>(null)
  // const [showCustomPenDialog, setShowCustomPenDialog] = useState(false) // Moved to top
  // const [penSize, setPenSize] = useState(4) // Moved to top
  // const [highlighterSize, setHighlighterSize] = useState(20) // Moved to top

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("customPens", JSON.stringify(customPens))
    }
  }, [customPens])

  const allPens = [...defaultPens, ...customPens]
  const currentPen = (() => {
    if (selectedPenId === "pen") {
      return { ...defaultPens[0], size: penSize }
    } else if (selectedPenId === "highlighter") {
      return { ...defaultPens[1], size: highlighterSize }
    }
    return allPens.find((p) => p.id === selectedPenId) || defaultPens[0]
  })()

  useEffect(() => {
    // Get the active viewport's image blob
    const activeViewport = viewports.find((vp) => vp.id === activeViewportId)

    const blobToLoad = activeViewport?.imageBlob || imageBlob
    
    if (!blobToLoad) return
    
    const url = URL.createObjectURL(blobToLoad)
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      setImage(img)
      URL.revokeObjectURL(url)
    }
    img.src = url
  }, [imageBlob, viewports, activeViewportId])

  // Sync active viewport state to main state when switching viewports or after swap
  useEffect(() => {
    const activeViewport = viewports.find((vp) => vp.id === activeViewportId)
    if (activeViewport && shouldSyncFromViewportRef.current) {
      shouldSyncFromViewportRef.current = false
      isViewportSwitchingRef.current = false  // Clear the flag after loading new viewport data
      
      setAnnotations(activeViewport.annotations)
      setScale(activeViewport.scale)
      setOffset(activeViewport.offset)
      setRotation(activeViewport.rotation)
      setFlipH(activeViewport.flipH)
      setFlipV(activeViewport.flipV)
      setCurrentPath(activeViewport.currentPath)
      setUndoStack(activeViewport.undoStack)
      setRedoStack(activeViewport.redoStack)
      setIsDrawing(false)
    }
  }, [activeViewportId, viewports])

  // Save main state back to active viewport when it changes
  useEffect(() => {
    // Skip if we're in the middle of switching viewports
    if (isViewportSwitchingRef.current) {
      return
    }

    setViewports((prev) =>
      prev.map((vp) =>
        vp.id === activeViewportId
          ? {
              ...vp,
              annotations,
              scale,
              offset,
              rotation,
              flipH,
              flipV,
              currentPath,
              undoStack,
              redoStack,
              hasUnsavedChanges: vp.imageBlob ? (
              annotations.length > 0 ||
              JSON.stringify(existingAnnotations) !== JSON.stringify(annotations) ||
              currentPath.length > 0
            ) : false,
          }
          : vp,
      ),
    )
  }, [annotations, scale, offset, rotation, flipH, flipV, currentPath, activeViewportId, undoStack, redoStack,])

  // </CHANGE> Reset annotations when switching images
  useEffect(() => {
    setAnnotations(existingAnnotations)
    setUndoStack([])
    setRedoStack([])
    setSelectedAnnotation(null)
    setCurrentPath([])
    setIsDrawing(false)
    const loadTransformState = async () => {
      if (!imageId || !storage) return
      try {
        const img = await storage.getImage(imageId)
        if (img?.metadata) {
          setRotation(img.metadata.rotation || 0)
          setFlipH(img.metadata.flipH || false)
          setFlipV(img.metadata.flipV || false)
        } else {
          setRotation(0)
          setFlipH(false)
          setFlipV(false)
        }
      } catch (error) {
        console.error("Failed to load transform state:", error)
        setRotation(0)
        setFlipH(false)
        setFlipV(false)
      }
    }
    loadTransformState()
    // Reset transform history
    setTransformUndoStack([])
    setTransformRedoStack([])
  }, [imageId, existingAnnotations, storage])

  // Load linked and available notes when storage or imageId changes
  useEffect(() => {
    if (storage && imageId) {
      loadLinkedNotes()
      loadAvailableNotes()
    }
  }, [storage, imageId])

  const getSvgPathFromStroke = (stroke: number[][]) => {
    if (!stroke.length) return ""

    const d = stroke.reduce(
      (acc, [x0, y0], i, arr) => {
        const [x1, y1] = arr[(i + 1) % arr.length]
        acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
        return acc
      },
      ["M", ...stroke[0], "Q"],
    )

    d.push("Z")
    return d.join(" ")
  }

  const drawPerfectFreehandStroke = useCallback((
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    penConfig: PenConfig,
  ) => {
    if (points.length === 0) return

    const options = {
      size: penConfig.size,
      thinning: penConfig.thinning,
      smoothing: penConfig.smoothing,
      streamline: penConfig.streamline,
      easing: easingFunctions[penConfig.easing] || easingFunctions.linear,
      start: { taper: penConfig.taperStart, cap: penConfig.capStart },
      end: { taper: penConfig.taperEnd, cap: penConfig.capEnd },
      simulatePressure: penConfig.simulatePressure,
    }

    // Convert points to perfect-freehand format [x, y, pressure]
    const inputPoints = points.map((p) => [p.x, p.y, p.pressure || 0.5])

    // Get the stroke outline from perfect-freehand
    const stroke = getStroke(inputPoints, options)

    if (stroke.length === 0) return

    // Set alpha based on pen name (highlighter is transparent)
    ctx.globalAlpha = penConfig.name.toLowerCase().includes("highlight") ? 0.4 : 1

    // Draw the main stroke
    ctx.fillStyle = color
    ctx.beginPath()

    // Create path from stroke outline
    const [firstPoint] = stroke
    ctx.moveTo(firstPoint[0], firstPoint[1])

    for (let i = 1; i < stroke.length; i++) {
      const [x0, y0] = stroke[i - 1]
      const [x1, y1] = stroke[i]
      const xc = (x0 + x1) / 2
      const yc = (y0 + y1) / 2
      ctx.quadraticCurveTo(x0, y0, xc, yc)
    }

    ctx.closePath()
    ctx.fill()

    // Reset
    ctx.globalAlpha = 1
  }, [])

  // Alternative: Use quadratic curves directly
  const drawSmoothLine = (ctx: CanvasRenderingContext2D, points: Point[]) => {
    if (points.length < 2) return

    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)

    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i].x + points[i + 1].x) / 2
      const yc = (points[i].y + points[i + 1].y) / 2
      ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc)
    }

    // Draw last segment
    if (points.length > 1) {
      ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y)
    }

    ctx.stroke()
  }

  const drawPencilStroke = (
    ctx: CanvasRenderingContext2D,
    points: Point[],
    color: string,
    size: number,
    style = "pen",
  ) => {
    if (points.length === 0) return

    ctx.strokeStyle = color
    ctx.fillStyle = color

    switch (style) {
      case "pen":
        // Clean ballpoint pen with smooth curves
        ctx.lineWidth = size
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        ctx.globalAlpha = 1

        drawSmoothLine(ctx, points)
        break

      case "marker":
        // Chisel tip marker with transparency
        ctx.lineWidth = size * 2.5
        ctx.lineCap = "square"
        ctx.lineJoin = "miter"
        ctx.globalAlpha = 0.6

        drawSmoothLine(ctx, points)

        // Add marker bleed effect
        ctx.globalAlpha = 0.2
        ctx.lineWidth = size * 3
        ctx.filter = "blur(2px)"
        drawSmoothLine(ctx, points)
        ctx.filter = "none"
        break

      case "brush":
        // Natural brush with pressure simulation
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        ctx.globalAlpha = 0.85

        const smoothPoints = getSmoothPath(points)

        for (let i = 0; i < smoothPoints.length - 1; i++) {
          const point = smoothPoints[i]
          const nextPoint = smoothPoints[i + 1]

          // Calculate velocity
          const dx = nextPoint.x - point.x
          const dy = nextPoint.y - point.y
          const distance = Math.sqrt(dx * dx + dy * dy)

          // Vary width: slow = thick, fast = thin
          const speed = Math.min(distance, 20) / 20
          const width = size * (2.5 - speed * 1.5)

          ctx.lineWidth = width
          ctx.beginPath()
          ctx.moveTo(point.x, point.y)
          ctx.lineTo(nextPoint.x, nextPoint.y)
          ctx.stroke()
        }

        // Add brush texture
        ctx.globalAlpha = 0.15
        for (let i = 0; i < smoothPoints.length; i += 3) {
          const point = smoothPoints[i]
          const jitter = size * 0.5
          ctx.fillRect(point.x + (Math.random() - 0.5) * jitter, point.y + (Math.random() - 0.5) * jitter, 2, 2)
        }
        break

      case "calligraphy":
        // Italic nib with angle-based width
        ctx.globalAlpha = 1
        ctx.lineCap = "square"
        ctx.lineJoin = "miter"

        const smoothCalPoints = getSmoothPath(points)

        for (let i = 0; i < smoothCalPoints.length - 1; i++) {
          const point = smoothCalPoints[i]
          const nextPoint = smoothCalPoints[i + 1]

          const dx = nextPoint.x - point.x
          const dy = nextPoint.y - point.y
          const angle = Math.atan2(dy, dx)

          // Width varies based on angle (45° gives maximum width)
          const angleVariation = Math.abs(Math.sin(angle - Math.PI / 4))
          const width = size * (0.4 + angleVariation * 2.5)

          ctx.lineWidth = width
          ctx.beginPath()
          ctx.moveTo(point.x, point.y)
          ctx.lineTo(nextPoint.x, nextPoint.y)
          ctx.stroke()
        }
        break

      case "fountain":
        // Fountain pen with ink flow
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        const smoothFountainPoints = getSmoothPath(points)

        // Main stroke
        ctx.globalAlpha = 0.95
        ctx.lineWidth = size
        ctx.beginPath()
        ctx.moveTo(smoothFountainPoints[0].x, smoothFountainPoints[0].y)
        for (let i = 1; i < smoothFountainPoints.length; i++) {
          const xc = (smoothFountainPoints[i].x + (smoothFountainPoints[i + 1]?.x || smoothFountainPoints[i].x)) / 2
          const yc = (smoothFountainPoints[i].y + (smoothFountainPoints[i + 1]?.y || smoothFountainPoints[i].y)) / 2
          ctx.quadraticCurveTo(smoothFountainPoints[i].x, smoothFountainPoints[i].y, xc, yc)
        }
        ctx.stroke()

        // Ink bleeding (darker edges)
        ctx.globalAlpha = 0.2
        ctx.lineWidth = size * 1.6
        ctx.filter = "blur(1px)"
        ctx.beginPath()
        ctx.moveTo(smoothFountainPoints[0].x, smoothFountainPoints[0].y)
        for (let i = 1; i < smoothFountainPoints.length; i++) {
          const xc = (smoothFountainPoints[i].x + (smoothFountainPoints[i + 1]?.x || smoothFountainPoints[i].x)) / 2
          const yc = (smoothFountainPoints[i].y + (smoothFountainPoints[i + 1]?.y || smoothFountainPoints[i].y)) / 2
          ctx.quadraticCurveTo(smoothFountainPoints[i].x, smoothFountainPoints[i].y, xc, yc)
        }
        ctx.stroke()
        ctx.filter = "none"

        // Ink pooling at slow points
        for (let i = 0; i < smoothFountainPoints.length - 1; i++) {
          const point = smoothFountainPoints[i]
          const nextPoint = smoothFountainPoints[i + 1]
          const dx = nextPoint.x - point.x
          const dy = nextPoint.y - point.y
          const distance = Math.sqrt(dx * dx + dy * dy)

          // More ink accumulates when moving slowly
          if (distance < 2) {
            ctx.globalAlpha = 0.15
            ctx.beginPath()
            ctx.arc(point.x, point.y, size * 1.2, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        break

      case "pencil":
        // Graphite pencil with grain texture
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        const smoothPencilPoints = getSmoothPath(points)

        // Main stroke
        ctx.globalAlpha = 0.7
        ctx.lineWidth = size * 0.9
        drawSmoothLine(ctx, smoothPencilPoints)

        // Add pencil grain (multiple light passes)
        for (let layer = 0; layer < 3; layer++) {
          ctx.globalAlpha = 0.08
          ctx.lineWidth = size * 0.8

          const offset = (layer - 1) * 0.5
          ctx.beginPath()
          ctx.moveTo(smoothPencilPoints[0].x + offset, smoothPencilPoints[0].y + offset)

          for (let i = 1; i < smoothPencilPoints.length; i++) {
            ctx.lineTo(smoothPencilPoints[i].x + offset, smoothPencilPoints[i].y + offset)
          }
          ctx.stroke()
        }
        break

      case "charcoal":
        // Soft charcoal with heavy texture
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        const smoothCharcoalPoints = getSmoothPath(points)

        // Base stroke
        ctx.globalAlpha = 0.4
        ctx.lineWidth = size * 2
        ctx.filter = "blur(1px)"
        drawSmoothLine(ctx, smoothCharcoalPoints)
        ctx.filter = "none"

        // Add charcoal texture with random particles
        ctx.globalAlpha = 0.3
        for (let i = 0; i < smoothCharcoalPoints.length; i += 2) {
          const point = smoothCharcoalPoints[i]
          const spread = size * 1.5

          for (let j = 0; j < 5; j++) {
            const offsetX = (Math.random() - 0.5) * spread
            const offsetY = (Math.random() - 0.5) * spread
            const particleSize = Math.random() * 2
            ctx.fillRect(point.x + offsetX, point.y + offsetY, particleSize, particleSize)
          }
        }
        break
    }

    // Reset
    ctx.globalAlpha = 1
    ctx.filter = "none"
  }

  const getSmoothPath = (points: Point[]): Point[] => {
    if (points.length < 3) return points

    const smoothed: Point[] = []
    smoothed.push(points[0])

    for (let i = 1; i < points.length - 1; i++) {
      const prev = points[i - 1]
      const curr = points[i]
      const next = points[i + 1]

      // Calculate control points for quadratic curve
      const cp1x = (prev.x + curr.x) / 2
      const cp1y = (prev.y + curr.y) / 2
      const cp2x = (curr.x + next.x) / 2
      const cp2y = (curr.y + next.y) / 2

      // Add interpolated points along the curve
      for (let t = 0; t <= 1; t += 0.2) {
        const x = (1 - t) * (1 - t) * cp1x + 2 * (1 - t) * t * curr.x + t * t * cp2x
        const y = (1 - t) * (1 - t) * cp1y + 2 * (1 - t) * t * curr.y + t * t * cp2y
        smoothed.push({ x, y })
      }
    }

    smoothed.push(points[points.length - 1])
    return smoothed
  }

  const canvasToImageCoords = useCallback(
    (canvasX: number, canvasY: number) => {
      const canvas = canvasRef.current
      if (!canvas || !image) return { x: canvasX, y: canvasY }

      // Use CSS size (getBoundingClientRect) not buffer size
      const rect = canvas.getBoundingClientRect()
      const maxWidth = rect.width
      const maxHeight = rect.height
      const imgRatio = image.width / image.height
      const canvasRatio = maxWidth / maxHeight

      let drawWidth = maxWidth
      let drawHeight = maxHeight

      if (imgRatio > canvasRatio) {
        drawHeight = maxWidth / imgRatio
      } else {
        drawWidth = maxHeight * imgRatio
      }

      const scaledWidth = drawWidth * scale
      const scaledHeight = drawHeight * scale
      const imgX = (maxWidth - scaledWidth) / 2 + offset.x
      const imgY = (maxHeight - scaledHeight) / 2 + offset.y

      // Check if point is within image bounds
      if (canvasX < imgX || canvasX > imgX + scaledWidth || canvasY < imgY || canvasY > imgY + scaledHeight) {
        return null // Outside image bounds
      }

      // Convert to image-relative coordinates (0 to 1)
      const relX = (canvasX - imgX) / scaledWidth
      const relY = (canvasY - imgY) / scaledHeight

      return { x: relX, y: relY }
    },
    [image, scale, offset],
  )

  const imageToCanvasCoords = useCallback(
    (relX: number, relY: number) => {
      const canvas = canvasRef.current
      if (!canvas || !image) return { x: relX, y: relY }

      // Use CSS size (getBoundingClientRect) not buffer size
      const rect = canvas.getBoundingClientRect()
      const maxWidth = rect.width
      const maxHeight = rect.height
      const imgRatio = image.width / image.height
      const canvasRatio = maxWidth / maxHeight

      let drawWidth = maxWidth
      let drawHeight = maxHeight

      if (imgRatio > canvasRatio) {
        drawHeight = maxWidth / imgRatio
      } else {
        drawWidth = maxHeight * imgRatio
      }

      const scaledWidth = drawWidth * scale
      const scaledHeight = drawHeight * scale
      const imgX = (maxWidth - scaledWidth) / 2 + offset.x
      const imgY = (maxHeight - scaledHeight) / 2 + offset.y

      return {
        x: imgX + relX * scaledWidth,
        y: imgY + relY * scaledHeight,
      }
    },
    [image, scale, offset],
  )

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    // Use CSS size for calculations, buffer size for clearing
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    
    // Clear using buffer size
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0) // Reset transform before clear
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.restore()

    // Use CSS size for all drawing calculations
    const maxWidth = rect.width
    const maxHeight = rect.height
    const imgRatio = image.width / image.height
    const canvasRatio = maxWidth / maxHeight

    let drawWidth = maxWidth
    let drawHeight = maxHeight

    if (imgRatio > canvasRatio) {
      drawHeight = maxWidth / imgRatio
    } else {
      drawWidth = maxHeight * imgRatio
    }

    const scaledWidth = drawWidth * scale
    const scaledHeight = drawHeight * scale
    const x = (maxWidth - scaledWidth) / 2 + offset.x
    const y = (maxHeight - scaledHeight) / 2 + offset.y

    ctx.save()
    ctx.translate(x + scaledWidth / 2, y + scaledHeight / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1)
    ctx.drawImage(image, -scaledWidth / 2, -scaledHeight / 2, scaledWidth, scaledHeight)
    ctx.restore()

    ctx.save()
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)"
    ctx.font = "10px monospace"
    ctx.restore()

    for (const annotation of annotations) {
      ctx.save()

      if (annotation.type === "freehand" || annotation.type === "pencil" || annotation.type === "highlighter") {
        const points = annotation.data.points || []
        const pathPoints: Point[] = []
        // Convert relative coordinates back to canvas coordinates
        for (let i = 0; i < points.length; i += 2) {
          const canvasCoords = imageToCanvasCoords(points[i], points[i + 1])
          pathPoints.push({ x: canvasCoords.x, y: canvasCoords.y })
        }

        // Get pen config from annotation data or use default
        const penConfigData = annotation.data.penConfig as PenConfig | undefined
        const penConfig = penConfigData || (annotation.type === "highlighter" ? defaultPens[1] : defaultPens[0])

        drawPerfectFreehandStroke(ctx, pathPoints, annotation.data.color || "#000000", penConfig)
      } else if (annotation.type === "arrow") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.lineCap = "round"

        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()

        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)
        const arrowLength = 15

        ctx.beginPath()
        ctx.moveTo(p2.x, p2.y)
        ctx.lineTo(
          p2.x - arrowLength * Math.cos(angle - Math.PI / 6),
          p2.y - arrowLength * Math.sin(angle - Math.PI / 6),
        )
        ctx.moveTo(p2.x, p2.y)
        ctx.lineTo(
          p2.x - arrowLength * Math.cos(angle + Math.PI / 6),
          p2.y - arrowLength * Math.sin(angle + Math.PI / 6),
        )
        ctx.stroke()
      } else if (annotation.type === "rectangle") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y)
      } else if (annotation.type === "line") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.lineCap = "round"
        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()
      } else if (annotation.type === "circle") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        const radius = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2))

        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.beginPath()
        ctx.arc(p1.x, p1.y, radius, 0, 2 * Math.PI)
        ctx.stroke()
      } else if (annotation.type === "text") {
        const [rx, ry] = annotation.data.points || []
        const p = imageToCanvasCoords(rx, ry)
        const text = annotation.data.text || ""

        ctx.fillStyle = annotation.data.color || "#000000"
        ctx.font = "16px sans-serif"
        ctx.fillText(text, p.x, p.y)
      } else if (annotation.type === "measure") {
        // Renamed from "measurement" to "measure" for consistency
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        const distance = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2))
        ctx.strokeStyle = annotation.data.color || "#000000"
        ctx.lineWidth = annotation.data.strokeWidth || 3
        ctx.lineCap = "round"
        ctx.fillStyle = annotation.data.color || "#000000"
        ctx.font = "14px sans-serif"

        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()

        const midX = (p1.x + p2.x) / 2
        const midY = (p1.y + p2.y) / 2
        const text = `${Math.round(distance)}px`
        const textWidth = ctx.measureText(text).width
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(midX - textWidth / 2 - 4, midY - 10, textWidth + 8, 20)
        ctx.fillStyle = annotation.data.color || "#000000"
        ctx.fillText(text, midX - textWidth / 2, midY + 4)
      }

      ctx.restore()
    }

    if (currentPath.length > 0) {
      const pathPoints: Point[] = currentPath.map((p) => imageToCanvasCoords(p.x, p.y))
      drawPerfectFreehandStroke(ctx, pathPoints, currentColor, currentPen)
    }
  }, [
    image,
    annotations,
    currentPath,
    scale,
    offset,
    currentColor,
    tool,
    currentPen,
    rotation,
    flipH,
    flipV,
    imageToCanvasCoords,
  ])

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current

    if (!canvas || !container) return

    // Get the actual rendered size of the canvas element
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    
    // Set canvas buffer size to match CSS size (accounting for DPR for sharpness)
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    
    // Scale context to account for DPR
    const ctx = canvas.getContext("2d")
    if (ctx) {
      ctx.scale(dpr, dpr)
    }

    redraw()

    const handleResize = () => {
      if (canvas && container) {
        const rect = canvas.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        canvas.width = rect.width * dpr
        canvas.height = rect.height * dpr
        const ctx = canvas.getContext("2d")
        if (ctx) {
          ctx.scale(dpr, dpr)
        }
        redraw()
      }
    }

    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)

    return () => resizeObserver.disconnect()
  }, [redraw])

  useEffect(() => {
    redraw()
  }, [scale, offset, annotations, currentPath, redraw])

  const getAnnotationAtPoint = (x: number, y: number): DrawnAnnotation | null => {
    for (let i = annotations.length - 1; i >= 0; i--) {
      const annotation = annotations[i]

      if (annotation.type === "freehand" || annotation.type === "pencil" || annotation.type === "highlighter") {
        const points = annotation.data.points || []
        for (let j = 0; j < points.length - 2; j += 2) {
          const canvasCoords = imageToCanvasCoords(points[j], points[j + 1])
          const distance = Math.sqrt(Math.pow(x - canvasCoords.x, 2) + Math.pow(y - canvasCoords.y, 2))
          if (distance < 10) {
            return annotation
          }
        }
      } else if (annotation.type === "text") {
        const [rx, ry] = annotation.data.points || []
        const p = imageToCanvasCoords(rx, ry)
        if (x >= p.x - 5 && x <= p.x + 100 && y >= p.y - 20 && y <= p.y + 5) {
          return annotation
        }
      } else if (annotation.type === "rectangle") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        const minX = Math.min(p1.x, p2.x)
        const maxX = Math.max(p1.x, p2.x)
        const minY = Math.min(p1.y, p2.y)
        const maxY = Math.max(p1.y, p2.y)
        if (x >= minX - 5 && x <= maxX + 5 && y >= minY - 5 && y <= maxY + 5) {
          return annotation
        }
      }
      // Add checks for other annotation types if needed (e.g., arrow, line, circle)
      else if (annotation.type === "arrow") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        // Basic bounding box check for arrow line segment
        const minX = Math.min(p1.x, p2.x) - 5
        const maxX = Math.max(p1.x, p2.x) + 5
        const minY = Math.min(p1.y, p2.y) - 5
        const maxY = Math.max(p1.y, p2.y) + 5
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return annotation
        }
      } else if (annotation.type === "line") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        // Basic bounding box check for line segment
        const minX = Math.min(p1.x, p2.x) - 5
        const maxX = Math.max(p1.x, p2.x) + 5
        const minY = Math.min(p1.y, p2.y) - 5
        const maxY = Math.max(p1.y, p2.y) + 5
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return annotation
        }
      } else if (annotation.type === "circle") {
        const [rx, ry] = annotation.data.points || []
        const center = imageToCanvasCoords(rx, ry)
        const radius = annotation.data.points?.[2] ?? 0
        const distance = Math.sqrt(Math.pow(x - center.x, 2) + Math.pow(y - center.y, 2))
        if (distance <= radius + 5) {
          // Add a small buffer for selection
          return annotation
        }
      } else if (annotation.type === "measure") {
        const [rx1, ry1, rx2, ry2] = annotation.data.points || []
        const p1 = imageToCanvasCoords(rx1, ry1)
        const p2 = imageToCanvasCoords(rx2, ry2)
        // Basic bounding box check for measurement line segment
        const minX = Math.min(p1.x, p2.x) - 5
        const maxX = Math.max(p1.x, p2.x) + 5
        const minY = Math.min(p1.y, p2.y) - 5
        const maxY = Math.max(p1.y, p2.y) + 5
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return annotation
        }
      }
    }
    return null
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    const imgCoords = canvasToImageCoords(x, y)
    if (!imgCoords && !isPanMode && tool !== "eraser" && tool !== "select" && tool !== "text") {
      // Outside image bounds, don't allow drawing
      return
    }

    const pressure = "pressure" in e ? (e as any).pressure || 0.5 : 0.5

    if (isPanMode || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      setIsPanning(true)
      setPanStart({ x: e.clientX - offset.x, y: e.clientY - offset.y })
      return
    }

    if (tool === "eraser") {
      setIsDrawing(true) // Set isDrawing to true for eraser to work in mousemove
      const annotation = getAnnotationAtPoint(x, y)
      if (annotation && storage) {
        handleDeleteAnnotation(annotation.id)
      }
      return
    }

    if (tool === "select") {
      const annotation = getAnnotationAtPoint(x, y)
      if (annotation) {
        setSelectedAnnotation(annotation.id)
        setIsDraggingAnnotation(true)
        setDragStartPos({ x, y })
        setUndoStack((prev) => [...prev, annotations])
        setRedoStack([])
      }
      return
    }

    if (tool === "text") {
      if (imgCoords) {
        setTextPosition({ x: imgCoords.x, y: imgCoords.y })
      }
      return
    }

    if (imgCoords) {
      setIsDrawing(true)
      setCurrentPath([{ x: imgCoords.x, y: imgCoords.y, pressure }])
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    const imgCoords = canvasToImageCoords(x, y)

    let pressure = "pressure" in e ? (e as any).pressure || 0.5 : 0.5

    // If no pressure data, simulate based on velocity
    if (pressure === 0.5 && currentPath.length > 0) {
      const lastPoint = currentPath[currentPath.length - 1]
      const canvasLast = imageToCanvasCoords(lastPoint.x, lastPoint.y)
      const dx = x - canvasLast.x
      const dy = y - canvasLast.y
      const velocity = Math.sqrt(dx * dx + dy * dy)

      // Faster movement = less pressure
      pressure = Math.max(0.2, Math.min(0.8, 1 - velocity / 50))
    }

    if (isPanning && panStart) {
      setOffset({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      })
      return
    }

    if (tool === "eraser" && isDrawing) {
      const annotation = getAnnotationAtPoint(x, y)
      if (annotation && storage) {
        handleDeleteAnnotation(annotation.id)
      }
      return
    }

    if (isDraggingAnnotation && selectedAnnotation && dragStartPos) {
      const dx = x - dragStartPos.x
      const dy = y - dragStartPos.y

      setAnnotations((prev) =>
        prev.map((ann) => {
          if (ann.id === selectedAnnotation) {
            const newPoints = [...(ann.data.points || [])]
            // Points are already in relative coordinates, so we need to convert delta
            const canvas = canvasRef.current
            if (!canvas || !image) return ann

            // Use CSS size for calculations
            const rect = canvas.getBoundingClientRect()
            const maxWidth = rect.width
            const maxHeight = rect.height
            const imgRatio = image.width / image.height
            const canvasRatio = maxWidth / maxHeight

            let drawWidth = maxWidth
            let drawHeight = maxHeight

            if (imgRatio > canvasRatio) {
              drawHeight = maxWidth / imgRatio
            } else {
              drawWidth = maxHeight * imgRatio
            }

            const scaledWidth = drawWidth * scale
            const scaledHeight = drawHeight * scale

            const relDx = dx / scaledWidth
            const relDy = dy / scaledHeight

            for (let i = 0; i < newPoints.length; i += 2) {
              newPoints[i] += relDx
              newPoints[i + 1] += relDy
            }
            return { ...ann, data: { ...ann.data, points: newPoints } }
          }
          return ann
        }),
      )

      setDragStartPos({ x, y })
      return
    }

    if (!isDrawing || tool === "select") return

    if (!imgCoords) return

    if (tool === "freehand" || tool === "pencil" || tool === "highlighter") {
      setCurrentPath((prev) => [...prev, { x: imgCoords.x, y: imgCoords.y, pressure }])
    } else {
      setCurrentPath((prev) => [prev[0], { x: imgCoords.x, y: imgCoords.y, pressure }])
    }
  }

  const handleMouseUp = async () => {
    if (isPanning) {
      setIsPanning(false)
      setPanStart(null)
      return
    }

    if (isDraggingAnnotation) {
      setIsDraggingAnnotation(false)
      setDragStartPos(null)

      if (storage) {
        try {
          await storage.updateAnnotations(imageId, annotations)
          onAnnotationsChange?.()
        } catch (err) {
          console.error("Failed to save annotation drag:", err)
        }
      }
      return
    }

    if (!isDrawing || !storage) {
      setIsDrawing(false)
      return
    }

    setIsDrawing(false)

    if (currentPath.length < 2) {
      setCurrentPath([])
      return
    }

    const points: number[] = []
    for (const point of currentPath) {
      points.push(point.x, point.y)
    }

    let annotationData: Omit<Annotation, "id" | "createdAt"> | null = null

    if ((tool === "freehand" || tool === "pencil" || tool === "highlighter") && currentPath.length > 2) {
      annotationData = {
        type: tool,
        data: {
          points,
          color: currentColor,
          penConfig: currentPen, // Save the current pen configuration
        },
      }
    } else if (tool === "arrow" && currentPath.length === 2) {
      annotationData = {
        type: "arrow",
        data: {
          points: [currentPath[0].x, currentPath[0].y, currentPath[1].x, currentPath[1].y],
          color: currentColor,
          strokeWidth: 3,
        },
      }
    } else if (tool === "circle" && currentPath.length === 2) {
      const radius = Math.sqrt(
        Math.pow(currentPath[1].x - currentPath[0].x, 2) + Math.pow(currentPath[1].y - currentPath[0].y, 2),
      )
      annotationData = {
        type: "circle",
        data: {
          points: [currentPath[0].x, currentPath[0].y, radius],
          color: currentColor,
          strokeWidth: 3,
        },
      }
    } else if (tool === "rectangle" && currentPath.length === 2) {
      annotationData = {
        type: "rectangle",
        data: {
          points: [currentPath[0].x, currentPath[0].y, currentPath[1].x, currentPath[1].y],
          color: currentColor,
          strokeWidth: 3,
        },
      }
    } else if (tool === "line" && currentPath.length === 2) {
      annotationData = {
        type: "line",
        data: {
          points: [currentPath[0].x, currentPath[0].y, currentPath[1].x, currentPath[1].y],
          color: currentColor,
          strokeWidth: 3,
        },
      }
    } else if (tool === "measurement" && currentPath.length === 2) {
      annotationData = {
        type: "measure", // Changed to "measure"
        data: {
          points: [currentPath[0].x, currentPath[0].y, currentPath[1].x, currentPath[1].y],
          color: currentColor,
          strokeWidth: 3,
        },
      }
    }

    if (annotationData) {
      try {
        setUndoStack((prev) => [...prev, annotations])
        setRedoStack([])
        await storage.saveAnnotation(imageId, annotationData)
        const updatedImage = await storage.getImage(imageId)
        if (updatedImage) {
          setAnnotations(updatedImage.annotations)
          onAnnotationsChange?.()
        }
      } catch (err) {
        console.error("[v0] Failed to save annotation:", err)
      }
    }

    setCurrentPath([])
  }

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault()

    if (e.ctrlKey) {
      const ZOOM_SPEED = 0.003
      const delta = -e.deltaY * ZOOM_SPEED

      setScale((prev) => Math.max(0.1, Math.min(5, prev * (1 + delta))))
      return
    }

    setOffset((prev) => ({
      x: prev.x - e.deltaX,
      y: prev.y - e.deltaY,
    }))
  }

  const handleTextSubmit = async () => {
    if (!textInput.trim() || !textPosition || !storage) return

    try {
      setUndoStack((prev) => [...prev, annotations])
      setRedoStack([])
      await storage.saveAnnotation(imageId, {
        type: "text",
        data: {
          points: [textPosition.x, textPosition.y],
          text: textInput,
          color: currentColor,
        },
      })

      const updatedImage = await storage.getImage(imageId)
      if (updatedImage) {
        setAnnotations(updatedImage.annotations)
        onAnnotationsChange?.()
      }
    } catch (err) {
      console.error("[v0] Failed to save text annotation:", err)
    }

    setTextInput("")
    setTextPosition(null)
  }

  const saveTransformState = useCallback(() => {
    setTransformUndoStack((prev) => [...prev, { rotation, flipH, flipV }])
    setTransformRedoStack([]) // Clear redo when new action happens
    onAnnotationsChange?.()
  }, [rotation, flipH, flipV, onAnnotationsChange])

  // Removed handleRotate, handleFlipH, handleFlipV as they are replaced by specific handlers below
  // const handleRotate = useCallback(() => {
  //   saveTransformState()
  //   setRotation((r) => (r + 90) % 360)
  // }, [saveTransformState])

  // const handleFlipH = useCallback(() => {
  //   saveTransformState()
  //   setFlipH((f) => !f)
  // }, [saveTransformState])

  // const handleFlipV = useCallback(() => {
  //   saveTransformState()
  //   setFlipV((f) => !f)
  // }, [saveTransformState])

  const handleRotateLeft = useCallback(() => {
    saveTransformState()
    setRotation((r) => (r - 90 + 360) % 360)
  }, [saveTransformState])

  const handleRotateRight = useCallback(() => {
    saveTransformState()
    setRotation((r) => (r + 90) % 360)
  }, [saveTransformState])

  const handleFlipH = useCallback(() => {
    saveTransformState()
    setFlipH((f) => !f)
  }, [saveTransformState])

  const handleFlipV = useCallback(() => {
    saveTransformState()
    setFlipV((f) => !f)
  }, [saveTransformState])

  const handleOpenTransform = useCallback(() => {
    if (isTransformMode) {
      // Cancel transform mode
      setIsTransformMode(false)
      // Revert to current state if cancelling
      // setTempRotation(rotation)
      // setTempFlipH(flipH)
      // setTempFlipV(flipV)
    } else {
      // Enter transform mode
      // setTempRotation(rotation)
      // setTempFlipH(flipH)
      // setTempFlipV(flipV)
      setIsTransformMode(true)
    }
  }, [isTransformMode, rotation, flipH, flipV]) // Removed temp state dependencies

  const handleApplyTransform = useCallback(async () => {
    if (!storage || !imageId) return

    setIsTransforming(true)
    try {
      const canvas = canvasRef.current
      if (!canvas) {
        throw new Error("Canvas not found")
      }

      // Export canvas with current transform as blob
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob)
          else reject(new Error("Failed to export canvas"))
        }, "image/png")
      })

      const sourceImage = await storage.getImage(imageId)
      if (!sourceImage) {
        throw new Error("Source image not found")
      }

      const newMetadata = {
        ...sourceImage.metadata,
        rotation: rotation,
        flipH: flipH,
        flipV: flipV,
      }

      const newVersionId = await storage.saveImageVersion(imageId, blob, [], newMetadata)

      setIsTransformMode(false)
      onVersionCreated?.(newVersionId, activeViewportId)
    } catch (err) {
      console.error("[v0] Failed to apply transform:", err)
    } finally {
      setIsTransforming(false)
    }
  }, [storage, imageId, rotation, flipH, flipV, onVersionCreated])

  const handleUndo = useCallback(async () => {
    // Check if the last action was a transform action
    if (transformUndoStack.length > 0 && (undoStack.length === 0 || transformUndoStack.length >= undoStack.length)) {
      // Undo transform
      const previousTransform = transformUndoStack[transformUndoStack.length - 1]
      setTransformUndoStack((prev) => prev.slice(0, -1))
      setTransformRedoStack((prev) => [...prev, { rotation, flipH, flipV }]) // Push current state to redo
      setRotation(previousTransform.rotation)
      setFlipH(previousTransform.flipH)
      setFlipV(previousTransform.flipV)
      return
    }

    if (undoStack.length === 0 || !storage) return

    const previousState = undoStack[undoStack.length - 1]
    setUndoStack((prev) => prev.slice(0, -1))
    setRedoStack((prev) => [...prev, annotations])

    // Clear current annotations from storage before re-adding previous state
    for (const annotation of annotations) {
      await storage.deleteAnnotation(imageId, annotation.id)
    }

    // Re-save previous state annotations
    for (const annotation of previousState) {
      await storage.saveAnnotation(imageId, {
        type: annotation.type,
        data: annotation.data,
      })
    }

    const updatedImage = await storage.getImage(imageId)
    if (updatedImage) {
      setAnnotations(updatedImage.annotations)
      onAnnotationsChange?.()
    }
  }, [
    imageId,
    storage,
    annotations,
    onAnnotationsChange,
    transformUndoStack,
    transformRedoStack,
    rotation,
    flipH,
    flipV,
    undoStack,
    redoStack,
  ])

  const handleRedo = useCallback(async () => {
    // Check if the last action was a transform action
    if (transformRedoStack.length > 0 && (redoStack.length === 0 || transformRedoStack.length >= redoStack.length)) {
      // Redo transform
      const nextTransform = transformRedoStack[transformRedoStack.length - 1]
      setTransformRedoStack((prev) => prev.slice(0, -1))
      setTransformUndoStack((prev) => [...prev, { rotation, flipH, flipV }]) // Push current state to undo
      setRotation(nextTransform.rotation)
      setFlipH(nextTransform.flipH)
      setFlipV(nextTransform.flipV)
      return
    }

    if (redoStack.length === 0 || !storage) return

    const nextState = redoStack[redoStack.length - 1]
    setRedoStack((prev) => prev.slice(0, -1))
    setUndoStack((prev) => [...prev, annotations])

    // Clear current annotations from storage before re-adding next state
    for (const annotation of annotations) {
      await storage.deleteAnnotation(imageId, annotation.id)
    }

    // Re-save next state annotations
    for (const annotation of nextState) {
      await storage.saveAnnotation(imageId, {
        type: annotation.type,
        data: annotation.data,
      })
    }

    const updatedImage = await storage.getImage(imageId)
    if (updatedImage) {
      setAnnotations(updatedImage.annotations)
      onAnnotationsChange?.()
    }
  }, [
    imageId,
    storage,
    annotations,
    onAnnotationsChange,
    transformUndoStack,
    transformRedoStack,
    rotation,
    flipH,
    flipV,
    undoStack,
    redoStack,
  ])

  const handleDeleteAnnotation = useCallback(
    async (annotationId: string) => {
      if (!storage) return
      try {
        setUndoStack((prev) => [...prev, annotations])
        setRedoStack([])
        await storage.deleteAnnotation(imageId, annotationId)
        const updatedImage = await storage.getImage(imageId)
        if (updatedImage) {
          setAnnotations(updatedImage.annotations)
          onAnnotationsChange?.()
        }
      } catch (err) {
        console.error("[v0] Failed to delete annotation:", err)
      }
    },
    [imageId, storage, annotations, onAnnotationsChange],
  )

  const handleClearAll = useCallback(async () => {
    if (!storage || annotations.length === 0) return

    try {
      setUndoStack((prev) => [...prev, annotations])
      setRedoStack([])
      for (const annotation of annotations) {
        await storage.deleteAnnotation(imageId, annotation.id)
      }
      setAnnotations([])
      onAnnotationsChange?.()
    } catch (err) {
      console.error("[v0] Failed to clear annotations:", err)
    }
  }, [imageId, storage, annotations, onAnnotationsChange])

  const handleExport = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `annotated-${imageId}.png`
      a.click()
      URL.revokeObjectURL(url)
    })
  }, [imageId])

  const handleSaveVersion = useCallback(async () => {
    const activeViewport = viewports.find((vp) => vp.id === activeViewportId)
    if (!activeViewport?.imageId) return  // Guard: no image in active viewport
    
    const activeImageId = activeViewport.imageId  
    
    if (!activeImageId || !storage || !image) return

    isSavingRef.current = true
    setIsSaving(true)

    try {
      const currentImage = await storage.getImage(activeImageId)
      if (currentImage) {
        const updatedMetadata = {
          ...currentImage.metadata,
          rotation,
          flipH,
          flipV,
        }
        await storage.updateImageMetadata(activeImageId, updatedMetadata)
      }

      // Create an offscreen canvas at ORIGINAL image size (not zoomed)
      const offscreenCanvas = document.createElement("canvas")
      offscreenCanvas.width = image.width
      offscreenCanvas.height = image.height
      const ctx = offscreenCanvas.getContext("2d")
      
      if (!ctx) {
        throw new Error("Failed to get canvas context")
      }

      // Draw the original image (with rotation/flip transforms)
      ctx.save()
      ctx.translate(image.width / 2, image.height / 2)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1)
      ctx.drawImage(image, -image.width / 2, -image.height / 2, image.width, image.height)
      ctx.restore()

      // Draw annotations at original image coordinates
      // Annotations are stored as relative coordinates (0-1), so scale to image size
      for (const annotation of annotations) {
        ctx.save()

        if (annotation.type === "freehand" || annotation.type === "pencil" || annotation.type === "highlighter") {
          const points = annotation.data.points || []
          const pathPoints: Point[] = []
          for (let i = 0; i < points.length; i += 2) {
            pathPoints.push({ 
              x: points[i] * image.width, 
              y: points[i + 1] * image.height 
            })
          }

          const penConfigData = annotation.data.penConfig as PenConfig | undefined
          const penConfig = penConfigData || (annotation.type === "highlighter" ? defaultPens[1] : defaultPens[0])
          drawPerfectFreehandStroke(ctx, pathPoints, annotation.data.color || "#000000", penConfig)
        } else if (annotation.type === "arrow") {
          const [rx1, ry1, rx2, ry2] = annotation.data.points || []
          const p1 = { x: rx1 * image.width, y: ry1 * image.height }
          const p2 = { x: rx2 * image.width, y: ry2 * image.height }

          ctx.strokeStyle = annotation.data.color || "#000000"
          ctx.lineWidth = annotation.data.strokeWidth || 3
          ctx.lineCap = "round"

          ctx.beginPath()
          ctx.moveTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.stroke()

          const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)
          const arrowLength = 15

          ctx.beginPath()
          ctx.moveTo(p2.x, p2.y)
          ctx.lineTo(
            p2.x - arrowLength * Math.cos(angle - Math.PI / 6),
            p2.y - arrowLength * Math.sin(angle - Math.PI / 6),
          )
          ctx.moveTo(p2.x, p2.y)
          ctx.lineTo(
            p2.x - arrowLength * Math.cos(angle + Math.PI / 6),
            p2.y - arrowLength * Math.sin(angle + Math.PI / 6),
          )
          ctx.stroke()
        } else if (annotation.type === "rectangle") {
          const [rx1, ry1, rx2, ry2] = annotation.data.points || []
          const p1 = { x: rx1 * image.width, y: ry1 * image.height }
          const p2 = { x: rx2 * image.width, y: ry2 * image.height }

          ctx.strokeStyle = annotation.data.color || "#000000"
          ctx.lineWidth = annotation.data.strokeWidth || 3
          ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y)
        } else if (annotation.type === "line") {
          const [rx1, ry1, rx2, ry2] = annotation.data.points || []
          const p1 = { x: rx1 * image.width, y: ry1 * image.height }
          const p2 = { x: rx2 * image.width, y: ry2 * image.height }

          ctx.strokeStyle = annotation.data.color || "#000000"
          ctx.lineWidth = annotation.data.strokeWidth || 3
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.moveTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.stroke()
        } else if (annotation.type === "circle") {
          const [rx, ry, relRadius] = annotation.data.points || []
          const center = { x: rx * image.width, y: ry * image.height }
          // Radius is stored relative, scale by average of width/height
          const radius = relRadius * Math.min(image.width, image.height)

          ctx.strokeStyle = annotation.data.color || "#000000"
          ctx.lineWidth = annotation.data.strokeWidth || 3
          ctx.beginPath()
          ctx.arc(center.x, center.y, radius, 0, 2 * Math.PI)
          ctx.stroke()
        } else if (annotation.type === "text") {
          const [rx, ry] = annotation.data.points || []
          const p = { x: rx * image.width, y: ry * image.height }
          const text = annotation.data.text || ""

          ctx.fillStyle = annotation.data.color || "#000000"
          ctx.font = "16px sans-serif"
          ctx.fillText(text, p.x, p.y)
        } else if (annotation.type === "measure") {
          const [rx1, ry1, rx2, ry2] = annotation.data.points || []
          const p1 = { x: rx1 * image.width, y: ry1 * image.height }
          const p2 = { x: rx2 * image.width, y: ry2 * image.height }
          const distance = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2))

          ctx.strokeStyle = annotation.data.color || "#000000"
          ctx.lineWidth = annotation.data.strokeWidth || 3
          ctx.lineCap = "round"

          ctx.beginPath()
          ctx.moveTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.stroke()

          const midX = (p1.x + p2.x) / 2
          const midY = (p1.y + p2.y) / 2
          const text = `${Math.round(distance)}px`
          ctx.font = "14px sans-serif"
          const textWidth = ctx.measureText(text).width
          ctx.fillStyle = "#ffffff"
          ctx.fillRect(midX - textWidth / 2 - 4, midY - 10, textWidth + 8, 20)
          ctx.fillStyle = annotation.data.color || "#000000"
          ctx.fillText(text, midX - textWidth / 2, midY + 4)
        }

        ctx.restore()
      }

      // Export the offscreen canvas (at original resolution)
      const blob = await new Promise<Blob>((resolve, reject) => {
        offscreenCanvas.toBlob((blob) => {
          if (blob) resolve(blob)
          else reject(new Error("Failed to export canvas"))
        }, "image/png")
      })

      // Save the version and get the new version ID
      const newVersionId = await storage.saveImageVersion(activeImageId, blob, "Manual save")
      console.log("[v0] New version created with ID:", newVersionId)

      // Clear current annotations and reset state
      await storage.updateAnnotations(activeImageId, [])

      setAnnotations([])
      setUndoStack([])
      setRedoStack([])
      setTransformUndoStack([])
      setTransformRedoStack([])
      setRotation(0)       
      setFlipH(false)       
      setFlipV(false) 
      setScale(1)
      setOffset({ x: 0, y: 0 })  // Reset zoom/pan to default after save

      setViewports((prev) =>
        prev.map((vp) =>
          vp.id === activeViewportId
            ? {
                ...vp,
                imageId: newVersionId, 
                annotations: [],
                undoStack: [],
                redoStack: [],
                hasUnsavedChanges: false,
                currentPath: [],
                scale: 1,
                offset: { x: 0, y: 0 },
                rotation: 0,     
                flipH: false,
                flipV: false,     
              }
            : vp,
        ),
      )
        
      const url = URL.createObjectURL(blob)
      const img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => {
        setImage(img)
        URL.revokeObjectURL(url)
      }
      img.src = url
      

      onSave?.()

      setTimeout(() => {
        isSavingRef.current = false
      }, 100)

      // Pass the new version ID to parent so it can reload the new version
      onVersionCreated?.(newVersionId, activeViewportId)
    } catch (err) {
      console.error("Failed to save version:", err)
      alert("Failed to save version. Please try again.")
      isSavingRef.current = false
    } finally {
      setIsSaving(false)
    }
  }, [viewports, imageId, storage, image, onSave, onVersionCreated, rotation, flipH, flipV, activeViewportId, annotations, defaultPens, drawPerfectFreehandStroke])

  const handleSaveCustomPen = useCallback(
    (pen: PenConfig) => {
      const existingIndex = customPens.findIndex((p) => p.id === pen.id)
      if (existingIndex >= 0) {
        // Update existing
        setCustomPens((prev) => prev.map((p, i) => (i === existingIndex ? pen : p)))
      } else {
        // Add new
        setCustomPens((prev) => [...prev, pen])
      }
      setSelectedPenId(pen.id)
      setShowPenCustomizer(false)
      setEditingPen(null)
    },
    [customPens],
  )

  const handleDeleteCustomPen = useCallback((penId: string) => {
    setDeletePenId(penId)
  }, [])

  const handleToolbarMouseDown = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement

    if (
      target.tagName === "BUTTON" ||
      target.closest("button") ||
      target.tagName === "INPUT" ||
      target.closest('[role="menu"]') ||
      target.closest('[role="dialog"]')
    ) {
      return
    }

    setIsDraggingToolbar(true)
    setToolbarDragStart({ x: e.clientX, y: e.clientY })
    setShowDragHint(false)
  }, [])

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingToolbar && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()

        const mouseX = e.clientX - rect.left
        const mouseY = e.clientY - rect.top

        setToolbarDragOffset({
          x: e.clientX - toolbarDragStart.x,
          y: e.clientY - toolbarDragStart.y,
        })

        const distanceFromLeft = mouseX
        const distanceFromRight = rect.width - mouseX
        const distanceFromTop = mouseY
        const distanceFromBottom = rect.height - mouseY

        const minDistance = Math.min(distanceFromLeft, distanceFromRight, distanceFromTop, distanceFromBottom)

        setToolbarDistanceFromEdge(minDistance)

        const EDGE_THRESHOLD = 100

        let newPosition = toolbarPosition

        if (distanceFromLeft < EDGE_THRESHOLD && minDistance === distanceFromLeft) {
          newPosition = "left"
        } else if (distanceFromRight < EDGE_THRESHOLD && minDistance === distanceFromRight) {
          newPosition = "right"
        } else if (distanceFromTop < EDGE_THRESHOLD && minDistance === distanceFromTop) {
          newPosition = "top"
        } else if (distanceFromBottom < EDGE_THRESHOLD && minDistance === distanceFromBottom) {
          newPosition = "bottom"
        }

        if (newPosition !== toolbarPosition) {
          setToolbarPosition(newPosition)
          // Reset drag offset when position changes to snap to edge
          setToolbarDragOffset({ x: 0, y: 0 })
          // Update drag start to current mouse position to avoid jump
          setToolbarDragStart({ x: e.clientX, y: e.clientY })
        }
      }
    }

    const handleMouseUp = () => {
      setIsDraggingToolbar(false)
      setToolbarDragOffset({ x: 0, y: 0 })
    }

    if (isDraggingToolbar) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
    }
  }, [
    isDraggingToolbar,
    toolbarDragStart,
    toolbarPosition,
    toolbarDragOffset,
    containerRef,
    setToolbarPosition,
    setToolbarDragOffset,
    setToolbarDragStart,
    setToolbarDistanceFromEdge,
  ])

  // Keydown/keyup handlers for pan mode and undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return
      }

      if (e.code === "Space" && !e.repeat) {
        e.preventDefault()
        setIsPanMode(true)
      }
      // Undo and Redo using Ctrl/Cmd + Z/Y
      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault()
        handleUndo()
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault()
        handleRedo()
      }
      // Rotation and Flip hotkeys
      if (e.key === "r" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        handleRotateRight() // Changed to handleRotateRight for consistency with toolbar
      }
      if (e.key === "h" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        handleFlipH()
      }
      if (e.key === "v" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        handleFlipV()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsPanMode(false)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("keyup", handleKeyUp)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
    }
  }, [handleUndo, handleRedo, handleRotateRight, handleFlipH, handleFlipV]) // Included specific handlers

  // Load linked and available notes
  const loadLinkedNotes = useCallback(async () => {
    if (!storage || !imageId) return
    try {
      const notes = await storage.getLinkedNotes(imageId)
      setLinkedNotes(notes)
    } catch (err) {
      console.error("Failed to load linked notes:", err)
    }
  }, [storage, imageId])

  const loadAvailableNotes = useCallback(async () => {
    if (!storage || !imageId) return
    try {
      const allNotes = await storage.getAllImages()

      const currentNote = allNotes.find((n) => n.id === imageId)
      const currentOriginalId = currentNote?.originalImageId || imageId

      // Filter out current note AND all versions of the same note (same originalImageId)
      const available = allNotes.filter((n) => {
        const noteOriginalId = n.originalImageId || n.id
        return noteOriginalId !== currentOriginalId
      })

      setAvailableNotes(available)

      // Group by originalImageId for version display
      const grouped = new Map<string, typeof allNotes>()
      for (const note of available) {
        const groupId = note.originalImageId || note.id
        if (!grouped.has(groupId)) {
          grouped.set(groupId, [])
        }
        grouped.get(groupId)!.push(note)
      }

      // Sort each group by date (newest first)
      for (const [_groupId, notes] of grouped) {
        notes.sort((a, b) => new Date(b.metadata.uploadedAt).getTime() - new Date(a.metadata.uploadedAt).getTime())
      }

      setGroupedAvailableNotes(grouped)
    } catch (err) {
      console.error("Failed to load available notes:", err)
    }
  }, [storage, imageId])

  const handleLinkNote = useCallback(
    async (targetNoteId: string) => {
      if (!storage || !imageId) return
      try {
        await storage.linkNoteToNote(imageId, targetNoteId)
        await loadLinkedNotes()
        await loadAvailableNotes()
      } catch (err) {
        console.error("Failed to link note:", err)
        alert("Failed to link note. Please try again.")
      }
    },
    [storage, imageId, loadLinkedNotes, loadAvailableNotes],
  )

  const handleUnlinkNote = useCallback(
    async (targetNoteId: string) => {
      if (!storage || !imageId) return
      try {
        await storage.unlinkNoteFromNote(imageId, targetNoteId)
        await loadLinkedNotes()
        await loadAvailableNotes()
      } catch (err) {
        console.error("Failed to unlink note:", err)
        alert("Failed to unlink note. Please try again.")
      }
    },
    [storage, imageId, loadLinkedNotes, loadAvailableNotes],
  )

  const handleExportWithLinked = useCallback(async () => {
    if (!storage || !imageId) return

    try {
      const blobs = await storage.exportNotesWithLinked(imageId)

      if (blobs.length === 1) {
        // Single note - download as single file
        const url = URL.createObjectURL(blobs[0])
        const a = document.createElement("a")
        a.href = url
        a.download = `note-${imageId}.png`
        a.click()
        URL.revokeObjectURL(url)
      } else {
        // Multiple notes - download as zip or multiple files
        blobs.forEach((blob, index) => {
          const url = URL.createObjectURL(blob)
          const a = document.createElement("a")
          a.href = url
          a.download = `note-${imageId}-${index === 0 ? "main" : `linked-${index}`}.png`
          a.click()
          URL.revokeObjectURL(url)
        })
      }
    } catch (err) {
      console.error("Failed to export with linked notes:", err)
      alert("Failed to export notes. Please try again.")
    }
  }, [storage, imageId])

  // Image dimensions for the transform dialog
  const imageDimensions = {
    width: image ? image.width : 0,
    height: image ? image.height : 0,
  }

  // Dialog function to toggle group expansion in the link dialog
  const toggleGroupInDialog = (groupId: string) => {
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

  const isViewportSwitchingRef = useRef(false)

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-muted/20">
      {/* Top toolbar */}
      <div className="flex-shrink-0 flex items-center justify-between border-b bg-background/95 px-3 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={handleUndo}
            disabled={undoStack.length === 0 && transformUndoStack.length === 0}
            className="h-7 gap-1"
          >
            <Undo className="h-3 w-3" />
            <span className="text-xs">Undo</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={handleRedo}
            disabled={redoStack.length === 0 && transformRedoStack.length === 0}
            className="h-7 gap-1"
          >
            <Redo className="h-3 w-3" />
            <span className="text-xs">Redo</span>
          </Button>
        </div>

        <Separator orientation="vertical" className="h-6" />

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant={viewportLayout === "1x1" ? "default" : "ghost"}
            onClick={() => {
              if (viewportLayout === "1x2") {
                handleSwitchTo1x1()
              }
            }}
            className="h-7 w-7 p-0"
            title="Single viewport"
          >
            FL
          </Button>
          <Button
            size="sm"
            variant={viewportLayout === "1x2" ? "default" : "ghost"}
            onClick={() => setViewportLayout("1x2")}
            className="h-7 w-7 p-0"
            title="Side by side comparison"
          >
            LR
          </Button>
          {viewportLayout === "1x2" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleSwapViewports}
              className="h-7 w-7 p-0"
              title="Swap viewports"
            >
              <ArrowLeftRight className="h-3 w-3" />
            </Button>
          )}
        </div>

        <Separator orientation="vertical" className="h-6" />

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setScale((prev) => Math.max(0.1, prev - 0.2))}
            className="h-7 w-7 p-0"
          >
            <ZoomOut className="h-3 w-3" />
          </Button>
          <span className="min-w-[45px] text-center text-xs font-medium">{Math.round(scale * 100)}%</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setScale((prev) => Math.min(5, prev + 0.2))}
            className="h-7 w-7 p-0"
          >
            <ZoomIn className="h-3 w-3" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setScale(1)
              setOffset({ x: 0, y: 0 })
            }}
            className="h-7 gap-1"
          >
            <span className="text-xs">Reset</span>
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={handleOpenTransform}
            disabled={hasAnnotations && !isTransformMode}
            className="h-7 gap-1"
            title={
              isTransformMode
                ? "Cancel transform"
                : hasAnnotations
                  ? "Transform disabled after drawing"
                  : "Rotate, flip, or adjust dimensions"
            }
          >
            {isTransformMode ? <XCircle className="h-3 w-3" /> : <Settings2 className="h-3 w-3" />}
            {/* <span className="text-xs">{isTransformMode ? "Cancel" : "Transform"}</span> */}
          </Button>

          {/* <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowLinkDialog(true)}
            className="h-7 gap-1"
            title="Link to other notes"
          >
            <Link className="h-3 w-3" />
            {linkedNotes.length > 0 && <span className="text-xs">({linkedNotes.length})</span>}
          </Button> */}

          {viewports.find(vp => vp.id === activeViewportId)?.hasUnsavedChanges && (
            <Button
              size="sm"
              variant="ghost" // Changed from "default" to "ghost" to match other toolbar icons
              onClick={handleSaveVersion}
              disabled={isSaving}
              className="h-7"
              title={isSaving ? "Saving..." : "Save this version"}
            >
              {isSaving ? (
                <span className="h-3 w-3 animate-spin border-t-2 border-current border-solid rounded-full"></span>
              ) : (
                <Save className="h-3 w-3" />
              )}
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            onClick={() => setIsToolbarVisible(!isToolbarVisible)}
            title={isToolbarVisible ? "Hide toolbar" : "Show toolbar"}
          >
            {isToolbarVisible ? (
              <Pencil className="h-4 w-4 text-black" />
            ) : (
              <Pencil className="h-4 w-4 text-gray-700" />
            )}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="More Options">
                <CircleEllipsis className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-48">
              <Button
                size="sm"
                variant="ghost"
                disabled={annotations.length === 0}
                onClick={handleClearAll}
                className="w-full justify-start gap-2 h-9 text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="text-xs">Clear All</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={handleExport} className="w-full justify-start gap-2 h-9">
                <Download className="h-3.5 w-3.5" />
                <span className="text-xs">Export This Note</span>
              </Button>
              {linkedNotes.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleExportWithLinked}
                  className="w-full justify-start gap-2 h-9"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="text-xs">Export with Linked ({linkedNotes.length + 1})</span>
                </Button>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {toggleLeftSidebar && (
            <Button
              size="sm"
              variant="ghost"
              onClick={toggleLeftSidebar}
              title={isLeftSidebarOpen ? "Hide image library" : "Show image library"}
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className={cn(
          "relative flex-1 overflow-hidden grid gap-2 p-2",
          viewportLayout === "1x1" && "grid-cols-1 grid-rows-1",
          viewportLayout === "1x2" && "grid-cols-2 grid-rows-1",
        )}
      >
        {viewports.map((viewport, index) => (
          <div
            key={viewport.id}
            className={cn(
              "relative overflow-hidden rounded-lg transition-all flex flex-col",
              // Black border when image is loaded, dashed gray when empty
              viewport.imageBlob ? "border-[0.5px] border-foreground" : "border border-dashed border-muted-foreground/30", 
              // Show active indicator only in multi-viewport mode
              viewportLayout !== "1x1" && activeViewportId === viewport.id && "ring-2 ring-primary ring-offset-2 ring-offset-background",
            )}
            onClick={() => {
              if (activeViewportId !== viewport.id) {
                const hasUnsavedAnnotations = annotations.length > 0 || currentPath.length > 0
                const hasUnsavedTransform = 
                  transformUndoStack.length > 0 || 
                  rotation !== 0 || 
                  flipH !== false || 
                  flipV !== false
                
                if (hasUnsavedAnnotations || hasUnsavedTransform) {
                  setShowUnsavedSwitchWarning(true)
                  return
                }
                
                shouldSyncFromViewportRef.current = true
                setActiveViewportId(viewport.id)
              }
            }}
          >
            {/* Viewport header - only show in multi-viewport mode */}
            {viewportLayout !== "1x1" && (
              <div className={cn(
                "flex items-center justify-between px-2 py-1 text-xs border-b",
                viewport.imageBlob ? "bg-muted/50 border-foreground/20" : "bg-muted/30 border-muted-foreground/20"
              )}>
                <div className="flex items-center gap-2">
                  <span className="font-medium">Viewport {index + 1}</span>
                  {viewport.imageName && (
                    <span className="text-muted-foreground truncate max-w-[150px]">{viewport.imageName}</span>
                  )}
                  {viewport.hasUnsavedChanges && (
                    <span className="text-amber-500 text-[10px]">Unsaved</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {activeViewportId === viewport.id && (
                    <span className="px-1.5 py-0.5 bg-primary text-primary-foreground text-[10px] rounded">Active</span>
                  )}
                </div>
              </div>
            )}
            
            {/* Viewport content */}
            <div className="relative flex-1 overflow-hidden">
              {!viewport.imageBlob ? (
                <div 
                  className="flex h-full w-full items-center justify-center text-muted-foreground cursor-pointer hover:bg-muted/20 transition-colors"
                  onClick={(e) => {
                    e.stopPropagation()
                    setActiveViewportId(viewport.id)
                    requestLoadImageToViewport(viewport.id)
                  }}
                >
                  <div className="text-center">
                    <FileImage className="mx-auto h-10 w-10 mb-3 opacity-40" />
                    <p className="text-sm font-medium">Select an image</p>
                    <p className="text-xs mt-1 text-muted-foreground/70">Click to load from library</p>
                  </div>
                </div>
              ) : activeViewportId === viewport.id ? (
                <canvas
                  ref={canvasRef}
                  className={cn(
                    "h-full w-full",
                    isPanMode || isPanning
                      ? "cursor-grab active:cursor-grabbing"
                      : tool === "select"
                        ? "cursor-pointer"
                        : "cursor-crosshair",
                  )}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  onWheel={handleWheel}
                />
              ) : (
                 <ViewportCanvas
                  viewport={viewport}
                  isActive={activeViewportId === viewport.id}
                  image={image}
                  currentColor={currentColor}
                  currentPen={currentPen}
                  canvasRef={activeViewportId === viewport.id ? canvasRef : undefined}
                  onMouseDown={activeViewportId === viewport.id ? handleMouseDown : undefined}
                  onMouseMove={activeViewportId === viewport.id ? handleMouseMove : undefined}
                  onMouseUp={activeViewportId === viewport.id ? handleMouseUp : undefined}
                  onWheel={activeViewportId === viewport.id ? handleWheel : undefined}
                  isPanMode={isPanMode}
                  isPanning={isPanning}
                  tool={tool}
                />
              )}
              
              {/* Viewport controls overlay */}
              {viewport.imageBlob && (
                <div className="absolute top-2 right-2 flex gap-1">
                  {/* <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 px-2 text-[10px] opacity-80 hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation()
                      setActiveViewportId(viewport.id)
                      requestLoadImageToViewport(viewport.id)
                    }}
                    title="Replace image"
                  >
                    Replace
                  </Button> */}
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 w-6 p-0 opacity-80 hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (viewport.hasUnsavedChanges) {
                        setPendingViewportId(viewport.id)
                        setShowReplaceWarning(true)
                      } else {
                        setViewports((prev) =>
                          prev.map((vp) =>
                            vp.id === viewport.id
                              ? {
                                  ...vp,
                                  imageId: null,
                                  imageBlob: null,
                                  imageName: null,
                                  annotations: [],
                                  undoStack: [],
                                  redoStack: [],
                                  hasUnsavedChanges: false,
                                }
                              : vp,
                          ),
                        )
                      }
                    }}
                    title="Clear viewport"
                  >
                    <XCircle className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        ))}

        {textPosition && (
          <div
            className="absolute rounded-lg border bg-card p-2 shadow-lg"
            style={{
              left: textPosition.x + 10,
              top: textPosition.y + 10,
            }}
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleTextSubmit()
                if (e.key === "Escape") {
                  setTextPosition(null)
                  setTextInput("")
                }
              }}
              placeholder="Enter text..."
              className="mb-1.5 w-44 rounded border border-input bg-background px-2 py-1 text-xs"
              autoFocus
            />
            <div className="flex gap-1.5">
              <Button size="sm" onClick={handleTextSubmit} className="h-6 text-xs">
                Add
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setTextPosition(null)
                  setTextInput("")
                }}
                className="h-6 text-xs"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {isToolbarVisible && !isTransformMode && (
          <>
            {isDraggingToolbar && toolbarDistanceFromEdge > 150 && (
              <div
                className="absolute z-40 flex items-center justify-center rounded-full bg-card border shadow-lg h-12 w-12 transition-opacity"
                style={{
                  transform: `translate(${toolbarDragOffset.x}px, ${toolbarDragOffset.y}px)`,
                  left:
                    toolbarPosition === "bottom" || toolbarPosition === "top"
                      ? "50%"
                      : toolbarPosition === "left"
                        ? "1rem"
                        : "auto",
                  right: toolbarPosition === "right" ? "1rem" : "auto",
                  top:
                    toolbarPosition === "left" || toolbarPosition === "right"
                      ? "50%"
                      : toolbarPosition === "top"
                        ? "1rem"
                        : "auto",
                  bottom: toolbarPosition === "bottom" ? "1rem" : "auto",
                  marginLeft: toolbarPosition === "bottom" || toolbarPosition === "top" ? "-1.5rem" : 0,
                  marginTop: toolbarPosition === "left" || toolbarPosition === "right" ? "-1.5rem" : 0,
                }}
              >
                <Pencil className="h-5 w-5 text-muted-foreground" />
              </div>
            )}

            <div
              ref={toolbarRef}
              onMouseDown={handleToolbarMouseDown}
              className={cn(
                "absolute z-40 flex items-center gap-0.5 rounded-lg border bg-card p-1 shadow-lg cursor-grab active:cursor-grabbing",
                isDraggingToolbar && toolbarDistanceFromEdge > 150 && "opacity-0 pointer-events-none",
                !isDraggingToolbar && "transition-all",
                toolbarPosition === "bottom" && "bottom-4 left-1/2 -translate-x-1/2 flex-row",
                toolbarPosition === "top" && "top-4 left-1/2 -translate-x-1/2 flex-row",
                toolbarPosition === "left" && "left-4 top-1/2 -translate-y-1/2 flex-col",
                toolbarPosition === "right" && "right-4 top-1/2 -translate-y-1/2 flex-col",
              )}
              style={
                isDraggingToolbar
                  ? {
                      transform: `translate(${toolbarDragOffset.x}px, ${toolbarDragOffset.y}px)`,
                    }
                  : undefined
              }
            >
              <div
                className={cn(
                  "flex items-center justify-center transition-opacity cursor-grab active:cursor-grabbing",
                  toolbarPosition === "bottom" || toolbarPosition === "top" ? "px-1" : "py-1",
                  showDragHint && "animate-pulse",
                )}
                title="Drag to reposition toolbar"
              >
                <GripVertical
                  className={cn(
                    "text-muted-foreground",
                    toolbarPosition === "bottom" || toolbarPosition === "top" ? "h-4 w-3" : "h-3 w-4 rotate-90",
                  )}
                />
              </div>

              <Separator
                orientation={toolbarPosition === "bottom" || toolbarPosition === "top" ? "vertical" : "horizontal"}
                className={toolbarPosition === "bottom" || toolbarPosition === "top" ? "mx-0.5 h-5" : "my-0.5 w-5"}
              />

              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    size="sm"
                    variant={tool === "pencil" && selectedPenId === "pen" ? "secondary" : "ghost"}
                    onClick={() => {
                      setTool("pencil")
                      setSelectedPenId("pen")
                    }}
                    className={cn(
                      "h-8 w-8 p-0 relative",
                      tool === "pencil" &&
                        selectedPenId === "pen" &&
                        "after:absolute after:bottom-0 after:left-1/2 after:-translate-x-1/2 after:w-5 after:h-0.5 after:bg-foreground after:rounded-full",
                    )}
                    title="Pen"
                  >
                    <Pencil className={tool === "pencil" && selectedPenId === "pen" ? "h-4 w-4" : "h-3.5 w-3.5"} />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-48" align="center">
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="pen-size" className="text-xs">
                        Pen Size: {penSize.toFixed(1)}px
                      </Label>
                      <Slider
                        id="pen-size"
                        min={1}
                        max={20}
                        step={0.5}
                        value={[penSize]}
                        onValueChange={([value]) => setPenSize(value)}
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>

              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    size="sm"
                    variant={tool === "highlighter" ? "secondary" : "ghost"}
                    onClick={() => {
                      setTool("highlighter")
                      setSelectedPenId("highlighter")
                    }}
                    className={cn(
                      "h-8 w-8 p-0 relative",
                      tool === "highlighter" &&
                        "after:absolute after:bottom-0 after:left-1/2 after:-translate-x-1/2 after:w-5 after:h-0.5 after:bg-foreground after:rounded-full",
                    )}
                    title="Highlighter"
                  >
                    <Highlighter className={tool === "highlighter" ? "h-4 w-4" : "h-3.5 w-3.5"} />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-48" align="center">
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="highlighter-size" className="text-xs">
                        Highlighter Size: {highlighterSize.toFixed(1)}px
                      </Label>
                      <Slider
                        id="highlighter-size"
                        min={5}
                        max={50}
                        step={0.5}
                        value={[highlighterSize]}
                        onValueChange={([value]) => setHighlighterSize(value)}
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>

              <Button
                size="sm"
                variant={
                  tool === "pencil" && selectedPenId !== "pen" && selectedPenId !== "highlighter"
                    ? "secondary"
                    : "ghost"
                }
                onClick={() => setShowCustomPenDialog(true)}
                className={cn(
                  "h-8 w-8 p-0 relative",
                  tool === "pencil" &&
                    selectedPenId !== "pen" &&
                    selectedPenId !== "highlighter" &&
                    "after:absolute after:bottom-0 after:left-1/2 after:-translate-x-1/2 after:w-5 after:h-0.5 after:bg-foreground after:rounded-full",
                )}
                title="Custom Pens"
              >
                <PenTool
                  className={
                    tool === "pencil" && selectedPenId !== "pen" && selectedPenId !== "highlighter"
                      ? "h-4 w-4"
                      : "h-3.5 w-3.5"
                  }
                />
              </Button>

              <Separator
                orientation={toolbarPosition === "bottom" || toolbarPosition === "top" ? "vertical" : "horizontal"}
                className={toolbarPosition === "bottom" || toolbarPosition === "top" ? "mx-0.5 h-5" : "my-0.5 w-5"}
              />

              <Button
                size="sm"
                variant={tool === "eraser" ? "secondary" : "ghost"}
                onClick={() => setTool("eraser")}
                className={cn(
                  "h-8 w-8 p-0 relative",
                  tool === "eraser" &&
                    "after:absolute after:bottom-0 after:left-1/2 after:-translate-x-1/2 after:w-5 after:h-0.5 after:bg-foreground after:rounded-full",
                )}
                title="Eraser"
              >
                <Eraser className={tool === "eraser" ? "h-4 w-4" : "h-3.5 w-3.5"} />
              </Button>

              <Separator
                orientation={toolbarPosition === "bottom" || toolbarPosition === "top" ? "vertical" : "horizontal"}
                className={toolbarPosition === "bottom" || toolbarPosition === "top" ? "mx-0.5 h-5" : "my-0.5 w-5"}
              />

              <Popover>
                <PopoverTrigger asChild>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 relative" title="Color Palette">
                    <Palette className="h-3 w-3" />
                    <div
                      className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-card"
                      style={{ backgroundColor: currentColor }}
                    />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-2" align="center">
                  <div className="grid grid-cols-5 gap-1.5">
                    {colors.map((c) => (
                      <button
                        key={c}
                        className={cn(
                          "h-7 w-7 rounded-md border-2 transition-all hover:scale-110",
                          currentColor === c ? "border-foreground ring-2 ring-foreground/20" : "border-border",
                        )}
                        style={{ backgroundColor: c }}
                        onClick={() => setCurrentColor(c)}
                        title={c}
                      />
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              <Separator
                orientation={toolbarPosition === "bottom" || toolbarPosition === "top" ? "vertical" : "horizontal"}
                className={toolbarPosition === "bottom" || toolbarPosition === "top" ? "mx-0.5 h-5" : "my-0.5 w-5"}
              />

              <DropdownMenu open={showMoreTools} onOpenChange={setShowMoreTools}>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="More Tools">
                    <MoreVertical className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" className="w-36">
                  <Button
                    size="sm"
                    variant={"ghost"}
                    onClick={() => {
                      setShowMoreTools(false)
                    }}
                    className="w-full justify-start gap-2 h-9"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span className="text-xs">More tools later</span>
                  </Button>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        )}

        {isTransformMode && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10">
            <div className="flex items-center gap-1 rounded-lg bg-background/95 backdrop-blur-sm p-2 shadow-lg">
              <Button size="sm" variant="ghost" onClick={handleRotateLeft} className="h-8 w-8 p-0" title="Rotate Left">
                <RotateCcw className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={handleRotateRight}
                className="h-8 w-8 p-0"
                title="Rotate Right"
              >
                <RotateCw className="h-4 w-4" />
              </Button>
              <Separator orientation="vertical" className="h-6 mx-1" />
              <Button size="sm" variant="ghost" onClick={handleFlipH} className="h-8 w-8 p-0" title="Flip Horizontal">
                <FlipHorizontal className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={handleFlipV} className="h-8 w-8 p-0" title="Flip Vertical">
                <FlipVertical className="h-4 w-4" />
              </Button>
              <Separator orientation="vertical" className="h-6 mx-1" />
              <Button
                size="sm"
                variant="ghost"
                onClick={handleApplyTransform}
                disabled={isTransforming}
                className="h-8 w-8 p-0"
                title="Done"
              >
                {isTransforming ? (
                  <span className="h-3 w-3 animate-spin border-t-2 border-foreground border-solid rounded-full"></span>
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="border-t bg-muted/50 px-3 py-1 flex-shrink-0">
        <p className="text-center text-[10px] text-muted-foreground">
          <strong>Note:</strong> This is an annotation tool only. Not for medical diagnosis.
        </p>
      </div>

      <Dialog open={showLinkDialog} onOpenChange={setShowLinkDialog}>
        <DialogContent className="sm:max-w-[600px] max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>Link Notes</DialogTitle>
            <DialogDescription>
              Connect this note to other related notes. Linked notes can be exported together.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 overflow-y-auto max-h-[60vh]">
            {linkedNotes.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Linked Notes ({linkedNotes.length})</label>
                <div className="space-y-2">
                  {linkedNotes.map((note) => (
                    <div
                      key={note.id}
                      className="flex items-center justify-between rounded-lg border bg-emerald-500/5 border-emerald-500/20 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <FileImage className="h-4 w-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        <span className="text-sm truncate">{note.name}</span>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleUnlinkNote(note.id)}
                        className="h-7 text-destructive hover:bg-destructive/10 flex-shrink-0"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {Array.from(groupedAvailableNotes.entries()).length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Browse Notes ({Array.from(groupedAvailableNotes.entries()).length})
                </label>
                <div className="space-y-2">
                  {Array.from(groupedAvailableNotes.entries()).map(([groupId, versions]) => {
                    const latestNote = versions[0]
                    const hasMultipleVersions = versions.length > 1
                    const isExpanded = expandedGroups.has(groupId)
                    const linkedIds = linkedNotes.map((n) => n.id)
                    const isLatestLinked = linkedIds.includes(latestNote.id)

                    return (
                      <div key={groupId}>
                        {/* Latest version card */}
                        <Card
                          className={`transition-all ${
                            isLatestLinked
                              ? "border-emerald-500/50 bg-emerald-500/5"
                              : "hover:border-primary/50 hover:shadow-sm"
                          }`}
                        >
                          <div className="p-2">
                            <div className="flex items-start gap-2">
                              <div className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-primary/10">
                                <FileImage className="h-4 w-4 text-primary" />
                                {hasMultipleVersions && (
                                  <div className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
                                    {versions.length}
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-sm font-medium leading-tight">
                                    {latestNote.metadata.fileName}
                                  </p>
                                  {hasMultipleVersions && (
                                    <span className="flex-shrink-0 px-1.5 py-0.5 text-[10px] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded">
                                      Latest
                                    </span>
                                  )}
                                </div>
                                {latestNote.metadata.patientIdentifier && (
                                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                                    ID: {latestNote.metadata.patientIdentifier}
                                  </p>
                                )}
                                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                  <span className="flex items-center gap-1">
                                    <Calendar className="h-3 w-3" />
                                    {new Date(latestNote.metadata.uploadedAt).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>

                              <div className="flex flex-shrink-0 items-center gap-1">
                                {hasMultipleVersions && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 w-7 p-0"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      toggleGroupInDialog(groupId)
                                    }}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant={isLatestLinked ? "ghost" : "outline"}
                                  onClick={() =>
                                    isLatestLinked ? handleUnlinkNote(latestNote.id) : handleLinkNote(latestNote.id)
                                  }
                                  className={`h-7 px-2 text-xs ${
                                    isLatestLinked
                                      ? "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                                      : ""
                                  }`}
                                >
                                  {isLatestLinked ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3 mr-1" />
                                      Linked
                                    </>
                                  ) : (
                                    <>
                                      <Link className="h-3 w-3 mr-1" />
                                      Link
                                    </>
                                  )}
                                </Button>
                              </div>
                            </div>
                          </div>
                        </Card>

                        {/* Older versions */}
                        {isExpanded && hasMultipleVersions && (
                          <div className="ml-6 mt-1 space-y-1 border-l-2 border-muted pl-3">
                            {versions.slice(1).map((version, index) => {
                              const isVersionLinked = linkedIds.includes(version.id)
                              return (
                                <Card
                                  key={version.id}
                                  className={`transition-all ${
                                    isVersionLinked
                                      ? "border-emerald-500/50 bg-emerald-500/5"
                                      : "bg-muted/30 hover:shadow-sm"
                                  }`}
                                >
                                  <div className="p-1.5">
                                    <div className="flex items-start gap-2">
                                      <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-muted">
                                        <FileImage className="h-3 w-3 text-muted-foreground" />
                                      </div>

                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <p className="truncate text-[11px] font-medium leading-tight">
                                          Version {versions.length - index - 1}
                                        </p>
                                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                                          <span className="flex items-center gap-0.5">
                                            <Calendar className="h-2.5 w-2.5" />
                                            {new Date(version.metadata.uploadedAt).toLocaleDateString()}
                                          </span>
                                        </div>
                                      </div>

                                      <Button
                                        size="sm"
                                        variant={isVersionLinked ? "ghost" : "outline"}
                                        onClick={() =>
                                          isVersionLinked ? handleUnlinkNote(version.id) : handleLinkNote(version.id)
                                        }
                                        className={`h-6 px-2 text-[10px] flex-shrink-0 ${
                                          isVersionLinked
                                            ? "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                                            : ""
                                        }`}
                                      >
                                        {isVersionLinked ? (
                                          <>
                                            <CheckCircle2 className="h-2.5 w-2.5 mr-0.5" />
                                            Linked
                                          </>
                                        ) : (
                                          <>
                                            <Link className="h-2.5 w-2.5 mr-0.5" />
                                            Link
                                          </>
                                        )}
                                      </Button>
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

            {Array.from(groupedAvailableNotes.entries()).length === 0 && (
              <div className="py-8 text-center text-sm text-muted-foreground">No other notes available to link.</div>
            )}
          </div>

          <DialogFooter>
            <Button onClick={() => setShowLinkDialog(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showCustomPenDialog} onOpenChange={setShowCustomPenDialog}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Custom Pens</DialogTitle>
            <DialogDescription>Select a custom pen or create a new one with your preferred settings</DialogDescription>
          </DialogHeader>

          {!showPenCustomizer ? (
            <div className="space-y-4">
              {/* List of saved custom pens */}
              {customPens.length > 0 && (
                <div className="space-y-2">
                  <Label>Saved Custom Pens</Label>
                  <div className="grid gap-2">
                    {customPens.map((pen) => (
                      <Card
                        key={pen.id}
                        className={cn(
                          "p-3 cursor-pointer transition-colors hover:bg-accent",
                          selectedPenId === pen.id && "bg-accent border-primary",
                        )}
                        onClick={() => {
                          setSelectedPenId(pen.id)
                          setTool("pencil")
                          setShowCustomPenDialog(false)
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <h4 className="font-medium">{pen.name}</h4>
                            <p className="text-xs text-muted-foreground mt-1">
                              Size: {pen.size} • Thinning: {pen.thinning.toFixed(2)} • Smoothing:{" "}
                              {pen.smoothing.toFixed(2)}
                            </p>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation()
                                setEditingPen(pen)
                                setShowPenCustomizer(true)
                              }}
                              className="h-8 w-8 p-0"
                            >
                              <Settings2 className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDeleteCustomPen(pen.id) // Call the handler to set deletePenId
                              }}
                              className="h-8 w-8 p-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* Default pens for reference */}
              {/* <div className="space-y-2">
                  <Label>Default Pens</Label>
                  <div className="grid gap-2">
                    {defaultPens.map((pen) => (
                      <Card
                        key={pen.id}
                        className={cn(
                          "p-3 cursor-pointer transition-colors hover:bg-accent",
                          selectedPenId === pen.id && "bg-accent border-primary",
                        )}
                        onClick={() => {
                          setSelectedPenId(pen.id)
                          setTool("pencil")
                          setShowCustomPenDialog(false)
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-medium">{pen.name}</h4>
                            <p className="text-xs text-muted-foreground mt-1">
                              Size: {pen.id === "pen" ? penSize : highlighterSize} • Thinning: {pen.thinning.toFixed(2)}{" "}
                              • Smoothing: {pen.smoothing.toFixed(2)}
                            </p>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div> */}

              <Button
                onClick={() => {
                  setEditingPen({
                    id: `custom-${Date.now()}`,
                    name: "New Custom Pen",
                    size: 4,
                    thinning: 0.5,
                    smoothing: 0.5,
                    streamline: 0.5,
                    easing: "linear",
                    taperStart: 0,
                    taperEnd: 0,
                    capStart: true,
                    capEnd: true,
                    simulatePressure: true,
                  })
                  setShowPenCustomizer(true)
                }}
                className="w-full"
              >
                <PenTool className="h-4 w-4 mr-2" />
                Create New Custom Pen
              </Button>
            </div>
          ) : (
            <PenCustomizer
              pen={editingPen!}
              onSave={handleSaveCustomPen}
              onCancel={() => {
                setShowPenCustomizer(false)
                setEditingPen(null)
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletePenId} onOpenChange={() => setDeletePenId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Custom Pen</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this custom pen? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletePenId) {
                  setCustomPens((prev) => prev.filter((p) => p.id !== deletePenId))
                  if (selectedPenId === deletePenId) {
                    setSelectedPenId("pen")
                  }
                  setDeletePenId(null)
                }
              }}
              className="bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Replace image warning dialog */}
      <AlertDialog open={showReplaceWarning} onOpenChange={setShowReplaceWarning}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved annotations. Would you like to save them as a new version before continuing?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-1">
            <AlertDialogCancel onClick={handleReplaceCancel}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleReplaceConfirm}
              className="bg-destructive hover:bg-destructive/90"
            >
              Discard
            </AlertDialogAction>
            <AlertDialogAction onClick={handleReplaceSaveAndContinue}>
              Save & Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Choose viewport to keep dialog */}
      <Dialog open={showCloseViewportDialog} onOpenChange={setShowCloseViewportDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Choose Viewport to Keep</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Both viewports have images. Select which one to keep.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3 py-4">
            <button
              className="flex-1 group relative rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-primary hover:bg-accent/50 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
              onClick={() => handleKeepViewport("viewport-0")}
            >
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-md bg-muted">
                  <FileImage className="h-6 w-6 text-muted-foreground" />
                </div>
                <span className="text-sm font-medium">Left</span>
                <span className="text-xs text-muted-foreground truncate max-w-[120px] text-center">
                  {viewports.find((vp) => vp.id === "viewport-0")?.imageName || "Image 1"}
                </span>
                {viewports.find((vp) => vp.id === "viewport-0")?.hasUnsavedChanges && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    Unsaved
                  </span>
                )}
              </div>
            </button>
            <button
              className="flex-1 group relative rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-primary hover:bg-accent/50 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
              onClick={() => handleKeepViewport("viewport-1")}
            >
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-md bg-muted">
                  <FileImage className="h-6 w-6 text-muted-foreground" />
                </div>
                <span className="text-sm font-medium">Right</span>
                <span className="text-xs text-muted-foreground truncate max-w-[120px] text-center">
                  {viewports.find((vp) => vp.id === "viewport-1")?.imageName || "Image 2"}
                </span>
                {viewports.find((vp) => vp.id === "viewport-1")?.hasUnsavedChanges && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    Unsaved
                  </span>
                )}
              </div>
            </button>
          </div>
          <DialogFooter className="sm:justify-center">
            <Button 
              variant="ghost" 
              size="sm"
              onClick={() => setShowCloseViewportDialog(false)}
              className="text-muted-foreground"
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unsaved changes warning when closing viewport */}
      <AlertDialog open={showCloseUnsavedWarning} onOpenChange={setShowCloseUnsavedWarning}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              The viewport you're closing has unsaved annotations. These changes will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel 
              onClick={handleCancelCloseUnsaved}
              className="mt-0"
            >
              Back
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmCloseUnsaved}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Discard & Close
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      {/* Swap warning dialog */}
      <AlertDialog open={showSwapWarning} onOpenChange={setShowSwapWarning}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">Cannot Swap Viewports</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              {(() => {
                const v0Unsaved = viewports.find(vp => vp.id === "viewport-0")?.hasUnsavedChanges
                const v1Unsaved = viewports.find(vp => vp.id === "viewport-1")?.hasUnsavedChanges
                
                if (v0Unsaved && v1Unsaved) {
                  return "Both viewports have unsaved changes. Please save each viewport before swapping."
                } else if (v0Unsaved) {
                  return "The left viewport has unsaved changes. Please save before swapping."
                } else {
                  return "The right viewport has unsaved changes. Please save before swapping."
                }
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>OK</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Block viewport switch warning */}
      <AlertDialog open={showUnsavedSwitchWarning} onOpenChange={setShowUnsavedSwitchWarning}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              You have unsaved annotations or transformations on this viewport. Please save your changes before switching to another viewport.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>OK</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
    </div>
  )
}

function PenCustomizer({
  pen,
  onSave,
  onCancel,
}: {
  pen: PenConfig
  onSave: (pen: PenConfig) => void
  onCancel: () => void
}) {
  const [config, setConfig] = useState<PenConfig>(pen)

  return (
    <div className="space-y-4 py-4">
      <div className="space-y-2">
        <Label htmlFor="pen-name">Pen Name</Label>
        <Input
          id="pen-name"
          value={config.name}
          onChange={(e) => setConfig({ ...config, name: e.target.value })}
          placeholder="My Custom Pen"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="size">Size: {config.size.toFixed(1)}</Label>
        <Slider
          id="size"
          min={1}
          max={50}
          step={0.5}
          value={[config.size]}
          onValueChange={([value]) => setConfig({ ...config, size: value })}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="thinning">Thinning: {config.thinning.toFixed(2)}</Label>
        <Slider
          id="thinning"
          min={-1}
          max={1}
          step={0.05}
          value={[config.thinning]}
          onValueChange={([value]) => setConfig({ ...config, thinning: value })}
        />
        <p className="text-xs text-muted-foreground">
          Controls pressure variation. Negative = thicker with pressure, Positive = thinner
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="smoothing">Smoothing: {config.smoothing.toFixed(2)}</Label>
        <Slider
          id="smoothing"
          min={0}
          max={1}
          step={0.05}
          value={[config.smoothing]}
          onValueChange={([value]) => setConfig({ ...config, smoothing: value })}
        />
        <p className="text-xs text-muted-foreground">How much to smooth the stroke path</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="streamline">Streamline: {config.streamline.toFixed(2)}</Label>
        <Slider
          id="streamline"
          min={0}
          max={1}
          step={0.05}
          value={[config.streamline]}
          onValueChange={([value]) => setConfig({ ...config, streamline: value })}
        />
        <p className="text-xs text-muted-foreground">How much to smooth the input path</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="easing">Easing Function</Label>
        <select
          id="easing"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          value={config.easing}
          onChange={(e) => setConfig({ ...config, easing: e.target.value })}
        >
          <option value="linear">Linear</option>
          <option value="easeInQuad">Ease In Quad</option>
          <option value="easeOutQuad">Ease Out Quad</option>
          <option value="easeInOutQuad">Ease In-Out Quad</option>
          <option value="easeInCubic">Ease In Cubic</option>
          <option value="easeOutCubic">Ease Out Cubic</option>
          <option value="easeInOutCubic">Ease In-Out Cubic</option>
          <option value="easeInSine">Ease In Sine</option>
          <option value="easeOutSine">Ease Out Sine</option>
          <option value="easeInOutSine">Ease In-Out Sine</option>
        </select>
        <p className="text-xs text-muted-foreground">Pressure curve behavior</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="taper-start">Taper Start: {config.taperStart.toFixed(0)}</Label>
        <Slider
          id="taper-start"
          min={0}
          max={100}
          step={1}
          value={[config.taperStart]}
          onValueChange={([value]) => setConfig({ ...config, taperStart: value })}
        />
        <p className="text-xs text-muted-foreground">Gradually taper the stroke at the start</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="taper-end">Taper End: {config.taperEnd.toFixed(0)}</Label>
        <Slider
          id="taper-end"
          min={0}
          max={100}
          step={1}
          value={[config.taperEnd]}
          onValueChange={([value]) => setConfig({ ...config, taperEnd: value })}
        />
        <p className="text-xs text-muted-foreground">Gradually taper the stroke at the end</p>
      </div>

      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={config.capStart}
            onChange={(e) => setConfig({ ...config, capStart: e.target.checked })}
            className="rounded"
          />
          <span className="text-sm">Cap Start</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={config.capEnd}
            onChange={(e) => setConfig({ ...config, capEnd: e.target.checked })}
            className="rounded"
          />
          <span className="text-sm">Cap End</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={config.simulatePressure}
            onChange={(e) => setConfig({ ...config, simulatePressure: e.target.checked })}
            className="rounded"
          />
          <span className="text-sm">Simulate Pressure</span>
        </label>
      </div>

      <div className="flex gap-2 pt-4">
        <Button onClick={() => onSave(config)} className="flex-1">
          <Save className="h-4 w-4 mr-2" />
          Save Pen
        </Button>
        <Button variant="outline" onClick={onCancel} className="flex-1 bg-transparent">
          Cancel
        </Button>
      </div>
    </div>
  )
}

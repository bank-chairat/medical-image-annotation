// Offline-first encrypted storage using IndexedDB
// All medical images and annotations stored encrypted on-device

import { MedicalDataEncryption } from "./crypto"

export interface MedicalImage {
  id: string
  encryptedData: ArrayBuffer
  iv: Uint8Array
  metadata: {
    fileName: string
    fileSize: number
    mimeType: string
    uploadedAt: string
    patientIdentifier?: string // Optional anonymized identifier
    isBlankNote?: boolean // True if this is a blank canvas note
    noteColor?: string // Background color for blank notes
    rotation?: number // 0, 90, 180, 270 degrees
    flipH?: boolean // Horizontal flip
    flipV?: boolean // Vertical flip
  }
  annotations: Annotation[]
  auditLog: AuditEntry[]
  versions?: ImageVersion[]
  originalImageId?: string // Points to the first version
  parentVersionId?: string // The immediate parent this version was created from
  linkedNoteIds?: string[] // IDs of notes linked to this image
}

export interface Annotation {
  id: string
  type: "arrow" | "circle" | "rectangle" | "freehand" | "text" | "measurement"
  data: {
    points?: number[]
    text?: string
    color?: string
    strokeWidth?: number
  }
  createdAt: string
  createdBy?: string
}

export interface AuditEntry {
  id: string
  action: "upload" | "annotate" | "view" | "export" | "delete" | "rename" | "create"
  timestamp: string
  details: string
  hash: string // Hash of entry for tamper detection
}

export interface ImageVersion {
  id: string
  timestamp: string
  description: string
  encryptedData: ArrayBuffer
  iv: Uint8Array
  annotations: Annotation[]
}

export interface Note {
  id: string
  content: string
  createdAt: string
  updatedAt: string
  linkedImageIds: string[] // Images this note is linked to
  isPinned?: boolean // Optional pinning for important notes
}

export class MedicalStorage {
  private dbName = "MedicalAnnotationDB"
  private version = 2 // Incremented version for schema upgrade
  private db: IDBDatabase | null = null
  private encryptionKey: CryptoKey | null = null
  private readonly IMAGES_STORE = "images"
  private readonly KEYS_STORE = "keys"
  private readonly NOTES_STORE = "notes"

  async initialize(): Promise<void> {
    // Open or create IndexedDB
    this.db = await this.openDatabase()

    // Load or generate encryption key
    await this.initializeEncryptionKey()
  }

  private openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.version)

      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result)

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result

        // Store for encrypted images
        if (!db.objectStoreNames.contains(this.IMAGES_STORE)) {
          const imageStore = db.createObjectStore(this.IMAGES_STORE, { keyPath: "id" })
          imageStore.createIndex("uploadedAt", "metadata.uploadedAt")
        }

        // Store for encryption key
        if (!db.objectStoreNames.contains(this.KEYS_STORE)) {
          db.createObjectStore(this.KEYS_STORE, { keyPath: "id" })
        }

        if (!db.objectStoreNames.contains(this.NOTES_STORE)) {
          const notesStore = db.createObjectStore(this.NOTES_STORE, { keyPath: "id" })
          notesStore.createIndex("createdAt", "createdAt")
          notesStore.createIndex("isPinned", "isPinned")
        }
      }
    })
  }

  private async initializeEncryptionKey(): Promise<void> {
    if (!this.db) throw new Error("Database not initialized")

    const transaction = this.db.transaction([this.KEYS_STORE], "readwrite")
    const store = transaction.objectStore(this.KEYS_STORE)
    const keyRecord = await this.getFromStore(store, "master-key")

    if (keyRecord) {
      // Load existing key
      this.encryptionKey = await MedicalDataEncryption.importKey(keyRecord.keyData)
    } else {
      // Generate new key
      this.encryptionKey = await MedicalDataEncryption.generateKey()
      const exportedKey = await MedicalDataEncryption.exportKey(this.encryptionKey)
      await this.putToStore(store, { id: "master-key", keyData: exportedKey })
    }
  }

  async storeImage(
    imageFile: File,
    patientIdentifier?: string,
    isBlankNote?: boolean,
    noteColor?: string,
    rotation?: number,
    flipH?: boolean,
    flipV?: boolean,
  ): Promise<string> {
    if (!this.db || !this.encryptionKey) throw new Error("Storage not initialized")

    // Read image file
    const arrayBuffer = await imageFile.arrayBuffer()

    // Encrypt image data
    const { encrypted, iv } = await MedicalDataEncryption.encrypt(arrayBuffer, this.encryptionKey)

    const imageId = crypto.randomUUID()
    const now = new Date().toISOString()

    // Create audit entry
    const auditEntry: AuditEntry = {
      id: crypto.randomUUID(),
      action: "upload",
      timestamp: now,
      details: `Image uploaded: ${imageFile.name} (${imageFile.size} bytes)`,
      hash: await MedicalDataEncryption.hashForAudit(`${imageId}-${now}-upload`),
    }

    const medicalImage: MedicalImage = {
      id: imageId,
      encryptedData: encrypted,
      iv: iv,
      metadata: {
        fileName: imageFile.name,
        fileSize: imageFile.size,
        mimeType: imageFile.type,
        uploadedAt: now,
        patientIdentifier,
        isBlankNote,
        noteColor,
        rotation,
        flipH,
        flipV,
      },
      annotations: [],
      auditLog: [auditEntry],
      versions: [],
      originalImageId: imageId,
    }

    // Store encrypted image
    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    await this.putToStore(store, medicalImage)

    return imageId
  }

  async getImage(
    imageId: string,
  ): Promise<{ blob: Blob; metadata: MedicalImage["metadata"]; annotations: Annotation[] } | null> {
    if (!this.db || !this.encryptionKey) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage | undefined

    if (!medicalImage) return null

    // Log view action
    await this.addAuditEntry(imageId, "view", "Image viewed")

    // Decrypt image data
    const decrypted = await MedicalDataEncryption.decrypt(
      medicalImage.encryptedData,
      medicalImage.iv,
      this.encryptionKey,
    )

    const blob = new Blob([decrypted], { type: medicalImage.metadata.mimeType })

    return {
      blob,
      metadata: medicalImage.metadata,
      annotations: medicalImage.annotations,
    }
  }

  async getAllImages(): Promise<
    Array<{
      id: string
      metadata: MedicalImage["metadata"]
      originalImageId?: string
      parentVersionId?: string
      linkedNoteIds?: string[]
    }>
  > {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const images = (await this.getAllFromStore(store)) as MedicalImage[]

    return images.map((img) => ({
      id: img.id,
      metadata: img.metadata,
      originalImageId: img.originalImageId,
      parentVersionId: img.parentVersionId,
      linkedNoteIds: img.linkedNoteIds,
    }))
  }

  async saveAnnotation(imageId: string, annotation: Omit<Annotation, "id" | "createdAt">): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage

    if (!medicalImage) throw new Error("Image not found")

    const newAnnotation: Annotation = {
      ...annotation,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    }

    medicalImage.annotations.push(newAnnotation)

    // Log annotation action
    const auditEntry = await this.createAuditEntry(imageId, "annotate", `${annotation.type} annotation added`)
    medicalImage.auditLog.push(auditEntry)

    await this.putToStore(store, medicalImage)
  }

  async deleteAnnotation(imageId: string, annotationId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage

    if (!medicalImage) throw new Error("Image not found")

    medicalImage.annotations = medicalImage.annotations.filter((a) => a.id !== annotationId)

    const auditEntry = await this.createAuditEntry(imageId, "annotate", `Annotation ${annotationId} deleted`)
    medicalImage.auditLog.push(auditEntry)

    await this.putToStore(store, medicalImage)
  }

  async deleteImage(imageId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    // Get the image first
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage

    if (medicalImage) {
      // Add audit entry before deletion
      const auditEntry = await this.createAuditEntry(imageId, "delete", "Image marked for deletion")
      medicalImage.auditLog.push(auditEntry)
      await this.putToStore(store, medicalImage)
    }

    // Now delete the image
    await this.deleteFromStore(store, imageId)
  }

  private async addAuditEntry(imageId: string, action: AuditEntry["action"], details: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage

    if (!medicalImage) return

    const auditEntry = await this.createAuditEntry(imageId, action, details)
    medicalImage.auditLog.push(auditEntry)

    await this.putToStore(store, medicalImage)
  }

  private async createAuditEntry(imageId: string, action: AuditEntry["action"], details: string): Promise<AuditEntry> {
    const now = new Date().toISOString()
    return {
      id: crypto.randomUUID(),
      action,
      timestamp: now,
      details,
      hash: await MedicalDataEncryption.hashForAudit(`${imageId}-${now}-${action}`),
    }
  }

  // Helper methods for IndexedDB operations
  private getFromStore(store: IDBObjectStore, key: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const request = store.get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  private getAllFromStore(store: IDBObjectStore): Promise<unknown[]> {
    return new Promise((resolve, reject) => {
      const request = store.getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  private putToStore(store: IDBObjectStore, value: unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = store.put(value)
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
  }

  private deleteFromStore(store: IDBObjectStore, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = store.delete(key)
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
  }

  async getAuditLog(imageId: string): Promise<AuditEntry[]> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage

    return medicalImage?.auditLog || []
  }

  async updateAnnotations(imageId: string, annotations: Annotation[]): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage

    if (!medicalImage) throw new Error("Image not found")

    medicalImage.annotations = annotations

    await this.putToStore(store, medicalImage)
  }

  async saveImageVersion(imageId: string, canvasBlob: Blob, description = "Manual save"): Promise<string> {
    if (!this.db || !this.encryptionKey) throw new Error("Storage not initialized")

    // Convert canvas blob to ArrayBuffer
    const arrayBuffer = await canvasBlob.arrayBuffer()

    // Encrypt the new image data
    const { encrypted, iv } = await MedicalDataEncryption.encrypt(arrayBuffer, this.encryptionKey)

    const newImageId = crypto.randomUUID()
    const now = new Date().toISOString()

    // Create audit hashes
    const newImageHash = await MedicalDataEncryption.hashForAudit(`${newImageId}-${now}-save`)
    const sourceImageHash = await MedicalDataEncryption.hashForAudit(`${imageId}-${now}-annotate`)

    // NOW open transaction after all async work is done
    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    // Get source image
    const sourceImage = (await this.getFromStore(store, imageId)) as MedicalImage

    if (!sourceImage) throw new Error("Image not found")

    // Create audit entry for the new version
    const auditEntry: AuditEntry = {
      id: crypto.randomUUID(),
      action: "annotate",
      timestamp: now,
      details: `Version saved: ${description}`,
      hash: newImageHash,
    }

    // Determine the original image ID
    const originalImageId = sourceImage.originalImageId || sourceImage.id

    // Create new image entry (this is the new version)
    const newVersionImage: MedicalImage = {
      id: newImageId,
      encryptedData: encrypted,
      iv: iv,
      metadata: {
        ...sourceImage.metadata,
        fileName: `${sourceImage.metadata.fileName.replace(/\.[^.]+$/, "")}_v${now}.png`,
        fileSize: arrayBuffer.byteLength,
        mimeType: canvasBlob.type,
        uploadedAt: now,
      },
      annotations: [], // New version starts with no annotations (they're baked in)
      auditLog: [auditEntry],
      versions: [],
      originalImageId: originalImageId, // Link back to original
      parentVersionId: imageId, // Track the parent version this was created from
    }

    // Store the new version image
    await this.putToStore(store, newVersionImage)

    // Add audit entry to source image
    const sourceAuditEntry: AuditEntry = {
      id: crypto.randomUUID(),
      action: "annotate",
      timestamp: now,
      details: `New version created: ${newImageId}`,
      hash: sourceImageHash,
    }
    sourceImage.auditLog.push(sourceAuditEntry)
    await this.putToStore(store, sourceImage)

    return newImageId
  }

  async getAllVersions(originalImageId: string): Promise<Array<{ id: string; metadata: MedicalImage["metadata"] }>> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const allImages = (await this.getAllFromStore(store)) as MedicalImage[]

    // Find all images that are versions of this original image
    return allImages
      .filter((img) => img.originalImageId === originalImageId || img.id === originalImageId)
      .map((img) => ({
        id: img.id,
        metadata: img.metadata,
      }))
      .sort((a, b) => a.metadata.uploadedAt.localeCompare(b.metadata.uploadedAt))
  }

  async restoreVersion(imageId: string, versionId: string): Promise<string> {
    if (!this.db || !this.encryptionKey) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    // Get the version to restore
    const versionToRestore = (await this.getFromStore(store, versionId)) as MedicalImage
    if (!versionToRestore) throw new Error("Version not found")

    // Create a NEW version with the same data as the one being restored
    const newImageId = crypto.randomUUID()
    const now = new Date().toISOString()

    // Create audit entry for the new version
    const auditEntry: AuditEntry = {
      id: crypto.randomUUID(),
      action: "annotate",
      timestamp: now,
      details: `Restored from version: ${versionToRestore.metadata.fileName}`,
      hash: await MedicalDataEncryption.hashForAudit(`${newImageId}-${now}-restore`),
    }

    // Determine the original image ID
    const originalImageId = versionToRestore.originalImageId || versionToRestore.id

    // Create new image entry (this is the restored version as a new version)
    const newVersionImage: MedicalImage = {
      id: newImageId,
      encryptedData: versionToRestore.encryptedData, // Copy the encrypted data
      iv: versionToRestore.iv, // Copy the IV
      metadata: {
        ...versionToRestore.metadata,
        fileName: `${versionToRestore.metadata.fileName.replace(/\.[^.]+$/, "")}_restored.png`,
        uploadedAt: now, // New timestamp makes it the latest
      },
      annotations: versionToRestore.annotations, // Copy annotations from restored version
      auditLog: [auditEntry],
      versions: [],
      originalImageId: originalImageId, // Link back to original
      parentVersionId: versionId, // Track that this was restored from versionId
    }

    // Store the new version image
    await this.putToStore(store, newVersionImage)

    return newImageId // Return the new version ID
  }

  async getVersionHistory(imageId: string): Promise<ImageVersion[]> {
    if (!this.db) throw new Error("Storage not initialized")

    const versions = await this.getImageVersions(imageId)

    // Convert MedicalImage[] to ImageVersion[] format for backward compatibility
    return versions.map((v) => ({
      id: v.id,
      timestamp: v.metadata.uploadedAt,
      description: v.metadata.fileName,
      encryptedData: v.encryptedData,
      iv: v.iv,
      annotations: v.annotations,
    }))
  }

  async getGroupedImages(): Promise<Map<string, MedicalImage[]>> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const allImages = (await this.getAllFromStore(store)) as MedicalImage[]

    // Group images by their originalImageId
    const grouped = new Map<string, MedicalImage[]>()

    for (const img of allImages) {
      const groupId = img.originalImageId || img.id
      if (!grouped.has(groupId)) {
        grouped.set(groupId, [])
      }
      grouped.get(groupId)!.push(img)
    }

    // Sort each group by upload date (newest first)
    for (const [_, images] of grouped) {
      images.sort((a, b) => new Date(b.metadata.uploadedAt).getTime() - new Date(a.metadata.uploadedAt).getTime())
    }

    return grouped
  }

  async getImageVersions(imageId: string): Promise<MedicalImage[]> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)
    const allImages = (await this.getAllFromStore(store)) as MedicalImage[]

    // Get the image to find its original ID
    const currentImage = (await this.getFromStore(store, imageId)) as MedicalImage
    if (!currentImage) return []

    const originalImageId = currentImage.originalImageId || currentImage.id

    // Find all images in the same version group
    const versions = allImages.filter((img) => img.originalImageId === originalImageId || img.id === originalImageId)

    // Sort by upload date (newest first)
    versions.sort((a, b) => new Date(b.metadata.uploadedAt).getTime() - new Date(a.metadata.uploadedAt).getTime())

    return versions
  }

  async createNote(
    content: string,
    linkedImageIds: string[] = [],
    isBlankNote?: boolean,
    noteColor?: string,
  ): Promise<string> {
    if (!this.db) throw new Error("Storage not initialized")

    const noteId = crypto.randomUUID()
    const now = new Date().toISOString()

    const note: Note = {
      id: noteId,
      content,
      createdAt: now,
      updatedAt: now,
      linkedImageIds,
      isPinned: false,
    }

    const transaction = this.db.transaction([this.NOTES_STORE, this.IMAGES_STORE], "readwrite")
    const notesStore = transaction.objectStore(this.NOTES_STORE)
    const imagesStore = transaction.objectStore(this.IMAGES_STORE)

    await this.putToStore(notesStore, note)

    // Update linked images to include this note
    for (const imageId of linkedImageIds) {
      const image = (await this.getFromStore(imagesStore, imageId)) as MedicalImage
      if (image) {
        if (!image.linkedNoteIds) image.linkedNoteIds = []
        if (!image.linkedNoteIds.includes(noteId)) {
          image.linkedNoteIds.push(noteId)
          await this.putToStore(imagesStore, image)
        }
      }
    }

    return noteId
  }

  async updateNote(noteId: string, content: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE], "readwrite")
    const store = transaction.objectStore(this.NOTES_STORE)
    const note = (await this.getFromStore(store, noteId)) as Note

    if (!note) throw new Error("Note not found")

    note.content = content
    note.updatedAt = new Date().toISOString()

    await this.putToStore(store, note)
  }

  async deleteNote(noteId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE, this.IMAGES_STORE], "readwrite")
    const notesStore = transaction.objectStore(this.NOTES_STORE)
    const imagesStore = transaction.objectStore(this.IMAGES_STORE)

    const note = (await this.getFromStore(notesStore, noteId)) as Note
    if (note) {
      // Remove note ID from linked images
      for (const imageId of note.linkedImageIds) {
        const image = (await this.getFromStore(imagesStore, imageId)) as MedicalImage
        if (image && image.linkedNoteIds) {
          image.linkedNoteIds = image.linkedNoteIds.filter((id) => id !== noteId)
          await this.putToStore(imagesStore, image)
        }
      }
    }

    await this.deleteFromStore(notesStore, noteId)
  }

  async getNote(noteId: string): Promise<Note | null> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE], "readonly")
    const store = transaction.objectStore(this.NOTES_STORE)
    return (await this.getFromStore(store, noteId)) as Note | null
  }

  async getAllNotes(): Promise<Note[]> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE], "readonly")
    const store = transaction.objectStore(this.NOTES_STORE)
    const notes = (await this.getAllFromStore(store)) as Note[]

    // Sort by pinned first, then by most recent
    return notes.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1
      if (!a.isPinned && b.isPinned) return 1
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })
  }

  async linkNoteToImage(noteId: string, imageId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE, this.IMAGES_STORE], "readwrite")
    const notesStore = transaction.objectStore(this.NOTES_STORE)
    const imagesStore = transaction.objectStore(this.IMAGES_STORE)

    const note = (await this.getFromStore(notesStore, noteId)) as Note
    const image = (await this.getFromStore(imagesStore, imageId)) as MedicalImage

    if (!note) throw new Error("Note not found")
    if (!image) throw new Error("Image not found")

    // Add image to note's linkedImageIds if not already there
    if (!note.linkedImageIds.includes(imageId)) {
      note.linkedImageIds.push(imageId)
      note.updatedAt = new Date().toISOString()
      await this.putToStore(notesStore, note)
    }

    // Add note to image's linkedNoteIds if not already there
    if (!image.linkedNoteIds) image.linkedNoteIds = []
    if (!image.linkedNoteIds.includes(noteId)) {
      image.linkedNoteIds.push(noteId)
      await this.putToStore(imagesStore, image)
    }
  }

  async unlinkNoteFromImage(noteId: string, imageId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE, this.IMAGES_STORE], "readwrite")
    const notesStore = transaction.objectStore(this.NOTES_STORE)
    const imagesStore = transaction.objectStore(this.IMAGES_STORE)

    const note = (await this.getFromStore(notesStore, noteId)) as Note
    const image = (await this.getFromStore(imagesStore, imageId)) as MedicalImage

    if (note) {
      note.linkedImageIds = note.linkedImageIds.filter((id) => id !== imageId)
      note.updatedAt = new Date().toISOString()
      await this.putToStore(notesStore, note)
    }

    if (image && image.linkedNoteIds) {
      image.linkedNoteIds = image.linkedNoteIds.filter((id) => id !== noteId)
      await this.putToStore(imagesStore, image)
    }
  }

  async togglePinNote(noteId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.NOTES_STORE], "readwrite")
    const store = transaction.objectStore(this.NOTES_STORE)
    const note = (await this.getFromStore(store, noteId)) as Note

    if (!note) throw new Error("Note not found")

    note.isPinned = !note.isPinned
    note.updatedAt = new Date().toISOString()

    await this.putToStore(store, note)
  }

  async getNotesForImage(imageId: string): Promise<Note[]> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE, this.NOTES_STORE], "readonly")
    const imagesStore = transaction.objectStore(this.IMAGES_STORE)
    const notesStore = transaction.objectStore(this.NOTES_STORE)

    const image = (await this.getFromStore(imagesStore, imageId)) as MedicalImage
    if (!image || !image.linkedNoteIds) return []

    const notes: Note[] = []
    for (const noteId of image.linkedNoteIds) {
      const note = (await this.getFromStore(notesStore, noteId)) as Note
      if (note) notes.push(note)
    }

    return notes.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1
      if (!a.isPinned && b.isPinned) return 1
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })
  }

  async createBlankNote(color = "#ffffff", width = 1200, height = 1600): Promise<string> {
    if (!this.db || !this.encryptionKey) throw new Error("Storage not initialized")

    // Create a blank canvas
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")

    if (ctx) {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
    }

    // Convert canvas to blob
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error("Failed to create blank note"))
      }, "image/png")
    })

    const arrayBuffer = await blob.arrayBuffer()

    // Encrypt note data
    const { encrypted, iv } = await MedicalDataEncryption.encrypt(arrayBuffer, this.encryptionKey)

    const noteId = crypto.randomUUID()
    const now = new Date().toISOString()

    // Create audit entry
    const auditEntry: AuditEntry = {
      id: crypto.randomUUID(),
      action: "upload",
      timestamp: now,
      details: `Blank note created with color ${color}`,
      hash: await MedicalDataEncryption.hashForAudit(`${noteId}-${now}-upload`),
    }

    const medicalImage: MedicalImage = {
      id: noteId,
      encryptedData: encrypted,
      iv: iv,
      metadata: {
        fileName: `note_${now}.png`,
        fileSize: arrayBuffer.byteLength,
        mimeType: "image/png",
        uploadedAt: now,
        isBlankNote: true,
        noteColor: color,
      },
      annotations: [],
      auditLog: [auditEntry],
      versions: [],
      originalImageId: noteId,
      linkedNoteIds: [],
    }

    // Store encrypted note
    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)
    await this.putToStore(store, medicalImage)

    return noteId
  }

  async linkNoteToNote(fromNoteId: string, toNoteId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    const fromNote = (await this.getFromStore(store, fromNoteId)) as MedicalImage
    const toNote = (await this.getFromStore(store, toNoteId)) as MedicalImage

    if (!fromNote) throw new Error("Source note not found")
    if (!toNote) throw new Error("Target note not found")

    // Initialize linkedNoteIds if it doesn't exist
    if (!fromNote.linkedNoteIds) fromNote.linkedNoteIds = []
    if (!toNote.linkedNoteIds) toNote.linkedNoteIds = []

    // Add bidirectional link if not already there
    if (!fromNote.linkedNoteIds.includes(toNoteId)) {
      fromNote.linkedNoteIds.push(toNoteId)

      // Add audit entry for fromNote
      const auditEntry: AuditEntry = {
        id: crypto.randomUUID(),
        action: "annotate",
        timestamp: new Date().toISOString(),
        details: `Linked to note ${toNoteId}`,
        hash: await MedicalDataEncryption.hashForAudit(`${fromNoteId}-${Date.now()}-link`),
      }
      fromNote.auditLog.push(auditEntry)
      await this.putToStore(store, fromNote)
    }

    // Link back from toNote to fromNote (bidirectional)
    if (!toNote.linkedNoteIds.includes(fromNoteId)) {
      toNote.linkedNoteIds.push(fromNoteId)

      // Add audit entry for toNote
      const auditEntry: AuditEntry = {
        id: crypto.randomUUID(),
        action: "annotate",
        timestamp: new Date().toISOString(),
        details: `Linked to note ${fromNoteId}`,
        hash: await MedicalDataEncryption.hashForAudit(`${toNoteId}-${Date.now()}-link`),
      }
      toNote.auditLog.push(auditEntry)
      await this.putToStore(store, toNote)
    }
  }

  async unlinkNoteFromNote(fromNoteId: string, toNoteId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    const fromNote = (await this.getFromStore(store, fromNoteId)) as MedicalImage
    const toNote = (await this.getFromStore(store, toNoteId)) as MedicalImage

    if (!fromNote || !fromNote.linkedNoteIds) return

    // Remove link from fromNote
    fromNote.linkedNoteIds = fromNote.linkedNoteIds.filter((id) => id !== toNoteId)

    // Add audit entry for fromNote
    const auditEntry: AuditEntry = {
      id: crypto.randomUUID(),
      action: "annotate",
      timestamp: new Date().toISOString(),
      details: `Unlinked from note ${toNoteId}`,
      hash: await MedicalDataEncryption.hashForAudit(`${fromNoteId}-${Date.now()}-unlink`),
    }
    fromNote.auditLog.push(auditEntry)
    await this.putToStore(store, fromNote)

    // Remove link from toNote (bidirectional)
    if (toNote && toNote.linkedNoteIds) {
      toNote.linkedNoteIds = toNote.linkedNoteIds.filter((id) => id !== fromNoteId)

      // Add audit entry for toNote
      const auditEntry: AuditEntry = {
        id: crypto.randomUUID(),
        action: "annotate",
        timestamp: new Date().toISOString(),
        details: `Unlinked from note ${fromNoteId}`,
        hash: await MedicalDataEncryption.hashForAudit(`${toNoteId}-${Date.now()}-unlink`),
      }
      toNote.auditLog.push(auditEntry)
      await this.putToStore(store, toNote)
    }
  }

  async getLinkedNotes(noteId: string): Promise<Array<{ id: string; metadata: MedicalImage["metadata"] }>> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)

    const note = (await this.getFromStore(store, noteId)) as MedicalImage
    if (!note || !note.linkedNoteIds || note.linkedNoteIds.length === 0) return []

    const linkedNotes: Array<{ id: string; metadata: MedicalImage["metadata"] }> = []

    for (const linkedId of note.linkedNoteIds) {
      const linkedNote = (await this.getFromStore(store, linkedId)) as MedicalImage
      if (linkedNote) {
        linkedNotes.push({
          id: linkedNote.id,
          metadata: linkedNote.metadata,
        })
      }
    }

    return linkedNotes
  }

  async exportNotesWithLinked(noteId: string): Promise<Blob[]> {
    if (!this.db || !this.encryptionKey) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store = transaction.objectStore(this.IMAGES_STORE)

    // Get the main note
    const mainNote = (await this.getFromStore(store, noteId)) as MedicalImage
    if (!mainNote) throw new Error("Note not found")

    const blobs: Blob[] = []

    // Decrypt and add main note
    const mainDecrypted = await MedicalDataEncryption.decrypt(mainNote.encryptedData, mainNote.iv, this.encryptionKey)
    blobs.push(new Blob([mainDecrypted], { type: mainNote.metadata.mimeType }))

    // Add linked notes
    if (mainNote.linkedNoteIds && mainNote.linkedNoteIds.length > 0) {
      for (const linkedId of mainNote.linkedNoteIds) {
        const linkedNote = (await this.getFromStore(store, linkedId)) as MedicalImage
        if (linkedNote) {
          const decrypted = await MedicalDataEncryption.decrypt(
            linkedNote.encryptedData,
            linkedNote.iv,
            this.encryptionKey,
          )
          blobs.push(new Blob([decrypted], { type: linkedNote.metadata.mimeType }))
        }
      }
    }

    return blobs
  }

  async updateImageMetadata(imageId: string, metadata: MedicalImage["metadata"]): Promise<void> {
    await this.ensureInitialized()
    const tx = this.db!.transaction([this.IMAGES_STORE], "readwrite")
    const store = tx.objectStore(this.IMAGES_STORE)

    const image = (await this.getFromStore(store, imageId)) as MedicalImage
    if (!image) {
      throw new Error("Image not found")
    }

    image.metadata = {
      fileName: metadata.fileName,
      fileSize: metadata.fileSize,
      mimeType: metadata.mimeType,
      uploadedAt: metadata.uploadedAt,
      patientIdentifier: metadata.patientIdentifier,
      isBlankNote: metadata.isBlankNote,
      noteColor: metadata.noteColor,
      rotation: metadata.rotation,
      flipH: metadata.flipH,
      flipV: metadata.flipV,
    }

    await this.putToStore(store, image)
  }

  async renameImage(imageId: string, newName: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    const medicalImage = (await this.getFromStore(store, imageId)) as MedicalImage
    if (!medicalImage) throw new Error("Image not found")

    // Update the filename
    medicalImage.metadata.fileName = newName

    // Add audit entry
    const auditEntry = await this.createAuditEntry(imageId, "rename", `Renamed to ${newName}`)
    medicalImage.auditLog.push(auditEntry)

    await this.putToStore(store, medicalImage)

    // Update all versions in the same group
    const groupId = medicalImage.originalImageId || imageId
    const allImages = await this.getAllImages()

    for (const img of allImages) {
      const imgGroupId = img.originalImageId || img.id
      if (imgGroupId === groupId && img.id !== imageId) {
        const imgTransaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
        const imgStore = imgTransaction.objectStore(this.IMAGES_STORE)
        const imgData = (await this.getFromStore(imgStore, img.id)) as MedicalImage

        if (imgData) {
          imgData.metadata.fileName = newName
          const imgAuditEntry = await this.createAuditEntry(img.id, "rename", `Renamed to ${newName}`)
          imgData.auditLog.push(imgAuditEntry)
          await this.putToStore(imgStore, imgData)
        }
      }
    }
  }

  async duplicateImage(imageId: string): Promise<string> {
    if (!this.db) throw new Error("Storage not initialized")

    console.log("[v0] Duplicating image:", imageId)

    const transaction1 = this.db.transaction([this.IMAGES_STORE], "readonly")
    const store1 = transaction1.objectStore(this.IMAGES_STORE)

    const medicalImage = (await this.getFromStore(store1, imageId)) as MedicalImage
    if (!medicalImage) throw new Error("Image not found")

    console.log("[v0] Original image:", medicalImage.metadata.fileName)

    const allImages = await this.getAllImages()
    const baseName = medicalImage.metadata.fileName.replace(/ v\d+$/, "") // Remove version suffix if exists
    const uniqueName = this.generateUniqueName(baseName, allImages)

    console.log("[v0] Generated unique name:", uniqueName)

    // Create new image with duplicated data
    const newImageId = `img_${Date.now()}_${Math.random().toString(36).substring(7)}`
    const duplicatedImage: MedicalImage = {
      id: newImageId,
      encryptedData: medicalImage.encryptedData,
      iv: medicalImage.iv,
      metadata: {
        ...medicalImage.metadata,
        fileName: uniqueName,
        uploadedAt: new Date().toISOString(),
      },
      annotations: [...medicalImage.annotations],
      auditLog: [],
      linkedNoteIds: [],
    }

    // Add creation audit entry
    const auditEntry = await this.createAuditEntry(
      newImageId,
      "create",
      `Duplicated from ${medicalImage.metadata.fileName}`,
    )
    duplicatedImage.auditLog.push(auditEntry)

    const transaction2 = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store2 = transaction2.objectStore(this.IMAGES_STORE)
    await this.putToStore(store2, duplicatedImage)

    console.log("[v0] Duplicated image created with ID:", newImageId)

    return newImageId
  }

  async deleteVersion(versionId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    const medicalImage = await this.getImage(versionId)
    if (!medicalImage) throw new Error("Version not found")

    if (!medicalImage.originalImageId) {
      throw new Error("Cannot delete the original version. Use 'Delete All Versions' to remove all versions.")
    }

    const groupId = medicalImage.originalImageId || versionId
    const allImages = await this.getAllImages()
    const versionsInGroup = allImages.filter((img) => {
      const imgGroupId = img.originalImageId || img.id
      return imgGroupId === groupId
    })

    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    // Delete just this version
    await this.deleteFromStore(store, versionId)
  }

  async deleteAllVersions(imageId: string): Promise<void> {
    if (!this.db) throw new Error("Storage not initialized")

    console.log("[v0] Deleting all versions for image:", imageId)

    const medicalImage = await this.getImage(imageId)
    if (!medicalImage) throw new Error("Image not found")

    const groupId = medicalImage.originalImageId || imageId

    console.log("[v0] Group ID:", groupId)

    // Get all versions in the group
    const allImages = await this.getAllImages()
    const versionsToDelete = allImages.filter((img) => {
      const imgGroupId = img.originalImageId || img.id
      return imgGroupId === groupId
    })

    console.log(
      "[v0] Versions to delete:",
      versionsToDelete.length,
      versionsToDelete.map((v) => v.metadata.fileName),
    )

    // Delete all versions
    const transaction = this.db.transaction([this.IMAGES_STORE], "readwrite")
    const store = transaction.objectStore(this.IMAGES_STORE)

    for (const version of versionsToDelete) {
      console.log("[v0] Deleting version:", version.id, version.metadata.fileName)
      await this.deleteFromStore(store, version.id)
    }

    console.log("[v0] All versions deleted successfully")
  }

  private generateUniqueName(baseName: string, existingImages: MedicalImage[]): string {
    const existingNames = new Set(existingImages.map((img) => img.metadata.fileName))

    if (!existingNames.has(baseName)) {
      return baseName
    }

    let counter = 1
    let uniqueName = `${baseName} (${counter})`

    while (existingNames.has(uniqueName)) {
      counter++
      uniqueName = `${baseName} (${counter})`
    }

    return uniqueName
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.db || !this.encryptionKey) {
      await this.initialize()
    }
  }
}

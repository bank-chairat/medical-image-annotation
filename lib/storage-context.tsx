"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import { MedicalStorage } from "./storage"

interface StorageContextType {
  storage: MedicalStorage | null
  isInitialized: boolean
  error: string | null
}

const StorageContext = createContext<StorageContextType>({
  storage: null,
  isInitialized: false,
  error: null,
})

export function StorageProvider({ children }: { children: React.ReactNode }) {
  const [storage, setStorage] = useState<MedicalStorage | null>(null)
  const [isInitialized, setIsInitialized] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const initStorage = async () => {
      try {
        const medicalStorage = new MedicalStorage()
        await medicalStorage.initialize()
        setStorage(medicalStorage)
        setIsInitialized(true)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to initialize storage")
        console.error("[v0] Storage initialization error:", err)
      }
    }

    initStorage()
  }, [])

  return <StorageContext.Provider value={{ storage, isInitialized, error }}>{children}</StorageContext.Provider>
}

export function useStorage() {
  const context = useContext(StorageContext)
  if (!context) {
    throw new Error("useStorage must be used within StorageProvider")
  }
  return context
}

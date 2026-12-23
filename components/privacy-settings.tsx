"use client"

import { useState } from "react"
import { Info, Shield, Database } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { useAuth } from "@/lib/auth-context"

export function PrivacySettings() {
  const { user, isGuest } = useAuth()
  const [autoEncrypt, setAutoEncrypt] = useState(true)
  const [showPatientIds, setShowPatientIds] = useState(false)

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data Storage</h3>

        <div className="space-y-2.5">
          <div className="rounded-lg border p-3">
            <div className="flex items-start gap-2.5">
              <Database className="h-4 w-4 text-foreground mt-0.5 flex-shrink-0" />
              <div className="space-y-1.5 flex-1">
                <p className="text-xs font-medium">Storage Location</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {isGuest ? (
                    <>
                      Local device only (IndexedDB). Your data never leaves your browser unless you explicitly export
                      it.
                    </>
                  ) : (
                    <>
                      Local device (IndexedDB) with optional cloud sync to Supabase. You control when data is synced to
                      the cloud.
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border p-3">
            <div className="flex items-start gap-2.5">
              <Shield className="h-4 w-4 text-foreground mt-0.5 flex-shrink-0" />
              <div className="space-y-1.5 flex-1">
                <p className="text-xs font-medium">Encryption</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  All medical images and annotations are encrypted using AES-256-GCM (Advanced Encryption Standard with
                  256-bit keys in Galois/Counter Mode).
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed mt-1.5">
                  This encryption ensures that even if someone gains access to your device storage or cloud backup, they
                  cannot read your medical data without the encryption key.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Privacy Settings</h3>

        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="auto-encrypt" className="text-xs font-medium">
                Automatic Encryption
              </Label>
              <p className="text-xs text-muted-foreground">Encrypt all uploads (required for security)</p>
            </div>
            <Switch id="auto-encrypt" checked={autoEncrypt} onCheckedChange={setAutoEncrypt} disabled />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="show-patient-ids" className="text-xs font-medium">
                Show Patient Identifiers
              </Label>
              <p className="text-xs text-muted-foreground">Display patient IDs in image library</p>
            </div>
            <Switch id="show-patient-ids" checked={showPatientIds} onCheckedChange={setShowPatientIds} disabled />
          </div>
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Compliance</h3>

        <div className="space-y-2.5">
          <div className="rounded-lg border p-3">
            <p className="text-xs font-medium mb-2">HIPAA-Compliant Design Principles</p>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <span className="text-foreground/40 mt-0.5">•</span>
                <span>All data encrypted at rest with AES-256-GCM encryption</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-foreground/40 mt-0.5">•</span>
                <span>Local-first storage with optional cloud sync for logged-in users only</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-foreground/40 mt-0.5">•</span>
                <span>Comprehensive audit logging with cryptographic hash verification</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-foreground/40 mt-0.5">•</span>
                <span>Non-destructive annotations preserve original medical images</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-foreground/40 mt-0.5">•</span>
                <span>Version control for all image modifications with full history</span>
              </li>
            </ul>
          </div>

          <div className="rounded-lg border p-3">
            <div className="flex items-start gap-2.5">
              <Info className="h-3.5 w-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                This application is intended for medical image annotation only. It is not a diagnostic tool and should
                not be used for clinical diagnosis, treatment decisions, or patient care without appropriate medical
                supervision.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

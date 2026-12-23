// Client-side encryption utilities for medical image data
// Uses Web Crypto API for secure, standards-compliant encryption

export class MedicalDataEncryption {
  private static ALGORITHM = "AES-GCM"
  private static KEY_LENGTH = 256
  private static IV_LENGTH = 12

  // Generate a new encryption key for the device
  static async generateKey(): Promise<CryptoKey> {
    return await crypto.subtle.generateKey(
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      true,
      ["encrypt", "decrypt"],
    )
  }

  // Export key to store in IndexedDB
  static async exportKey(key: CryptoKey): Promise<string> {
    const exported = await crypto.subtle.exportKey("jwk", key)
    return JSON.stringify(exported)
  }

  // Import key from storage
  static async importKey(keyData: string): Promise<CryptoKey> {
    const jwk = JSON.parse(keyData)
    return await crypto.subtle.importKey(
      "jwk",
      jwk,
      {
        name: this.ALGORITHM,
        length: this.KEY_LENGTH,
      },
      true,
      ["encrypt", "decrypt"],
    )
  }

  // Encrypt data (images, annotations, metadata)
  static async encrypt(
    data: ArrayBuffer,
    key: CryptoKey,
  ): Promise<{
    encrypted: ArrayBuffer
    iv: Uint8Array
  }> {
    const iv = crypto.getRandomValues(new Uint8Array(this.IV_LENGTH))
    const encrypted = await crypto.subtle.encrypt(
      {
        name: this.ALGORITHM,
        iv: iv,
      },
      key,
      data,
    )

    return { encrypted, iv }
  }

  // Decrypt data
  static async decrypt(encryptedData: ArrayBuffer, iv: Uint8Array, key: CryptoKey): Promise<ArrayBuffer> {
    return await crypto.subtle.decrypt(
      {
        name: this.ALGORITHM,
        iv: iv,
      },
      key,
      encryptedData,
    )
  }

  // Hash for audit trail (non-reversible)
  static async hashForAudit(data: string): Promise<string> {
    const encoder = new TextEncoder()
    const dataBuffer = encoder.encode(data)
    const hashBuffer = await crypto.subtle.digest("SHA-256", dataBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("")
  }
}

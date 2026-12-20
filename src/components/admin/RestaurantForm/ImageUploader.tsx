'use client'

import { useState, useRef } from 'react'
import styles from './ImageUploader.module.css'

const MAX_UPLOAD_DIMENSION = 1600
const CLIENT_WEBP_QUALITY = 0.85
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024 // 15MB raw phone photos allowed; compressed before upload

/**
 * Pre-compresses static images in the browser (max 1600px, WebP) so large phone photos
 * upload fast and never hit Vercel's 4.5MB serverless body limit. Server-side sharp
 * still runs on /api/upload to guarantee final WebP optimization and 1-year caching.
 */
async function compressImageInBrowser(file: File): Promise<File> {
  if (file.type === 'image/gif' || typeof window === 'undefined') {
    return file
  }

  try {
    const bitmap = await createImageBitmap(file)
    const { width, height } = bitmap
    const longest = Math.max(width, height)
    const scale = longest > MAX_UPLOAD_DIMENSION ? MAX_UPLOAD_DIMENSION / longest : 1
    const targetW = Math.round(width * scale)
    const targetH = Math.round(height * scale)

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return file
    }

    ctx.drawImage(bitmap, 0, 0, targetW, targetH)
    bitmap.close()

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', CLIENT_WEBP_QUALITY)
    )

    if (!blob || blob.size === 0) {
      return file
    }

    const baseName = file.name.replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' })
  } catch {
    return file
  }
}

interface ImageUploaderProps {
  restaurantId: string
  photos: string[]
  onPhotosChange: (photos: string[]) => void
}

export default function ImageUploader({
  restaurantId,
  photos,
  onPhotosChange,
}: ImageUploaderProps) {
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    if (!restaurantId) {
      setError('Please enter a restaurant name first to generate an ID')
      return
    }

    setIsUploading(true)
    setError(null)

    const supportedTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
    ]

    try {
      const uploadedUrls: string[] = []

      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) {
          throw new Error(`${file.name} is not an image file`)
        }

        if (!supportedTypes.includes(file.type.toLowerCase())) {
          throw new Error(
            `${file.name} has unsupported format (${file.type}). Supported formats: JPEG, PNG, WebP, GIF`
          )
        }

        if (file.size > MAX_RAW_FILE_BYTES) {
          throw new Error(`${file.name} is too large (max 15MB)`)
        }

        const preparedFile = await compressImageInBrowser(file)

        const formData = new FormData()
        formData.append('file', preparedFile)
        formData.append('restaurantId', restaurantId)

        const response = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        })

        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || 'Failed to upload image')
        }

        const data = await response.json()
        uploadedUrls.push(data.url)
      }

      onPhotosChange([...photos, ...uploadedUrls])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload images')
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleRemovePhoto = (index: number) => {
    const newPhotos = photos.filter((_, i) => i !== index)
    onPhotosChange(newPhotos)
  }

  const handleAddUrl = () => {
    const url = prompt('Enter image URL:')
    if (url && url.trim()) {
      onPhotosChange([...photos, url.trim()])
    }
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <label className={styles.label}>Photos</label>
        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading || !restaurantId}
            className={styles.uploadButton}
          >
            {isUploading ? 'Compressing & Uploading...' : 'Upload Images'}
          </button>
          <button
            type="button"
            onClick={handleAddUrl}
            className={styles.urlButton}
          >
            Add URL
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
        multiple
        onChange={handleFileSelect}
        className={styles.fileInput}
      />

      {error && (
        <div className={styles.error}>{error}</div>
      )}

      {!restaurantId && (
        <div className={styles.warning}>
          Enter a restaurant name first to enable image uploads
        </div>
      )}

      {photos.length > 0 ? (
        <div className={styles.photoGrid}>
          {photos.map((photo, index) => (
            <div key={index} className={styles.photoCard}>
              <img
                src={photo}
                alt={`Photo ${index + 1}`}
                className={styles.photo}
              />
              <button
                type="button"
                onClick={() => handleRemovePhoto(index)}
                className={styles.removeButton}
                title="Remove photo"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          No photos yet. Upload images (auto-compressed to WebP) or add URLs.
        </div>
      )}
    </div>
  )
}

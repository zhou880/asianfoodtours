import type { SupabaseClient } from '@supabase/supabase-js'
import { optimizeImageBuffer } from '@/lib/image-optimization'

const BUCKET = 'restaurant-images'
const IMMUTABLE_CACHE_CONTROL = '31536000' // 1 year
const MAX_MIRROR_PHOTOS = 6

/**
 * Downloads external photo URLs (e.g. Beli CDN images), optimizes them to WebP
 * using sharp, and uploads them into Supabase Storage under `<restaurantId>/`.
 * Already-hosted Supabase Storage URLs are preserved as-is.
 */
export async function mirrorPhotosToSupabase(
  supabase: SupabaseClient,
  restaurantId: string,
  photoUrls: string[]
): Promise<string[]> {
  if (!photoUrls || photoUrls.length === 0) return []

  const results: string[] = []
  const urlsToProcess = photoUrls.filter(Boolean).slice(0, MAX_MIRROR_PHOTOS)

  for (let i = 0; i < urlsToProcess.length; i++) {
    const url = urlsToProcess[i]

    // Keep already-mirrored Supabase Storage URLs as-is
    if (url.includes(`/storage/v1/object/public/${BUCKET}/`)) {
      results.push(url)
      continue
    }

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'AsianFoodTours/1.0',
        },
        signal: AbortSignal.timeout(15000),
      })

      if (!response.ok) {
        console.warn(`[photo-mirror] HTTP ${response.status} fetching ${url}`)
        continue
      }

      const rawBuffer = Buffer.from(await response.arrayBuffer())
      if (rawBuffer.length === 0) continue

      let uploadBuffer: Buffer = rawBuffer
      let contentType = response.headers.get('content-type') || 'image/jpeg'
      let extension = 'jpg'

      try {
        const optimized = await optimizeImageBuffer(rawBuffer)
        uploadBuffer = optimized.buffer
        contentType = optimized.contentType
        extension = optimized.extension
      } catch (optErr) {
        console.warn('[photo-mirror] sharp optimization failed, storing original:', optErr)
      }

      const filePath = `${restaurantId}/beli-${i}-${Date.now()}.${extension}`
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(filePath, uploadBuffer, {
          contentType,
          cacheControl: IMMUTABLE_CACHE_CONTROL,
          upsert: false,
        })

      if (uploadError) {
        console.warn(`[photo-mirror] Supabase upload error for ${filePath}:`, uploadError.message)
        continue
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from(BUCKET).getPublicUrl(filePath)

      results.push(publicUrl)
    } catch (err) {
      console.warn(`[photo-mirror] Failed to mirror ${url}:`, err)
    }
  }

  return results
}

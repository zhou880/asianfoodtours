import sharp from 'sharp'

export interface OptimizedImageResult {
  buffer: Buffer
  contentType: string
  extension: string
  width?: number
  height?: number
}

const MAX_DIMENSION = 1600
const WEBP_QUALITY = 82

/**
 * Server-side image optimization using sharp:
 * - Auto-orients using EXIF metadata
 * - Resizes to max 1600px on longest edge without upscaling
 * - Re-encodes as WebP (quality 82) for compact storage and fast delivery
 */
export async function optimizeImageBuffer(
  input: Buffer,
  options?: { maxDimension?: number; quality?: number }
): Promise<OptimizedImageResult> {
  const maxDimension = options?.maxDimension ?? MAX_DIMENSION
  const quality = options?.quality ?? WEBP_QUALITY

  const pipeline = sharp(input, { failOn: 'none' })
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality, effort: 4 })

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true })

  return {
    buffer: data,
    contentType: 'image/webp',
    extension: 'webp',
    width: info.width,
    height: info.height,
  }
}

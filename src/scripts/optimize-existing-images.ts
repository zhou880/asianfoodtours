import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import * as path from 'path'
import { optimizeImageBuffer } from '../lib/image-optimization'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

const isExecute = process.argv.includes('--execute')
const BUCKET = 'restaurant-images'
const IMMUTABLE_CACHE_CONTROL = '31536000'

async function main() {
  if (!supabaseUrl || !supabaseKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
    process.exit(1)
  }

  console.log(
    isExecute
      ? 'Running image optimization in EXECUTE mode...\n'
      : 'Running image optimization in DRY-RUN mode (pass --execute to apply changes)...\n'
  )

  const supabase = createClient(supabaseUrl, supabaseKey)
  const { data: restaurants, error } = await supabase
    .from('restaurants')
    .select('id, name, photos')

  if (error || !restaurants) {
    console.error('Failed to load restaurants:', error?.message)
    process.exit(1)
  }

  let totalImages = 0
  let candidateImages = 0
  let bytesBefore = 0
  let bytesAfter = 0
  let updatedRestaurants = 0

  for (const restaurant of restaurants) {
    const photos: string[] = restaurant.photos || []
    if (photos.length === 0) continue

    const updatedPhotos: string[] = []
    let changed = false

    for (let i = 0; i < photos.length; i++) {
      const url = photos[i]
      totalImages++

      // Only optimize non-webp images hosted in our Supabase restaurant-images bucket
      const isSupabaseBucket = url.includes(`/storage/v1/object/public/${BUCKET}/`)
      const isAlreadyWebp = url.toLowerCase().split('?')[0].endsWith('.webp')

      if (!isSupabaseBucket || isAlreadyWebp) {
        updatedPhotos.push(url)
        continue
      }

      candidateImages++

      try {
        const res = await fetch(url)
        if (!res.ok) {
          console.warn(`  [skip] ${restaurant.name} photo #${i + 1}: HTTP ${res.status}`)
          updatedPhotos.push(url)
          continue
        }

        const rawBuffer = Buffer.from(await res.arrayBuffer())
        bytesBefore += rawBuffer.length

        const optimized = await optimizeImageBuffer(rawBuffer)
        bytesAfter += optimized.buffer.length

        const savingsPct = ((1 - optimized.buffer.length / rawBuffer.length) * 100).toFixed(1)
        console.log(
          `  ${restaurant.name} #${i + 1}: ${(rawBuffer.length / 1024).toFixed(0)}KB -> ${(optimized.buffer.length / 1024).toFixed(0)}KB (-${savingsPct}%)`
        )

        if (!isExecute) {
          updatedPhotos.push(url)
          continue
        }

        const filePath = `${restaurant.id}/opt-${Date.now()}-${i}.webp`
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(filePath, optimized.buffer, {
            contentType: 'image/webp',
            cacheControl: IMMUTABLE_CACHE_CONTROL,
            upsert: false,
          })

        if (uploadError) {
          console.error(`  [error] upload failed for ${restaurant.name}:`, uploadError.message)
          updatedPhotos.push(url)
          continue
        }

        const {
          data: { publicUrl },
        } = supabase.storage.from(BUCKET).getPublicUrl(filePath)

        updatedPhotos.push(publicUrl)
        changed = true
      } catch (err) {
        console.warn(`  [error] processing ${url}:`, err)
        updatedPhotos.push(url)
      }
    }

    if (isExecute && changed) {
      const { error: updateError } = await supabase
        .from('restaurants')
        .update({ photos: updatedPhotos })
        .eq('id', restaurant.id)

      if (updateError) {
        console.error(`Failed to update DB photos for ${restaurant.name}:`, updateError.message)
      } else {
        updatedRestaurants++
      }
    }
  }

  console.log('\n=== Summary ===')
  console.log(`Total photos scanned: ${totalImages}`)
  console.log(`Non-WebP Supabase photos: ${candidateImages}`)
  if (bytesBefore > 0) {
    console.log(
      `Total size: ${(bytesBefore / (1024 * 1024)).toFixed(2)} MB -> ${(bytesAfter / (1024 * 1024)).toFixed(2)} MB`
    )
  }
  if (isExecute) {
    console.log(`Restaurants updated: ${updatedRestaurants}`)
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })

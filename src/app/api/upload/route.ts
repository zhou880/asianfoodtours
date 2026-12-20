import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireAuth } from '@/lib/supabase/auth'
import { optimizeImageBuffer } from '@/lib/image-optimization'

const IMMUTABLE_CACHE_CONTROL = '31536000' // 1 year (filenames are unique)

export async function POST(request: Request) {
  try {
    await requireAuth()

    const formData = await request.formData()
    const file = formData.get('file') as File
    const restaurantId = formData.get('restaurantId') as string

    if (!file || !restaurantId) {
      return NextResponse.json(
        { error: 'Missing file or restaurantId' },
        { status: 400 }
      )
    }

    const supabase = await createClient()

    // Convert File to Buffer
    const arrayBuffer = await file.arrayBuffer()
    const rawBuffer = Buffer.from(arrayBuffer)

    let uploadBuffer: Buffer = rawBuffer
    let contentType = file.type || 'image/jpeg'
    let fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg'

    // Optimize static images to WebP (skip animated GIFs to preserve frames)
    if (contentType !== 'image/gif') {
      try {
        const optimized = await optimizeImageBuffer(rawBuffer)
        uploadBuffer = optimized.buffer
        contentType = optimized.contentType
        fileExt = optimized.extension
      } catch (optError) {
        console.warn('Image optimization failed, uploading original:', optError)
      }
    }

    // Generate unique filename
    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const fileName = `${uniqueSuffix}.${fileExt}`
    const filePath = `${restaurantId}/${fileName}`

    // Upload to Supabase Storage with 1-year cache control
    const { error } = await supabase.storage
      .from('restaurant-images')
      .upload(filePath, uploadBuffer, {
        contentType,
        cacheControl: IMMUTABLE_CACHE_CONTROL,
        upsert: false,
      })

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500 }
      )
    }

    // Get public URL
    const {
      data: { publicUrl },
    } = supabase.storage.from('restaurant-images').getPublicUrl(filePath)

    return NextResponse.json({ url: publicUrl })
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAuth } from '@/lib/supabase/auth'
import { generateRestaurantSlug } from '@/lib/beli/dedupe'
import { mirrorPhotosToSupabase } from '@/lib/beli/photo-mirror'
import { resolveExactAddress } from '@/lib/beli/address-resolver'
import { fetchBeliBackupPhotos } from '@/lib/beli/client'
import { BeliImportItemInput } from '@/lib/beli/types'
import { Cuisine } from '@/types/restaurant'

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function geocodeAddressServer(
  address: string
): Promise<{ latitude: number; longitude: number } | null> {
  if (!address.trim()) return null
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`,
      {
        headers: { 'User-Agent': 'AsianFoodTours/1.0' },
        signal: AbortSignal.timeout(10000),
      }
    )
    if (!response.ok) return null
    const data = await response.json()
    if (Array.isArray(data) && data.length > 0) {
      return {
        latitude: parseFloat(data[0].lat),
        longitude: parseFloat(data[0].lon),
      }
    }
    return null
  } catch {
    return null
  }
}

export async function POST(request: Request) {
  try {
    await requireAuth()
    const supabase = await createClient()
    const body = await request.json()

    // Action 1: Link an existing restaurant to a Beli ID + score without overwriting review/photos
    if (body?.action === 'link') {
      const { restaurantId, beliId, beliScore } = body as {
        restaurantId: string
        beliId: string
        beliScore?: number
      }

      if (!restaurantId || !beliId) {
        return NextResponse.json(
          { error: 'restaurantId and beliId are required' },
          { status: 400 }
        )
      }

      const { data, error } = await supabase
        .from('restaurants')
        .update({
          beli_id: String(beliId),
          beli_score: beliScore != null ? Number(beliScore) : null,
        })
        .eq('id', restaurantId)
        .select()
        .single()

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      revalidatePath('/')
      return NextResponse.json({ linked: data })
    }

    // Action 2: Import one or more Beli restaurants into Supabase
    const items: BeliImportItemInput[] = Array.isArray(body?.items)
      ? body.items
      : body?.item
      ? [body.item]
      : []

    if (items.length === 0) {
      return NextResponse.json(
        { error: 'No Beli items provided for import' },
        { status: 400 }
      )
    }

    const { data: existingRows, error: fetchError } = await supabase
      .from('restaurants')
      .select('id, beli_id')

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 500 })
    }

    const usedIds = new Set<string>((existingRows || []).map((r) => r.id))
    const existingBeliIds = new Set<string>(
      (existingRows || []).map((r) => r.beli_id).filter(Boolean) as string[]
    )

    const imported: Array<{ id: string; name: string; beliId: string }> = []
    const skipped: Array<{ name: string; beliId: string; reason: string }> = []
    const errors: Array<{ name: string; beliId: string; error: string }> = []
    let geocodeCount = 0

    for (const item of items) {
      if (!item.name || !item.beliId) {
        errors.push({
          name: item.name || 'Unknown',
          beliId: item.beliId || '',
          error: 'Missing name or beliId',
        })
        continue
      }

      if (existingBeliIds.has(String(item.beliId))) {
        skipped.push({
          name: item.name,
          beliId: item.beliId,
          reason: 'Already imported (matching Beli ID)',
        })
        continue
      }

      // Generate unique slug ID
      const baseSlug = generateRestaurantSlug(item.name, item.location)
      let slug = baseSlug
      let suffix = 2
      while (usedIds.has(slug)) {
        slug = `${baseSlug}-${suffix++}`
      }
      usedIds.add(slug)

      // Geocode only if coordinates are missing
      let latitude = item.latitude != null ? Number(item.latitude) : null
      let longitude = item.longitude != null ? Number(item.longitude) : null
      if ((latitude == null || longitude == null) && item.address) {
        if (geocodeCount > 0) await sleep(1100)
        const coords = await geocodeAddressServer(item.address)
        geocodeCount++
        if (coords) {
          latitude = coords.latitude
          longitude = coords.longitude
        }
      }

      // Resolve exact street address from coordinates when Beli only provided neighborhood/city
      let resolvedAddress = item.address || ''
      if (latitude != null && longitude != null) {
        if (geocodeCount > 0) await sleep(1100)
        resolvedAddress = await resolveExactAddress({
          name: item.name,
          fallbackAddress: resolvedAddress,
          latitude,
          longitude,
        })
        geocodeCount++
      }

      // Use personal photos if provided; otherwise fall back to Beli top dish photos
      let candidatePhotos = item.photos || []
      if (candidatePhotos.length === 0 && item.beliId) {
        candidatePhotos = await fetchBeliBackupPhotos(item.beliId, 3)
      }

      // Mirror photos into Supabase Storage as WebP (gracefully returns [] if none)
      const mirroredPhotos = await mirrorPhotosToSupabase(
        supabase,
        slug,
        candidatePhotos
      )

      const cuisineTypes =
        item.cuisineTypes && item.cuisineTypes.length > 0
          ? item.cuisineTypes
          : [Cuisine.ASIAN_FUSION]

      const { error: insertError } = await supabase.from('restaurants').insert([
        {
          id: slug,
          name: item.name.trim(),
          cuisine_types: cuisineTypes,
          location: item.location || 'Unknown',
          address: resolvedAddress,
          photos: mirroredPhotos,
          review: (item.review || '').trim(),
          latitude,
          longitude,
          beli_id: String(item.beliId),
          beli_score: item.score != null ? Number(item.score) : null,
          source: 'beli',
        },
      ])

      if (insertError) {
        errors.push({
          name: item.name,
          beliId: item.beliId,
          error: insertError.message,
        })
      } else {
        existingBeliIds.add(String(item.beliId))
        imported.push({ id: slug, name: item.name, beliId: item.beliId })
      }
    }

    if (imported.length > 0) {
      revalidatePath('/')
    }

    return NextResponse.json({
      imported,
      skipped,
      errors,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('Error in POST /api/beli/import:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

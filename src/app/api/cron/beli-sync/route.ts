import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@supabase/supabase-js'
import {
  BeliApiError,
  BeliConfigError,
  fetchAllBeliRankedRestaurants,
  fetchBeliBackupPhotos,
  isBeliConfigured,
} from '@/lib/beli/client'
import { generateRestaurantSlug, matchBeliCandidates } from '@/lib/beli/dedupe'
import { mirrorPhotosToSupabase } from '@/lib/beli/photo-mirror'
import {
  looksLikeExactStreetAddress,
  resolveExactAddress,
} from '@/lib/beli/address-resolver'
import { Cuisine } from '@/types/restaurant'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function isAuthorizedCronRequest(request: Request): { ok: boolean; reason?: string } {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return { ok: false, reason: 'CRON_SECRET is not configured on the server' }
  }

  const authHeader = request.headers.get('authorization') || ''
  const expected = `Bearer ${cronSecret}`

  const a = Buffer.from(authHeader)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Unauthorized' }
  }

  return { ok: true }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function geocodeAddress(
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

export async function GET(request: Request) {
  const auth = isAuthorizedCronRequest(request)
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.reason },
      { status: auth.reason === 'Unauthorized' ? 401 : 500 }
    )
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: 'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for cron sync' },
      { status: 500 }
    )
  }

  const minScoreEnv = parseFloat(process.env.BELI_MIN_SCORE || '7.5')
  const minScore = Number.isNaN(minScoreEnv) ? 7.5 : minScoreEnv
  const allowUnmappedCities = process.env.BELI_ALLOW_UNMAPPED_CITIES !== 'false'

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    // Query Supabase first so every daily cron run keeps Supabase Free Tier active
    // even if Beli is temporarily unavailable or unconfigured.
    const { data: existingRows, error: dbError } = await supabase
      .from('restaurants')
      .select('id, name, location, address, latitude, longitude, beli_id, beli_score, review, photos')

    if (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 500 })
    }

    if (!isBeliConfigured()) {
      return NextResponse.json({
        ok: true,
        keepAliveOnly: true,
        restaurantCount: (existingRows || []).length,
        note: 'Supabase keep-alive succeeded; Beli credentials are not configured.',
      })
    }

    const { entries } = await fetchAllBeliRankedRestaurants({
      forceRefresh: true,
      minScoreForDetailHydration: minScore,
    })

    const eligible = entries.filter((e) => e.score >= minScore && e.isAsian)

    const existing = existingRows || []
    const existingById = new Map(existing.map((r) => [r.id, r]))
    const usedIds = new Set(existing.map((r) => r.id))

    const candidates = matchBeliCandidates(eligible, existing)

    const inserted: string[] = []
    const linked: string[] = []
    const scoresUpdated: string[] = []
    const errors: Array<{ name: string; error: string }> = []
    let geocodeCount = 0

    // 1. Keep linked restaurants fresh (score shifts, newly added Beli notes/photos if empty, exact address if non-specific)
    for (const c of candidates) {
      if (c.status !== 'linked' || !c.matchedRestaurantId) continue
      const current = existingById.get(c.matchedRestaurantId)
      if (!current) continue

      const updates: Record<string, any> = {}
      const changes: string[] = []

      const currentScore =
        current.beli_score != null ? Math.round(Number(current.beli_score) * 10) / 10 : null
      if (currentScore !== c.score) {
        updates.beli_score = c.score
        changes.push(`score ${currentScore ?? 'none'}->${c.score}`)
      }

      if ((!current.review || !current.review.trim()) && c.review && c.review.trim()) {
        updates.review = c.review.trim()
        changes.push('added notes')
      }

      if (!current.photos || current.photos.length === 0) {
        let candidatePhotos = c.photos
        if (candidatePhotos.length === 0) {
          await sleep(400)
          candidatePhotos = await fetchBeliBackupPhotos(c.beliId, 3)
        }
        if (candidatePhotos.length > 0) {
          const mirrored = await mirrorPhotosToSupabase(supabase, current.id, candidatePhotos)
          if (mirrored.length > 0) {
            updates.photos = mirrored
            changes.push(`added ${mirrored.length} photo(s)`)
          }
        }
      }

      if (
        !looksLikeExactStreetAddress(current.address || '') &&
        current.latitude != null &&
        current.longitude != null
      ) {
        if (geocodeCount > 0) await sleep(1100)
        const resolved = await resolveExactAddress({
          name: current.name,
          fallbackAddress: current.address || '',
          latitude: Number(current.latitude),
          longitude: Number(current.longitude),
        })
        geocodeCount++
        if (resolved && resolved !== current.address) {
          updates.address = resolved
          changes.push('enriched address')
        }
      }

      if (Object.keys(updates).length > 0) {
        const { error } = await supabase
          .from('restaurants')
          .update(updates)
          .eq('id', c.matchedRestaurantId)
        if (error) {
          errors.push({ name: c.name, error: error.message })
        } else {
          scoresUpdated.push(`${c.name} (${changes.join(', ')})`)
        }
      }
    }

    // 2. Link possible duplicates without overwriting existing reviews/photos
    for (const c of candidates) {
      if (c.status !== 'possible_duplicate' || !c.matchedRestaurantId) continue
      const { error } = await supabase
        .from('restaurants')
        .update({ beli_id: c.beliId, beli_score: c.score })
        .eq('id', c.matchedRestaurantId)
      if (error) {
        errors.push({ name: c.name, error: error.message })
      } else {
        linked.push(c.name)
      }
    }

    // 3. Insert newly eligible Asian restaurants
    for (const c of candidates) {
      if (c.status !== 'new') continue
      if (!allowUnmappedCities && !c.isLocationMapped) continue

      const baseSlug = generateRestaurantSlug(c.name, c.mappedLocation)
      let slug = baseSlug
      let suffix = 2
      while (usedIds.has(slug)) {
        slug = `${baseSlug}-${suffix++}`
      }
      usedIds.add(slug)

      let latitude = c.latitude ?? null
      let longitude = c.longitude ?? null
      if ((latitude == null || longitude == null) && c.address) {
        if (geocodeCount > 0) await sleep(1100)
        const coords = await geocodeAddress(c.address)
        geocodeCount++
        if (coords) {
          latitude = coords.latitude
          longitude = coords.longitude
        }
      }

      let resolvedAddress = c.address
      if (latitude != null && longitude != null) {
        if (geocodeCount > 0) await sleep(1100)
        resolvedAddress = await resolveExactAddress({
          name: c.name,
          fallbackAddress: c.address,
          latitude,
          longitude,
        })
        geocodeCount++
      }

      let candidatePhotos = c.photos
      if (candidatePhotos.length === 0) {
        await sleep(400)
        candidatePhotos = await fetchBeliBackupPhotos(c.beliId, 3)
      }

      const mirroredPhotos = await mirrorPhotosToSupabase(supabase, slug, candidatePhotos)
      const cuisineTypes =
        c.mappedCuisines.length > 0 ? c.mappedCuisines : [Cuisine.ASIAN_FUSION]

      const { error } = await supabase.from('restaurants').insert([
        {
          id: slug,
          name: c.name,
          cuisine_types: cuisineTypes,
          location: c.mappedLocation,
          address: resolvedAddress,
          photos: mirroredPhotos,
          review: c.review || '',
          latitude,
          longitude,
          beli_id: c.beliId,
          beli_score: c.score,
          source: 'beli',
        },
      ])

      if (error) {
        errors.push({ name: c.name, error: error.message })
      } else {
        inserted.push(c.name)
      }
    }

    if (inserted.length > 0 || linked.length > 0 || scoresUpdated.length > 0) {
      revalidatePath('/')
    }

    return NextResponse.json({
      ok: true,
      minScore,
      totalRanked: entries.length,
      eligibleAsian: eligible.length,
      insertedCount: inserted.length,
      linkedCount: linked.length,
      scoresUpdatedCount: scoresUpdated.length,
      inserted,
      linked,
      scoresUpdated,
      errors,
    })
  } catch (error) {
    if (error instanceof BeliConfigError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (error instanceof BeliApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status === 401 ? 502 : error.status }
      )
    }
    console.error('Error in GET /api/cron/beli-sync:', error)
    return NextResponse.json(
      { error: 'Internal server error during Beli cron sync' },
      { status: 500 }
    )
  }
}

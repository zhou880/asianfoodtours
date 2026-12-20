import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import * as path from 'path'
import {
  fetchAllBeliRankedRestaurants,
  fetchBeliBackupPhotos,
  isBeliConfigured,
} from '../lib/beli/client'
import { generateRestaurantSlug, matchBeliCandidates } from '../lib/beli/dedupe'
import { mirrorPhotosToSupabase } from '../lib/beli/photo-mirror'
import { resolveExactAddress } from '../lib/beli/address-resolver'
import { Cuisine } from '../types/restaurant'

// Load .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

interface CliArgs {
  minScore: number
  asianOnly: boolean
  execute: boolean
  linkExisting: boolean
  allowUnmappedCities: boolean
}

function parseArgs(argv: string[]): CliArgs {
  let minScore = 7.5
  let asianOnly = true
  let execute = false
  let linkExisting = false
  let allowUnmappedCities = false

  for (const arg of argv) {
    if (arg.startsWith('--min-score=')) {
      const parsed = parseFloat(arg.split('=')[1])
      if (!Number.isNaN(parsed)) minScore = parsed
    } else if (arg === '--all-cuisines') {
      asianOnly = false
    } else if (arg === '--execute') {
      execute = true
    } else if (arg === '--dry-run') {
      execute = false
    } else if (arg === '--link-existing') {
      linkExisting = true
    } else if (arg === '--allow-unmapped-cities') {
      allowUnmappedCities = true
    }
  }

  return { minScore, asianOnly, execute, linkExisting, allowUnmappedCities }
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

async function main() {
  const args = parseArgs(process.argv.slice(2))

  console.log('=== Beli Backfill CLI ===')
  console.log(`Mode:                  ${args.execute ? 'EXECUTE (writes to Supabase)' : 'DRY-RUN (preview only)'}`)
  console.log(`Min Beli Score:        ${args.minScore.toFixed(1)}`)
  console.log(`Cuisine Filter:        ${args.asianOnly ? 'Asian-related only' : 'All cuisines'}`)
  console.log(`Link Existing Matches: ${args.linkExisting ? 'Yes' : 'No (report only)'}`)
  console.log(`Unmapped Cities:       ${args.allowUnmappedCities ? 'Import with raw city name' : 'Skip & report'}\n`)

  if (!isBeliConfigured()) {
    console.error(
      '❌ Beli credentials missing in .env.local.\n' +
        'Set either:\n' +
        '  BELI_EMAIL=... & BELI_PASSWORD=...\n' +
        'or:\n' +
        '  BELI_ACCESS_TOKEN=... (and optional BELI_REFRESH_TOKEN=...)\n'
    )
    process.exit(1)
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
    process.exit(1)
  }

  if (args.execute && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('⚠️  SUPABASE_SERVICE_ROLE_KEY not set — falling back to anon key (writes may fail under RLS)\n')
  }

  const supabase = createClient(supabaseUrl, supabaseKey)

  // 1. Fetch all Beli ranked entries
  const { entries } = await fetchAllBeliRankedRestaurants({
    forceRefresh: true,
    minScoreForDetailHydration: args.minScore,
    onProgress: (msg) => console.log(`[beli] ${msg}`),
  })

  const aboveThreshold = entries.filter((e) => e.score >= args.minScore)
  const excludedNonAsian = aboveThreshold.filter((e) => !e.isAsian)
  const eligible = args.asianOnly
    ? aboveThreshold.filter((e) => e.isAsian)
    : aboveThreshold

  // 2. Load existing Supabase restaurants for deduplication
  const { data: existingRows, error: dbError } = await supabase
    .from('restaurants')
    .select('id, name, location, address, latitude, longitude, beli_id')

  if (dbError) {
    console.error('❌ Failed to query Supabase restaurants:', dbError.message)
    console.error('Make sure you have run supabase/migrations/add-beli-fields.sql in Supabase SQL Editor.')
    process.exit(1)
  }

  const candidates = matchBeliCandidates(eligible, existingRows || [])

  const newCandidates = candidates.filter((c) => c.status === 'new')
  const duplicateCandidates = candidates.filter((c) => c.status === 'possible_duplicate')
  const linkedCandidates = candidates.filter((c) => c.status === 'linked')

  const readyToInsert = newCandidates.filter(
    (c) => args.allowUnmappedCities || c.isLocationMapped
  )
  const skippedUnmapped = newCandidates.filter(
    (c) => !args.allowUnmappedCities && !c.isLocationMapped
  )

  console.log('\n=== Backfill Summary ===')
  console.log(`Total Beli ranked places:        ${entries.length}`)
  console.log(`Score >= ${args.minScore.toFixed(1)}:                    ${aboveThreshold.length}`)
  console.log(`Eligible (${args.asianOnly ? 'Asian' : 'All'}):                 ${eligible.length}`)
  console.log(`  - Already linked (skipped):    ${linkedCandidates.length}`)
  console.log(`  - Possible existing matches:   ${duplicateCandidates.length}`)
  console.log(`  - New & ready to insert:       ${readyToInsert.length}`)
  console.log(`  - New in unmapped cities:      ${skippedUnmapped.length}`)
  if (args.asianOnly) {
    console.log(`Excluded non-Asian >= ${args.minScore.toFixed(1)}:       ${excludedNonAsian.length}`)
  }

  if (readyToInsert.length > 0) {
    console.log('\n--- Ready to Insert ---')
    for (const c of readyToInsert) {
      console.log(
        `  [${c.score.toFixed(1)}] ${c.name} | ${c.mappedLocation}${c.isLocationMapped ? '' : ' (city)'} | ${c.mappedCuisines.join(', ')} | notes:${c.review ? 'yes' : 'no'} photos:${c.photos.length}`
      )
    }
  }

  if (duplicateCandidates.length > 0) {
    console.log('\n--- Possible Duplicates (Existing Matches) ---')
    for (const c of duplicateCandidates) {
      console.log(
        `  [${c.score.toFixed(1)}] "${c.name}" -> existing "${c.matchedRestaurantName}" (${c.matchReason})`
      )
    }
  }

  if (skippedUnmapped.length > 0) {
    console.log('\n--- Skipped: Unmapped Cities (re-run with --allow-unmapped-cities to import) ---')
    for (const c of skippedUnmapped) {
      console.log(
        `  [${c.score.toFixed(1)}] ${c.name} | city: "${c.mappedLocation}" | ${c.mappedCuisines.join(', ')}`
      )
    }
  }

  if (args.asianOnly && excludedNonAsian.length > 0) {
    console.log('\n--- Excluded Non-Asian Spots >= threshold (check for miscategorized Asian gems) ---')
    for (const e of excludedNonAsian.slice(0, 30)) {
      console.log(
        `  [${e.score.toFixed(1)}] ${e.name} (${e.city || 'unknown'}) | Beli tags: ${e.rawCuisines.join(', ') || 'none'}`
      )
    }
    if (excludedNonAsian.length > 30) {
      console.log(`  ... and ${excludedNonAsian.length - 30} more`)
    }
  }

  if (!args.execute) {
    console.log('\nDry run complete. No changes were written to Supabase.')
    console.log('To apply: npm run backfill:beli -- --link-existing')
    return
  }

  // Execute mode: optionally link existing duplicates first
  let linkedCount = 0
  if (args.linkExisting && duplicateCandidates.length > 0) {
    console.log(`\nLinking ${duplicateCandidates.length} existing matches...`)
    for (const c of duplicateCandidates) {
      if (!c.matchedRestaurantId) continue
      const { error } = await supabase
        .from('restaurants')
        .update({ beli_id: c.beliId, beli_score: c.score })
        .eq('id', c.matchedRestaurantId)
      if (error) {
        console.error(`  ❌ Failed to link ${c.name}:`, error.message)
      } else {
        linkedCount++
        console.log(`  ✓ Linked ${c.name} -> ${c.matchedRestaurantId} (${c.score.toFixed(1)})`)
      }
    }
  }

  // Execute mode: insert new restaurants
  const usedIds = new Set<string>((existingRows || []).map((r) => r.id))
  let insertedCount = 0
  let failedCount = 0
  let geocodeCount = 0

  console.log(`\nImporting ${readyToInsert.length} new Beli restaurants...`)
  for (const c of readyToInsert) {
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
      failedCount++
      console.error(`  ❌ Failed to insert ${c.name}:`, error.message)
    } else {
      insertedCount++
      console.log(
        `  ✓ Inserted ${c.name} (${slug}) | score=${c.score.toFixed(1)} | photos=${mirroredPhotos.length}`
      )
    }
  }

  console.log('\n=== Backfill Complete ===')
  console.log(`Inserted: ${insertedCount}`)
  console.log(`Linked:   ${linkedCount}`)
  console.log(`Failed:   ${failedCount}`)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Backfill failed:', err)
    process.exit(1)
  })

import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import * as path from 'path'
import { fetchBeliBackupPhotos, isBeliConfigured } from '../lib/beli/client'
import { mirrorPhotosToSupabase } from '../lib/beli/photo-mirror'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

const isExecute = process.argv.includes('--execute')
const MAX_BACKUP_PHOTOS = 3

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
  if (!isBeliConfigured()) {
    console.error('Missing Beli credentials in .env.local')
    process.exit(1)
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
    process.exit(1)
  }

  console.log(
    isExecute
      ? 'Backfilling Beli dish-rec backup photos in EXECUTE mode...\n'
      : 'Backfilling Beli dish-rec backup photos in DRY-RUN mode (pass --execute to save)...\n'
  )

  const supabase = createClient(supabaseUrl, supabaseKey)
  const { data: rows, error } = await supabase
    .from('restaurants')
    .select('id, name, beli_id, photos')
    .not('beli_id', 'is', null)
    .order('name', { ascending: true })

  if (error || !rows) {
    console.error('Failed to query restaurants:', error?.message)
    process.exit(1)
  }

  const targets = rows.filter((r) => !r.photos || r.photos.length === 0)
  console.log(`Found ${targets.length} Beli restaurants with no photos (out of ${rows.length} linked).\n`)

  let updated = 0
  let noPhotosAvailable = 0
  let totalPhotosMirrored = 0

  for (let i = 0; i < targets.length; i++) {
    const r = targets[i]
    if (i > 0) await sleep(400)

    const backupUrls = await fetchBeliBackupPhotos(r.beli_id, MAX_BACKUP_PHOTOS)
    if (backupUrls.length === 0) {
      console.log(`  - ${r.name}: no dish photos available on Beli`)
      noPhotosAvailable++
      continue
    }

    if (!isExecute) {
      console.log(`  ✓ ${r.name}: found ${backupUrls.length} backup photo(s)`)
      updated++
      totalPhotosMirrored += backupUrls.length
      continue
    }

    const mirrored = await mirrorPhotosToSupabase(supabase, r.id, backupUrls)
    if (mirrored.length === 0) {
      console.log(`  - ${r.name}: failed to mirror backup photos`)
      noPhotosAvailable++
      continue
    }

    const { error: upErr } = await supabase
      .from('restaurants')
      .update({ photos: mirrored })
      .eq('id', r.id)

    if (upErr) {
      console.error(`  ❌ ${r.name}: DB update failed: ${upErr.message}`)
    } else {
      console.log(`  ✓ ${r.name}: mirrored ${mirrored.length} WebP photo(s)`)
      updated++
      totalPhotosMirrored += mirrored.length
    }
  }

  console.log('\n=== Summary ===')
  console.log(`Restaurants updated:       ${updated}`)
  console.log(`Total WebP photos added:   ${totalPhotosMirrored}`)
  console.log(`No photos available/found: ${noPhotosAvailable}`)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })

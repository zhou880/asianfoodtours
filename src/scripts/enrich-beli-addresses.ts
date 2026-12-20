import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import * as path from 'path'
import {
  looksLikeExactStreetAddress,
  resolveExactAddress,
} from '../lib/beli/address-resolver'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

const isExecute = process.argv.includes('--execute')

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
    process.exit(1)
  }

  console.log(
    isExecute
      ? 'Enriching non-specific restaurant addresses in EXECUTE mode...\n'
      : 'Enriching non-specific restaurant addresses in DRY-RUN mode (pass --execute to save)...\n'
  )

  const supabase = createClient(supabaseUrl, supabaseKey)
  const { data: rows, error } = await supabase
    .from('restaurants')
    .select('id, name, address, latitude, longitude, source')
    .order('name', { ascending: true })

  if (error || !rows) {
    console.error('Failed to load restaurants:', error?.message)
    process.exit(1)
  }

  const targets = rows.filter(
    (r) =>
      r.latitude != null &&
      r.longitude != null &&
      !looksLikeExactStreetAddress(r.address || '')
  )

  console.log(`Found ${targets.length} restaurants with non-specific addresses (out of ${rows.length} total).\n`)

  let updated = 0
  let unchanged = 0

  for (let i = 0; i < targets.length; i++) {
    const r = targets[i]
    if (i > 0) await sleep(1100)

    const resolved = await resolveExactAddress({
      name: r.name,
      fallbackAddress: r.address || '',
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
    })

    if (resolved && resolved !== r.address) {
      console.log(`  ✓ ${r.name}`)
      console.log(`      old: ${r.address}`)
      console.log(`      new: ${resolved}`)
      if (isExecute) {
        const { error: upErr } = await supabase
          .from('restaurants')
          .update({ address: resolved })
          .eq('id', r.id)
        if (upErr) {
          console.error(`      ❌ update failed: ${upErr.message}`)
          continue
        }
      }
      updated++
    } else {
      console.log(`  - ${r.name}: unchanged (${r.address})`)
      unchanged++
    }
  }

  console.log('\n=== Summary ===')
  console.log(`Updated:   ${updated}`)
  console.log(`Unchanged: ${unchanged}`)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })

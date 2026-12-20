import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAuth } from '@/lib/supabase/auth'
import { mirrorPhotosToSupabase } from '@/lib/beli/photo-mirror'

export const dynamic = 'force-dynamic'

// GET all restaurants (public)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const fresh = searchParams.get('fresh') === '1'

    const supabase = await createClient()

    const { data, error } = await supabase
      .from('restaurants')
      .select('*')
      .order('beli_score', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json(data, {
      headers: fresh
        ? { 'Cache-Control': 'no-store' }
        : { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (error) {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// POST create restaurant (admin only)
export async function POST(request: Request) {
  try {
    await requireAuth()

    const supabase = await createClient()
    const body = await request.json()

    // Mirror & WebP-compress any external photo URLs (e.g. Beli imports or pasted URLs)
    // into Supabase Storage; already-hosted Supabase URLs are kept as-is.
    if (Array.isArray(body.photos) && body.photos.length > 0 && body.id) {
      const hasExternal = body.photos.some(
        (u: unknown) =>
          typeof u === 'string' &&
          u.startsWith('http') &&
          !u.includes('/storage/v1/object/public/restaurant-images/')
      )
      if (hasExternal) {
        body.photos = await mirrorPhotosToSupabase(supabase, body.id, body.photos)
      }
    }

    const { data, error } = await supabase
      .from('restaurants')
      .insert([body])
      .select()
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    revalidatePath('/')

    return NextResponse.json(data, { status: 201 })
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

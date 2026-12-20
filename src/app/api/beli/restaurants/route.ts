import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireAuth } from '@/lib/supabase/auth'
import {
  BeliApiError,
  BeliConfigError,
  fetchAllBeliRankedRestaurants,
  isBeliConfigured,
} from '@/lib/beli/client'
import { matchBeliCandidates } from '@/lib/beli/dedupe'
import { BeliFetchStats } from '@/lib/beli/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    await requireAuth()

    if (!isBeliConfigured()) {
      return NextResponse.json(
        {
          configured: false,
          error:
            'Beli credentials are not configured on the server. Add BELI_ACCESS_TOKEN (and optionally BELI_REFRESH_TOKEN), or BELI_EMAIL / BELI_PHONE + BELI_PASSWORD to .env.local.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const { searchParams } = new URL(request.url)
    const minScoreParam = parseFloat(searchParams.get('minScore') ?? '7.5')
    const minScore = Number.isNaN(minScoreParam) ? 7.5 : minScoreParam
    const asianOnly = searchParams.get('asianOnly') !== 'false'
    const forceRefresh = searchParams.get('refresh') === 'true'

    const { entries, cachedAt, fromCache } = await fetchAllBeliRankedRestaurants({
      forceRefresh,
      minScoreForDetailHydration: minScore,
    })

    const meetingScore = entries.filter((e) => e.score >= minScore)
    const asianMeetingScore = meetingScore.filter((e) => e.isAsian)
    const filteredEntries = asianOnly ? asianMeetingScore : meetingScore

    // Fetch existing restaurants from Supabase for deduplication
    const supabase = await createClient()
    const { data: existingRows, error: dbError } = await supabase
      .from('restaurants')
      .select('id, name, location, address, latitude, longitude, beli_id')

    if (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 500 })
    }

    const candidates = matchBeliCandidates(filteredEntries, existingRows || [])

    const unmappedCities = Array.from(
      new Set(
        candidates
          .filter((c) => !c.isLocationMapped && c.status !== 'linked')
          .map((c) => c.mappedLocation)
          .filter(Boolean)
      )
    ).sort()

    const stats: BeliFetchStats = {
      totalRanked: entries.length,
      meetingScoreThreshold: meetingScore.length,
      asianEligible: asianMeetingScore.length,
      newCount: candidates.filter((c) => c.status === 'new').length,
      linkedCount: candidates.filter((c) => c.status === 'linked').length,
      duplicateCount: candidates.filter((c) => c.status === 'possible_duplicate').length,
      unmappedCities,
    }

    return NextResponse.json(
      {
        configured: true,
        cachedAt,
        fromCache,
        minScore,
        asianOnly,
        stats,
        items: candidates,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (error instanceof BeliConfigError) {
      return NextResponse.json(
        { configured: false, error: error.message },
        { status: 400 }
      )
    }
    if (error instanceof BeliApiError) {
      return NextResponse.json(
        { configured: true, error: error.message },
        { status: error.status === 401 ? 502 : error.status }
      )
    }
    console.error('Error in GET /api/beli/restaurants:', error)
    return NextResponse.json(
      { error: 'Failed to fetch Beli restaurants' },
      { status: 500 }
    )
  }
}

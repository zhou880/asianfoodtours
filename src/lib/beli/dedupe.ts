import { RestaurantDB } from '@/types/restaurant'
import { BeliCandidate, BeliNormalizedEntry } from './types'

const GENERIC_SINGLE_WORDS = new Set([
  'village',
  'house',
  'palace',
  'garden',
  'kitchen',
  'cafe',
  'bar',
  'grill',
  'bakery',
  'bistro',
  'room',
  'club',
  'tea',
  'sushi',
  'ramen',
  'thai',
  'chinese',
  'korean',
  'japanese',
  'vietnamese',
  'indian',
  'asian',
  'noodle',
  'noodles',
  'dumpling',
  'dumplings',
  'express',
  'taste',
  'fusion',
  'curry',
])

export function normalizeRestaurantName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|restaurant|nyc|sf|chicago|london)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stemToken(token: string): string {
  // Light suffix normalization for common cuisine/plural variants (e.g. malaysian -> malaysia)
  if (token === 'malaysian') return 'malaysia'
  if (token === 'singaporean') return 'singapore'
  if (token === 'indonesian') return 'indonesia'
  if (token.length > 4 && token.endsWith('s')) return token.slice(0, -1)
  return token
}

function tokenSet(normalized: string): Set<string> {
  return new Set(
    normalized
      .split(' ')
      .filter((t) => t && t !== 'and' && t !== 'of')
      .map(stemToken)
  )
}

export function generateRestaurantSlug(name: string, location?: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')

  if (!location) return base || `restaurant-${Date.now()}`

  const locSlug = location
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')

  return base ? `${base}-${locSlug}` : `restaurant-${locSlug}-${Date.now()}`
}

/**
 * Haversine distance in meters between two lat/lng points.
 */
export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

function isWholeWordPhraseContained(haystack: string, needle: string): boolean {
  if (needle.length < 6) return false
  const needleTokens = needle.split(' ').filter(Boolean)
  if (needleTokens.length === 1 && GENERIC_SINGLE_WORDS.has(needleTokens[0])) {
    return false
  }
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(haystack)
}

function namesLookSimilar(aRaw: string, bRaw: string): boolean {
  const aExact = aRaw.trim().toLowerCase()
  const bExact = bRaw.trim().toLowerCase()
  if (aExact === bExact) return true

  const a = normalizeRestaurantName(aRaw)
  const b = normalizeRestaurantName(bRaw)
  if (!a || !b) return false
  if (a === b) return true

  // Whole-word prefix/phrase containment (e.g. "Burma Love" in "Burma Love Valencia")
  if (isWholeWordPhraseContained(b, a) || isWholeWordPhraseContained(a, b)) {
    return true
  }

  // High token overlap (handles "Penang Malaysian & Thai Cuisine" vs "Penang Malaysia & Thai Cuisine")
  const setA = tokenSet(a)
  const setB = tokenSet(b)
  if (setA.size >= 2 && setB.size >= 2) {
    let intersection = 0
    for (const tok of setA) {
      if (setB.has(tok)) intersection++
    }
    const union = setA.size + setB.size - intersection
    if (union > 0 && intersection / union >= 0.75) {
      return true
    }
  }

  return false
}

/**
 * Annotates normalized Beli entries with deduplication status against existing Supabase rows.
 */
export function matchBeliCandidates(
  entries: BeliNormalizedEntry[],
  existingRestaurants: Pick<
    RestaurantDB,
    'id' | 'name' | 'location' | 'address' | 'latitude' | 'longitude' | 'beli_id'
  >[]
): BeliCandidate[] {
  const byBeliId = new Map<string, (typeof existingRestaurants)[number]>()
  for (const r of existingRestaurants) {
    if (r.beli_id) {
      byBeliId.set(String(r.beli_id), r)
    }
  }

  return entries.map((entry) => {
    // 1. Exact beli_id match
    const exact = byBeliId.get(entry.beliId)
    if (exact) {
      return {
        ...entry,
        status: 'linked',
        matchedRestaurantId: exact.id,
        matchedRestaurantName: exact.name,
        matchReason: 'Matched by Beli ID',
      }
    }

    // 2. Fuzzy match by name + location or coordinate proximity
    for (const existing of existingRestaurants) {
      const nameMatch = namesLookSimilar(entry.name, existing.name)
      if (!nameMatch) continue

      // Check coordinate proximity (< 150m) if both have coordinates
      if (
        entry.latitude != null &&
        entry.longitude != null &&
        existing.latitude != null &&
        existing.longitude != null
      ) {
        const dist = distanceMeters(
          entry.latitude,
          entry.longitude,
          Number(existing.latitude),
          Number(existing.longitude)
        )
        if (dist <= 150) {
          return {
            ...entry,
            status: 'possible_duplicate',
            matchedRestaurantId: existing.id,
            matchedRestaurantName: existing.name,
            matchReason: `Name match within ${Math.round(dist)}m`,
          }
        }
      }

      // Check location / city match
      const sameLocation =
        existing.location.toLowerCase() === entry.mappedLocation.toLowerCase() ||
        (entry.city && existing.address.toLowerCase().includes(entry.city.toLowerCase()))

      if (sameLocation) {
        return {
          ...entry,
          status: 'possible_duplicate',
          matchedRestaurantId: existing.id,
          matchedRestaurantName: existing.name,
          matchReason: `Name + location match (${existing.location})`,
        }
      }
    }

    return {
      ...entry,
      status: 'new',
    }
  })
}

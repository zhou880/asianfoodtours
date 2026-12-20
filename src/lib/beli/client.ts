import { mapBeliCuisines } from './cuisine-mapper'
import { mapBeliLocation } from './location-mapper'
import {
  BeliBusinessRaw,
  BeliNormalizedEntry,
  BeliPhotoRaw,
  BeliScoreRaw,
} from './types'

const API_BASE =
  process.env.BELI_API_BASE_URL || 'https://backoffice-service-t57o3dxfca-nn.a.run.app'
const ONBOARD_BASE =
  process.env.BELI_ONBOARD_BASE_URL ||
  'https://backoffice-service-onboarding-t57o3dxfca-nn.a.run.app'

const DEFAULT_HEADERS: Record<string, string> = {
  Origin: 'capacitor://localhost',
  Accept: 'application/json',
  'Accept-Language': 'en-US,en;q=0.9',
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
}

const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes
const DEFAULT_RATE_LIMIT_MS = Number(process.env.BELI_RATE_LIMIT_MS || '1500')

interface CachedBeliSnapshot {
  fetchedAt: number
  userId: string
  entries: BeliNormalizedEntry[]
}

interface TokenState {
  accessToken: string | null
  refreshToken: string | null
}

const tokenState: TokenState = {
  accessToken: null,
  refreshToken: null,
}

let cachedSnapshot: CachedBeliSnapshot | null = null

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class BeliConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BeliConfigError'
  }
}

export class BeliApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'BeliApiError'
    this.status = status
  }
}

export function isBeliConfigured(): boolean {
  const hasToken = Boolean(process.env.BELI_ACCESS_TOKEN || process.env.BELI_REFRESH_TOKEN)
  const hasCreds = Boolean(
    (process.env.BELI_EMAIL || process.env.BELI_PHONE) && process.env.BELI_PASSWORD
  )
  return hasToken || hasCreds
}

async function loginWithCredentials(): Promise<string> {
  const email = process.env.BELI_EMAIL?.trim()
  const phoneNo = process.env.BELI_PHONE?.trim()
  const password = process.env.BELI_PASSWORD

  if ((!email && !phoneNo) || !password) {
    throw new BeliConfigError(
      'Beli credentials are not configured. Set BELI_ACCESS_TOKEN (and optionally BELI_REFRESH_TOKEN), or BELI_EMAIL / BELI_PHONE + BELI_PASSWORD in .env.local.'
    )
  }

  const body: Record<string, string> = { password }
  if (email) body.email = email
  else if (phoneNo) body.phone_no = phoneNo

  const response = await fetch(`${ONBOARD_BASE}/api/token/`, {
    method: 'POST',
    headers: {
      ...DEFAULT_HEADERS,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new BeliApiError(
      `Beli login failed (HTTP ${response.status}): ${text || response.statusText}`,
      response.status
    )
  }

  const data = await response.json()
  if (!data?.access) {
    throw new BeliApiError('Beli login succeeded but returned no access token', 500)
  }

  tokenState.accessToken = data.access
  if (data.refresh) {
    tokenState.refreshToken = data.refresh
  }
  return data.access
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = tokenState.refreshToken || process.env.BELI_REFRESH_TOKEN?.trim()
  if (!refresh) return null

  const response = await fetch(`${ONBOARD_BASE}/api/token/refresh/`, {
    method: 'POST',
    headers: {
      ...DEFAULT_HEADERS,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refresh }),
  })

  if (!response.ok) {
    return null
  }

  const data = await response.json()
  if (data?.access) {
    tokenState.accessToken = data.access
    return data.access
  }

  return null
}

async function getAccessToken(): Promise<string> {
  if (tokenState.accessToken) {
    return tokenState.accessToken
  }

  if (process.env.BELI_ACCESS_TOKEN?.trim()) {
    tokenState.accessToken = process.env.BELI_ACCESS_TOKEN.trim()
    tokenState.refreshToken = process.env.BELI_REFRESH_TOKEN?.trim() || null
    return tokenState.accessToken
  }

  if (process.env.BELI_REFRESH_TOKEN?.trim()) {
    tokenState.refreshToken = process.env.BELI_REFRESH_TOKEN.trim()
    const refreshed = await refreshAccessToken()
    if (refreshed) return refreshed
  }

  return loginWithCredentials()
}

async function beliRequest<T = any>(
  baseUrl: string,
  path: string,
  options?: { retryOnAuth?: boolean; maxRetries?: number }
): Promise<T> {
  const retryOnAuth = options?.retryOnAuth ?? true
  const maxRetries = options?.maxRetries ?? 2

  let token = await getAccessToken()
  let attempt = 0

  while (true) {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'GET',
      headers: {
        ...DEFAULT_HEADERS,
        Authorization: `Bearer ${token}`,
      },
    })

    if (response.status === 401 && retryOnAuth) {
      tokenState.accessToken = null
      const refreshed = await refreshAccessToken()
      if (refreshed) {
        token = refreshed
        return beliRequest<T>(baseUrl, path, { retryOnAuth: false, maxRetries })
      }
      if ((process.env.BELI_EMAIL || process.env.BELI_PHONE) && process.env.BELI_PASSWORD) {
        token = await loginWithCredentials()
        return beliRequest<T>(baseUrl, path, { retryOnAuth: false, maxRetries })
      }
      throw new BeliApiError(
        'Beli access token expired or invalid. Refresh BELI_ACCESS_TOKEN / BELI_REFRESH_TOKEN or configure BELI_EMAIL + BELI_PASSWORD.',
        401
      )
    }

    if (response.status === 429 && attempt < maxRetries) {
      attempt++
      const backoffMs = 3000 * Math.pow(2, attempt)
      await sleep(backoffMs)
      continue
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new BeliApiError(
        `Beli API request failed (${path}, HTTP ${response.status}): ${text || response.statusText}`,
        response.status
      )
    }

    return response.json() as Promise<T>
  }
}

function unwrapResults<T>(payload: any): T[] {
  if (Array.isArray(payload)) return payload
  if (payload && Array.isArray(payload.results)) return payload.results
  if (payload && payload.results && typeof payload.results === 'object') {
    return [payload.results]
  }
  return []
}

async function getLoggedInUserId(): Promise<string> {
  const data = await beliRequest<any>(ONBOARD_BASE, '/api/user/logged-in/')
  const results = unwrapResults<any>(data)
  const user = results[0] || data
  const userId = user?.id || user?.user_id || user?.uuid

  if (!userId || typeof userId !== 'string') {
    throw new BeliApiError('Could not determine logged-in Beli user UUID from /api/user/logged-in/', 500)
  }

  return userId
}

function extractBusinessFromRankingRow(row: any): BeliBusinessRaw | null {
  if (!row || typeof row !== 'object') return null
  const candidate = row.business_full || row.business
  if (candidate && typeof candidate === 'object' && candidate.name) {
    return candidate as BeliBusinessRaw
  }
  if (row.name && (row.business_id != null || row.id != null)) {
    return {
      id: Number(row.business_id ?? row.id),
      name: row.name,
      city: row.city,
      borough: row.borough,
      neighborhood: row.neighborhood,
      country: row.country,
      address: row.address || row.formatted_address || row.street_address,
      state: row.state,
      postal_code: row.postal_code,
      lat: row.lat ?? row.latitude,
      lng: row.lng ?? row.longitude,
      cuisines: row.cuisines,
      default_category: row.default_category ?? row.category,
    }
  }
  return null
}

function buildAddress(business: BeliBusinessRaw): string {
  const explicit =
    business.formatted_address || business.address || business.street_address || ''
  if (explicit && explicit.trim().length > 0) {
    return explicit.trim()
  }

  const parts = [
    business.neighborhood,
    business.city || business.borough,
    business.state,
    business.country,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean)

  return parts.join(', ')
}

function parseNotesByBusiness(rawRows: any[], userId: string): Map<number, string> {
  const notesMap = new Map<number, string[]>()

  for (const row of rawRows) {
    if (!row || typeof row !== 'object') continue
    // Ignore superseded/deleted EAV note rows
    if (row.end_dt != null) continue
    // If rows include user field, ensure we only keep current user's notes
    const rowUser = row.user_id || row.user
    if (rowUser && String(rowUser) !== userId) continue

    const businessId = Number(
      row.business_id ?? (typeof row.business === 'object' ? row.business?.id : row.business)
    )
    if (!businessId || Number.isNaN(businessId)) continue

    const textVal = String(row.value ?? row.text ?? row.notes ?? '').trim()
    if (!textVal) continue

    const fieldName = String(
      row.field_name ?? (typeof row.field === 'object' ? row.field?.name : '') ?? ''
    ).toUpperCase()

    // Ignore internal non-note metadata if clearly unrelated
    if (fieldName && !/(NOTE|REVIEW|COMMENT|DISH|FAVORITE|SUMMARY|TEXT)/.test(fieldName)) {
      continue
    }

    const existing = notesMap.get(businessId) || []
    const formatted =
      fieldName.includes('DISH') && !textVal.toLowerCase().startsWith('favorite')
        ? `Favorite dishes: ${textVal}`
        : textVal

    if (!existing.includes(formatted)) {
      existing.push(formatted)
      notesMap.set(businessId, existing)
    }
  }

  const joined = new Map<number, string>()
  for (const [businessId, parts] of notesMap.entries()) {
    joined.set(businessId, parts.join('\n\n'))
  }
  return joined
}

function parsePhotosByBusiness(rawPhotos: BeliPhotoRaw[], userId: string): Map<number, string[]> {
  const grouped = new Map<number, BeliPhotoRaw[]>()

  for (const photo of rawPhotos) {
    if (!photo || typeof photo !== 'object') continue
    if (photo.user && String(photo.user) !== userId) continue
    const businessId = Number(photo.business)
    if (!businessId || Number.isNaN(businessId)) continue

    const list = grouped.get(businessId) || []
    list.push(photo)
    grouped.set(businessId, list)
  }

  const result = new Map<number, string[]>()
  for (const [businessId, list] of grouped.entries()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    const urls = list
      .map((p) => p.image || p.bb_image || p.thumbnail || p.bb_thumbnail || '')
      .filter((u) => typeof u === 'string' && u.startsWith('http'))
    if (urls.length > 0) {
      result.set(businessId, Array.from(new Set(urls)))
    }
  }
  return result
}

export interface FetchBeliOptions {
  forceRefresh?: boolean
  minScoreForDetailHydration?: number
  rateLimitMs?: number
  onProgress?: (msg: string) => void
}

/**
 * Fetches all ranked restaurants for the configured Beli user, joining:
 * - /api/user/logged-in/ (user UUID)
 * - /api/user-scores/{uuid}/ (scores & categories)
 * - /api/get-ranking/?user={uuid}&category=... (embedded business details)
 * - /api/datauserbusinesstext-sparse/ (user notes & favorite dishes)
 * - /api/user-business-photos/ (user-uploaded restaurant photos)
 * - /api/business/?id=... (fallback only for eligible spots missing business details)
 */
export async function fetchAllBeliRankedRestaurants(
  options?: FetchBeliOptions
): Promise<{ entries: BeliNormalizedEntry[]; cachedAt: number; fromCache: boolean }> {
  const forceRefresh = options?.forceRefresh ?? false
  const minScoreForHydration = options?.minScoreForDetailHydration ?? 7.0
  const rateLimitMs = options?.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS
  const log = options?.onProgress ?? (() => {})

  if (
    !forceRefresh &&
    cachedSnapshot &&
    Date.now() - cachedSnapshot.fetchedAt < CACHE_TTL_MS
  ) {
    return {
      entries: cachedSnapshot.entries,
      cachedAt: cachedSnapshot.fetchedAt,
      fromCache: true,
    }
  }

  log('Authenticating and loading Beli user profile...')
  const userId = await getLoggedInUserId()

  // 1. Fetch user scores (fallback to cached scores endpoint if needed)
  log('Fetching Beli user scores...')
  let scoreRows: BeliScoreRaw[] = []
  try {
    const scoresPayload = await beliRequest<any>(API_BASE, `/api/user-scores/${userId}/`)
    scoreRows = unwrapResults<BeliScoreRaw>(scoresPayload)
  } catch (err) {
    log('Primary user-scores endpoint failed, falling back to user-scores-cached...')
    const cachedPayload = await beliRequest<any>(API_BASE, `/api/user-scores-cached/${userId}/`)
    scoreRows = unwrapResults<BeliScoreRaw>(cachedPayload)
  }

  // Index best score per business_id
  const scoreByBusiness = new Map<number, BeliScoreRaw>()
  const categoriesSet = new Set<string>(['RES'])
  for (const row of scoreRows) {
    const bId = Number(row.business_id ?? (row as any).business?.id)
    if (!bId || Number.isNaN(bId)) continue
    const val = Number(row.value)
    if (Number.isNaN(val)) continue
    if (row.category) categoriesSet.add(row.category)

    const prev = scoreByBusiness.get(bId)
    if (!prev || val > Number(prev.value)) {
      scoreByBusiness.set(bId, { ...row, business_id: bId, value: val })
    }
  }

  // 2. Fetch ranking lists per category to hydrate Business metadata in bulk
  const businessById = new Map<number, BeliBusinessRaw>()
  for (const row of scoreByBusiness.values()) {
    const embedded = extractBusinessFromRankingRow(row)
    if (embedded) businessById.set(embedded.id, embedded)
  }

  const categoriesToFetch = Array.from(categoriesSet).filter((c) =>
    ['RES', 'DES', 'BAK', 'COF', 'BAR'].includes(c.toUpperCase())
  )
  if (categoriesToFetch.length === 0) categoriesToFetch.push('RES')

  for (const category of categoriesToFetch) {
    try {
      log(`Fetching Beli rankings for category ${category}...`)
      const rankPayload = await beliRequest<any>(
        API_BASE,
        `/api/get-ranking/?user=${encodeURIComponent(userId)}&category=${encodeURIComponent(category)}`
      )
      const rankRows = unwrapResults<any>(rankPayload)
      for (const row of rankRows) {
        const biz = extractBusinessFromRankingRow(row)
        if (biz && biz.id) {
          businessById.set(biz.id, biz)
          // Also capture score if user-scores missed it
          const maybeScore = Number(row.score ?? row.value)
          if (!scoreByBusiness.has(biz.id) && !Number.isNaN(maybeScore) && maybeScore > 0) {
            scoreByBusiness.set(biz.id, {
              business_id: biz.id,
              value: maybeScore,
              category,
            })
          }
        }
      }
      if (categoriesToFetch.length > 1) {
        await sleep(Math.min(rateLimitMs, 1500))
      }
    } catch (err) {
      log(`Skipping category ${category}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // 3. Fetch user notes & photos in bulk (best-effort; empty if endpoint returns no rows)
  let notesByBusiness = new Map<number, string>()
  try {
    log('Fetching Beli personal notes...')
    const notesPayload = await beliRequest<any>(
      API_BASE,
      `/api/datauserbusinesstext-sparse/?user=${encodeURIComponent(userId)}`
    )
    notesByBusiness = parseNotesByBusiness(unwrapResults<any>(notesPayload), userId)
  } catch (err) {
    log(`Could not fetch Beli notes (continuing without notes): ${err instanceof Error ? err.message : String(err)}`)
  }

  let photosByBusiness = new Map<number, string[]>()
  try {
    log('Fetching Beli personal photos...')
    const photosPayload = await beliRequest<any>(
      API_BASE,
      `/api/user-business-photos/?user=${encodeURIComponent(userId)}`
    )
    photosByBusiness = parsePhotosByBusiness(unwrapResults<BeliPhotoRaw>(photosPayload), userId)
  } catch (err) {
    log(`Could not fetch Beli photos (continuing without photos): ${err instanceof Error ? err.message : String(err)}`)
  }

  // 4. Hydrate any remaining high-scoring businesses missing metadata via /api/business/?id=...
  const missingIds: number[] = []
  for (const [bId, scoreRow] of scoreByBusiness.entries()) {
    if (!businessById.has(bId) && Number(scoreRow.value) >= minScoreForHydration) {
      missingIds.push(bId)
    }
  }

  if (missingIds.length > 0) {
    log(`Hydrating ${missingIds.length} businesses missing metadata (rate-limited)...`)
    for (let i = 0; i < missingIds.length; i++) {
      const bId = missingIds[i]
      try {
        const bizPayload = await beliRequest<any>(API_BASE, `/api/business/?id=${bId}`)
        const bizRows = unwrapResults<BeliBusinessRaw>(bizPayload)
        if (bizRows[0]) {
          businessById.set(bId, bizRows[0])
        }
      } catch (err) {
        log(`Skipping business ${bId}: ${err instanceof Error ? err.message : String(err)}`)
      }
      if (i < missingIds.length - 1) {
        await sleep(rateLimitMs)
      }
    }
  }

  // 5. Normalize into BeliNormalizedEntry[]
  const entries: BeliNormalizedEntry[] = []
  for (const [bId, scoreRow] of scoreByBusiness.entries()) {
    const biz = businessById.get(bId)
    if (!biz || !biz.name) continue

    const rawCuisines = Array.isArray(biz.cuisines) ? biz.cuisines.filter(Boolean) : []
    const { mappedCuisines, isAsian } = mapBeliCuisines(rawCuisines, biz.name)
    const { location: mappedLocation, isMapped: isLocationMapped } = mapBeliLocation({
      city: biz.city,
      borough: biz.borough,
      state: biz.state,
      country: biz.country,
    })

    entries.push({
      beliId: String(bId),
      businessId: bId,
      name: biz.name.trim(),
      score: Math.round(Number(scoreRow.value) * 10) / 10,
      category: scoreRow.category || biz.default_category || 'RES',
      rawCuisines,
      mappedCuisines,
      isAsian,
      city: (biz.city || biz.borough || '').trim(),
      borough: biz.borough || undefined,
      neighborhood: biz.neighborhood || undefined,
      state: biz.state || undefined,
      country: (biz.country || 'USA').trim(),
      mappedLocation,
      isLocationMapped,
      address: buildAddress(biz),
      latitude: biz.lat != null ? Number(biz.lat) : undefined,
      longitude: biz.lng != null ? Number(biz.lng) : undefined,
      review: notesByBusiness.get(bId) || '',
      photos: photosByBusiness.get(bId) || [],
      numVisits: scoreRow.num_visits ?? undefined,
    })
  }

  // Sort highest Beli score first
  entries.sort((a, b) => b.score - a.score)

  const fetchedAt = Date.now()
  cachedSnapshot = { fetchedAt, userId, entries }

  return { entries, cachedAt: fetchedAt, fromCache: false }
}

export function clearBeliCache(): void {
  cachedSnapshot = null
}

/**
 * Fetches community top-recommended dish photos for a Beli business via
 * `/api/dish-rec/?business=<id>`, used as backup photos when the user has
 * not uploaded personal photos for that restaurant.
 */
export async function fetchBeliBackupPhotos(
  businessId: string | number,
  maxPhotos = 3
): Promise<string[]> {
  if (!businessId || !isBeliConfigured()) return []

  try {
    const payload = await beliRequest<any>(
      API_BASE,
      `/api/dish-rec/?business=${encodeURIComponent(String(businessId))}`
    )
    const rows = unwrapResults<any>(payload)
    const urls: string[] = []
    const seen = new Set<string>()

    for (const row of rows) {
      const photo = row?.photo
      const url =
        photo?.image || photo?.bb_image || photo?.thumbnail || photo?.bb_thumbnail || ''
      if (typeof url === 'string' && url.startsWith('http') && !seen.has(url)) {
        seen.add(url)
        urls.push(url)
        if (urls.length >= maxPhotos) break
      }
    }

    return urls
  } catch (err) {
    console.warn(
      `[beli] Could not fetch backup dish photos for business ${businessId}:`,
      err instanceof Error ? err.message : String(err)
    )
    return []
  }
}

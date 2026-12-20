const US_STATE_ABBR: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR',
  California: 'CA', Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE',
  'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI',
  Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS',
  Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD',
  Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS',
  Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
  'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK',
  Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
  'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV',
  Wisconsin: 'WI', Wyoming: 'WY',
}

function formatNominatimAddress(addr: Record<string, string | undefined>): string | null {
  const rawHouse = (addr.house_number || '').trim()
  const houseNumber = rawHouse.includes(';') ? rawHouse.split(';')[0].trim() : rawHouse
  const road = (addr.road || addr.pedestrian || addr.footway || addr.street || '').trim()
  const quarter = (addr.quarter || addr.neighbourhood || addr.suburb || '').trim()
  const adminDistrict = (addr.administrative || '').trim()

  const street = [houseNumber, road || adminDistrict].filter(Boolean).join(' ').trim()
  if (!street) return null

  const countryCode = (addr.country_code || '').toLowerCase()
  const city = (
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.borough ||
    addr.suburb ||
    ''
  ).trim()
  const stateRaw = (addr.state || addr.province || '').trim()
  const state = US_STATE_ABBR[stateRaw] || stateRaw
  const postcode = (addr.postcode || '').trim()
  const countryRaw = (addr.country || '').trim()

  if (countryCode === 'us') {
    const stateZip = [state, postcode].filter(Boolean).join(' ')
    const parts = [street, city, stateZip, 'USA'].filter(Boolean)
    return parts.join(', ')
  }

  // Hong Kong / Macau special handling (avoid "Hong Kong, China" redundancy or duplicate HK)
  const region = (addr.region || '').trim()
  const isHongKong =
    city.toLowerCase() === 'hong kong' ||
    addr['ISO3166-2-lvl3'] === 'CN-HK' ||
    region.toLowerCase() === 'kowloon' ||
    region.toLowerCase() === 'hong kong island' ||
    region.toLowerCase() === 'new territories'

  if (isHongKong) {
    const parts = [street, quarter && quarter !== street ? quarter : '', 'Hong Kong'].filter(Boolean)
    return Array.from(new Set(parts)).join(', ')
  }

  const cityWithZip =
    countryCode === 'jp' || countryCode === 'kr'
      ? [quarter, city, state, postcode].filter(Boolean)
      : [quarter && quarter.toLowerCase() !== city.toLowerCase() ? quarter : '', city, postcode].filter(Boolean)

  const deduped: string[] = []
  for (const p of [street, ...cityWithZip, countryRaw]) {
    const clean = p.trim()
    if (!clean) continue
    if (!deduped.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      deduped.push(clean)
    }
  }

  return deduped.join(', ')
}

export function looksLikeExactStreetAddress(address: string): boolean {
  if (!address) return false
  const trimmed = address.trim()
  // Starts with a house/building number, or contains a clear street type keyword
  return /^\d+[\w-]*\s+/.test(trimmed) || /\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|pl|place|pkwy|hwy|broadway|bowery)\b/i.test(trimmed)
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Resolves an exact street address from lat/lng using OpenStreetMap Nominatim
 * reverse geocoding (and a bounded POI search fallback if house_number is missing).
 * Returns the original fallbackAddress if reverse geocoding yields no street details.
 */
export async function resolveExactAddress(input: {
  name?: string
  fallbackAddress: string
  latitude?: number | null
  longitude?: number | null
}): Promise<string> {
  if (looksLikeExactStreetAddress(input.fallbackAddress)) {
    return input.fallbackAddress
  }

  const { latitude, longitude, name, fallbackAddress } = input
  if (latitude == null || longitude == null) {
    return fallbackAddress
  }

  try {
    const revUrl =
      `https://nominatim.openstreetmap.org/reverse?format=json` +
      `&lat=${encodeURIComponent(String(latitude))}` +
      `&lon=${encodeURIComponent(String(longitude))}` +
      `&zoom=18&addressdetails=1&accept-language=en`

    const res = await fetch(revUrl, {
      headers: { 'User-Agent': 'AsianFoodTours/1.0' },
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) return fallbackAddress
    const data = await res.json()
    let addr: Record<string, string | undefined> | undefined = data?.address

    // If reverse geocode found a road without a house number, try a bounded search near the pin by name
    if (addr && !addr.house_number && name) {
      await sleep(1100)
      const delta = 0.002 // ~200m box around exact Beli coordinates
      const viewbox = `${longitude - delta},${latitude + delta},${longitude + delta},${latitude - delta}`
      const searchUrl =
        `https://nominatim.openstreetmap.org/search?format=json` +
        `&q=${encodeURIComponent(name)}` +
        `&viewbox=${encodeURIComponent(viewbox)}&bounded=1&addressdetails=1&limit=1&accept-language=en`

      try {
        const searchRes = await fetch(searchUrl, {
          headers: { 'User-Agent': 'AsianFoodTours/1.0' },
          signal: AbortSignal.timeout(10000),
        })
        if (searchRes.ok) {
          const searchRows = await searchRes.json()
          if (Array.isArray(searchRows) && searchRows[0]?.address?.house_number) {
            addr = searchRows[0].address
          }
        }
      } catch {
        // Keep reverse-geocoded address
      }
    }

    if (addr) {
      const formatted = formatNominatimAddress(addr)
      if (formatted) return formatted
    }
  } catch {
    // Graceful fallback
  }

  return fallbackAddress
}

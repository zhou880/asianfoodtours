import { Location } from '@/types/restaurant'

export interface LocationMappingResult {
  location: string
  isMapped: boolean
}

const CITY_TO_LOCATION: Record<string, Location> = {
  // San Francisco
  'san francisco': Location.SAN_FRANCISCO,
  'sf': Location.SAN_FRANCISCO,

  // Bay Area (Peninsula, South Bay, East Bay, North Bay)
  'bay area': Location.BAY_AREA,
  'palo alto': Location.BAY_AREA,
  'east palo alto': Location.BAY_AREA,
  'mountain view': Location.BAY_AREA,
  'sunnyvale': Location.BAY_AREA,
  'cupertino': Location.BAY_AREA,
  'san jose': Location.BAY_AREA,
  'santa clara': Location.BAY_AREA,
  'milpitas': Location.BAY_AREA,
  'fremont': Location.BAY_AREA,
  'newark': Location.BAY_AREA,
  'union city': Location.BAY_AREA,
  'oakland': Location.BAY_AREA,
  'berkeley': Location.BAY_AREA,
  'emeryville': Location.BAY_AREA,
  'alameda': Location.BAY_AREA,
  'albany': Location.BAY_AREA,
  'el cerrito': Location.BAY_AREA,
  'san mateo': Location.BAY_AREA,
  'burlingame': Location.BAY_AREA,
  'millbrae': Location.BAY_AREA,
  'san bruno': Location.BAY_AREA,
  'south san francisco': Location.BAY_AREA,
  'daly city': Location.BAY_AREA,
  'colma': Location.BAY_AREA,
  'redwood city': Location.BAY_AREA,
  'menlo park': Location.BAY_AREA,
  'san carlos': Location.BAY_AREA,
  'belmont': Location.BAY_AREA,
  'foster city': Location.BAY_AREA,
  'campbell': Location.BAY_AREA,
  'los altos': Location.BAY_AREA,
  'los gatos': Location.BAY_AREA,
  'saratoga': Location.BAY_AREA,
  'walnut creek': Location.BAY_AREA,
  'pleasanton': Location.BAY_AREA,
  'dublin': Location.BAY_AREA,
  'san ramon': Location.BAY_AREA,
  'hayward': Location.BAY_AREA,
  'san leandro': Location.BAY_AREA,
  'sausalito': Location.BAY_AREA,
  'mill valley': Location.BAY_AREA,
  'san rafael': Location.BAY_AREA,
  'pacifica': Location.BAY_AREA,

  // New York
  'new york': Location.NEW_YORK,
  'new york city': Location.NEW_YORK,
  'nyc': Location.NEW_YORK,
  'manhattan': Location.NEW_YORK,
  'brooklyn': Location.NEW_YORK,
  'queens': Location.NEW_YORK,
  'flushing': Location.NEW_YORK,
  'astoria': Location.NEW_YORK,
  'long island city': Location.NEW_YORK,
  'elmhurst': Location.NEW_YORK,
  'jackson heights': Location.NEW_YORK,
  'woodside': Location.NEW_YORK,
  'sunnyside': Location.NEW_YORK,
  'forest hills': Location.NEW_YORK,
  'bayside': Location.NEW_YORK,
  'bronx': Location.NEW_YORK,
  'the bronx': Location.NEW_YORK,
  'staten island': Location.NEW_YORK,

  // New Jersey
  'new jersey': Location.NEW_JERSEY,
  'jersey city': Location.NEW_JERSEY,
  'hoboken': Location.NEW_JERSEY,
  'fort lee': Location.NEW_JERSEY,
  'palisades park': Location.NEW_JERSEY,
  'edgewater': Location.NEW_JERSEY,
  'edison': Location.NEW_JERSEY,
  'weehawken': Location.NEW_JERSEY,
  'cliffside park': Location.NEW_JERSEY,
  'ridgefield': Location.NEW_JERSEY,
  'hackensack': Location.NEW_JERSEY,
  'paramus': Location.NEW_JERSEY,
  'metuchen': Location.NEW_JERSEY,
  'iselin': Location.NEW_JERSEY,
  'new brunswick': Location.NEW_JERSEY,
  'princeton': Location.NEW_JERSEY,
  'montclair': Location.NEW_JERSEY,
  'morristown': Location.NEW_JERSEY,
  'englewood': Location.NEW_JERSEY,
  'teaneck': Location.NEW_JERSEY,
  'secaucus': Location.NEW_JERSEY,
  'cherry hill': Location.NEW_JERSEY,

  // Chicago
  'chicago': Location.CHICAGO,
  'evanston': Location.CHICAGO,
  'skokie': Location.CHICAGO,
  'niles': Location.CHICAGO,
  'schaumburg': Location.CHICAGO,
  'naperville': Location.CHICAGO,
  'oak park': Location.CHICAGO,
  'westmont': Location.CHICAGO,
  'arlington heights': Location.CHICAGO,
  'glenview': Location.CHICAGO,
  'morton grove': Location.CHICAGO,

  // Los Angeles (incl. SGV / South Bay / Westside / OC Asian hubs)
  'los angeles': Location.LOS_ANGELES,
  'la': Location.LOS_ANGELES,
  'alhambra': Location.LOS_ANGELES,
  'monterey park': Location.LOS_ANGELES,
  'san gabriel': Location.LOS_ANGELES,
  'rosemead': Location.LOS_ANGELES,
  'temple city': Location.LOS_ANGELES,
  'arcadia': Location.LOS_ANGELES,
  'pasadena': Location.LOS_ANGELES,
  'south pasadena': Location.LOS_ANGELES,
  'rowland heights': Location.LOS_ANGELES,
  'hacienda heights': Location.LOS_ANGELES,
  'diamond bar': Location.LOS_ANGELES,
  'walnut': Location.LOS_ANGELES,
  'city of industry': Location.LOS_ANGELES,
  'el monte': Location.LOS_ANGELES,
  'santa monica': Location.LOS_ANGELES,
  'culver city': Location.LOS_ANGELES,
  'beverly hills': Location.LOS_ANGELES,
  'west hollywood': Location.LOS_ANGELES,
  'glendale': Location.LOS_ANGELES,
  'burbank': Location.LOS_ANGELES,
  'torrance': Location.LOS_ANGELES,
  'gardena': Location.LOS_ANGELES,
  'lomita': Location.LOS_ANGELES,
  'cerritos': Location.LOS_ANGELES,
  'artesia': Location.LOS_ANGELES,
  'long beach': Location.LOS_ANGELES,
  'irvine': Location.LOS_ANGELES,
  'costa mesa': Location.LOS_ANGELES,
  'westminster': Location.LOS_ANGELES,
  'garden grove': Location.LOS_ANGELES,
  'fountain valley': Location.LOS_ANGELES,
  'buena park': Location.LOS_ANGELES,
  'fullerton': Location.LOS_ANGELES,
  'anaheim': Location.LOS_ANGELES,
  'tustin': Location.LOS_ANGELES,
  'sawtelle': Location.LOS_ANGELES,
  'koreatown': Location.LOS_ANGELES,

  // London
  'london': Location.LONDON,
  'greater london': Location.LONDON,
}

/**
 * Maps a Beli city / borough / state string into our Location enum.
 * When outside our configured metro areas, returns `{ location: cleanCity, isMapped: false }`
 * so the Admin UI / backfill report can flag it cleanly while still supporting dynamic filtering.
 */
export function mapBeliLocation(input: {
  city?: string | null
  borough?: string | null
  state?: string | null
  country?: string | null
}): LocationMappingResult {
  const candidates = [input.city, input.borough]
    .map((v) => (v || '').trim())
    .filter(Boolean)

  for (const raw of candidates) {
    // Strip trailing state/country suffixes such as "San Francisco, CA" or "New York, NY, USA"
    const primaryCity = raw.split(',')[0].trim().toLowerCase()
    const mapped = CITY_TO_LOCATION[primaryCity]
    if (mapped) {
      return { location: mapped, isMapped: true }
    }
  }

  // State-level fallback for New Jersey if city wasn't in our list
  const normalizedState = (input.state || '').trim().toUpperCase()
  if (normalizedState === 'NJ' || normalizedState === 'NEW JERSEY') {
    return { location: Location.NEW_JERSEY, isMapped: true }
  }

  // Also handle Beli city strings like "Newark, NJ"
  for (const raw of candidates) {
    const parts = raw.split(',').map((p) => p.trim())
    if (parts[1]?.toUpperCase() === 'NJ') {
      return { location: Location.NEW_JERSEY, isMapped: true }
    }
  }

  const rawFallback = candidates[0]?.split(',')[0].trim() || 'Unknown'
  const fallbackLower = rawFallback.toLowerCase()
  const normalizedFallback =
    fallbackLower === 'kowloon' ||
    fallbackLower === 'hong kong island' ||
    fallbackLower === 'new territories'
      ? 'Hong Kong'
      : rawFallback

  return {
    location: normalizedFallback,
    isMapped: false,
  }
}

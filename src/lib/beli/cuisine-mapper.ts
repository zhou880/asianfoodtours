import { Cuisine } from '@/types/restaurant'

interface CuisineRule {
  cuisine: Cuisine
  keywords: string[]
}

// Ordered rules mapping Beli cuisine/category strings to our Cuisine enum.
// Uses word-boundary / phrase matching on normalized lowercase strings.
const ASIAN_CUISINE_RULES: CuisineRule[] = [
  {
    cuisine: Cuisine.TAIWANESE,
    keywords: [
      'taiwanese',
      'taiwan',
      'boba',
      'bubble tea',
      'beef noodle',
      'din tai fung',
    ],
  },
  {
    cuisine: Cuisine.CHINESE,
    keywords: [
      'chinese',
      'cantonese',
      'sichuan',
      'szechuan',
      'shanghainese',
      'shanghai',
      'dim sum',
      'hot pot',
      'hotpot',
      'hunan',
      'beijing',
      'peking',
      'xinjiang',
      'yunnan',
      'fujian',
      'hakka',
      'dongbei',
      'shaanxi',
      'xi\'an',
      'xian',
      'hong kong',
      'cha chaan teng',
      'soup dumpling',
      'xiaolongbao',
      'dumpling',
      'hand-pulled noodle',
      'hand pulled noodle',
      'chinese noodle',
      'congee',
      'macanese',
      'tibetan',
    ],
  },
  {
    cuisine: Cuisine.JAPANESE,
    keywords: [
      'japanese',
      'sushi',
      'ramen',
      'izakaya',
      'omakase',
      'udon',
      'soba',
      'yakitori',
      'tonkatsu',
      'katsu',
      'tempura',
      'okonomiyaki',
      'takoyaki',
      'yakiniku',
      'shabu',
      'sukiyaki',
      'teppanyaki',
      'hibachi',
      'kaiseki',
      'donburi',
      'onigiri',
      'matcha',
      'japanese curry',
      'japanese bakery',
      'japanese cafe',
      'hand roll',
      'handroll',
      'kappo',
      'tsukemen',
      'robata',
    ],
  },
  {
    cuisine: Cuisine.KOREAN,
    keywords: [
      'korean',
      'kbbq',
      'korean bbq',
      'korean barbecue',
      'korean fried chicken',
      'soondubu',
      'sundubu',
      'bibimbap',
      'bunsik',
      'pocha',
      'gopchang',
      'galbi',
      'bulgogi',
      'seolleongtang',
      'bossam',
      'bingsu',
    ],
  },
  {
    cuisine: Cuisine.VIETNAMESE,
    keywords: [
      'vietnamese',
      'pho',
      'banh mi',
      'bánh mì',
      'bun bo hue',
      'viet',
    ],
  },
  {
    cuisine: Cuisine.THAI,
    keywords: [
      'thai',
      'isaan',
      'isan',
      'northern thai',
      'southern thai',
      'thai street',
    ],
  },
  {
    cuisine: Cuisine.INDIAN,
    keywords: [
      'indian',
      'south indian',
      'north indian',
      'chaat',
      'dosa',
      'biryani',
      'tandoori',
      'punjabi',
      'gujarati',
      'kerala',
      'chettinad',
      'hyderabadi',
      'bengali',
      'pakistani',
      'nepalese',
      'nepali',
      'himalayan',
      'sri lankan',
      'bangladeshi',
    ],
  },
  {
    cuisine: Cuisine.BURMESE,
    keywords: ['burmese', 'myanmar'],
  },
  {
    cuisine: Cuisine.FILIPINO,
    keywords: ['filipino', 'philippine', 'pinoy'],
  },
  {
    cuisine: Cuisine.MALAYSIAN,
    keywords: ['malaysian', 'malay', 'nyonya', 'peranakan', 'laksa'],
  },
  {
    cuisine: Cuisine.INDONESIAN,
    keywords: ['indonesian', 'balinese', 'javanese', 'rijsttafel'],
  },
  {
    cuisine: Cuisine.SINGAPOREAN,
    keywords: ['singaporean', 'singapore', 'hawker'],
  },
  {
    cuisine: Cuisine.ASIAN_FUSION,
    keywords: [
      'asian fusion',
      'pan-asian',
      'pan asian',
      'southeast asian',
      'south asian',
      'east asian',
      'asian',
      'cambodian',
      'khmer',
      'laotian',
      'lao',
      'mongolian',
      'uzbek',
      'uyghur',
      'central asian',
      'asian bakery',
      'asian dessert',
    ],
  },
]

// Non-Asian terms that might accidentally contain substrings if matched naively
const NON_ASIAN_EXCLUSIONS = ['caucasian', 'persian']

function matchesKeyword(normalized: string, keyword: string): boolean {
  // Escape regex specials and require word boundaries around keyword
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(^|[^a-z])${escaped}($|[^a-z])`, 'i')
  return regex.test(normalized)
}

export interface CuisineMappingResult {
  mappedCuisines: Cuisine[]
  isAsian: boolean
}

/**
 * Maps Beli raw cuisine tags (and optionally restaurant name hints as fallback)
 * into our Cuisine enum values and determines whether the spot is Asian-related.
 */
export function mapBeliCuisines(
  rawCuisines: string[] | null | undefined,
  restaurantName?: string
): CuisineMappingResult {
  const tags = (rawCuisines || []).map((c) => c.trim().toLowerCase()).filter(Boolean)
  const matched = new Set<Cuisine>()

  for (const tag of tags) {
    if (NON_ASIAN_EXCLUSIONS.some((ex) => tag.includes(ex))) {
      continue
    }
    for (const rule of ASIAN_CUISINE_RULES) {
      if (rule.keywords.some((kw) => matchesKeyword(tag, kw))) {
        matched.add(rule.cuisine)
      }
    }
  }

  // Drop generic Asian Fusion if we already matched specific Asian cuisine(s),
  // unless "asian fusion" was explicitly tagged by Beli.
  const explicitlyFusion = tags.some((t) => t.includes('fusion'))
  if (matched.size > 1 && matched.has(Cuisine.ASIAN_FUSION) && !explicitlyFusion) {
    matched.delete(Cuisine.ASIAN_FUSION)
  }

  // Fallback: if Beli had no cuisine tags at all (empty array), check unambiguous dish keywords in name
  if (matched.size === 0 && tags.length === 0 && restaurantName) {
    const normalizedName = restaurantName.toLowerCase()
    const strongNameKeywords: Array<{ keyword: string; cuisine: Cuisine }> = [
      { keyword: 'pho', cuisine: Cuisine.VIETNAMESE },
      { keyword: 'banh mi', cuisine: Cuisine.VIETNAMESE },
      { keyword: 'ramen', cuisine: Cuisine.JAPANESE },
      { keyword: 'sushi', cuisine: Cuisine.JAPANESE },
      { keyword: 'izakaya', cuisine: Cuisine.JAPANESE },
      { keyword: 'omakase', cuisine: Cuisine.JAPANESE },
      { keyword: 'udon', cuisine: Cuisine.JAPANESE },
      { keyword: 'dim sum', cuisine: Cuisine.CHINESE },
      { keyword: 'hot pot', cuisine: Cuisine.CHINESE },
      { keyword: 'hotpot', cuisine: Cuisine.CHINESE },
      { keyword: 'sichuan', cuisine: Cuisine.CHINESE },
      { keyword: 'szechuan', cuisine: Cuisine.CHINESE },
      { keyword: 'kbbq', cuisine: Cuisine.KOREAN },
      { keyword: 'thai', cuisine: Cuisine.THAI },
      { keyword: 'burma', cuisine: Cuisine.BURMESE },
    ]
    for (const { keyword, cuisine } of strongNameKeywords) {
      if (matchesKeyword(normalizedName, keyword)) {
        matched.add(cuisine)
      }
    }
  }

  const mappedCuisines = Array.from(matched)
  return {
    mappedCuisines,
    isAsian: mappedCuisines.length > 0,
  }
}

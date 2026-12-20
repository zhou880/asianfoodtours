import { Cuisine } from '@/types/restaurant'

export type BeliCandidateStatus = 'new' | 'linked' | 'possible_duplicate'

export interface BeliBusinessRaw {
  id: number
  place_id?: string | null
  name: string
  status?: string
  city?: string | null
  borough?: string | null
  neighborhood?: string | null
  country?: string | null
  address?: string | null
  formatted_address?: string | null
  street_address?: string | null
  state?: string | null
  postal_code?: string | null
  lat?: number | null
  lng?: number | null
  cuisines?: string[] | null
  default_category?: string | null
  price_key?: string | null
  website?: string | null
}

export interface BeliScoreRaw {
  user_id?: string
  business_id: number
  value: number
  category?: string
  num_visits?: number | null
  sent_dt?: string | null
  labels?: string[] | null
  business?: BeliBusinessRaw | null
  business_full?: BeliBusinessRaw | null
}

export interface BeliPhotoRaw {
  id: number
  image?: string | null
  thumbnail?: string | null
  bb_image?: string | null
  bb_thumbnail?: string | null
  description?: string | null
  order?: number
  favorite_dish?: string | null
  created_dt?: string
  status?: string
  user?: string
  business?: number
}

export interface BeliNormalizedEntry {
  beliId: string
  businessId: number
  name: string
  score: number
  category: string
  rawCuisines: string[]
  mappedCuisines: Cuisine[]
  isAsian: boolean
  city: string
  borough?: string
  neighborhood?: string
  state?: string
  country: string
  mappedLocation: string
  isLocationMapped: boolean
  address: string
  latitude?: number
  longitude?: number
  review: string
  photos: string[]
  numVisits?: number
}

export interface BeliCandidate extends BeliNormalizedEntry {
  status: BeliCandidateStatus
  matchedRestaurantId?: string
  matchedRestaurantName?: string
  matchReason?: string
}

export interface BeliFetchStats {
  totalRanked: number
  meetingScoreThreshold: number
  asianEligible: number
  newCount: number
  linkedCount: number
  duplicateCount: number
  unmappedCities: string[]
}

export interface BeliImportItemInput {
  beliId: string
  name: string
  score: number
  cuisineTypes: string[]
  location: string
  address: string
  latitude?: number | null
  longitude?: number | null
  review?: string
  photos?: string[]
}

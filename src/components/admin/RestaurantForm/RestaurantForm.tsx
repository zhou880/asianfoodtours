'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Cuisine, Location, RestaurantSource } from '@/types/restaurant'
import AddressGeocoder from './AddressGeocoder'
import ImageUploader from './ImageUploader'
import PlacesAutocomplete from './PlacesAutocomplete'
import styles from './RestaurantForm.module.css'

const FORM_CUISINES: string[] = Object.values(Cuisine).filter((c) => c !== Cuisine.ALL)
const FORM_LOCATIONS: string[] = Object.values(Location).filter((l) => l !== Location.ALL_LOCATIONS)

interface RestaurantFormProps {
  restaurantId?: string
  initialData?: {
    id: string
    name: string
    cuisineTypes: string[]
    location: string
    address: string
    photos: string[]
    review: string
    latitude?: number
    longitude?: number
    beliId?: string | null
    beliScore?: number | null
    source?: RestaurantSource
  }
  isEdit?: boolean
}

export default function RestaurantForm({ restaurantId, initialData, isEdit = false }: RestaurantFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const parseAddress = (addr: string) => {
    if (!addr) return { street: '', city: '', state: '', zip: '', country: 'USA' }

    const parts = addr.split(',').map(p => p.trim())
    if (parts.length >= 2) {
      const street = parts[0] || ''

      const lastPart = parts[parts.length - 1] || ''
      const hasCountry = parts.length >= 4 && !/\d/.test(lastPart)
      const country = hasCountry ? lastPart : 'USA'

      const stateZipPart = hasCountry ? parts[parts.length - 2] : lastPart
      const stateZipMatch = stateZipPart.match(/([A-Z]{2})\s+(\d{5})/)

      const cityEndIndex = hasCountry ? parts.length - 2 : parts.length - 1
      const city = parts.slice(1, cityEndIndex).join(', ')

      return {
        street,
        city,
        state: stateZipMatch ? stateZipMatch[1] : '',
        zip: stateZipMatch ? stateZipMatch[2] : '',
        country
      }
    }

    return { street: addr, city: '', state: '', zip: '', country: 'USA' }
  }

  const initialAddress = parseAddress(initialData?.address || '')

  const [name, setName] = useState(initialData?.name || '')
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(initialData?.cuisineTypes || [])
  const [location, setLocation] = useState(initialData?.location || '')
  const [streetAddress, setStreetAddress] = useState(initialAddress.street)
  const [city, setCity] = useState(initialAddress.city)
  const [state, setState] = useState(initialAddress.state)
  const [zipCode, setZipCode] = useState(initialAddress.zip)
  const [country, setCountry] = useState(initialAddress.country)
  const [photos, setPhotos] = useState<string[]>(initialData?.photos || [])
  const [review, setReview] = useState(initialData?.review || '')
  const [latitude, setLatitude] = useState<number | undefined>(initialData?.latitude)
  const [longitude, setLongitude] = useState<number | undefined>(initialData?.longitude)
  const [beliScore, setBeliScore] = useState<string>(
    initialData?.beliScore != null ? String(initialData.beliScore) : ''
  )
  const [beliId] = useState<string | null>(initialData?.beliId ?? null)
  const [source] = useState<RestaurantSource>(initialData?.source || (initialData?.beliId ? 'beli' : 'manual'))

  const fullAddress = `${streetAddress}${city ? ', ' + city : ''}${state ? ', ' + state : ''}${zipCode ? ' ' + zipCode : ''}${country ? ', ' + country : ''}`

  const generateId = (restaurantName: string) => {
    return restaurantName
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
  }

  const id = isEdit ? (restaurantId || '') : generateId(name)
  const hasCustomLocation = Boolean(location && !FORM_LOCATIONS.includes(location))

  const handleCuisineToggle = (cuisine: string) => {
    if (selectedCuisines.includes(cuisine)) {
      setSelectedCuisines(selectedCuisines.filter(c => c !== cuisine))
    } else {
      setSelectedCuisines([...selectedCuisines, cuisine])
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)

    if (!name || !location || !streetAddress || !country || selectedCuisines.length === 0) {
      setError('Please fill in all required fields (name, location, street address, country, and at least one cuisine)')
      setIsSubmitting(false)
      return
    }

    if (country.toUpperCase() === 'USA' || country.toUpperCase() === 'UNITED STATES') {
      if (zipCode && !/^\d{5}(-\d{4})?$/.test(zipCode)) {
        setError('US ZIP code must be 5 digits (e.g., 94109) or 9 digits (e.g., 94109-1234)')
        setIsSubmitting(false)
        return
      }
      if (state && !/^[A-Z]{2}$/.test(state)) {
        setError('US state must be a valid 2-letter code (e.g., CA, NY, IL)')
        setIsSubmitting(false)
        return
      }
    }

    const parsedBeliScore =
      beliScore.trim() !== '' ? parseFloat(beliScore) : null
    if (parsedBeliScore !== null && (Number.isNaN(parsedBeliScore) || parsedBeliScore < 0 || parsedBeliScore > 10)) {
      setError('Beli score must be a number between 0 and 10')
      setIsSubmitting(false)
      return
    }

    try {
      const payload: Record<string, any> = {
        id,
        name,
        cuisine_types: selectedCuisines,
        location,
        address: fullAddress,
        photos,
        review: review.trim(),
        latitude: latitude || null,
        longitude: longitude || null,
        beli_score: parsedBeliScore,
        source,
      }
      if (beliId) {
        payload.beli_id = beliId
      }

      const url = isEdit ? `/api/restaurants/${restaurantId}` : '/api/restaurants'
      const method = isEdit ? 'PUT' : 'POST'

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to save restaurant')
      }

      if (beliId) {
        try {
          sessionStorage.removeItem(`beli-draft-${beliId}`)
        } catch {
          // ignore
        }
      }

      router.push('/admin')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save restaurant')
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      {error && (
        <div className={styles.error}>
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className={styles.field}>
        <label htmlFor="name" className={styles.label}>
          Restaurant Name <span className={styles.required}>*</span>
        </label>
        <PlacesAutocomplete
          value={name}
          onChange={setName}
          onPlaceSelect={(place) => {
            setName(place.name)
            setStreetAddress(place.streetAddress)
            setCity(place.city)
            setState(place.state)
            setZipCode(place.zipCode)
            setCountry(place.country)
            setLatitude(place.latitude)
            setLongitude(place.longitude)
          }}
          placeholder="Search for a restaurant (e.g., Golden Pho House)"
        />
        {name && (
          <div className={styles.hint}>ID will be: {id}</div>
        )}
        <div className={styles.hint} style={{ marginTop: '0.5rem' }}>
          Start typing to search for a restaurant and auto-fill the address
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label}>
          Cuisine Types <span className={styles.required}>*</span>
        </label>
        <div className={styles.cuisineGrid}>
          {FORM_CUISINES.map((cuisine) => (
            <label key={cuisine} className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={selectedCuisines.includes(cuisine)}
                onChange={() => handleCuisineToggle(cuisine)}
                className={styles.checkbox}
              />
              {cuisine}
            </label>
          ))}
        </div>
      </div>

      <div className={styles.addressRow}>
        <div className={styles.field} style={{ flex: 2 }}>
          <label htmlFor="location" className={styles.label}>
            Location <span className={styles.required}>*</span>
          </label>
          <select
            id="location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className={styles.select}
            required
          >
            <option value="">Select a location</option>
            {hasCustomLocation && (
              <option value={location}>{location} (Custom City)</option>
            )}
            {FORM_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field} style={{ flex: 1 }}>
          <label htmlFor="beliScore" className={styles.label}>
            Beli Score (Optional)
          </label>
          <input
            type="number"
            id="beliScore"
            step="0.1"
            min="0"
            max="10"
            value={beliScore}
            onChange={(e) => setBeliScore(e.target.value)}
            className={styles.input}
            placeholder="e.g., 8.6"
          />
          {beliId && (
            <div className={styles.hint}>Linked to Beli ID: {beliId}</div>
          )}
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="streetAddress" className={styles.label}>
          Street Address <span className={styles.required}>*</span>
        </label>
        <input
          type="text"
          id="streetAddress"
          value={streetAddress}
          onChange={(e) => setStreetAddress(e.target.value)}
          className={styles.input}
          placeholder="e.g., 1234 Geary Blvd"
          required
        />
      </div>

      <div className={styles.addressRow}>
        <div className={styles.field} style={{ flex: 2 }}>
          <label htmlFor="city" className={styles.label}>
            City
          </label>
          <input
            type="text"
            id="city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className={styles.input}
            placeholder="e.g., San Francisco"
          />
        </div>

        <div className={styles.field} style={{ flex: 1 }}>
          <label htmlFor="state" className={styles.label}>
            State/Province
          </label>
          <input
            type="text"
            id="state"
            value={state}
            onChange={(e) => setState(e.target.value)}
            className={styles.input}
            placeholder="e.g., CA or London"
          />
        </div>

        <div className={styles.field} style={{ flex: 1 }}>
          <label htmlFor="zipCode" className={styles.label}>
            Postal Code
          </label>
          <input
            type="text"
            id="zipCode"
            value={zipCode}
            onChange={(e) => setZipCode(e.target.value)}
            className={styles.input}
            placeholder="e.g., 94109 or SW1A 1AA"
          />
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="country" className={styles.label}>
          Country <span className={styles.required}>*</span>
        </label>
        <input
          type="text"
          id="country"
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className={styles.input}
          placeholder="e.g., USA"
          required
        />
      </div>

      <AddressGeocoder
        address={fullAddress}
        latitude={latitude}
        longitude={longitude}
        onCoordinatesChange={(lat, lng) => {
          setLatitude(lat)
          setLongitude(lng)
        }}
      />

      <ImageUploader
        restaurantId={id}
        photos={photos}
        onPhotosChange={setPhotos}
      />

      <div className={styles.field}>
        <label htmlFor="review" className={styles.label}>
          Review (Optional)
        </label>
        <textarea
          id="review"
          value={review}
          onChange={(e) => setReview(e.target.value)}
          className={styles.textarea}
          placeholder="Write your review of the restaurant (optional for Beli imports)..."
          rows={6}
        />
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          onClick={() => router.push('/admin')}
          className={styles.cancelButton}
          disabled={isSubmitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={styles.submitButton}
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Saving...' : isEdit ? 'Update Restaurant' : 'Create Restaurant'}
        </button>
      </div>
    </form>
  )
}

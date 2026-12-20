'use client'

import { useState, useEffect } from 'react'
import RestaurantForm from '@/components/admin/RestaurantForm/RestaurantForm'
import styles from './new.module.css'

export default function NewRestaurantPage() {
  const [beliDraft, setBeliDraft] = useState<any | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search)
      const draftId = params.get('beliDraft')
      if (draftId) {
        const raw = sessionStorage.getItem(`beli-draft-${draftId}`)
        if (raw) {
          const parsed = JSON.parse(raw)
          setBeliDraft({
            id: '',
            name: parsed.name || '',
            cuisineTypes: parsed.cuisineTypes || [],
            location: parsed.location || '',
            address: parsed.address || '',
            photos: parsed.photos || [],
            review: parsed.review || '',
            latitude: parsed.latitude ?? undefined,
            longitude: parsed.longitude ?? undefined,
            beliId: parsed.beliId || null,
            beliScore: parsed.score ?? null,
            source: 'beli',
          })
        }
      }
    } catch {
      // ignore draft parsing errors
    } finally {
      setReady(true)
    }
  }, [])

  return (
    <div className={styles.container}>
      <h1 className={styles.title}>
        {beliDraft ? 'Review & Add Beli Restaurant' : 'Add New Restaurant'}
      </h1>
      {ready && <RestaurantForm initialData={beliDraft || undefined} />}
    </div>
  )
}

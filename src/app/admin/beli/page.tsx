'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { BeliCandidate, BeliFetchStats } from '@/lib/beli/types'
import { Cuisine, Location } from '@/types/restaurant'
import styles from './beli.module.css'

type StatusFilter = 'new' | 'possible_duplicate' | 'linked' | 'all'

const ENUM_LOCATIONS: string[] = Object.values(Location).filter(
  (loc) => loc !== Location.ALL_LOCATIONS
)

export default function AdminBeliPage() {
  const router = useRouter()

  const [items, setItems] = useState<BeliCandidate[]>([])
  const [stats, setStats] = useState<BeliFetchStats | null>(null)
  const [cachedAt, setCachedAt] = useState<number | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isConfigured, setIsConfigured] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Filters
  const [minScore, setMinScore] = useState<number>(7.5)
  const [asianOnly, setAsianOnly] = useState<boolean>(true)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('new')
  const [searchQuery, setSearchQuery] = useState('')

  // Row state: location overrides, bulk selection, in-flight IDs
  const [locationOverrides, setLocationOverrides] = useState<Record<string, string>>({})
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set())
  const [isBulkImporting, setIsBulkImporting] = useState(false)

  const loadBeliData = useCallback(
    async (options?: { refresh?: boolean; score?: number; asian?: boolean }) => {
      const targetScore = options?.score ?? minScore
      const targetAsian = options?.asian ?? asianOnly
      const refresh = options?.refresh ?? false

      if (refresh) {
        setIsRefreshing(true)
      } else {
        setIsLoading(true)
      }
      setError(null)

      try {
        const params = new URLSearchParams({
          minScore: String(targetScore),
          asianOnly: String(targetAsian),
          refresh: String(refresh),
        })
        const res = await fetch(`/api/beli/restaurants?${params.toString()}`, {
          cache: 'no-store',
        })
        const data = await res.json()

        if (!res.ok) {
          if (data.configured === false) {
            setIsConfigured(false)
          }
          setError(data.error || 'Failed to load Beli restaurants')
          setItems([])
          setStats(null)
          return
        }

        setIsConfigured(true)
        setItems(data.items || [])
        setStats(data.stats || null)
        setCachedAt(data.cachedAt || null)
        setSelectedIds(new Set())
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to connect to Beli API')
      } finally {
        setIsLoading(false)
        setIsRefreshing(false)
      }
    },
    [minScore, asianOnly]
  )

  useEffect(() => {
    loadBeliData()
  }, [loadBeliData])

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!q) return true
      const haystack = [
        item.name,
        item.city,
        item.mappedLocation,
        item.address,
        ...item.rawCuisines,
        ...item.mappedCuisines,
        item.review,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [items, statusFilter, searchQuery])

  const selectableVisible = useMemo(
    () => visibleItems.filter((i) => i.status === 'new'),
    [visibleItems]
  )

  const getEffectiveLocation = (item: BeliCandidate): string =>
    locationOverrides[item.beliId] || item.mappedLocation

  const toggleSelection = (beliId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(beliId)) next.delete(beliId)
      else next.add(beliId)
      return next
    })
  }

  const toggleSelectAllVisible = () => {
    const allSelected =
      selectableVisible.length > 0 &&
      selectableVisible.every((i) => selectedIds.has(i.beliId))
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(selectableVisible.map((i) => i.beliId)))
    }
  }

  const buildImportPayload = (item: BeliCandidate) => ({
    beliId: item.beliId,
    name: item.name,
    score: item.score,
    cuisineTypes:
      item.mappedCuisines.length > 0 ? item.mappedCuisines : [Cuisine.ASIAN_FUSION],
    location: getEffectiveLocation(item),
    address: item.address,
    latitude: item.latitude ?? null,
    longitude: item.longitude ?? null,
    review: item.review || '',
    photos: item.photos || [],
  })

  const handleQuickImport = async (item: BeliCandidate) => {
    setBusyIds((prev) => new Set(prev).add(item.beliId))
    setFeedback(null)
    setError(null)
    try {
      const res = await fetch('/api/beli/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          items: [buildImportPayload(item)],
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Import failed')
      }
      if (data.errors?.length > 0) {
        throw new Error(data.errors[0].error)
      }
      setFeedback(`Added "${item.name}" (Beli ${item.score.toFixed(1)}) to AsianFoodTours.`)
      await loadBeliData({ refresh: false })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import restaurant')
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev)
        next.delete(item.beliId)
        return next
      })
    }
  }

  const handleBulkImport = async () => {
    const chosen = items.filter((i) => selectedIds.has(i.beliId))
    if (chosen.length === 0) return

    setIsBulkImporting(true)
    setFeedback(null)
    setError(null)
    try {
      const res = await fetch('/api/beli/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          items: chosen.map(buildImportPayload),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Bulk import failed')
      }
      const importedCount = data.imported?.length ?? 0
      const skippedCount = data.skipped?.length ?? 0
      const errorCount = data.errors?.length ?? 0
      setFeedback(
        `Bulk import finished: ${importedCount} added, ${skippedCount} skipped, ${errorCount} errors.`
      )
      await loadBeliData({ refresh: false })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed')
    } finally {
      setIsBulkImporting(false)
    }
  }

  const handleLinkExisting = async (item: BeliCandidate) => {
    if (!item.matchedRestaurantId) return
    setBusyIds((prev) => new Set(prev).add(item.beliId))
    setFeedback(null)
    setError(null)
    try {
      const res = await fetch('/api/beli/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'link',
          restaurantId: item.matchedRestaurantId,
          beliId: item.beliId,
          beliScore: item.score,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to link restaurant')
      }
      setFeedback(
        `Linked "${item.name}" to existing entry "${item.matchedRestaurantName}" (Beli ${item.score.toFixed(1)}).`
      )
      await loadBeliData({ refresh: false })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link restaurant')
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev)
        next.delete(item.beliId)
        return next
      })
    }
  }

  const handleReviewAndAdd = (item: BeliCandidate) => {
    const draft = buildImportPayload(item)
    try {
      sessionStorage.setItem(`beli-draft-${item.beliId}`, JSON.stringify(draft))
    } catch {
      // ignore storage errors
    }
    router.push(`/admin/restaurants/new?beliDraft=${encodeURIComponent(item.beliId)}`)
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Beli Review Lookup &amp; Import</h1>
          <p className={styles.subtitle}>
            Find high-rated Asian restaurants from your Beli rankings that are not yet on the site.
            {cachedAt ? ` Last synced ${new Date(cachedAt).toLocaleTimeString()}.` : ''}
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            onClick={() => loadBeliData({ refresh: true })}
            disabled={isLoading || isRefreshing}
            className={styles.refreshButton}
          >
            {isRefreshing ? 'Syncing Beli...' : '↻ Refresh from Beli'}
          </button>
        </div>
      </div>

      {!isConfigured && (
        <div className={styles.setupCard}>
          <strong>Beli Credentials Not Configured Yet</strong>
          <p style={{ marginTop: '0.5rem' }}>
            Add one of the following pairs to <code>.env.local</code> (and Vercel environment
            variables for production), then restart the dev server and click Refresh:
          </p>
          <pre className={styles.codeBlock}>
{`# Option A: Email or Phone + Password
BELI_EMAIL=you@example.com
BELI_PASSWORD=your-beli-password

# Option B: Captured JWT Token (for Phone OTP / Apple / Google logins)
BELI_ACCESS_TOKEN=eyJ...
BELI_REFRESH_TOKEN=eyJ...`}
          </pre>
        </div>
      )}

      {error && isConfigured && (
        <div className={styles.bannerError}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {feedback && <div className={styles.bannerSuccess}>{feedback}</div>}

      {stats && (
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.totalRanked}</div>
            <div className={styles.statLabel}>Total Beli Ranked</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.asianEligible}</div>
            <div className={styles.statLabel}>Asian &ge; {minScore.toFixed(1)}</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.newCount}</div>
            <div className={styles.statLabel}>Not Yet Added</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.duplicateCount}</div>
            <div className={styles.statLabel}>Possible Matches</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.linkedCount}</div>
            <div className={styles.statLabel}>Already Added</div>
          </div>
        </div>
      )}

      {isConfigured && (
        <>
          <div className={styles.controls}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Beli restaurants by name, city, cuisine, or notes..."
              className={styles.searchInput}
            />

            <label className={styles.controlGroup}>
              <span>Min Score:</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={minScore}
                onChange={(e) => {
                  const val = parseFloat(e.target.value)
                  if (!Number.isNaN(val)) setMinScore(val)
                }}
                className={styles.scoreInput}
              />
            </label>

            <label className={styles.controlGroup}>
              <input
                type="checkbox"
                checked={asianOnly}
                onChange={(e) => setAsianOnly(e.target.checked)}
              />
              <span>Asian cuisines only</span>
            </label>
          </div>

          <div className={styles.tabs}>
            {(
              [
                ['new', `Not Added (${stats?.newCount ?? 0})`],
                ['possible_duplicate', `Possible Matches (${stats?.duplicateCount ?? 0})`],
                ['linked', `Already Added (${stats?.linkedCount ?? 0})`],
                ['all', `All (${items.length})`],
              ] as Array<[StatusFilter, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`${styles.tab} ${statusFilter === value ? styles.tabActive : ''}`}
              >
                {label}
              </button>
            ))}
          </div>

          {selectedIds.size > 0 && (
            <div className={styles.bulkBar}>
              <span>
                <strong>{selectedIds.size}</strong> restaurant
                {selectedIds.size !== 1 ? 's' : ''} selected for import
              </span>
              <button
                type="button"
                onClick={handleBulkImport}
                disabled={isBulkImporting}
                className={styles.bulkImportButton}
              >
                {isBulkImporting
                  ? 'Importing & Mirroring Photos...'
                  : `Import Selected (${selectedIds.size})`}
              </button>
            </div>
          )}

          {isLoading ? (
            <div className={styles.loading}>Loading your Beli selections...</div>
          ) : visibleItems.length === 0 ? (
            <div className={styles.emptyState}>
              No Beli restaurants match the current filters.
            </div>
          ) : (
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th style={{ width: '32px' }}>
                      <input
                        type="checkbox"
                        checked={
                          selectableVisible.length > 0 &&
                          selectableVisible.every((i) => selectedIds.has(i.beliId))
                        }
                        onChange={toggleSelectAllVisible}
                        disabled={selectableVisible.length === 0}
                        title="Select all new items"
                      />
                    </th>
                    <th>Restaurant</th>
                    <th>Score</th>
                    <th>Cuisines</th>
                    <th>Location</th>
                    <th>Notes &amp; Photos</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const isBusy = busyIds.has(item.beliId)
                    const effectiveLocation = getEffectiveLocation(item)
                    const isCustomCity = !ENUM_LOCATIONS.includes(effectiveLocation)

                    return (
                      <tr key={item.beliId}>
                        <td>
                          {item.status === 'new' && (
                            <input
                              type="checkbox"
                              checked={selectedIds.has(item.beliId)}
                              onChange={() => toggleSelection(item.beliId)}
                            />
                          )}
                        </td>

                        <td>
                          <div className={styles.restaurantName}>{item.name}</div>
                          {item.address && (
                            <div className={styles.subMeta}>{item.address}</div>
                          )}
                          {item.rawCuisines.length > 0 && (
                            <div className={styles.subMeta}>
                              Beli tags: {item.rawCuisines.join(', ')}
                            </div>
                          )}
                        </td>

                        <td>
                          <span className={styles.scoreBadge}>{item.score.toFixed(1)}</span>
                        </td>

                        <td>
                          <div className={styles.cuisineList}>
                            {(item.mappedCuisines.length > 0
                              ? item.mappedCuisines
                              : [Cuisine.ASIAN_FUSION]
                            ).map((c) => (
                              <span key={c} className={styles.cuisinePill}>
                                {c}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td>
                          <select
                            value={effectiveLocation}
                            onChange={(e) =>
                              setLocationOverrides((prev) => ({
                                ...prev,
                                [item.beliId]: e.target.value,
                              }))
                            }
                            disabled={item.status === 'linked'}
                            className={styles.locationSelect}
                          >
                            {isCustomCity && (
                              <option value={effectiveLocation}>
                                {effectiveLocation} (City)
                              </option>
                            )}
                            {ENUM_LOCATIONS.map((loc) => (
                              <option key={loc} value={loc}>
                                {loc}
                              </option>
                            ))}
                          </select>
                          {!item.isLocationMapped && !locationOverrides[item.beliId] && (
                            <div>
                              <span className={styles.unmappedWarning}>Unmapped city</span>
                            </div>
                          )}
                        </td>

                        <td>
                          {item.review ? (
                            <div className={styles.notesPreview}>{item.review}</div>
                          ) : (
                            <div className={styles.emptyMuted}>No notes</div>
                          )}
                          <div className={styles.subMeta}>
                            {item.photos.length > 0
                              ? `📷 ${item.photos.length} photo${item.photos.length !== 1 ? 's' : ''}`
                              : 'No photos'}
                          </div>
                        </td>

                        <td>
                          {item.status === 'new' && (
                            <span className={styles.statusBadgeNew}>Not Added</span>
                          )}
                          {item.status === 'linked' && (
                            <span className={styles.statusBadgeLinked}>Added</span>
                          )}
                          {item.status === 'possible_duplicate' && (
                            <>
                              <span className={styles.statusBadgeDup}>Possible Match</span>
                              <div className={styles.subMeta}>
                                Matches &ldquo;{item.matchedRestaurantName}&rdquo;
                                {item.matchReason ? ` (${item.matchReason})` : ''}
                              </div>
                            </>
                          )}
                        </td>

                        <td>
                          <div className={styles.rowActions}>
                            {item.status === 'new' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleReviewAndAdd(item)}
                                  className={styles.primaryBtn}
                                  disabled={isBusy}
                                >
                                  Review &amp; Add
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickImport(item)}
                                  className={styles.secondaryBtn}
                                  disabled={isBusy}
                                >
                                  {isBusy ? 'Adding...' : 'Quick Add'}
                                </button>
                              </>
                            )}

                            {item.status === 'possible_duplicate' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleLinkExisting(item)}
                                  className={styles.linkBtn}
                                  disabled={isBusy}
                                >
                                  {isBusy ? 'Linking...' : 'Link Existing'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReviewAndAdd(item)}
                                  className={styles.secondaryBtn}
                                  disabled={isBusy}
                                >
                                  Add as New
                                </button>
                              </>
                            )}

                            {item.status === 'linked' && item.matchedRestaurantId && (
                              <a
                                href={`/admin/restaurants/${item.matchedRestaurantId}/edit`}
                                className={styles.secondaryBtn}
                              >
                                Edit Entry
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}

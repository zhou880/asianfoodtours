'use client';

import { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Header from '@/components/Header/Header';
import Sidebar from '@/components/Sidebar/Sidebar';
import RestaurantGrid from '@/components/RestaurantCard/RestaurantGrid';
import RestaurantDetail from '@/components/RestaurantCard/RestaurantDetail';
import { useFilteredRestaurants } from '@/hooks/useFilteredRestaurants';
import { Restaurant, Cuisine, Location } from '@/types/restaurant';
import styles from '@/app/page.module.css';

const CUISINE_OPTIONS = Object.values(Cuisine);
const DEFAULT_LOCATION_OPTIONS = Object.values(Location);

// Dynamic import of map component to avoid SSR issues
const RestaurantMap = dynamic(
  () => import('@/components/Map/RestaurantMap'),
  {
    ssr: false,
    loading: () => (
      <div className={styles.mapLoading}>
        <div className={styles.mapLoadingContent}>
          <div className={styles.mapLoadingIcon}>🗺️</div>
          <p className={styles.mapLoadingText}>Loading map...</p>
        </div>
      </div>
    ),
  }
);

interface HomeClientProps {
  initialRestaurants: Restaurant[];
}

export default function HomeClient({ initialRestaurants }: HomeClientProps) {
  const minScoreBound = useMemo(() => {
    const scores = initialRestaurants
      .map((r) => r.beliScore)
      .filter((s): s is number => s != null && !Number.isNaN(s));
    if (scores.length === 0) return 7.5;
    const lowest = Math.min(7.5, ...scores);
    return Math.max(0, Math.floor(lowest * 2) / 2);
  }, [initialRestaurants]);

  const maxScoreBound = 10;

  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(['All']);
  const [selectedLocations, setSelectedLocations] = useState<string[]>(['All Locations']);
  const [minBeliScore, setMinBeliScore] = useState<number>(minScoreBound);
  const [includeUnscored, setIncludeUnscored] = useState<boolean>(true);
  const [detailRestaurant, setDetailRestaurant] = useState<Restaurant | null>(null);
  const [activeMapRestaurant, setActiveMapRestaurant] = useState<Restaurant | null>(null);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const isDetailOpen = detailRestaurant !== null;

  // Rank cuisines by restaurant count (descending), keeping "All" first
  const cuisineOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of CUISINE_OPTIONS) {
      if (c !== Cuisine.ALL) counts.set(c, 0);
    }
    for (const r of initialRestaurants) {
      for (const c of r.cuisineTypes) {
        counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
    return [Cuisine.ALL, ...sorted];
  }, [initialRestaurants]);

  // Rank locations (including dynamic Beli cities) by restaurant count (descending), keeping "All Locations" first
  const locationOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const loc of DEFAULT_LOCATION_OPTIONS) {
      if (loc !== Location.ALL_LOCATIONS) counts.set(loc, 0);
    }
    for (const r of initialRestaurants) {
      if (r.location) {
        counts.set(r.location, (counts.get(r.location) || 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
    return [Location.ALL_LOCATIONS, ...sorted];
  }, [initialRestaurants]);

  const filteredRestaurants = useFilteredRestaurants(
    initialRestaurants,
    selectedCuisines,
    selectedLocations,
    minBeliScore,
    includeUnscored
  );

  const handleRestaurantClick = (restaurant: Restaurant) => {
    setActiveMapRestaurant(restaurant);
    setDetailRestaurant(restaurant);
  };

  const handleDetailClose = () => {
    setDetailRestaurant(null);
  };

  return (
    <div className={styles.container}>
      <Header />

      {/* Mobile Filter Toggle Button */}
      <div className={styles.mobileFilterToggle}>
        <button
          onClick={() => setIsMobileFilterOpen(!isMobileFilterOpen)}
          className={styles.filterButton}
        >
          <span>🔍 Filters ({filteredRestaurants.length} results)</span>
          <span>{isMobileFilterOpen ? '✕' : '▼'}</span>
        </button>
      </div>

      {/* Main Content Area */}
      <div className={styles.mainContent}>
        {isMobileFilterOpen && (
          <div
            className={styles.mobileFilterOverlay}
            onClick={() => setIsMobileFilterOpen(false)}
          />
        )}

        <div
          className={`${styles.sidebarContainer} ${isMobileFilterOpen ? styles.open : ''}`}
        >
          <Sidebar
            cuisineTypes={cuisineOptions}
            locations={locationOptions}
            selectedCuisines={selectedCuisines}
            selectedLocations={selectedLocations}
            onCuisineChange={setSelectedCuisines}
            onLocationChange={setSelectedLocations}
            minScoreBound={minScoreBound}
            maxScoreBound={maxScoreBound}
            minBeliScore={minBeliScore}
            onMinBeliScoreChange={setMinBeliScore}
            includeUnscored={includeUnscored}
            onIncludeUnscoredChange={setIncludeUnscored}
            resultsCount={filteredRestaurants.length}
          />
        </div>

        <div className={styles.mapGridContainer}>
          <div className={styles.mapSection}>
            <RestaurantMap
              restaurants={filteredRestaurants}
              onMarkerClick={handleRestaurantClick}
              onSelectRestaurant={setActiveMapRestaurant}
              selectedRestaurant={activeMapRestaurant}
            />
          </div>

          <div className={styles.gridSection}>
            <RestaurantGrid
              restaurants={filteredRestaurants}
              onCardClick={handleRestaurantClick}
            />
          </div>
        </div>
      </div>

      <RestaurantDetail
        restaurant={detailRestaurant}
        isOpen={isDetailOpen}
        onClose={handleDetailClose}
      />
    </div>
  );
}

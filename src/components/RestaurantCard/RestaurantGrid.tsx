'use client';

import { useState, useEffect, useRef } from 'react';
import { Restaurant } from '@/types/restaurant';
import RestaurantCard from './RestaurantCard';
import styles from './RestaurantGrid.module.css';

const PAGE_SIZE = 24;

interface RestaurantGridProps {
  restaurants: Restaurant[];
  onCardClick: (restaurant: Restaurant) => void;
}

export default function RestaurantGrid({ restaurants, onCardClick }: RestaurantGridProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset visible window whenever the filtered restaurant list changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [restaurants]);

  // Incrementally reveal additional cards as user scrolls near bottom
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || visibleCount >= restaurants.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, restaurants.length));
        }
      },
      { rootMargin: '150px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleCount, restaurants.length]);

  if (restaurants.length === 0) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>🔍</div>
        <h3 className={styles.emptyTitle}>No restaurants found</h3>
        <p className={styles.emptyDescription}>Try adjusting your filters to see more results</p>
      </div>
    );
  }

  const visibleRestaurants = restaurants.slice(0, visibleCount);
  const hasMore = visibleCount < restaurants.length;

  return (
    <>
      <div className={styles.grid}>
        {visibleRestaurants.map((restaurant) => (
          <RestaurantCard
            key={restaurant.id}
            restaurant={restaurant}
            onClick={() => onCardClick(restaurant)}
          />
        ))}
      </div>

      {hasMore && (
        <div ref={sentinelRef} className={styles.loadMoreContainer}>
          <button
            type="button"
            className={styles.loadMoreButton}
            onClick={() => setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, restaurants.length))}
          >
            Load more ({restaurants.length - visibleCount} remaining)
          </button>
        </div>
      )}
    </>
  );
}

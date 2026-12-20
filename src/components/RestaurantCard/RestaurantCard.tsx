'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import styles from './RestaurantCard.module.css';
import { Restaurant } from '@/types/restaurant';
import { IMAGE_BLUR_DATA_URL } from '@/lib/image-placeholders';

interface RestaurantCardProps {
  restaurant: Restaurant;
  onClick: () => void;
}

export default function RestaurantCard({ restaurant, onClick }: RestaurantCardProps) {
  const primaryPhoto = restaurant.photos[0];
  const hasBeliScore = restaurant.beliScore != null && !Number.isNaN(restaurant.beliScore);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    if (!primaryPhoto || isInView) return;
    const node = containerRef.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '50px 0px', threshold: 0.01 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [primaryPhoto, isInView]);

  return (
    <div onClick={onClick} className={styles.card}>
      <div ref={containerRef} className={styles.imageContainer}>
        {primaryPhoto ? (
          isInView ? (
            <Image
              src={primaryPhoto}
              alt={restaurant.name}
              fill
              className={styles.image}
              sizes="(max-width: 1023px) 33vw, (max-width: 1279px) 28vw, 22vw"
              quality={75}
              loading="lazy"
              decoding="async"
              placeholder="blur"
              blurDataURL={IMAGE_BLUR_DATA_URL}
            />
          ) : (
            <div className={styles.skeleton} aria-hidden="true" />
          )
        ) : (
          <div className={styles.placeholder}>
            🥡
          </div>
        )}
      </div>
      <div className={styles.content}>
        <div className={styles.titleRow}>
          <h3 className={styles.name}>{restaurant.name}</h3>
          {hasBeliScore && (
            <span
              className={styles.beliBadge}
              title={`Beli score: ${Number(restaurant.beliScore).toFixed(1)}`}
            >
              {Number(restaurant.beliScore).toFixed(1)}
            </span>
          )}
        </div>
        <p className={styles.location}>
          <span>📍</span>
          {restaurant.location}
        </p>
        <div className={styles.tags}>
          {restaurant.cuisineTypes.map(cuisine => (
            <span key={cuisine} className={styles.tag}>
              {cuisine}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

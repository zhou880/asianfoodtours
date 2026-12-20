'use client';

import { Restaurant } from '@/types/restaurant';
import ImageCarousel from '../ImageCarousel/ImageCarousel';
import styles from './RestaurantDetail.module.css';

interface RestaurantDetailProps {
  restaurant: Restaurant | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function RestaurantDetail({ restaurant, isOpen, onClose }: RestaurantDetailProps) {
  if (!isOpen || !restaurant) return null;

  const hasReview = Boolean(restaurant.review && restaurant.review.trim().length > 0);
  const hasBeliScore = restaurant.beliScore != null && !Number.isNaN(restaurant.beliScore);

  return (
    <div
      className={styles.overlay}
      onClick={onClose}
    >
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
      >
        <ImageCarousel images={restaurant.photos} alt={restaurant.name} />

        <div className={styles.content}>
          <button
            onClick={onClose}
            className={styles.closeButton}
            aria-label="Close"
          >
            <svg className={styles.closeIcon} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div className={styles.titleRow}>
            <h2 className={styles.title}>{restaurant.name}</h2>
            {hasBeliScore && (
              <span className={styles.beliScoreBadge} title="Personal Beli rating">
                Beli {Number(restaurant.beliScore).toFixed(1)}
              </span>
            )}
          </div>

          <div className={styles.tags}>
            {restaurant.cuisineTypes.map(cuisine => (
              <span
                key={cuisine}
                className={styles.tag}
              >
                {cuisine}
              </span>
            ))}
          </div>

          <div className={styles.locationSection}>
            <p className={styles.locationContent}>
              <span className={styles.locationIcon}>📍</span>
              <span>
                <strong className={styles.location}>{restaurant.location}</strong>
                {restaurant.address && (
                  <>
                    <br />
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${restaurant.name}, ${restaurant.address}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.addressLink}
                    >
                      {restaurant.address}
                    </a>
                  </>
                )}
              </span>
            </p>
          </div>

          {hasReview && (
            <div className={styles.reviewSection}>
              <h3 className={styles.reviewTitle}>Review</h3>
              <p className={styles.reviewText}>
                {restaurant.review}
              </p>
            </div>
          )}

          <button
            onClick={onClose}
            className={styles.closeButtonBottom}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

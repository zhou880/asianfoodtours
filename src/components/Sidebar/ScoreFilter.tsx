'use client';

import styles from './ScoreFilter.module.css';

interface ScoreFilterProps {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  includeUnscored: boolean;
  onIncludeUnscoredChange: (include: boolean) => void;
}

export default function ScoreFilter({
  min,
  max,
  value,
  onChange,
  includeUnscored,
  onIncludeUnscoredChange,
}: ScoreFilterProps) {
  const isDefault = value <= min;

  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <h3 className={styles.header}>
          <span className={styles.icon}>⭐</span> Beli Score
        </h3>
        <span className={`${styles.valueBadge} ${!isDefault ? styles.valueBadgeActive : ''}`}>
          {isDefault ? 'Any' : `≥ ${value.toFixed(1)}`}
        </span>
      </div>

      <div className={styles.sliderWrapper}>
        <input
          type="range"
          min={min}
          max={max}
          step={0.1}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className={styles.slider}
          aria-label="Minimum Beli score"
        />
        <div className={styles.scaleLabels}>
          <span>{min.toFixed(1)}</span>
          <span>{((min + max) / 2).toFixed(1)}</span>
          <span>{max.toFixed(1)}</span>
        </div>
      </div>

      <div className={styles.footerRow}>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={includeUnscored}
            onChange={(e) => onIncludeUnscoredChange(e.target.checked)}
            className={styles.checkbox}
          />
          <span>Include unrated spots</span>
        </label>
        {!isDefault && (
          <button
            type="button"
            onClick={() => onChange(min)}
            className={styles.resetButton}
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

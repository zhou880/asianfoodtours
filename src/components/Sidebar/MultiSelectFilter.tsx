'use client';

import { useState } from 'react';
import styles from './MultiSelectFilter.module.css';

interface MultiSelectFilterProps {
  items: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
  allValue: string;
  icon: string;
  label: string;
  maxVisible?: number;
}

export default function MultiSelectFilter({
  items,
  selected,
  onChange,
  allValue,
  icon,
  label,
  maxVisible = 5,
}: MultiSelectFilterProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const handleClick = (item: string) => {
    if (item === allValue) {
      onChange([allValue]);
    } else {
      const newSelected = selected.filter(i => i !== allValue);

      if (selected.includes(item)) {
        const filtered = newSelected.filter(i => i !== item);
        onChange(filtered.length === 0 ? [allValue] : filtered);
      } else {
        onChange([...newSelected, item]);
      }
    }
  };

  const isSelected = (item: string) => selected.includes(item);

  const hasAllOption = items.includes(allValue);
  const nonAllItems = items.filter((item) => item !== allValue);
  const topItems = nonAllItems.slice(0, maxVisible);
  const overflowItems = nonAllItems.slice(maxVisible);
  const selectedOverflow = overflowItems.filter((item) => isSelected(item));

  const visibleNonAll = isExpanded
    ? nonAllItems
    : [...topItems, ...selectedOverflow];

  const visibleItems = hasAllOption ? [allValue, ...visibleNonAll] : visibleNonAll;
  const hiddenCount = nonAllItems.length - visibleNonAll.length;
  const canToggle = overflowItems.length > 0;

  return (
    <div className={styles.container}>
      <h3 className={styles.header}>
        <span className={styles.icon}>{icon}</span> {label}
      </h3>
      <div className={styles.buttonContainer}>
        {visibleItems.map(item => (
          <button
            key={item}
            type="button"
            onClick={() => handleClick(item)}
            className={`${styles.button} ${isSelected(item) ? styles.selected : ''}`}
          >
            {item}
          </button>
        ))}
      </div>
      {canToggle && (
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className={styles.showMoreButton}
          aria-expanded={isExpanded}
        >
          {isExpanded ? 'Show less ▲' : `Show more (+${hiddenCount}) ▼`}
        </button>
      )}
    </div>
  );
}

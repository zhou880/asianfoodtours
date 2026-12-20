import styles from './Sidebar.module.css';
import MultiSelectFilter from './MultiSelectFilter';
import ScoreFilter from './ScoreFilter';

interface SidebarProps {
  cuisineTypes: string[];
  locations: string[];
  selectedCuisines: string[];
  selectedLocations: string[];
  onCuisineChange: (cuisines: string[]) => void;
  onLocationChange: (locations: string[]) => void;
  minScoreBound: number;
  maxScoreBound: number;
  minBeliScore: number;
  onMinBeliScoreChange: (score: number) => void;
  includeUnscored: boolean;
  onIncludeUnscoredChange: (include: boolean) => void;
  resultsCount: number;
}

export default function Sidebar({
  cuisineTypes,
  locations,
  selectedCuisines,
  selectedLocations,
  onCuisineChange,
  onLocationChange,
  minScoreBound,
  maxScoreBound,
  minBeliScore,
  onMinBeliScoreChange,
  includeUnscored,
  onIncludeUnscoredChange,
  resultsCount
}: SidebarProps) {
  return (
    <aside className={styles.sidebar}>
      <div className={styles.resultsCount}>
        {resultsCount} restaurant{resultsCount !== 1 ? 's' : ''} found
      </div>

      <ScoreFilter
        min={minScoreBound}
        max={maxScoreBound}
        value={minBeliScore}
        onChange={onMinBeliScoreChange}
        includeUnscored={includeUnscored}
        onIncludeUnscoredChange={onIncludeUnscoredChange}
      />

      <MultiSelectFilter
        items={cuisineTypes}
        selected={selectedCuisines}
        onChange={onCuisineChange}
        allValue="All"
        icon="🍜"
        label="Cuisine"
        maxVisible={5}
      />

      <MultiSelectFilter
        items={locations}
        selected={selectedLocations}
        onChange={onLocationChange}
        allValue="All Locations"
        icon="📍"
        label="Location"
        maxVisible={5}
      />
    </aside>
  );
}

import { useMemo } from 'react';
import { Restaurant } from '@/types/restaurant';

export function useFilteredRestaurants(
  restaurants: Restaurant[],
  selectedCuisines: string[],
  selectedLocations: string[],
  minBeliScore?: number,
  includeUnscored = true
): Restaurant[] {
  return useMemo(() => {
    return restaurants.filter(restaurant => {
      // Check if cuisine matches (or "All" is selected)
      const cuisineMatch = selectedCuisines.includes('All') ||
        restaurant.cuisineTypes.some(cuisine => selectedCuisines.includes(cuisine));

      // Check if location matches (or "All Locations" is selected)
      const locationMatch = selectedLocations.includes('All Locations') ||
        selectedLocations.includes(restaurant.location);

      // Check Beli score threshold (restaurants without a Beli score default to always shown)
      const hasScore = restaurant.beliScore != null && !Number.isNaN(restaurant.beliScore);
      const scoreMatch =
        minBeliScore == null
          ? true
          : hasScore
          ? Number(restaurant.beliScore) >= minBeliScore
          : includeUnscored;

      return cuisineMatch && locationMatch && scoreMatch;
    });
  }, [restaurants, selectedCuisines, selectedLocations, minBeliScore, includeUnscored]);
}

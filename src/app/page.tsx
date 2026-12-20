import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import HomeClient from '@/components/HomeClient';
import { Cuisine, Restaurant, RestaurantDB } from '@/types/restaurant';

export const revalidate = 60; // ISR: revalidate every 60 seconds (plus on-demand revalidatePath from admin)

function mapRestaurantRow(r: RestaurantDB): Restaurant {
  return {
    id: r.id,
    name: r.name,
    cuisineTypes: (r.cuisine_types || []) as Cuisine[],
    location: r.location,
    address: r.address,
    photos: r.photos || [],
    review: r.review || '',
    coordinates:
      r.latitude != null && r.longitude != null
        ? { lat: Number(r.latitude), lng: Number(r.longitude) }
        : undefined,
    beliId: r.beli_id ?? null,
    beliScore: r.beli_score != null ? Number(r.beli_score) : null,
    source: r.source ?? 'manual',
  };
}

async function getRestaurants(): Promise<Restaurant[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return [];
  }

  try {
    const supabase = createSupabaseClient(supabaseUrl, supabaseAnonKey, {
      global: {
        fetch: (url, options) =>
          fetch(url, { ...options, next: { revalidate: 60 } }),
      },
    });
    const { data, error } = await supabase
      .from('restaurants')
      .select('*')
      .order('beli_score', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error || !data) {
      console.error('Error fetching restaurants on server:', error?.message);
      return [];
    }

    const mapped = (data as RestaurantDB[]).map(mapRestaurantRow);
    // On identical Beli scores, prioritize restaurants that have a written review
    mapped.sort((a, b) => {
      const scoreA = a.beliScore ?? -1;
      const scoreB = b.beliScore ?? -1;
      if (scoreB !== scoreA) return scoreB - scoreA;
      const hasReviewA = a.review.trim().length > 0 ? 1 : 0;
      const hasReviewB = b.review.trim().length > 0 ? 1 : 0;
      return hasReviewB - hasReviewA;
    });
    return mapped;
  } catch (error) {
    console.error('Unexpected error fetching restaurants on server:', error);
    return [];
  }
}

export default async function Home() {
  const restaurants = await getRestaurants();
  return <HomeClient initialRestaurants={restaurants} />;
}

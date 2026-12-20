-- Migration: Add Beli integration fields to restaurants table
-- Run this in Supabase SQL Editor before importing or backfilling Beli selections.

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS beli_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS beli_score NUMERIC(4, 2),
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';

ALTER TABLE restaurants
  ALTER COLUMN review SET DEFAULT '',
  ALTER COLUMN photos SET DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_restaurants_beli_id ON restaurants(beli_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_beli_score ON restaurants(beli_score);

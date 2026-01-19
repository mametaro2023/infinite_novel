-- Database Optimization: Add Indexes for Performance
-- Run this migration in Supabase SQL Editor

-- =====================================================
-- INDEXES FOR NOVELS TABLE
-- =====================================================

-- Index on created_at for sorting (used in list queries)
CREATE INDEX IF NOT EXISTS idx_novels_created_at 
ON novels (created_at DESC);

-- =====================================================
-- INDEXES FOR CHAPTERS TABLE
-- =====================================================

-- Index on novel_id for foreign key lookups
CREATE INDEX IF NOT EXISTS idx_chapters_novel_id 
ON chapters (novel_id);

-- Composite index for common query pattern (get chapters by novel, ordered)
CREATE INDEX IF NOT EXISTS idx_chapters_novel_chapter 
ON chapters (novel_id, chapter_number ASC);

-- =====================================================
-- INDEXES FOR STORY_STATE TABLE
-- =====================================================

-- Index on novel_id for foreign key lookups
CREATE INDEX IF NOT EXISTS idx_story_state_novel_id 
ON story_state (novel_id);

-- =====================================================
-- ENABLE CONNECTION POOLING (Supabase Dashboard)
-- =====================================================
-- 1. Go to Supabase Dashboard > Settings > Database
-- 2. Enable "Connection Pooling" (PgBouncer)
-- 3. Use the "Pooling" connection string instead of "Direct"
--
-- Recommended settings:
-- - Pool Mode: Transaction
-- - Pool Size: 15-25 (default is usually fine)
--
-- Note: Update your NEXT_PUBLIC_SUPABASE_URL if using pooled connection

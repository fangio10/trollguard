// src/lib/shared-cache.ts
// Optional Supabase-backed shared community cache
// Only active when user has opted in via settings.

import type { AnalysisResult } from "./types";

const TABLE_NAME = "troll_analysis_cache";

interface SharedCacheClient {
  supabaseUrl: string;
  supabaseKey: string;
}

// ─── Supabase REST API helpers (no SDK needed) ────────────────────────────

async function supabaseGet(
  client: SharedCacheClient,
  userId: string
): Promise<AnalysisResult | null> {
  try {
    const url = `${client.supabaseUrl}/rest/v1/${TABLE_NAME}?user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`;

    const response = await fetch(url, {
      headers: {
        apikey: client.supabaseKey,
        Authorization: `Bearer ${client.supabaseKey}`,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) return null;

    const rows: any[] = await response.json();
    if (!rows || rows.length === 0) return null;

    const row = rows[0];
    if (!row.result_json) return null;

    // Check TTL
    if (row.expires_at && Date.now() > new Date(row.expires_at).getTime()) {
      return null;
    }

    return { ...JSON.parse(row.result_json), cacheHit: true };
  } catch {
    return null;
  }
}

async function supabaseSet(
  client: SharedCacheClient,
  result: AnalysisResult
): Promise<void> {
  try {
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24h

    // Anonymize: strip tweet samples and personal details before sharing
    const anonymized: AnalysisResult = {
      ...result,
      tweetSamples: [], // Never share actual tweet content
      cacheHit: false,
    };

    const payload = {
      user_id: result.userId || result.username,
      username: result.username.toLowerCase(),
      troll_score: result.trollScore,
      rating: result.rating,
      result_json: JSON.stringify(anonymized),
      analyzed_at: now.toISOString(),
      expires_at: expires.toISOString(),
    };

    const url = `${client.supabaseUrl}/rest/v1/${TABLE_NAME}`;

    await fetch(url, {
      method: "POST",
      headers: {
        apikey: client.supabaseKey,
        Authorization: `Bearer ${client.supabaseKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Silently ignore — shared cache is best-effort
  }
}

// ─── Public API ───────────────────────────────────────────────────────────

export async function getFromSharedCache(
  userId: string,
  supabaseUrl: string,
  supabaseKey: string
): Promise<AnalysisResult | null> {
  if (!supabaseUrl || !supabaseKey) return null;
  return supabaseGet({ supabaseUrl, supabaseKey }, userId);
}

export async function setInSharedCache(
  result: AnalysisResult,
  supabaseUrl: string,
  supabaseKey: string
): Promise<void> {
  if (!supabaseUrl || !supabaseKey) return;
  await supabaseSet({ supabaseUrl, supabaseKey }, result);
}

// ─── SQL to create the table (run once in Supabase dashboard) ─────────────

export const SUPABASE_SETUP_SQL = `
-- Run this in your Supabase SQL editor to set up the shared cache table.

CREATE TABLE IF NOT EXISTS troll_analysis_cache (
  id           BIGSERIAL PRIMARY KEY,
  user_id      TEXT NOT NULL,
  username     TEXT NOT NULL,
  troll_score  INTEGER NOT NULL,
  rating       TEXT NOT NULL,
  result_json  TEXT NOT NULL,
  analyzed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ NOT NULL,
  UNIQUE(user_id)
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_troll_cache_username ON troll_analysis_cache(username);
CREATE INDEX IF NOT EXISTS idx_troll_cache_expires ON troll_analysis_cache(expires_at);

-- Row Level Security: read is public, write is anon (community contributions)
ALTER TABLE troll_analysis_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public reads" ON troll_analysis_cache
  FOR SELECT USING (true);

CREATE POLICY "Allow anon inserts" ON troll_analysis_cache
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow anon updates" ON troll_analysis_cache
  FOR UPDATE USING (true);

-- Auto-cleanup expired rows (requires pg_cron extension in Supabase)
-- SELECT cron.schedule('cleanup-troll-cache', '0 * * * *',
--   $$ DELETE FROM troll_analysis_cache WHERE expires_at < NOW() $$);
`;

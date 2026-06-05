// src/lib/analyzer.ts
// Main analysis orchestrator

import { scrapeAccount } from "./scraper";
import { computeTrollScore } from "./scorer";
import {
  getCachedByUsername,
  getCachedResult,
  setCachedResult,
} from "./cache";
import { getFromSharedCache, setInSharedCache } from "./shared-cache";
import type { AnalysisResult, AnalysisRequest, AnalysisResponse, Settings } from "./types";
import { DEFAULT_SETTINGS } from "./types";

// In-flight request deduplication
const pendingRequests = new Map<string, Promise<AnalysisResponse>>();

export async function analyzeUser(
  request: AnalysisRequest,
  settings: Settings = DEFAULT_SETTINGS
): Promise<AnalysisResponse> {
  const { username, userId, forceRefresh } = request;
  const key = userId || username.toLowerCase();

  // Deduplicate concurrent requests for same user
  if (pendingRequests.has(key)) {
    return pendingRequests.get(key)!;
  }

  const promise = _analyzeUser(request, settings);
  pendingRequests.set(key, promise);
  promise.finally(() => pendingRequests.delete(key));

  return promise;
}

async function _analyzeUser(
  request: AnalysisRequest,
  settings: Settings
): Promise<AnalysisResponse> {
  const { username, userId, forceRefresh } = request;

  // Check cache first (unless force refresh)
  if (!forceRefresh) {
    let cached: AnalysisResult | null = null;

    if (userId) {
      cached = await getCachedResult(userId);
    }
    if (!cached) {
      cached = await getCachedByUsername(username);
    }

    // Try shared community cache if local miss and opted in
    if (
      !cached &&
      settings.sharedCacheEnabled &&
      settings.supabaseUrl &&
      settings.supabaseKey
    ) {
      cached = await getFromSharedCache(
        userId || username,
        settings.supabaseUrl,
        settings.supabaseKey
      );
    }

    if (cached) {
      return { success: true, result: cached, fromCache: true };
    }
  }

  // Scrape account data
  let accountData;
  try {
    accountData = await scrapeAccount(username);
  } catch (err) {
    return {
      success: false,
      error: `Failed to fetch account data: ${err instanceof Error ? err.message : "Unknown error"}`,
    };
  }

  if (!accountData) {
    return {
      success: false,
      error:
        "Could not retrieve account data. X may be rate limiting — try again in a few minutes.",
    };
  }

  // Compute score
  let result: AnalysisResult;
  try {
    result = computeTrollScore(
      accountData,
      settings.targetCoins,
      settings.customKeywords
    );
  } catch (err) {
    return {
      success: false,
      error: `Scoring error: ${err instanceof Error ? err.message : "Unknown error"}`,
    };
  }

  // Store in local cache
  await setCachedResult(result);

  // Contribute to shared cache if opted in (fire-and-forget)
  if (
    settings.sharedCacheEnabled &&
    settings.supabaseUrl &&
    settings.supabaseKey
  ) {
    setInSharedCache(result, settings.supabaseUrl, settings.supabaseKey).catch(
      () => {}
    );
  }

  return { success: true, result, fromCache: false };
}

// Helper: determine if a user should be auto-analyzed based on settings
export function shouldAutoAnalyze(
  element: Element,
  settings: Settings
): boolean {
  if (!settings.enabled) return false;

  if (settings.showBadgesOn === "replies") {
    const isInReply =
      !!element.closest('[data-testid="tweet"]') ||
      !!element.closest("[data-testid='reply']");
    if (!isInReply) return false;
  }

  return true;
}

// Rate limiting: track how many analyses in the last minute
const analysisTimestamps: number[] = [];
const MAX_ANALYSES_PER_MINUTE = 10;

export function isRateLimited(): boolean {
  const now = Date.now();
  const oneMinuteAgo = now - 60000;

  while (
    analysisTimestamps.length > 0 &&
    analysisTimestamps[0] < oneMinuteAgo
  ) {
    analysisTimestamps.shift();
  }

  return analysisTimestamps.length >= MAX_ANALYSES_PER_MINUTE;
}

export function recordAnalysis(): void {
  analysisTimestamps.push(Date.now());
}

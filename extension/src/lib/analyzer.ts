// src/lib/analyzer.ts
// Main analysis orchestrator.
//
// Context-aware scraping:
//   - When running in the POPUP/OPTIONS page → scrapeAccount() sends a message
//     to the active x.com content script to perform the fetch (content scripts
//     have session cookies; popup pages do not).
//   - When running IN the content script → scrapeAccountInContentScript() is
//     called directly (no message hop needed, already on x.com).

import { scrapeAccount, scrapeAccountInContentScript } from "./scraper";
import { computeTrollScore } from "./scorer";
import { getCachedByUsername, getCachedResult, setCachedResult } from "./cache";
import { getFromSharedCache, setInSharedCache } from "./shared-cache";
import type {
  AnalysisResult,
  AnalysisRequest,
  AnalysisResponse,
  Settings,
} from "./types";
import { DEFAULT_SETTINGS } from "./types";

// Detect whether we're running inside the content script context
// (i.e. on an actual x.com page) vs popup/options/background.
function isContentScriptContext(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      (window.location.hostname === "x.com" ||
        window.location.hostname === "twitter.com")
    );
  } catch {
    return false;
  }
}

// ─── In-flight deduplication ──────────────────────────────────────────────

const pendingRequests = new Map<string, Promise<AnalysisResponse>>();

export async function analyzeUser(
  request: AnalysisRequest,
  settings: Settings = DEFAULT_SETTINGS
): Promise<AnalysisResponse> {
  const key = (request.userId || request.username).toLowerCase();

  if (pendingRequests.has(key)) return pendingRequests.get(key)!;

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

  // ── Cache lookup ────────────────────────────────────────────────────────
  if (!forceRefresh) {
    let cached: AnalysisResult | null = null;

    if (userId) cached = await getCachedResult(userId);
    if (!cached) cached = await getCachedByUsername(username);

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

    if (cached) return { success: true, result: cached, fromCache: true };
  }

  // ── Scrape ──────────────────────────────────────────────────────────────
  let accountData;
  try {
    if (isContentScriptContext()) {
      // Already on x.com — call directly, no message hop
      accountData = await scrapeAccountInContentScript(username);
    } else {
      // Popup/options — proxy through the x.com content script
      accountData = await scrapeAccount(username);
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to fetch account data",
    };
  }

  if (!accountData) {
    return {
      success: false,
      error:
        "Could not retrieve account data. Make sure X.com is open in a tab and you are logged in.",
    };
  }

  // ── Score ───────────────────────────────────────────────────────────────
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

  // ── Cache write ─────────────────────────────────────────────────────────
  await setCachedResult(result);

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

// ─── Helpers ──────────────────────────────────────────────────────────────

export function shouldAutoAnalyze(
  element: Element,
  settings: Settings
): boolean {
  if (!settings.enabled) return false;
  if (settings.showBadgesOn === "replies") {
    return !!element.closest('[data-testid="tweet"]');
  }
  return true;
}

const analysisTimestamps: number[] = [];
const MAX_PER_MINUTE = 10;

export function isRateLimited(): boolean {
  const cutoff = Date.now() - 60000;
  while (analysisTimestamps.length && analysisTimestamps[0] < cutoff) {
    analysisTimestamps.shift();
  }
  return analysisTimestamps.length >= MAX_PER_MINUTE;
}

export function recordAnalysis(): void {
  analysisTimestamps.push(Date.now());
}

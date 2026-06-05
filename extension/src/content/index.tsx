// src/content/index.tsx
// Main content script — injects badges into X.com DOM

import type { AnalysisResult, Settings } from "~lib/types";
import { DEFAULT_SETTINGS } from "~lib/types";
import { analyzeUser, shouldAutoAnalyze, isRateLimited, recordAnalysis } from "~lib/analyzer";
import { loadSettings, onSettingsChange } from "~lib/settings";
import { renderBadge, removeBadge, updateBadge } from "./badge";

// ─── State ────────────────────────────────────────────────────────────────

let settings: Settings = DEFAULT_SETTINGS;
let observer: MutationObserver | null = null;

// Track processed elements to avoid re-processing
const processedElements = new WeakSet<Element>();

// Queue for pending analyses
const analysisQueue: Array<{ username: string; userId: string; anchor: Element }> = [];
let isProcessingQueue = false;

// ─── Init ─────────────────────────────────────────────────────────────────

async function init() {
  settings = await loadSettings();

  // Listen for settings changes
  onSettingsChange((newSettings) => {
    settings = newSettings;
    if (!settings.enabled) {
      removeAllBadges();
    } else {
      scanPage();
    }
  });

  // Listen for direct analysis requests from background
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "ANALYZE_USER") {
      const { username } = message.payload;
      triggerManualAnalysis(username);
    }
  });

  if (settings.enabled) {
    scanPage();
    startObserver();
  }
}

// ─── DOM scanning ─────────────────────────────────────────────────────────

function scanPage() {
  // Find all username links on the page
  const userLinks = document.querySelectorAll<HTMLElement>(
    'a[href^="/"][role="link"], [data-testid="User-Name"] a'
  );

  for (const link of userLinks) {
    processUserElement(link);
  }
}

function processUserElement(el: HTMLElement) {
  if (processedElements.has(el)) return;

  const username = extractUsername(el);
  if (!username || isSystemAccount(username)) return;

  processedElements.add(el);

  if (!shouldAutoAnalyze(el, settings)) return;

  const userId = el.closest('[data-user-id]')?.getAttribute('data-user-id') || '';

  // Queue the analysis
  queueAnalysis(username, userId, el);
}

function extractUsername(el: Element): string | null {
  // Method 1: href pattern
  const href = (el as HTMLAnchorElement).href;
  if (href) {
    const match = href.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]{1,15})(?:\/|$|\?)/);
    if (match) return match[1];
  }

  // Method 2: text content starting with @
  const text = el.textContent?.trim() || '';
  if (text.startsWith('@')) return text.slice(1);

  // Method 3: data attribute
  const userName = el.getAttribute('data-username') ||
    el.closest('[data-username]')?.getAttribute('data-username');
  if (userName) return userName;

  return null;
}

function isSystemAccount(username: string): boolean {
  const systemAccounts = [
    'home', 'explore', 'notifications', 'messages', 'bookmarks',
    'lists', 'profile', 'more', 'settings', 'logout', 'i',
    'search', 'compose', 'hashtag', 'trending', 'following',
    'followers', 'verified', 'tos', 'privacy',
  ];
  return systemAccounts.includes(username.toLowerCase());
}

// ─── Analysis queue ───────────────────────────────────────────────────────

function queueAnalysis(username: string, userId: string, anchor: Element) {
  // Don't add duplicates
  const exists = analysisQueue.some((item) => item.username === username);
  if (!exists) {
    analysisQueue.push({ username, userId, anchor });
    processQueue();
  }
}

async function processQueue() {
  if (isProcessingQueue || analysisQueue.length === 0) return;
  isProcessingQueue = true;

  while (analysisQueue.length > 0) {
    if (isRateLimited()) {
      // Wait and retry
      await sleep(5000);
      continue;
    }

    const item = analysisQueue.shift()!;
    recordAnalysis();

    try {
      // Show loading badge
      renderBadge(item.anchor, {
        username: item.username,
        trollScore: 0,
        confidence: 0,
        rating: 'neutral',
        subScores: [],
        topReasons: [],
        tweetSamples: [],
        accountMeta: { age: '', followerRatio: 0, isVerified: false, accountAgeMonths: 0 },
        analyzedAt: 0,
        userId: item.userId,
      }, settings, true);

      const response = await analyzeUser(
        { username: item.username, userId: item.userId },
        settings
      );

      if (response.success && response.result) {
        updateBadge(item.anchor, response.result, settings);
      } else {
        removeBadge(item.anchor);
      }
    } catch (err) {
      console.warn(`[TrollGuard] Analysis failed for ${item.username}:`, err);
      removeBadge(item.anchor);
    }

    // Rate-limit between requests (be respectful)
    await sleep(800);
  }

  isProcessingQueue = false;
}

// ─── MutationObserver ─────────────────────────────────────────────────────

function startObserver() {
  if (observer) observer.disconnect();

  observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const el = node as Element;

        // Check new element itself
        if (el.matches('a[href^="/"][role="link"], [data-testid="User-Name"] a')) {
          processUserElement(el as HTMLElement);
        }

        // Check descendants
        const descendants = el.querySelectorAll<HTMLElement>(
          'a[href^="/"][role="link"], [data-testid="User-Name"] a'
        );
        for (const desc of descendants) {
          processUserElement(desc);
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}

// ─── Manual analysis ──────────────────────────────────────────────────────

async function triggerManualAnalysis(username: string) {
  const response = await analyzeUser(
    { username, userId: '', forceRefresh: true },
    settings
  );

  if (response.success && response.result) {
    // Find badge element and update
    const links = document.querySelectorAll<HTMLAnchorElement>(
      `a[href="/${username}"]`
    );
    for (const link of links) {
      renderBadge(link, response.result, settings);
    }
  }
}

// ─── Cleanup ──────────────────────────────────────────────────────────────

function removeAllBadges() {
  const badges = document.querySelectorAll('.trollguard-badge');
  badges.forEach((b) => b.remove());
}

// ─── Hover analysis ───────────────────────────────────────────────────────

if (settings.analyzeOnHover) {
  document.addEventListener('mouseover', (e) => {
    const target = e.target as HTMLElement;
    const link = target.closest('a[href^="/"]') as HTMLAnchorElement | null;
    if (!link) return;

    const username = extractUsername(link);
    if (!username || isSystemAccount(username)) return;
    if (processedElements.has(link)) return;

    processUserElement(link);
  }, { passive: true });
}

// ─── Utilities ────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Boot ─────────────────────────────────────────────────────────────────

init().catch(console.error);

export {};

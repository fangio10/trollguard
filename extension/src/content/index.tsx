// src/content/index.tsx
// Main content script — runs on x.com pages.
// Handles two jobs:
//   1. Injects troll score badges into the X.com DOM
//   2. Proxies scrape requests from the popup (which can't make credentialed requests)

import type { AnalysisResult, Settings } from "~lib/types";
import { DEFAULT_SETTINGS } from "~lib/types";
import {
  analyzeUser,
  shouldAutoAnalyze,
  isRateLimited,
  recordAnalysis,
} from "~lib/analyzer";
import { loadSettings, onSettingsChange } from "~lib/settings";
import { renderBadge, removeBadge, updateBadge } from "./badge";
import { scrapeAccountInContentScript } from "~lib/scraper";

// ─── State ────────────────────────────────────────────────────────────────

let settings: Settings = DEFAULT_SETTINGS;
let observer: MutationObserver | null = null;
const processedElements = new WeakSet<Element>();
const analysisQueue: Array<{
  username: string;
  userId: string;
  anchor: Element;
}> = [];
let isProcessingQueue = false;

// ─── Message handler (proxies scrape requests from popup) ─────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "TROLLGUARD_SCRAPE") {
    const { username } = message.payload;
    scrapeAccountInContentScript(username)
      .then((data) => sendResponse({ data }))
      .catch((err) =>
        sendResponse({ error: err instanceof Error ? err.message : String(err) })
      );
    return true; // keep channel open for async response
  }

  if (message.type === "ANALYZE_USER") {
    triggerManualAnalysis(message.payload.username);
    return false;
  }

  if (message.type === "SETTINGS_CHANGED") {
    settings = message.payload;
    return false;
  }
});

// ─── Init ─────────────────────────────────────────────────────────────────

async function init() {
  settings = await loadSettings();

  onSettingsChange((newSettings) => {
    settings = newSettings;
    if (!settings.enabled) {
      removeAllBadges();
    } else {
      scanPage();
    }
  });

  if (settings.enabled) {
    scanPage();
    startObserver();
  }
}

// ─── DOM scanning ─────────────────────────────────────────────────────────

function scanPage() {
  const userLinks = document.querySelectorAll<HTMLElement>(
    '[data-testid="User-Name"] a, a[href^="/"][role="link"]'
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

  const userId =
    el.closest("[data-user-id]")?.getAttribute("data-user-id") || "";

  queueAnalysis(username, userId, el);
}

function extractUsername(el: Element): string | null {
  const href = (el as HTMLAnchorElement).href;
  if (href) {
    const m = href.match(
      /(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/|$|\?|#)/
    );
    if (m) return m[1];
  }
  const text = el.textContent?.trim() ?? "";
  if (text.startsWith("@")) return text.slice(1);
  return null;
}

function isSystemAccount(u: string): boolean {
  return new Set([
    "home","explore","notifications","messages","bookmarks","lists",
    "profile","settings","i","search","compose","following","followers",
    "verified","tos","privacy","hashtag","trending",
  ]).has(u.toLowerCase());
}

// ─── Analysis queue ───────────────────────────────────────────────────────

function queueAnalysis(username: string, userId: string, anchor: Element) {
  if (analysisQueue.some((item) => item.username === username)) return;
  analysisQueue.push({ username, userId, anchor });
  processQueue();
}

async function processQueue() {
  if (isProcessingQueue || analysisQueue.length === 0) return;
  isProcessingQueue = true;

  while (analysisQueue.length > 0) {
    if (isRateLimited()) {
      await sleep(5000);
      continue;
    }

    const item = analysisQueue.shift()!;
    recordAnalysis();

    // Show loading badge
    renderBadge(
      item.anchor,
      {
        username: item.username,
        userId: item.userId,
        trollScore: 0,
        confidence: 0,
        rating: "neutral",
        subScores: [],
        topReasons: [],
        tweetSamples: [],
        accountMeta: {
          age: "",
          followerRatio: 0,
          isVerified: false,
          accountAgeMonths: 0,
        },
        analyzedAt: 0,
      },
      settings,
      true
    );

    try {
      const response = await analyzeUser(
        { username: item.username, userId: item.userId },
        settings
      );
      if (response.success && response.result) {
        updateBadge(item.anchor, response.result, settings);
      } else {
        removeBadge(item.anchor);
      }
    } catch {
      removeBadge(item.anchor);
    }

    await sleep(600);
  }

  isProcessingQueue = false;
}

// ─── Manual analysis (triggered from context menu / background) ───────────

async function triggerManualAnalysis(username: string) {
  const response = await analyzeUser(
    { username, userId: "", forceRefresh: true },
    settings
  );
  if (response.success && response.result) {
    document
      .querySelectorAll<HTMLAnchorElement>(`a[href="/${username}"]`)
      .forEach((link) => renderBadge(link, response.result!, settings));
  }
}

// ─── MutationObserver ─────────────────────────────────────────────────────

function startObserver() {
  if (observer) observer.disconnect();

  observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const el = node as Element;
        const links = el.querySelectorAll<HTMLElement>(
          '[data-testid="User-Name"] a, a[href^="/"][role="link"]'
        );
        for (const link of links) processUserElement(link);
        if (
          el.matches('[data-testid="User-Name"] a, a[href^="/"][role="link"]')
        ) {
          processUserElement(el as HTMLElement);
        }
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

// ─── Cleanup ──────────────────────────────────────────────────────────────

function removeAllBadges() {
  document
    .querySelectorAll(".trollguard-container")
    .forEach((b) => b.remove());
}

// ─── Hover-to-analyze ─────────────────────────────────────────────────────

document.addEventListener(
  "mouseover",
  (e) => {
    if (!settings.analyzeOnHover) return;
    const link = (e.target as HTMLElement).closest(
      "a[href^='/']"
    ) as HTMLAnchorElement | null;
    if (!link || processedElements.has(link)) return;
    const username = extractUsername(link);
    if (!username || isSystemAccount(username)) return;
    processUserElement(link);
  },
  { passive: true }
);

// ─── Utilities ────────────────────────────────────────────────────────────

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

init().catch(console.error);

export {};

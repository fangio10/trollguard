// src/background/index.ts
// Plasmo background service worker

import { clearExpiredCache } from "~lib/cache";
import { loadSettings } from "~lib/settings";

// Periodic cache cleanup
chrome.alarms.create("cleanup_cache", {
  periodInMinutes: 60,
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "cleanup_cache") {
    const deleted = await clearExpiredCache();
    if (deleted > 0) {
      console.log(`[TrollGuard] Cleaned ${deleted} expired cache entries`);
    }
  }
});

// Handle messages from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_SETTINGS") {
    loadSettings().then(sendResponse);
    return true; // async
  }

  if (message.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    return false;
  }

  if (message.type === "MUTE_USER") {
    // Open X mute page
    const { username } = message.payload;
    chrome.tabs.create({
      url: `https://x.com/${username}`,
      active: false,
    });
    return false;
  }

  return false;
});

// Context menu setup
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "trollguard_analyze",
    title: "Analyze with TrollGuard",
    contexts: ["link"],
    documentUrlPatterns: ["https://x.com/*", "https://twitter.com/*"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "trollguard_analyze" && tab?.id) {
    const url = info.linkUrl || "";
    const match = url.match(/(?:x|twitter)\.com\/([^/?#]+)/);
    if (match) {
      chrome.tabs.sendMessage(tab.id, {
        type: "ANALYZE_USER",
        payload: { username: match[1] },
      });
    }
  }
});

export {};
